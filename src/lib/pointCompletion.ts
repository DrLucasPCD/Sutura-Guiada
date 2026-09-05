import { distance, type CalibrationProfile, type Point3D } from "./motionAnalysis";
import type { SutureTechniqueId } from "./sutureTechniques";

export type CompletionSuggestionKind = "passage" | "point";

export function canRecordCompletion(timestamp: number, lastActionAt: number): boolean {
  return Number.isFinite(timestamp) && timestamp - lastActionAt >= 1_200;
}
export type CompletionPhase =
  | "idle"
  | "moving"
  | "settling"
  | "awaiting-confirmation"
  | "refractory";

export type CompletionObservation = {
  timestamp: number;
  techniqueId: SutureTechniqueId;
  stepIndex: number;
  point: Point3D | null;
  speed: number;
  primarySignalVisible: boolean;
  needleConfigured: boolean;
  needleVisible: boolean;
  threadConfigured: boolean;
  threadVisible: boolean;
};

export type CompletionSuggestion = {
  id: string;
  kind: CompletionSuggestionKind;
  createdAt: number;
  movementDurationMs: number;
  usedColorSignals: boolean;
};

export type CompletionTrackerState = {
  phase: CompletionPhase;
  activityStartedAt: number | null;
  settlingStartedAt: number | null;
  previousPoint: Point3D | null;
  pathLength: number;
  visibleSamples: number;
  colorSamples: number;
  rearmAfter: number;
  lastTimestamp: number;
  sequence: number;
};

export type CompletionUpdate = {
  state: CompletionTrackerState;
  suggestion: CompletionSuggestion | null;
};

const CONTINUOUS_TECHNIQUES = new Set<SutureTechniqueId>([
  "simple-continuous",
  "running-subcuticular",
]);

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

export function createCompletionTracker(): CompletionTrackerState {
  return {
    phase: "idle",
    activityStartedAt: null,
    settlingStartedAt: null,
    previousPoint: null,
    pathLength: 0,
    visibleSamples: 0,
    colorSamples: 0,
    rearmAfter: 0,
    lastTimestamp: -1,
    sequence: 0,
  };
}

export function resetCompletionTracker(
  current?: CompletionTrackerState,
): CompletionTrackerState {
  return {
    ...createCompletionTracker(),
    sequence: current?.sequence ?? 0,
  };
}

export function resolveCompletionSuggestion(
  state: CompletionTrackerState,
  timestamp: number,
): CompletionTrackerState {
  return {
    ...createCompletionTracker(),
    phase: "refractory",
    rearmAfter: timestamp + 1_200,
    lastTimestamp: timestamp,
    sequence: state.sequence,
  };
}

export function suggestionKindForTechnique(
  techniqueId: SutureTechniqueId,
  stepIndex: number,
): CompletionSuggestionKind | null {
  if (stepIndex < 1) return null;
  if (CONTINUOUS_TECHNIQUES.has(techniqueId)) return "passage";
  return stepIndex >= 3 ? "point" : "passage";
}

function thresholds(profile: CalibrationProfile) {
  const activeSpeed = clamp(
    Math.max(profile.medianSpeed * 0.72, profile.comfortableSpeed * 0.28),
    0.025,
    0.24,
  );
  return {
    activeSpeed,
    settlingSpeed: clamp(activeSpeed * 0.45, 0.012, 0.085),
    minimumPath: clamp((profile.movementAmplitude ?? 0) * 0.18, 0.025, 0.1),
  };
}

function startMovement(
  state: CompletionTrackerState,
  observation: CompletionObservation,
): CompletionTrackerState {
  return {
    ...state,
    phase: "moving",
    activityStartedAt: observation.timestamp,
    settlingStartedAt: null,
    previousPoint: observation.point,
    pathLength: 0,
    visibleSamples: 1,
    colorSamples:
      observation.needleVisible && observation.threadVisible ? 1 : 0,
    lastTimestamp: observation.timestamp,
  };
}

export function updateCompletionTracker(
  state: CompletionTrackerState,
  observation: CompletionObservation,
  profile: CalibrationProfile,
): CompletionUpdate {
  if (observation.timestamp <= state.lastTimestamp) {
    return { state, suggestion: null };
  }

  if (state.phase === "awaiting-confirmation") {
    return {
      state: { ...state, lastTimestamp: observation.timestamp },
      suggestion: null,
    };
  }

  if (
    state.lastTimestamp >= 0 &&
    observation.timestamp - state.lastTimestamp > 1_000
  ) {
    return updateCompletionTracker(
      resetCompletionTracker(state),
      observation,
      profile,
    );
  }

  const colorSignalsContinuous =
    (!observation.needleConfigured || observation.needleVisible) &&
    (!observation.threadConfigured || observation.threadVisible);
  const visible =
    observation.primarySignalVisible &&
    observation.point !== null &&
    colorSignalsContinuous;

  if (!visible) {
    return {
      state: {
        ...resetCompletionTracker(state),
        lastTimestamp: observation.timestamp,
      },
      suggestion: null,
    };
  }

  const kind = suggestionKindForTechnique(
    observation.techniqueId,
    observation.stepIndex,
  );
  if (!kind) {
    return {
      state: {
        ...resetCompletionTracker(state),
        lastTimestamp: observation.timestamp,
      },
      suggestion: null,
    };
  }

  const limits = thresholds(profile);
  if (state.phase === "refractory") {
    if (
      observation.timestamp < state.rearmAfter ||
      observation.speed < limits.activeSpeed
    ) {
      return {
        state: { ...state, lastTimestamp: observation.timestamp },
        suggestion: null,
      };
    }
    return { state: startMovement(state, observation), suggestion: null };
  }

  if (state.phase === "idle") {
    if (observation.speed < limits.activeSpeed) {
      return {
        state: { ...state, previousPoint: observation.point, lastTimestamp: observation.timestamp },
        suggestion: null,
      };
    }
    return { state: startMovement(state, observation), suggestion: null };
  }

  const activityStartedAt = state.activityStartedAt ?? observation.timestamp;
  const pathLength =
    state.pathLength +
    (state.previousPoint && observation.point
      ? distance(state.previousPoint, observation.point)
      : 0);
  const visibleSamples = state.visibleSamples + 1;
  const colorSamples =
    state.colorSamples +
    (observation.needleVisible && observation.threadVisible ? 1 : 0);
  const movementDurationMs = observation.timestamp - activityStartedAt;

  if (observation.speed > limits.settlingSpeed) {
    return {
      state: {
        ...state,
        phase: "moving",
        activityStartedAt,
        settlingStartedAt: null,
        previousPoint: observation.point,
        pathLength,
        visibleSamples,
        colorSamples,
        lastTimestamp: observation.timestamp,
      },
      suggestion: null,
    };
  }

  const hasMovementEvidence =
    movementDurationMs >= 500 &&
    pathLength >= limits.minimumPath &&
    visibleSamples >= 6;
  if (!hasMovementEvidence) {
    return {
      state:
        movementDurationMs > 2_500
          ? {
              ...resetCompletionTracker(state),
              previousPoint: observation.point,
              lastTimestamp: observation.timestamp,
            }
          : {
              ...state,
              previousPoint: observation.point,
              pathLength,
              visibleSamples,
              colorSamples,
              lastTimestamp: observation.timestamp,
            },
      suggestion: null,
    };
  }

  const settlingStartedAt = state.settlingStartedAt ?? observation.timestamp;
  if (observation.timestamp - settlingStartedAt < 450) {
    return {
      state: {
        ...state,
        phase: "settling",
        activityStartedAt,
        settlingStartedAt,
        previousPoint: observation.point,
        pathLength,
        visibleSamples,
        colorSamples,
        lastTimestamp: observation.timestamp,
      },
      suggestion: null,
    };
  }

  const sequence = state.sequence + 1;
  const suggestion: CompletionSuggestion = {
    id: `${Math.round(observation.timestamp)}-${sequence}`,
    kind,
    createdAt: observation.timestamp,
    movementDurationMs,
    usedColorSignals:
      observation.needleConfigured &&
      observation.threadConfigured &&
      colorSamples === visibleSamples,
  };
  return {
    state: {
      ...state,
      phase: "awaiting-confirmation",
      activityStartedAt,
      settlingStartedAt,
      previousPoint: observation.point,
      pathLength,
      visibleSamples,
      colorSamples,
      lastTimestamp: observation.timestamp,
      sequence,
    },
    suggestion,
  };
}
