import { describe, expect, it } from "vitest";
import type { CalibrationProfile, Point3D } from "./motionAnalysis";
import {
  createCompletionTracker,
  canRecordCompletion,
  resolveCompletionSuggestion,
  suggestionKindForTechnique,
  updateCompletionTracker,
  type CompletionObservation,
  type CompletionTrackerState,
} from "./pointCompletion";

const profile: CalibrationProfile = {
  createdAt: "2026-09-05T00:00:00.000Z",
  dominantHand: "Right",
  medianSpeed: 0.12,
  comfortableSpeed: 0.24,
  movementAmplitude: 0.3,
  sampleCount: 100,
};

const point = (x: number): Point3D => ({ x, y: 0.5, z: 0 });

function observation(
  timestamp: number,
  x: number,
  speed: number,
  overrides: Partial<CompletionObservation> = {},
): CompletionObservation {
  return {
    timestamp,
    techniqueId: "simple-interrupted",
    stepIndex: 3,
    point: point(x),
    speed,
    primarySignalVisible: true,
    needleConfigured: false,
    needleVisible: false,
    threadConfigured: false,
    threadVisible: false,
    ...overrides,
  };
}

function run(
  observations: CompletionObservation[],
  initial = createCompletionTracker(),
) {
  let state: CompletionTrackerState = initial;
  const suggestions = [];
  for (const item of observations) {
    const update = updateCompletionTracker(state, item, profile);
    state = update.state;
    if (update.suggestion) suggestions.push(update.suggestion);
  }
  return { state, suggestions };
}

const completedMotion = (start = 0) => [
  observation(start, 0.3, 0),
  observation(start + 100, 0.32, 0.15),
  observation(start + 200, 0.34, 0.15),
  observation(start + 300, 0.36, 0.15),
  observation(start + 400, 0.38, 0.15),
  observation(start + 500, 0.4, 0.15),
  observation(start + 600, 0.42, 0.15),
  observation(start + 700, 0.42, 0.01),
  observation(start + 950, 0.42, 0.01),
  observation(start + 1_200, 0.42, 0.01),
];

describe("point completion state machine", () => {
  it("blocks rapid repeated manual actions without blocking the first action", () => {
    expect(canRecordCompletion(100, -Infinity)).toBe(true);
    expect(canRecordCompletion(200, 100)).toBe(false);
    expect(canRecordCompletion(1300, 100)).toBe(true);
  });
  it("does not suggest completion from stillness or a pause alone", () => {
    const result = run([
      observation(0, 0.4, 0),
      observation(500, 0.4, 0),
      observation(1_000, 0.4, 0),
    ]);
    expect(result.suggestions).toHaveLength(0);
  });

  it("suggests one experimental point and waits for confirmation", () => {
    const result = run([...completedMotion(), observation(1_400, 0.42, 0)]);
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0].kind).toBe("point");
    expect(result.state.phase).toBe("awaiting-confirmation");
  });

  it("resets a candidate when a configured color signal is occluded", () => {
    const observations = completedMotion().map((item) => ({
      ...item,
      needleConfigured: true,
      needleVisible: true,
      threadConfigured: true,
      threadVisible: true,
    }));
    observations[6] = { ...observations[6], threadVisible: false };
    expect(run(observations).suggestions).toHaveLength(0);
  });

  it("resets a candidate when the primary signal is lost", () => {
    const observations = completedMotion();
    observations[6] = {
      ...observations[6],
      point: null,
      primarySignalVisible: false,
    };
    expect(run(observations).suggestions).toHaveLength(0);
  });

  it("does not treat a long frame gap as observed settling", () => {
    const observations = completedMotion();
    observations[7] = observation(2_000, 0.42, 0.01);
    observations[8] = observation(2_250, 0.42, 0.01);
    observations[9] = observation(2_500, 0.42, 0.01);
    expect(run(observations).suggestions).toHaveLength(0);
  });

  it("rearms only after resolution, delay and new movement", () => {
    const first = run(completedMotion());
    const locked = run(completedMotion(1_300), first.state);
    expect(locked.suggestions).toHaveLength(0);

    const resolved = resolveCompletionSuggestion(first.state, 1_250);
    const tooSoon = run(completedMotion(1_300), resolved);
    expect(tooSoon.suggestions).toHaveLength(0);

    const next = run(completedMotion(2_600), resolved);
    expect(next.suggestions).toHaveLength(1);
  });

  it("distinguishes continuous passages from point finalization", () => {
    expect(suggestionKindForTechnique("simple-continuous", 3)).toBe("passage");
    expect(suggestionKindForTechnique("running-subcuticular", 3)).toBe("passage");
    expect(suggestionKindForTechnique("vertical-mattress", 3)).toBe("point");
    expect(suggestionKindForTechnique("simple-interrupted", 1)).toBe("passage");
  });

  it("uses the personal calibration to scale the required excursion", () => {
    const shorterMotion = [
      observation(0, 0.3, 0),
      observation(100, 0.31, 0.15),
      observation(200, 0.32, 0.15),
      observation(300, 0.33, 0.15),
      observation(400, 0.34, 0.15),
      observation(500, 0.35, 0.15),
      observation(600, 0.36, 0.15),
      observation(700, 0.36, 0.01),
      observation(950, 0.36, 0.01),
      observation(1_200, 0.36, 0.01),
    ];
    const smallerAmplitudeProfile = { ...profile, movementAmplitude: 0.2 };
    const largerAmplitudeProfile = { ...profile, movementAmplitude: 0.5 };
    const collect = (calibration: CalibrationProfile) => {
      let state = createCompletionTracker();
      let suggestion = null;
      for (const item of shorterMotion) {
        const update = updateCompletionTracker(state, item, calibration);
        state = update.state;
        suggestion = update.suggestion ?? suggestion;
      }
      return suggestion;
    }
    expect(collect(smallerAmplitudeProfile)).not.toBeNull();
    expect(collect(largerAmplitudeProfile)).toBeNull();
  });
});
