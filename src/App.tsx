import { PracticeRecording, usePracticeRecording } from "./PracticeRecording";
import PostureFeedback from "./PostureFeedback";
import { SessionReportButton } from "./SessionReport";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { videoPoint } from "./lib/videoGeometry";
import { HandWorker } from "./lib/handWorker";
import {
  DrawingUtils,
  FilesetResolver,
  HandLandmarker,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import {
  assessMotion,
  buildCalibrationProfile,
  calculateSpeed,
  type CalibrationProfile,
  type MotionSample,
  type Point3D,
} from "./lib/motionAnalysis";
import {
  FEEDBACK_MESSAGES,
  VoiceCoach,
  type FeedbackCode,
} from "./lib/voiceCoach";
import {
  type ColorTrackResult,
} from "./lib/colorTracking";
import { calibrateInstrument, detectInstrument, type InstrumentTarget } from "./lib/instrumentTracking";
import {
  SUTURE_TECHNIQUES,
  TECHNIQUE_BY_ID,
  classifySutureTechnique,
  getTechniqueMotionCue,
  type SutureTechniqueId,
  type TechniquePrediction,
  type TrajectorySample,
} from "./lib/sutureTechniques";
import { gripCenter, trackMotion } from "./lib/visualMotion";
import { createHandContinuity } from "./lib/handContinuity";
import { edgeCue } from "./lib/voiceCoach";
import { signalCue } from "./lib/voiceCoach";
import { handSettings } from "./lib/handContinuity";
import { Practice, reference } from "./lib/adaptive";
import { Commands } from "./Commands";
import {
  createCompletionTracker,
  canRecordCompletion,
  resetCompletionTracker,
  resolveCompletionSuggestion,
  updateCompletionTracker,
  type CompletionSuggestion,
  type CompletionSuggestionKind,
} from "./lib/pointCompletion";
import {
  loadMovementProfile,
  loadSessionHistory,
  observeAuth,
  saveMovementProfile,
  saveSessionSummary,
  signInWithGoogle,
  signOutGoogle,
  type AuthUser,
  type SessionSummary,
} from "./lib/firebase";

const WASM_PATH = "/models/posture-wasm-v1";
const MODEL_PATH = "/models/hand_landmarker.task";
const CALIBRATION_DURATION_MS = 10_000;
const FEEDBACK_COOLDOWN_MS = 5_500;
const TECHNIQUE_DETECTION_DURATION_MS = 10_000;

type CameraState = "idle" | "loading" | "ready" | "error";
type CameraFacingMode = "user" | "environment";
type FeedbackTone = "neutral" | "attention" | "success";

type Feedback = {
  code: string;
  text: string;
  tone: FeedbackTone;
};

type TrackingTarget = "needle" | "thread";
type TechniqueMode = "manual" | "automatic";

type SessionStats = {
  elapsedSeconds: number;
  visibility: number;
  steadiness: number;
  speed: number;
  feedbackCount: number;
};

type PointProgress = {
  pointTimesSeconds: number[];
  passageTimesSeconds: number[];
};

const EMPTY_STATS: SessionStats = {
  elapsedSeconds: 0,
  visibility: 0,
  steadiness: 0,
  speed: 0,
  feedbackCount: 0,
};

const EMPTY_POINT_PROGRESS: PointProgress = {
  pointTimesSeconds: [],
  passageTimesSeconds: [],
};

function loadCalibration(): CalibrationProfile | null {
  try {
    const value = localStorage.getItem("sutura-guiada:calibration");
    return value ? (JSON.parse(value) as CalibrationProfile) : null;
  } catch {
    return null;
  }
}

function loadPreference(key: string, fallback: number, min: number, max: number) {
  try {
    const stored = localStorage.getItem(`sutura-guiada:${key}`);
    const value = stored === null ? fallback : Number(stored);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  } catch { return fallback; }
}

function formatTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, "0");
  const seconds = Math.floor(totalSeconds % 60)
    .toString()
    .padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function TechniqueIllustration({ technique }: { technique: SutureTechniqueId }) {
  const paths: Record<SutureTechniqueId, string> = {
    "simple-interrupted": "M60 40V100 M140 40V100 M220 40V100",
    "simple-continuous": "M45 40L90 100L130 40L175 100L215 40L255 100",
    "vertical-mattress": "M70 25V115H85V55H70 M170 25V115H185V55H170",
    "horizontal-mattress": "M55 45V95H105V45 M165 45V95H215V45",
    "running-subcuticular": "M40 65L75 75L110 65L145 75L180 65L215 75L250 65",
  };
  return <figure className="technique-illustration">
    <svg viewBox="0 0 300 140" role="img" aria-label={`Esquema simplificado: ${TECHNIQUE_BY_ID[technique].shortName}`}>
      <rect x="10" y="10" width="280" height="120" rx="18" fill="#f5e8d7" />
      <path d="M25 70H275" stroke="#946f58" strokeWidth="3" strokeDasharray="5 5" />
      <path d={paths[technique]} fill="none" stroke="#0a4945" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <figcaption>Esquema de orientação sobre a incisão. Profundidade e nós não representados.</figcaption>
  </figure>;
}

function formatSessionDate(value?: string): string {
  if (!value) return "Agora";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function Icon({
  name,
}: {
  name: "camera" | "cameraSwitch" | "shield" | "voice" | "hand";
}) {
  const paths = {
    camera: (
      <>
        <path d="M5 7h3l1.5-2h5L16 7h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
        <circle cx="12" cy="13" r="3.5" />
      </>
    ),
    cameraSwitch: (
      <>
        <path d="M7.5 8H9l1.2-1.8h3.6L15 8h1.5A1.5 1.5 0 0 1 18 9.5v5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 14.5v-5A1.5 1.5 0 0 1 7.5 8Z" />
        <circle cx="12" cy="12" r="2.3" />
        <path d="M7.1 3.8 4.8 5.9l2.3 2M16.9 20.2l2.3-2.1-2.3-2M5 5.9A8.5 8.5 0 0 1 18.3 5M19 18.1A8.5 8.5 0 0 1 5.7 19" />
      </>
    ),
    shield: <path d="M12 3 5 6v5c0 4.5 2.8 7.7 7 10 4.2-2.3 7-5.5 7-10V6l-7-3Zm-3 9 2 2 4-5" />,
    voice: (
      <>
        <path d="M11 5 7 9H4v6h3l4 4V5Z" />
        <path d="M15 9a4 4 0 0 1 0 6M17.5 6.5a8 8 0 0 1 0 11" />
      </>
    ),
    hand: <path d="M7 12V6a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6c0 4-2.5 7-7 7-3 0-5-1.5-6.5-4L3 13.5A1.6 1.6 0 0 1 5.5 12L7 13.5" />,
  };

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="icon">
      {paths[name]}
    </svg>
  );
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

function formatTrainingDuration(totalSeconds: number): string {
  const minutes = Math.round(totalSeconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = totalSeconds / 3600;
  return `${hours.toFixed(hours >= 10 ? 0 : 1).replace(".", ",")} h`;
}

function formatOptionalPercent(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}

function averageConfirmedTime(times?: number[]): number | null {
  if (!times?.length) return null;
  let previous = 0;
  const intervals = times.map((time) => {
    const interval = Math.max(0, time - previous);
    previous = time;
    return interval;
  });
  return intervals.reduce((total, value) => total + value, 0) / intervals.length;
}

export function ProgressDashboard({ sessions }: { sessions: SessionSummary[] }) {
  const [techniqueFilter, setTechniqueFilter] = useState<
    "all" | SutureTechniqueId
  >("all");

  const availableTechniques = useMemo(
    () =>
      Array.from(new Set(sessions.map((session) => session.techniqueId))).sort(
        (left, right) =>
          (TECHNIQUE_BY_ID[left]?.shortName ?? left).localeCompare(
            TECHNIQUE_BY_ID[right]?.shortName ?? right,
            "pt-BR",
          ),
      ),
    [sessions],
  );

  const [periodDays, setPeriodDays] = useState(0);

  const filteredSessions = useMemo(
    () =>
      sessions.filter((session) =>
        (techniqueFilter === "all" || session.techniqueId === techniqueFilter) &&
        (!periodDays || (session.createdAt && Date.parse(session.createdAt) >= Date.now() - periodDays * 86400000))
      ),
    [sessions, techniqueFilter, periodDays],
  );

  const dashboard = useMemo(() => {
    const count = filteredSessions.length;
    const steadinessSessions = filteredSessions.filter(
      (session) => session.averageSteadiness !== null,
    );
    const visibilitySessions = filteredSessions.filter(
      (session) => session.handVisibility !== null,
    );
    const totalSeconds = filteredSessions.reduce(
      (total, session) => total + session.durationSeconds,
      0,
    );
    const averageSteadiness = steadinessSessions.length
      ? Math.round(
          steadinessSessions.reduce(
            (total, session) => total + (session.averageSteadiness ?? 0),
            0,
          ) / steadinessSessions.length,
        )
      : null;
    const averageVisibility = visibilitySessions.length
      ? Math.round(
          visibilitySessions.reduce(
            (total, session) => total + (session.handVisibility ?? 0),
            0,
          ) / visibilitySessions.length,
        )
      : null;
    const recent = steadinessSessions.slice(0, 3);
    const previous = steadinessSessions.slice(3, 6);
    const recentAverage = recent.length
      ? recent.reduce(
          (total, session) => total + (session.averageSteadiness ?? 0),
          0,
        ) / recent.length
      : 0;
    const previousAverage = previous.length
      ? previous.reduce(
          (total, session) => total + (session.averageSteadiness ?? 0),
          0,
        ) / previous.length
      : null;

    return {
      count,
      totalSeconds,
      averageSteadiness,
      averageVisibility,
      variation:
        previous.length < 3 || recent.length < 3 || previousAverage === null || techniqueFilter === "all" || new Set(steadinessSessions.slice(0, 6).map((session) => `${session.trajectorySource}:${session.calibrationId ?? "legacy"}:${session.measurementVersion ?? 1}`)).size > 1
          ? null
          : Math.round(recentAverage - previousAverage),
      chronological: [...filteredSessions].reverse(),
      chartSessions: [...filteredSessions]
        .reverse()
        .filter(
          (session) =>
            session.averageSteadiness !== null && session.handVisibility !== null,
        ),
    };
  }, [filteredSessions, techniqueFilter]);

  const techniqueMix = useMemo(() => {
    const counts = new Map<SutureTechniqueId, number>();
    sessions.forEach((session) =>
      counts.set(session.techniqueId, (counts.get(session.techniqueId) ?? 0) + 1),
    );
    return [...counts.entries()]
      .map(([techniqueId, count]) => ({ techniqueId, count }))
      .sort((left, right) => right.count - left.count);
  }, [sessions]);

  const linePoints = useMemo(() => {
    const width = 548;
    const startX = 48;
    const startY = 18;
    const height = 148;
    const denominator = Math.max(1, dashboard.chartSessions.length - 1);
    const pointFor = (value: number, index: number) =>
      `${startX + (index / denominator) * width},${startY + ((100 - clampPercent(value)) / 100) * height}`;
    return {
      steadiness: dashboard.chartSessions
        .map((session, index) => pointFor(session.averageSteadiness ?? 0, index))
        .join(" "),
      visibility: dashboard.chartSessions
        .map((session, index) => pointFor(session.handVisibility ?? 0, index))
        .join(" "),
    };
  }, [dashboard.chartSessions]);

  return (
    <>
      <div className="dashboard-toolbar">
        <label>Período
          <select value={periodDays} onChange={(event) => setPeriodDays(Number(event.target.value))}>
            <option value="0">Todo histórico carregado</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option>
          </select>
        </label>
        <button className="button secondary" onClick={() => {
          const blob = new Blob([JSON.stringify(filteredSessions, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement("a"); anchor.href = url; anchor.download = "sutura-guiada-historico.json"; anchor.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}>Exportar histórico</button>
        <div>
          <strong>Visão geral do treino</strong>
          <span>Fonte: Firebase · últimas {sessions.length} sessões sincronizadas</span>
        </div>
        <label>
          <span>Filtrar técnica</span>
          <select
            value={techniqueFilter}
            onChange={(event) =>
              setTechniqueFilter(event.target.value as "all" | SutureTechniqueId)
            }
          >
            <option value="all">Todas as técnicas</option>
            {availableTechniques.map((techniqueId) => (
              <option key={techniqueId} value={techniqueId}>
                {TECHNIQUE_BY_ID[techniqueId]?.name ?? techniqueId}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="dashboard-kpis">
        <article>
          <span>Sessões</span>
          <strong>{dashboard.count}</strong>
          <small>No recorte selecionado</small>
        </article>
        <article>
          <span>Tempo treinado</span>
          <strong>{formatTrainingDuration(dashboard.totalSeconds)}</strong>
          <small>Soma das sessões</small>
        </article>
        <article>
          <span>Estabilidade média</span>
          <strong>{formatOptionalPercent(dashboard.averageSteadiness)}</strong>
          <small>Média das sessões com amostras suficientes</small>
        </article>
        <article>
          <span>Mão visível</span>
          <strong>{formatOptionalPercent(dashboard.averageVisibility)}</strong>
          <small>Cobertura das sessões com amostras suficientes</small>
        </article>
        <article className="variation-kpi">
          <span>Variação recente</span>
          <strong>
            {dashboard.variation === null
              ? "—"
              : `${dashboard.variation > 0 ? "+" : ""}${dashboard.variation} p.p.`}
          </strong>
          <small>Requer 6 sessões da mesma técnica, fonte e calibração. Últimas 3 versus 3 anteriores.</small>
        </article>
      </div>

      <div className="dashboard-visuals">
        <article className="trend-card">
          <div className="dashboard-card-heading">
            <div>
              <strong>Evolução por sessão</strong>
              <span>Percentuais de estabilidade e visibilidade da mão</span>
            </div>
            <div className="chart-legend" aria-label="Legenda">
              <span><i className="legend-steady" /> Estabilidade</span>
              <span><i className="legend-visible" /> Visibilidade</span>
            </div>
          </div>

          {dashboard.chartSessions.length >= 8 ? (
            <svg
              className="progress-line-chart"
              viewBox="0 0 620 205"
              role="img"
              aria-labelledby="progress-chart-title progress-chart-description"
            >
              <title id="progress-chart-title">Evolução por sessão</title>
              <desc id="progress-chart-description">
                Linhas de estabilidade e visibilidade da mão em ordem cronológica.
              </desc>
              {[0, 25, 50, 75, 100].map((tick) => {
                const y = 18 + ((100 - tick) / 100) * 148;
                return (
                  <g key={tick}>
                    <line x1="48" x2="596" y1={y} y2={y} />
                    <text x="38" y={y + 4}>{tick}</text>
                  </g>
                );
              })}
              <polyline className="visibility-line" points={linePoints.visibility} />
              <polyline className="steadiness-line" points={linePoints.steadiness} />
              {dashboard.chartSessions.map((session, index) => {
                const x =
                  48 +
                  (index / Math.max(1, dashboard.chartSessions.length - 1)) * 548;
                const steadyY =
                  18 + ((100 - clampPercent(session.averageSteadiness ?? 0)) / 100) * 148;
                const visibleY =
                  18 + ((100 - clampPercent(session.handVisibility ?? 0)) / 100) * 148;
                return (
                  <g key={session.id ?? `${session.createdAt}-${index}`}>
                    <circle className="visibility-point" cx={x} cy={visibleY} r="3" />
                    <circle className="steadiness-point" cx={x} cy={steadyY} r="3.3" />
                  </g>
                );
              })}
              <text className="date-label" x="48" y="195">
                {formatSessionDate(dashboard.chartSessions[0]?.createdAt)}
              </text>
              <text className="date-label end" x="596" y="195">
                {formatSessionDate(
                  dashboard.chartSessions[dashboard.chartSessions.length - 1]?.createdAt,
                )}
              </text>
            </svg>
          ) : dashboard.chartSessions.length >= 2 ? (
            <div
              className="session-bar-chart"
              role="img"
              aria-label="Comparação de estabilidade e visibilidade por sessão"
            >
              {dashboard.chartSessions.map((session, index) => (
                <div className="session-bar-group" key={session.id ?? index}>
                  <div>
                    <i
                      className="visibility-bar"
                      style={{ height: `${clampPercent(session.handVisibility ?? 0)}%` }}
                    />
                    <i
                      className="steadiness-bar"
                      style={{ height: `${clampPercent(session.averageSteadiness ?? 0)}%` }}
                    />
                  </div>
                  <span>{index + 1}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="chart-empty-state">
              <strong>Mais uma sessão completa o primeiro comparativo</strong>
              <span>O gráfico evita sugerir uma tendência com apenas um registro.</span>
            </div>
          )}
        </article>

        <article className="technique-mix-card">
          <div className="dashboard-card-heading">
            <div>
              <strong>Treinos por técnica</strong>
              <span>Distribuição das sessões sincronizadas</span>
            </div>
          </div>
          <div className="technique-mix-list">
            {techniqueMix.map(({ techniqueId, count }) => (
              <div key={techniqueId}>
                <div>
                  <span>{TECHNIQUE_BY_ID[techniqueId]?.shortName ?? techniqueId}</span>
                  <strong>{count}</strong>
                </div>
                <i>
                  <b style={{ width: `${(count / sessions.length) * 100}%` }} />
                </i>
              </div>
            ))}
          </div>
        </article>
      </div>

      <div className="recent-history-heading">
        <strong>Sessões recentes</strong>
        <span>Valores exatos para consulta</span>
      </div>
      <div className="history-list">
        {filteredSessions.slice(0, 6).map((session) => (
          <article key={session.id ?? `${session.createdAt}-${session.techniqueId}`}>
            <div>
              <strong>
                {TECHNIQUE_BY_ID[session.techniqueId]?.shortName ?? session.techniqueId}
              </strong>
              <span>{formatSessionDate(session.createdAt)}</span>
            </div>
            <dl>
              <div>
                <dt>Estabilidade</dt>
                <dd>{formatOptionalPercent(session.averageSteadiness)}</dd>
              </div>
              <div>
                <dt>Visibilidade</dt>
                <dd>{formatOptionalPercent(session.handVisibility)}</dd>
              </div>
              <div>
                <dt>Tempo</dt>
                <dd>{formatTime(session.durationSeconds)}</dd>
              </div>
              <div>
                <dt>Fonte</dt>
                <dd>{session.trajectorySource === "needle" ? "Ponta" : "Mão"}</dd>
              </div>
              <div>
                <dt>Pontos confirmados</dt>
                <dd>{session.completedPointCount ?? "—"}</dd>
              </div>
              <div>
                <dt>Passagens confirmadas</dt>
                <dd>{session.completedPassageCount ?? "—"}</dd>
              </div>
              <div><dt>Movimento simultâneo</dt><dd>{formatOptionalPercent(session.overlap ?? null)}</dd></div>
              <div>
                <dt>Intervalo médio até confirmar ponto</dt>
                <dd>
                  {averageConfirmedTime(session.confirmedPointTimesSeconds) === null
                    ? "—"
                    : formatTime(
                        averageConfirmedTime(session.confirmedPointTimesSeconds) ?? 0,
                      )}
                </dd>
              </div>
            </dl>
            <SessionReportButton session={session} label="Relatório desta sessão" />
            {session.completionTrackingVersion === undefined && (
              <small>Contagem não registrada nesta sessão antiga.</small>
            )}
          </article>
        ))}
      </div>
    </>
  );
}

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trackingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recording = usePracticeRecording();
  const stopRecording = recording.stop;
  const cameraFacingRef = useRef<CameraFacingMode>("environment");
  const detectorRef = useRef<HandLandmarker | HandWorker | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const previousWristRef = useRef<{ point: Point3D; time: number } | null>(null);
  const recentSpeedsRef = useRef<number[]>([]);
  const calibrationSamplesRef = useRef<MotionSample[]>([]);
  const calibrationEndRef = useRef(0);
  const isCalibratingRef = useRef(false);
  const sessionRunningRef = useRef(false);
  const sessionStartedAtRef = useRef(0);
  const profileRef = useRef<CalibrationProfile | null>(null);
  const dominantHandRef = useRef<"Left" | "Right">("Right");
  const voiceEnabledRef = useRef(true);
  const volumeRef = useRef(0.85);
  const feedbackIntervalRef = useRef(FEEDBACK_COOLDOWN_MS);
  const [feedbackInterval, setFeedbackInterval] = useState(() => loadPreference("interval", 5.5, 5.5, 30));
  const [speechRate, setSpeechRate] = useState(() => loadPreference("speech-rate", 0.92, 0.65, 1.25));
  const voiceCoachRef = useRef(new VoiceCoach());
  const lastDetectionAtRef = useRef(0);
  const lastFeedbackAtRef = useRef(0);
  const lastPositiveAtRef = useRef(0);
  const lastAlertRef = useRef({ id: "", time: -Infinity });
  const centeredFramesRef = useRef(0);
  const frameCountersRef = useRef({ total: 0, visible: 0 });
  const conditionCountersRef = useRef({ fast: 0, unstable: 0, edge: 0 });
  const colorTargetsRef = useRef<{
    needle: InstrumentTarget | null;
    thread: InstrumentTarget | null;
  }>({ needle: null, thread: null });
  const needleTrackRef = useRef<ColorTrackResult | null>(null);
  const threadTrackRef = useRef<ColorTrackResult | null>(null);
  const previousNeedleRef = useRef<{ point: Point3D; time: number } | null>(null);
  const techniqueTrajectoryRef = useRef<TrajectorySample[]>([]);
  const trajectorySourceRef = useRef<"needle" | "hand">("hand");
  const techniqueModeRef = useRef<TechniqueMode>("manual");
  const techniqueStepIndexRef = useRef(0);
  const selectedTechniqueRef = useRef<SutureTechniqueId | null>(
    "simple-interrupted",
  );
  const completionTrackerRef = useRef(createCompletionTracker());
  const completionSuggestionRef = useRef<CompletionSuggestion | null>(null);
  const pointProgressRef = useRef<PointProgress>(EMPTY_POINT_PROGRESS);
  const lastCompletionActionRef = useRef(-Infinity);
  const identificationCompletedRef = useRef(false);
  const predictionRef = useRef<TechniquePrediction | null>(null);
  const lastTechniqueCueAtRef = useRef(0);
  const authUserRef = useRef<AuthUser | null>(null);
  const cloudSyncEnabledRef = useRef(true);
  const statsRef = useRef<SessionStats>(EMPTY_STATS);
  const sessionSavedRef = useRef(true);
  const sessionAggregateRef = useRef({
    count: 0,
    steadinessTotal: 0,
    speedTotal: 0,
  });

  const [cameraState, setCameraState] = useState<CameraState>("idle");
  const [focusMode, setFocusMode] = useState(false);
  const [cameraFacing, setCameraFacing] =
    useState<CameraFacingMode>("environment");
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [isSessionRunning, setIsSessionRunning] = useState(false);
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [calibrationProgress, setCalibrationProgress] = useState(0);
  const [profile, setProfile] = useState<CalibrationProfile | null>(() =>
    loadCalibration(),
  );
  const [dominantHand, setDominantHand] = useState<"Left" | "Right">(
    () => loadCalibration()?.dominantHand ?? "Right",
  );
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [volume, setVolume] = useState(0.85);
  const [detectedHand, setDetectedHand] = useState("—");
  const [trackedSides, setTrackedSides] = useState("");
  const [feedback, setFeedback] = useState<Feedback>({
    code: "welcome",
    text: "Ative a câmera para preparar seu espaço de treino.",
    tone: "neutral",
  });
  const [stats, setStats] = useState<SessionStats>(EMPTY_STATS);
  const [techniqueMode, setTechniqueMode] =
    useState<TechniqueMode>("manual");
  const [selectedTechniqueId, setSelectedTechniqueId] =
    useState<SutureTechniqueId | null>("simple-interrupted");
  const [techniqueStepIndex, setTechniqueStepIndex] = useState(0);
  const [completionSuggestion, setCompletionSuggestion] =
    useState<CompletionSuggestion | null>(null);
  const [pointProgress, setPointProgress] = useState<PointProgress>(
    EMPTY_POINT_PROGRESS,
  );
  const [prediction, setPrediction] =
    useState<TechniquePrediction | null>(null);
  const [isIdentifyingTechnique, setIsIdentifyingTechnique] = useState(false);
  const trackingTargetRef = useRef<"needle" | "thread" | null>(null);
  const [trackingTarget, setTrackingTarget] =
    useState<TrackingTarget | null>(null);
  useEffect(() => {
    trackingTargetRef.current = trackingTarget;
    if (trackingTarget) canvasRef.current?.scrollIntoView({ block: "center", inline: "nearest" });
  }, [trackingTarget]);
  const [needleColor, setNeedleColor] = useState<InstrumentTarget | null>(null);
  const [threadColor, setThreadColor] = useState<InstrumentTarget | null>(null);
  const [needleTrack, setNeedleTrack] =
    useState<ColorTrackResult | null>(null);
  const [threadTrack, setThreadTrack] =
    useState<ColorTrackResult | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSyncEnabled, setCloudSyncEnabled] = useState(true);
  const [syncStatus, setSyncStatus] = useState<
    "local" | "loading" | "synced" | "error"
  >("local");
  const [sessionHistory, setSessionHistory] = useState<SessionSummary[]>([]);
  const [lastReport, setLastReport] = useState<SessionSummary | null>(null);
  const practice = useRef(new Practice());
  const personal = useRef<number | null>(null);
  const usual = useMemo(() => reference(sessionHistory, selectedTechniqueId ?? "", profile?.createdAt),
    [sessionHistory, selectedTechniqueId, profile]);
  useEffect(() => { personal.current = usual; }, [usual]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyMessage, setHistoryMessage] = useState("");

  useEffect(() => {
    sessionRunningRef.current = isSessionRunning;
  }, [isSessionRunning]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    dominantHandRef.current = dominantHand;
  }, [dominantHand]);

  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
    if (!voiceEnabled) voiceCoachRef.current.stop();
  }, [voiceEnabled]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    feedbackIntervalRef.current = feedbackInterval * 1000;
    voiceCoachRef.current.rate = speechRate;
    try {
      localStorage.setItem("sutura-guiada:interval", String(feedbackInterval));
      localStorage.setItem("sutura-guiada:speech-rate", String(speechRate));
    } catch { /* Preferências continuam disponíveis nesta sessão. */ }
  }, [feedbackInterval, speechRate]);

  useEffect(() => {
    techniqueModeRef.current = techniqueMode;
  }, [techniqueMode]);

  useEffect(() => {
    techniqueStepIndexRef.current = techniqueStepIndex;
  }, [techniqueStepIndex]);

  useEffect(() => {
    selectedTechniqueRef.current = selectedTechniqueId;
  }, [selectedTechniqueId]);

  useEffect(() => {
    predictionRef.current = prediction;
  }, [prediction]);

  useEffect(() => {
    statsRef.current = stats;
  }, [stats]);

  useEffect(() => {
    cloudSyncEnabledRef.current = cloudSyncEnabled;
  }, [cloudSyncEnabled]);

  useEffect(() => {
    return observeAuth((user) => {
      authUserRef.current = user;
      setCurrentUser(user);
      setAuthReady(true);

      if (!user || !cloudSyncEnabledRef.current) {
        setSyncStatus("local");
        setSessionHistory([]);
        return;
      }

      setSyncStatus("loading");
      void Promise.all([
        loadMovementProfile(user.uid),
        loadSessionHistory(user.uid),
      ])
        .then(async ([cloudProfile, history]) => {
          if (cloudProfile) {
            profileRef.current = cloudProfile;
            dominantHandRef.current = cloudProfile.dominantHand;
            setProfile(cloudProfile);
            setDominantHand(cloudProfile.dominantHand);
            localStorage.setItem(
              "sutura-guiada:calibration",
              JSON.stringify(cloudProfile),
            );
          } else if (profileRef.current) {
            await saveMovementProfile(user.uid, profileRef.current);
          }
          setSessionHistory(history);
          setSyncStatus("synced");
        })
        .catch((error) => {
          console.error("Falha ao sincronizar dados", error);
          setSyncStatus("error");
        });
    });
  }, []);

  const profileDate = useMemo(() => {
    if (!profile) return null;
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "short",
    }).format(new Date(profile.createdAt));
  }, [profile]);

  const activeTechnique = selectedTechniqueId
    ? TECHNIQUE_BY_ID[selectedTechniqueId]
    : null;

  const deliverFeedback = useCallback(
    (
      code: FeedbackCode,
      tone: FeedbackTone = "neutral",
      force = false,
    ): boolean => {
      const now = performance.now();
      if (!force && (voiceCoachRef.current.busy || now - lastFeedbackAtRef.current < feedbackIntervalRef.current)) {
        return false;
      }

      lastFeedbackAtRef.current = now;
      setFeedback({ code, text: FEEDBACK_MESSAGES[code], tone });
      if (sessionRunningRef.current) {
        setStats((current) => ({
          ...current,
          feedbackCount: current.feedbackCount + 1,
        }));
      }
      if (voiceEnabledRef.current) {
        void voiceCoachRef.current.speak(code, volumeRef.current);
      }
      return true;
    },
    [],
  );

  const deliverCustomFeedback = useCallback(
    (
      audioId: string,
      text: string,
      tone: FeedbackTone = "neutral",
      force = false,
    ): boolean => {
      const now = performance.now();
      if (!force && (voiceCoachRef.current.busy || now - lastFeedbackAtRef.current < feedbackIntervalRef.current)) {
        return false;
      }
      lastFeedbackAtRef.current = now;
      setFeedback({ code: audioId, text, tone });
      if (sessionRunningRef.current) {
        setStats((current) => ({
          ...current,
          feedbackCount: current.feedbackCount + 1,
        }));
      }
      if (voiceEnabledRef.current) {
        void voiceCoachRef.current.speakText(audioId, text, volumeRef.current);
      }
      return true;
    },
    [],
  );

  const liveAlert = useCallback((id: string, message: string, now: number) => {
    const last = lastAlertRef.current;
    if (completionSuggestionRef.current || voiceCoachRef.current.busy || now - lastFeedbackAtRef.current < 2400 ||
        now - last.time < (last.id === id ? Math.max(10000, feedbackIntervalRef.current) : 3000)) return false;
    lastAlertRef.current = { id, time: now };
    return deliverCustomFeedback(id, message, "attention", true);
  }, [deliverCustomFeedback]);

  const finishCalibration = useCallback(() => {
    isCalibratingRef.current = false;
    setIsCalibrating(false);
    setCalibrationProgress(100);

    const newProfile = buildCalibrationProfile(
      calibrationSamplesRef.current,
      dominantHandRef.current,
    );

    if (newProfile.sampleCount < 20) {
      deliverCustomFeedback("calibration_retry", "Poucas amostras. Afaste a câmera para incluir os punhos e repita a calibração.", "attention", true);
      return;
    }

    localStorage.setItem(
      "sutura-guiada:calibration",
      JSON.stringify(newProfile),
    );
    profileRef.current = newProfile;
    setProfile(newProfile);
    if (authUserRef.current && cloudSyncEnabledRef.current) {
      setSyncStatus("loading");
      void saveMovementProfile(authUserRef.current.uid, newProfile)
        .then(() => setSyncStatus("synced"))
        .catch((error) => {
          console.error("Falha ao salvar calibração", error);
          setSyncStatus("error");
        });
    }
    deliverFeedback("calibration_complete", "success", true);
  }, [deliverFeedback, deliverCustomFeedback]);

  const resetCompletionCandidate = useCallback((clearProgress = false) => {
    completionTrackerRef.current = resetCompletionTracker(
      completionTrackerRef.current,
    );
    completionSuggestionRef.current = null;
    setCompletionSuggestion(null);
    if (clearProgress) {
      lastCompletionActionRef.current = -Infinity;
      pointProgressRef.current = EMPTY_POINT_PROGRESS;
      setPointProgress(EMPTY_POINT_PROGRESS);
    }
  }, []);

  const observeCompletionSignals = useCallback(
    (
      point: Point3D | null,
      speed: number,
      timestamp: number,
      primarySignalVisible: boolean,
    ) => {
      const techniqueId = selectedTechniqueRef.current;
      const calibration = profileRef.current;
      if (!sessionRunningRef.current || !techniqueId || !calibration) return;

      const update = updateCompletionTracker(
        completionTrackerRef.current,
        {
          timestamp,
          techniqueId,
          stepIndex: techniqueStepIndexRef.current,
          point,
          speed,
          primarySignalVisible,
          needleConfigured: colorTargetsRef.current.needle !== null,
          needleVisible: needleTrackRef.current !== null,
          threadConfigured: colorTargetsRef.current.thread !== null,
          threadVisible: threadTrackRef.current !== null,
        },
        calibration,
      );
      completionTrackerRef.current = update.state;
      if (!update.suggestion) return;

      completionSuggestionRef.current = update.suggestion;
      setCompletionSuggestion(update.suggestion);
      const label = update.suggestion.kind === "point" ? "Terminou o ponto?" : "Terminou a passagem?";
      deliverCustomFeedback(
        `completion_suggestion_${update.suggestion.id}`,
        `${label} Confirme ou rejeite a sugestão.`,
        "attention",
        true,
      );
    },
    [deliverCustomFeedback],
  );

  const appendTechniqueTrajectory = useCallback(
    (
      point: Point3D,
      speed: number,
      timestamp: number,
      source: "needle" | "hand",
    ) => {
      if (!sessionRunningRef.current) return;
      if (trajectorySourceRef.current !== source) {
        techniqueTrajectoryRef.current = [];
        resetCompletionCandidate();
      }
      trajectorySourceRef.current = source;
      techniqueTrajectoryRef.current = [
        ...techniqueTrajectoryRef.current.slice(-179),
        { point, speed, timestamp },
      ];
      observeCompletionSignals(point, speed, timestamp, true);

      const selected = selectedTechniqueRef.current;
      if (selected) {
        if (!completionSuggestionRef.current && timestamp - lastTechniqueCueAtRef.current > 13_000) {
          const cue = getTechniqueMotionCue(
            selected,
            techniqueTrajectoryRef.current,
          );
          if (
            cue &&
            deliverCustomFeedback(cue.id, cue.text, "attention")
          ) {
            lastTechniqueCueAtRef.current = timestamp;
          }
        }
        return;
      }

      if (
        techniqueModeRef.current !== "automatic" ||
        identificationCompletedRef.current
      ) {
        return;
      }

      const detected = classifySutureTechnique(techniqueTrajectoryRef.current);
      if (!detected) return;
      const adjusted: TechniquePrediction = {
        ...detected,
        confidence:
          source === "needle"
            ? detected.confidence
            : Math.min(0.72, detected.confidence * 0.82),
      };
      if (
        adjusted.features.durationSeconds <
        TECHNIQUE_DETECTION_DURATION_MS / 1000
      ) {
        return;
      }

      identificationCompletedRef.current = true;
      setPrediction(adjusted);
      setIsIdentifyingTechnique(false);
      const technique = TECHNIQUE_BY_ID[adjusted.techniqueId];
      {
        sessionRunningRef.current = false;
        setIsSessionRunning(false);
        deliverCustomFeedback(
          "technique_confirmation_needed",
          `O padrão mais próximo é ${technique.name}, mas preciso da sua confirmação.`,
          "attention",
          true,
        );
      }
    },
    [deliverCustomFeedback, observeCompletionSignals, resetCompletionCandidate],
  );

  const processInstrumentTracking = useCallback(
    (video: HTMLVideoElement, timestamp: number) => {
      if (!colorTargetsRef.current.needle && !colorTargetsRef.current.thread && !trackingTargetRef.current) return;
      if (!trackingCanvasRef.current) trackingCanvasRef.current = document.createElement("canvas");
      const processingCanvas = trackingCanvasRef.current;
      const scale = Math.min(1, 440 / Math.max(video.videoWidth, video.videoHeight));
      const width = Math.max(1, Math.round(video.videoWidth * scale));
      const height = Math.max(1, Math.round(video.videoHeight * scale));
      if (processingCanvas.width !== width || processingCanvas.height !== height) {
        processingCanvas.width = width;
        processingCanvas.height = height;
      }
      const processingContext = processingCanvas.getContext("2d", {
        willReadFrequently: true,
      });
      if (!processingContext) return;
      processingContext.drawImage(
        video,
        0,
        0,
        processingCanvas.width,
        processingCanvas.height,
      );
      const image = processingContext.getImageData(
        0,
        0,
        processingCanvas.width,
        processingCanvas.height,
      );

      const needle = colorTargetsRef.current.needle;
      const thread = colorTargetsRef.current.thread;
      const needleResult = needle ? detectInstrument(image, needle, needleTrackRef.current) : null;
      const threadResult = thread ? detectInstrument(image, thread, threadTrackRef.current) : null;
      // Two calibrated targets must not share the same component.
      const overlapping = needleResult && threadResult && needleResult.points.some(p =>
        threadResult.points.some(q => p.x === q.x && p.y === q.y),
      );
      const visibleNeedle = overlapping ? null : needleResult;
      const visibleThread = overlapping ? null : threadResult;

      needleTrackRef.current = visibleNeedle;
      threadTrackRef.current = visibleThread;
      setNeedleTrack(visibleNeedle);
      setThreadTrack(visibleThread);

      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;

      if (visibleThread) {
        context.save();
        context.fillStyle = "#38d6ff";
        context.globalAlpha = 0.7;
        for (const point of visibleThread.points) {
          context.beginPath();
          context.arc(
            point.x * canvas.width,
            point.y * canvas.height,
            Math.max(1.6, canvas.width * 0.0024),
            0,
            Math.PI * 2,
          );
          context.fill();
        }
        context.restore();
      }

      if (visibleNeedle) {
        const point = { x: visibleNeedle.x, y: visibleNeedle.y, z: 0 };
        const previous = previousNeedleRef.current;
        const speed = previous
          ? calculateSpeed(previous.point, point, timestamp - previous.time)
          : 0;
        previousNeedleRef.current = { point, time: timestamp };
        appendTechniqueTrajectory(point, speed, timestamp, "needle");

        const trail = techniqueTrajectoryRef.current.slice(-36);
        if (trail.length > 1 && trajectorySourceRef.current === "needle") {
          context.save();
          context.strokeStyle = "#ffd166";
          context.lineWidth = 3;
          context.globalAlpha = 0.78;
          context.beginPath();
          trail.forEach((sample, index) => {
            const x = sample.point.x * canvas.width;
            const y = sample.point.y * canvas.height;
            if (index === 0) context.moveTo(x, y);
            else context.lineTo(x, y);
          });
          context.stroke();
          context.restore();
        }

        context.save();
        context.fillStyle = "#ffd166";
        for (const point of visibleNeedle.points) {
          context.beginPath();
          context.arc(point.x * canvas.width, point.y * canvas.height, Math.max(1.6, canvas.width * 0.0024), 0, Math.PI * 2);
          context.fill();
        }
        context.strokeStyle = "#ffd166";
        context.fillStyle = "rgb(255 209 102 / 24%)";
        context.lineWidth = 4;
        context.beginPath();
        context.arc(
          visibleNeedle.x * canvas.width,
          visibleNeedle.y * canvas.height,
          12,
          0,
          Math.PI * 2,
        );
        context.fill();
        context.stroke();
        context.restore();
      } else {
        previousNeedleRef.current = null;
      }
    },
    [appendTechniqueTrajectory],
  );

  const handleTrackingCalibrationClick = (
    event: React.MouseEvent<HTMLCanvasElement>,
  ) => {
    if (!trackingTarget || !trackingCanvasRef.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const { x: normalizedX, y: normalizedY } = videoPoint(
      event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height,
      event.currentTarget.width, event.currentTarget.height, cameraFacingRef.current === "user",
    );
    const processingContext = trackingCanvasRef.current.getContext("2d", {
      willReadFrequently: true,
    });
    if (!processingContext) return;
    const image = processingContext.getImageData(
      0,
      0,
      trackingCanvasRef.current.width,
      trackingCanvasRef.current.height,
    );
    const target = calibrateInstrument(image, normalizedX * image.width, normalizedY * image.height, trackingTarget);
    if (!target) {
      setFeedback({
        code: "tracking_low_contrast",
        text: "Não consegui isolar a peça nesse ponto. Aproxime a câmera, ilumine sem reflexo e toque no corpo da agulha ou no fio sobre fundo liso.",
        tone: "attention",
      });
      return;
    }

    colorTargetsRef.current[trackingTarget] = target;
    if (trackingTarget === "needle") {
      needleTrackRef.current = null;
      previousNeedleRef.current = null;
      setNeedleColor(target);
    } else {
      threadTrackRef.current = null;
      setThreadColor(target);
    }
    setTrackingTarget(null);
    deliverCustomFeedback(
      `tracking_${trackingTarget}_ready`,
      trackingTarget === "needle"
        ? "Agulha de treino calibrada. O amarelo mostra a parte visível, não a posição exata da ponta."
        : "Fio calibrado. Vou destacar os trechos visíveis em azul.",
      "success",
      true,
    );
  };

  const drawHands = useCallback((landmarks: Partial<Record<"Left" | "Right", NormalizedLandmark[]>>) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video || !video.videoWidth) return;

    if (
      canvas.width !== video.videoWidth ||
      canvas.height !== video.videoHeight
    ) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }

    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    const drawing = new DrawingUtils(context);

    for (const [side, hand] of Object.entries(landmarks)) {
      const ink=side==="Left"?"#c8adff":"#77e2c8";
      drawing.drawConnectors(hand, HandLandmarker.HAND_CONNECTIONS, {
        color: ink,
        lineWidth: 3,
      });
      drawing.drawLandmarks(hand, {
        color: "#ffffff",
        fillColor: side==="Left"?"#5b4380":"#0b6f67",
        lineWidth: 2,
        radius: 4,
      });
    }
  }, []);

  const processMotion = useCallback(
    (
      hand: NormalizedLandmark[],
      timestamp: number,
      handedness: string,
    ) => {
      const useGrip = isCalibratingRef.current || profileRef.current?.trackingMethod === "grip-v1";
      const raw = useGrip ? gripCenter(hand) : hand[0];
      if (!raw) return;
      const previous = previousWristRef.current;
      const tracked = trackMotion(previous, raw, timestamp);
      const point = useGrip ? tracked.point : raw;
      const speed = useGrip || tracked.restart || !previous ? tracked.speed
        : calculateSpeed(previous.point, point, timestamp - previous.time);
      previousWristRef.current = { point, time: timestamp };
      const overlay = canvasRef.current;
      const context = overlay?.getContext("2d");
      if (overlay && context) {
        context.save();
        context.beginPath();
        context.arc(point.x * overlay.width, point.y * overlay.height, 10, 0, Math.PI * 2);
        context.fillStyle = "#ffcf40";
        context.fill();
        context.strokeStyle = "#192d38";
        context.lineWidth = 3;
        context.stroke();
        context.restore();
      }
      setDetectedHand(handedness === "Left" ? "Esquerda" : "Direita");
      if (tracked.restart) {
        if (isCalibratingRef.current && timestamp >= calibrationEndRef.current) finishCalibration();
        recentSpeedsRef.current = [];
        conditionCountersRef.current = { fast: 0, unstable: 0, edge: 0 };
        if (!needleTrackRef.current) {
          techniqueTrajectoryRef.current = [];
          observeCompletionSignals(null, 0, timestamp, false);
        }
        lastDetectionAtRef.current = timestamp;
        if (sessionRunningRef.current) frameCountersRef.current.visible += 1;
        return;
      }
      recentSpeedsRef.current = [...recentSpeedsRef.current.slice(-23), speed];
      lastDetectionAtRef.current = timestamp;

      if (!needleTrackRef.current) {
        appendTechniqueTrajectory(point, speed, timestamp, "hand");
      }

      if (isCalibratingRef.current) {
        calibrationSamplesRef.current.push({ speed, timestamp, point });
        const remaining = Math.max(0, calibrationEndRef.current - timestamp);
        setCalibrationProgress(
          Math.round(100 - (remaining / CALIBRATION_DURATION_MS) * 100),
        );
        if (timestamp >= calibrationEndRef.current) finishCalibration();
        return;
      }

      if (!sessionRunningRef.current || !profileRef.current) return;

      frameCountersRef.current.visible += 1;
      const assessment = assessMotion(
        point,
        recentSpeedsRef.current,
        profileRef.current,
      );
      sessionAggregateRef.current.count += 1;
      sessionAggregateRef.current.steadinessTotal += assessment.steadiness;
      sessionAggregateRef.current.speedTotal += assessment.speed;
      const counters = conditionCountersRef.current;
      centeredFramesRef.current = point.x > 0.15 && point.x < 0.85 &&
        point.y > 0.15 && point.y < 0.85 ? centeredFramesRef.current + 1 : 0;
      counters.fast = assessment.tooFast ? counters.fast + 1 : 0;
      counters.unstable = assessment.unstable ? counters.unstable + 1 : 0;
      counters.edge = assessment.nearFrameEdge ? counters.edge + 1 : 0;

      const elapsedSeconds = Math.floor(
        (timestamp - sessionStartedAtRef.current) / 1000,
      );
      setStats((current) => ({
        ...current,
        elapsedSeconds,
        visibility: Math.round(
          (frameCountersRef.current.visible /
            Math.max(1, frameCountersRef.current.total)) *
            100,
        ),
        steadiness: assessment.steadiness,
        speed: assessment.speed,
      }));

      if (completionSuggestionRef.current) return;
      const technique = selectedTechniqueRef.current;
      const tired = technique && speed > 0.015 && !assessment.nearFrameEdge &&
        practice.current.sample(timestamp, assessment.steadiness);
      const step = technique && TECHNIQUE_BY_ID[technique].steps[techniqueStepIndexRef.current];
      if (counters.edge >= 4) {
        liveAlert("live_edge", edgeCue(point.x, point.y, cameraFacingRef.current === "user"), timestamp);
      } else if (counters.fast >= 4) {
        liveAlert("live_fast", "Acima do seu ritmo calibrado. Reduza um pouco a velocidade.", timestamp);
      } else if (tired) {
        practice.current.reminded = liveAlert("live_break",
          "O ritmo variou mais do que no início. Se estiver cansado, faça uma pausa.", timestamp);
      } else if (personal.current !== null && assessment.steadiness < personal.current - 15 &&
          speed > 0.015 && counters.unstable >= 3) {
        liveAlert("live_history", "Mais variação que nos seus treinos desta técnica. Retome no seu ritmo.", timestamp);
      } else if (counters.unstable >= 6 && speed > 0.015) {
        liveAlert("live_variation", "O ritmo está variando. Faça uma pausa e retome devagar.", timestamp);
      } else if (centeredFramesRef.current >= 5 &&
        ["live_edge", "live_missing"].includes(lastAlertRef.current.id) &&
        timestamp - lastAlertRef.current.time < 12000 &&
        timestamp - lastFeedbackAtRef.current >= 3000) {
        lastAlertRef.current = { id: "centered", time: timestamp };
        deliverCustomFeedback("live_centered", "Mão de volta ao centro.", "success", true);
      } else if (
        recentSpeedsRef.current.slice(-8).filter(value => value > 0.015).length >= 6 &&
        !assessment.nearFrameEdge && !assessment.tooFast &&
        assessment.steadiness >= Math.max(72, personal.current ?? 0) &&
        timestamp - lastPositiveAtRef.current > 20_000
      ) {
        if (deliverCustomFeedback("live_steady", step
          ? `Ritmo estável. Etapa ${techniqueStepIndexRef.current + 1}. ${step.title}.`
          : "Ritmo estável durante o movimento.", "success")) {
          lastPositiveAtRef.current = timestamp;
        }
      }
    },
    [appendTechniqueTrajectory, deliverCustomFeedback, finishCalibration, observeCompletionSignals, liveAlert],
  );

  const runDetectionLoop = useCallback(() => {
    let lastInferenceAt = 0;
    let lastVideoTime = -1;
    let cameraSource: MediaProvider | null = null;
    let clearedStaleFrame = true;
    let lastSide = dominantHandRef.current;
    let associateHands = createHandContinuity<NormalizedLandmark>();

    const clearTracking = () => {
      associateHands = createHandContinuity<NormalizedLandmark>();
      drawHands({});
      setTrackedSides("");
      setDetectedHand("—");
      previousWristRef.current = null;
      centeredFramesRef.current = 0;
      techniqueTrajectoryRef.current = [];
      recentSpeedsRef.current = [];
      practice.current.previous = [null, null];
    };

    const detect = async () => {
      const video = videoRef.current;
      const detector = detectorRef.current;
      const now = performance.now();
      const source = video?.srcObject ?? null;
      if (source !== cameraSource) {
        cameraSource = source;
        lastVideoTime = -1;
        lastInferenceAt = 0;
        clearedStaleFrame = true;
        clearTracking();
      }

      if (!clearedStaleFrame && now - lastInferenceAt >= 450 &&
          (!video || video.readyState < 2 || video.currentTime === lastVideoTime)) {
        clearedStaleFrame = true;
        clearTracking();
      }

      if (video && detector && video.readyState >= 2 && video.currentTime !== lastVideoTime && now - lastInferenceAt >= 90) {
        lastInferenceAt = now;
        lastVideoTime = video.currentTime;
        try {
          // Expire visual and practice continuity even while a worker is busy.
          let late = false;
          const watchdog = window.setTimeout(() => {
            if (detectorRef.current !== detector) return;
            late = true;
            clearedStaleFrame = true;
            clearTracking();
          }, 450);
          const result = await Promise.resolve().then(() => detector.detectForVideo(video, now))
            .finally(() => window.clearTimeout(watchdog));
          if (detectorRef.current !== detector) return;
          if (late || video.srcObject!==source || performance.now() - now >= 450) {
            clearedStaleFrame = true;
            clearTracking();
            if(detectorRef.current)animationFrameRef.current=requestAnimationFrame(detect);
            return;
          }
          clearedStaleFrame = false;
          if (lastSide !== dominantHandRef.current) {
            lastSide = dominantHandRef.current;
            associateHands = createHandContinuity<NormalizedLandmark>();
            previousWristRef.current = null;
          }
          const hands = associateHands(result.landmarks, result.worldLandmarks, result.handedness, now);
          drawHands(hands);
          setTrackedSides(hands.Left&&hands.Right?"Duas mãos acompanhadas":hands.Left?"Esquerda acompanhada":hands.Right?"Direita acompanhada":"");
          processInstrumentTracking(video, now);

          if (sessionRunningRef.current) {
            frameCountersRef.current.total += 1;
            practice.current.hands([gripCenter(hands.Left ?? []), gripCenter(hands.Right ?? [])], now);
            setStats((current) => ({
              ...current,
              elapsedSeconds: Math.floor((now - sessionStartedAtRef.current) / 1000),
              visibility: Math.round(frameCountersRef.current.visible / Math.max(1, frameCountersRef.current.total) * 100),
            }));
          }

          const selected = hands[dominantHandRef.current];
          if (selected) {
            processMotion(selected, now, dominantHandRef.current);
          } else {
            setDetectedHand("—");
            centeredFramesRef.current = 0;
            previousWristRef.current = null;
            if (!needleTrackRef.current) {
              observeCompletionSignals(null, 0, now, false);
            }
            if (isCalibratingRef.current) {
              const remaining = Math.max(0, calibrationEndRef.current - now);
              setCalibrationProgress(
                Math.round(100 - (remaining / CALIBRATION_DURATION_MS) * 100),
              );
              if (now >= calibrationEndRef.current) finishCalibration();
            }
            if (sessionRunningRef.current) {
              const missingFor = now - lastDetectionAtRef.current;
              if (missingFor > 1500) {
                const left = dominantHandRef.current === "Left";
                liveAlert("live_missing", signalCue(left, !!(left ? hands.Right : hands.Left),
                  result.landmarks.length > 0, !!needleTrackRef.current), now);
              }
            }
          }
        } catch (error) {
          if (detectorRef.current !== detector) return;
          clearedStaleFrame = true;
          clearTracking();
          console.error("Falha ao analisar o frame", error);
        }
      }

      if (detectorRef.current) animationFrameRef.current = requestAnimationFrame(detect);
    };

    animationFrameRef.current = requestAnimationFrame(detect);
  }, [
    deliverFeedback,
    drawHands,
    liveAlert,
    finishCalibration,
    observeCompletionSignals,
    processInstrumentTracking,
    processMotion,
  ]);

  const persistCurrentSession = useCallback(() => {
    const user = authUserRef.current;
    const techniqueId = selectedTechniqueRef.current;
    const aggregate = sessionAggregateRef.current;
    const confirmedProgress = pointProgressRef.current;
    const hasConfirmedProgress =
      confirmedProgress.pointTimesSeconds.length > 0 ||
      confirmedProgress.passageTimesSeconds.length > 0;
    if (
      !techniqueId ||
      (aggregate.count < 10 && !hasConfirmedProgress)
    ) {
      return;
    }

    const currentStats = statsRef.current;
    const hasReliableMotionSummary = aggregate.count >= 10;
    const summary: SessionSummary = {
      measurementVersion: profileRef.current?.trackingMethod ? 4 : 3,
      completionTrackingVersion: 1,
      ...(practice.current.overlap !== null ? { overlap: practice.current.overlap } : {}),
      ...(profileRef.current ? { calibrationId: profileRef.current.createdAt } : {}),
      techniqueId,
      durationSeconds: Math.max(
        currentStats.elapsedSeconds,
        Math.ceil(confirmedProgress.pointTimesSeconds.at(-1) ?? 0),
        Math.ceil(confirmedProgress.passageTimesSeconds.at(-1) ?? 0),
      ),
      averageSteadiness: hasReliableMotionSummary
        ? Math.round(aggregate.steadinessTotal / aggregate.count)
        : null,
      handVisibility: hasReliableMotionSummary ? currentStats.visibility : null,
      averageSpeed:
        hasReliableMotionSummary
          ? Math.round((aggregate.speedTotal / aggregate.count) * 1000) / 1000
          : null,
      feedbackCount: currentStats.feedbackCount,
      trajectorySource: trajectorySourceRef.current,
      detectionConfidence: predictionRef.current?.confidence ?? null,
      completedPointCount: confirmedProgress.pointTimesSeconds.length,
      confirmedPointTimesSeconds: [...confirmedProgress.pointTimesSeconds],
      completedPassageCount: confirmedProgress.passageTimesSeconds.length,
      confirmedPassageTimesSeconds: [...confirmedProgress.passageTimesSeconds],
      createdAt: new Date().toISOString(),
    };

    setLastReport(summary);
    if (sessionSavedRef.current || !user || !cloudSyncEnabledRef.current) return;
    sessionSavedRef.current = true;
    const savedUserId = user.uid;
    setSyncStatus("loading");
    void saveSessionSummary(user.uid, summary)
      .then(() => {
        if (authUserRef.current?.uid !== savedUserId) return;
        setSessionHistory((history) => [
          { ...summary, id: `local-${Date.now()}` },
          ...history,
        ]);
        setSyncStatus("synced");
      })
      .catch((error) => {
        if (authUserRef.current?.uid !== savedUserId) return;
        sessionSavedRef.current = false;
        console.error("Falha ao salvar sessão", error);
        setSyncStatus("error");
      });
  }, []);

  const requestCameraStream = useCallback(
    async (facingMode: CameraFacingMode, exact = false) =>
      navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: exact ? { exact: facingMode } : { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      }),
    [],
  );

  const attachCameraStream = useCallback(
    async (stream: MediaStream, requestedFacing: CameraFacingMode) => {
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error("A área de vídeo não está disponível.");
      }

      streamRef.current = stream;
      video.srcObject = stream;
      await video.play();

      const reportedFacing = stream.getVideoTracks()[0]?.getSettings().facingMode;
      const activeFacing: CameraFacingMode =
        reportedFacing === "user" || reportedFacing === "environment"
          ? reportedFacing
          : requestedFacing;
      cameraFacingRef.current = activeFacing;
      setCameraFacing(activeFacing);
      previousWristRef.current = null;
      previousNeedleRef.current = null;
      return activeFacing;
    },
    [],
  );

  const startCamera = useCallback(async () => {
    setCameraState("loading");
    setCameraError("");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Este navegador não oferece acesso seguro à câmera.");
      }

      const stream = await requestCameraStream("environment");
      await attachCameraStream(stream, "environment");

      let backgroundDetector: HandWorker | null = null;
      try {
        backgroundDetector = new HandWorker();
        await backgroundDetector.initialize(new URL(WASM_PATH, location.origin).href, new URL(MODEL_PATH, location.origin).href);
        detectorRef.current = backgroundDetector;
      } catch {
        backgroundDetector?.close();
      }
      if (!detectorRef.current) {
      const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
      const commonOptions = {
        runningMode: "VIDEO" as const,
        numHands: 2,
        ...handSettings,
      };

      try {
        detectorRef.current = await HandLandmarker.createFromOptions(vision, {
          ...commonOptions,
          baseOptions: { modelAssetPath: MODEL_PATH, delegate: "GPU" },
        });
      } catch {
        detectorRef.current = await HandLandmarker.createFromOptions(vision, {
          ...commonOptions,
          baseOptions: { modelAssetPath: MODEL_PATH, delegate: "CPU" },
        });
      }

      }
      lastDetectionAtRef.current = performance.now();
      setCameraState("ready");
      setFeedback({
        code: "welcome",
        text: profileRef.current
          ? "Câmera pronta. Você pode iniciar o treino."
          : "Câmera pronta. Faça a calibração antes do primeiro treino.",
        tone: "success",
      });
      runDetectionLoop();
    } catch (error) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      const message =
        error instanceof Error ? error.message : "Não foi possível abrir a câmera.";
      setCameraError(message);
      setCameraState("error");
    }
  }, [attachCameraStream, requestCameraStream, runDetectionLoop]);

  const switchCamera = useCallback(async () => {
    if (
      cameraState !== "ready" ||
      isSwitchingCamera ||
      isSessionRunning ||
      isCalibrating ||
      trackingTarget
    ) {
      return;
    }

    const previousFacing = cameraFacingRef.current;
    const nextFacing: CameraFacingMode =
      previousFacing === "environment" ? "user" : "environment";
    setIsSwitchingCamera(true);
    setTrackedSides("");
    resetCompletionCandidate(true);
    setCameraError("");
    setDetectedHand("—");
    const overlayContext = canvasRef.current?.getContext("2d");
    if (overlayContext && canvasRef.current) {
      overlayContext.clearRect(
        0,
        0,
        canvasRef.current.width,
        canvasRef.current.height,
      );
    }

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;

    try {
      let stream: MediaStream;
      try {
        stream = await requestCameraStream(nextFacing, true);
      } catch {
        stream = await requestCameraStream(nextFacing);
      }
      const activeFacing = await attachCameraStream(stream, nextFacing);

      if (activeFacing === previousFacing) {
        setFeedback({
          code: "camera_switch_unavailable",
          text: "A outra câmera não está disponível neste aparelho. Mantive a câmera atual.",
          tone: "attention",
        });
        return;
      }

      colorTargetsRef.current = { needle: null, thread: null };
      needleTrackRef.current = null;
      threadTrackRef.current = null;
      setNeedleColor(null);
      setThreadColor(null);
      setNeedleTrack(null);
      setThreadTrack(null);
      setFeedback({
        code: "camera_switched",
        text: `Câmera ${activeFacing === "environment" ? "traseira" : "frontal"} ativada. Recalibre a agulha e o fio para esta câmera.`,
        tone: "success",
      });
    } catch (switchError) {
      console.warn("Não foi possível trocar de câmera", switchError);
      const failedStream = streamRef.current as MediaStream | null;
      failedStream?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      try {
        const restoredStream = await requestCameraStream(previousFacing);
        await attachCameraStream(restoredStream, previousFacing);
        setFeedback({
          code: "camera_switch_unavailable",
          text: "A outra câmera não está disponível. Mantive a câmera anterior ativa.",
          tone: "attention",
        });
      } catch (restoreError) {
        console.error("Não foi possível restaurar a câmera", restoreError);
        setCameraError("Não foi possível reabrir a câmera. Ative-a novamente.");
        setCameraState("error");
      }
    } finally {
      setIsSwitchingCamera(false);
    }
  }, [
    attachCameraStream,
    cameraState,
    isCalibrating,
    isSessionRunning,
    isSwitchingCamera,
    requestCameraStream,
    resetCompletionCandidate,
    trackingTarget,
  ]);

  const stopCamera = useCallback(() => {
    stopRecording();
    if (sessionRunningRef.current) persistCurrentSession();
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    detectorRef.current?.close();
    detectorRef.current = null;
    voiceCoachRef.current.stop();
    colorTargetsRef.current = { needle: null, thread: null };
    needleTrackRef.current = null;
    threadTrackRef.current = null;
    setNeedleColor(null);
    setThreadColor(null);
    setNeedleTrack(null);
    setThreadTrack(null);
    setTrackingTarget(null);
    setIsSwitchingCamera(false);
    isCalibratingRef.current = false;
    setIsCalibrating(false);
    setCalibrationProgress(0);
    setCameraState("idle");
    setTrackedSides("");
    setIsSessionRunning(false);
    sessionRunningRef.current = false;
    resetCompletionCandidate();
  }, [persistCurrentSession, resetCompletionCandidate, stopRecording]);

  useEffect(() => stopCamera, [stopCamera]);

  const startCalibration = () => {
    if (cameraState !== "ready" || isSwitchingCamera) return;
    if (sessionRunningRef.current) persistCurrentSession();
    resetCompletionCandidate(true);
    setIsSessionRunning(false);
    sessionRunningRef.current = false;
    setIsCalibrating(true);
    isCalibratingRef.current = true;
    setCalibrationProgress(0);
    calibrationSamplesRef.current = [];
    recentSpeedsRef.current = [];
    previousWristRef.current = null;
    calibrationEndRef.current = performance.now() + CALIBRATION_DURATION_MS;
    deliverCustomFeedback("calibration_start", "Mantenha o punho no quadro. Mova o instrumento no seu ritmo por dez segundos.", "neutral", true);
  };

  const startSession = () => {
    if (cameraState !== "ready" || isSwitchingCamera) return;
    if (!profileRef.current) {
      startCalibration();
      return;
    }
    setStats(EMPTY_STATS);
    practice.current = new Practice();
    statsRef.current = EMPTY_STATS;
    resetCompletionCandidate(true);
    frameCountersRef.current = { total: 0, visible: 0 };
    conditionCountersRef.current = { fast: 0, unstable: 0, edge: 0 };
    recentSpeedsRef.current = [];
    previousWristRef.current = null;
    previousNeedleRef.current = null;
    techniqueTrajectoryRef.current = [];
    trajectorySourceRef.current = "hand";
    lastTechniqueCueAtRef.current = 0;
    sessionAggregateRef.current = {
      count: 0,
      steadinessTotal: 0,
      speedTotal: 0,
    };
    sessionSavedRef.current = false;
    setPrediction(null);
    identificationCompletedRef.current = false;
    const now = performance.now();
    sessionStartedAtRef.current = now;
    lastDetectionAtRef.current = now;
    lastPositiveAtRef.current = now;
    lastAlertRef.current = { id: "", time: -Infinity };
    sessionRunningRef.current = true;
    setIsSessionRunning(true);
    if (techniqueModeRef.current === "automatic") {
      selectedTechniqueRef.current = null;
      setSelectedTechniqueId(null);
      setIsIdentifyingTechnique(true);
      deliverCustomFeedback(
        "identify_technique",
        "Modo automático iniciado. Alinhe a incisão na horizontal e execute a técnica por dez segundos.",
        "neutral",
        true,
      );
    } else {
      const technique = selectedTechniqueRef.current
        ? TECHNIQUE_BY_ID[selectedTechniqueRef.current]
        : TECHNIQUE_BY_ID["simple-interrupted"];
      selectedTechniqueRef.current = technique.id;
      setSelectedTechniqueId(technique.id);
      const step = technique.steps[techniqueStepIndex];
      deliverCustomFeedback(step.id, step.instruction, "neutral", true);
    }
  };

  const pauseSession = () => {
    persistCurrentSession();
    resetCompletionCandidate();
    sessionRunningRef.current = false;
    setIsSessionRunning(false);
    deliverFeedback("session_paused", "neutral", true);
  };

  const changeTechniqueMode = (mode: TechniqueMode) => {
    if (isSessionRunning || isCalibrating) return;
    techniqueModeRef.current = mode;
    setTechniqueMode(mode);
    setPrediction(null);
    resetCompletionCandidate(true);
    setIsIdentifyingTechnique(false);
    if (mode === "manual") {
      const fallback = selectedTechniqueRef.current ?? "simple-interrupted";
      selectedTechniqueRef.current = fallback;
      setSelectedTechniqueId(fallback);
    } else {
      selectedTechniqueRef.current = null;
      setSelectedTechniqueId(null);
    }
    setTechniqueStepIndex(0);
  };

  const selectTechnique = (techniqueId: SutureTechniqueId) => {
    if (isSessionRunning || isCalibrating) return;
    selectedTechniqueRef.current = techniqueId;
    setSelectedTechniqueId(techniqueId);
    setTechniqueStepIndex(0);
    setPrediction(null);
    resetCompletionCandidate(true);
    const technique = TECHNIQUE_BY_ID[techniqueId];
    setFeedback({
      code: `selected_${techniqueId}`,
      text: `${technique.name} selecionada. Revise as etapas antes de iniciar.`,
      tone: "success",
    });
  };

  const confirmPrediction = () => {
    if (!prediction || cameraState !== "ready" || isSwitchingCamera) return;
    const technique = TECHNIQUE_BY_ID[prediction.techniqueId];
    selectedTechniqueRef.current = technique.id;
    setSelectedTechniqueId(technique.id);
    setTechniqueStepIndex(0);
    resetCompletionCandidate();
    sessionRunningRef.current = true;
    setIsSessionRunning(true);
    deliverCustomFeedback(
      `confirmed_${technique.id}`,
      `${technique.name} confirmada. ${technique.steps[0].instruction}`,
      "success",
      true,
    );
  };

  const recordConfirmedCompletion = (
    kind: CompletionSuggestionKind,
    timestamp: number,
  ) => {
    const elapsedSeconds = Math.max(
      0,
      Math.round(((timestamp - sessionStartedAtRef.current) / 1000) * 10) / 10,
    );
    const current = pointProgressRef.current;
    const next: PointProgress =
      kind === "point"
        ? {
            ...current,
            pointTimesSeconds: [...current.pointTimesSeconds, elapsedSeconds],
          }
        : {
            ...current,
            passageTimesSeconds: [...current.passageTimesSeconds, elapsedSeconds],
          };
    pointProgressRef.current = next;
    setPointProgress(next);
  };

  const confirmCompletionSuggestion = () => {
    const suggestion = completionSuggestionRef.current;
    if (!suggestion || !sessionRunningRef.current) return;
    const now = performance.now();
    completionSuggestionRef.current = null;
    setCompletionSuggestion(null);
    completionTrackerRef.current = resolveCompletionSuggestion(
      completionTrackerRef.current,
      now,
    );
    recordConfirmedCompletion(suggestion.kind, now);
    lastCompletionActionRef.current = now;
    deliverCustomFeedback(
      `completion_confirmed_${suggestion.id}`,
      suggestion.kind === "point"
        ? "Ponto registrado após sua confirmação."
        : "Passagem registrada após sua confirmação; ela não foi contada como finalização da sutura.",
      "success",
      true,
    );
  };

  const rejectCompletionSuggestion = () => {
    const suggestion = completionSuggestionRef.current;
    if (!suggestion) return;
    const now = performance.now();
    completionSuggestionRef.current = null;
    setCompletionSuggestion(null);
    completionTrackerRef.current = resolveCompletionSuggestion(
      completionTrackerRef.current,
      now,
    );
    deliverCustomFeedback(
      `completion_rejected_${suggestion.id}`,
      "Sugestão rejeitada. Nenhuma conclusão foi registrada.",
      "neutral",
      true,
    );
  };

  const markPointManually = () => {
    if (!sessionRunningRef.current || !selectedTechniqueRef.current) return;
    const now = performance.now();
    if (!canRecordCompletion(now, lastCompletionActionRef.current)) return;
    lastCompletionActionRef.current = now;
    completionSuggestionRef.current = null;
    setCompletionSuggestion(null);
    completionTrackerRef.current = resolveCompletionSuggestion(
      completionTrackerRef.current,
      now,
    );
    recordConfirmedCompletion("point", now);
    deliverCustomFeedback(
      `manual_point_${Math.round(now)}`,
      "Ponto marcado manualmente.",
      "success",
      true,
    );
  };

  const undoLastPoint = () => {
    const current = pointProgressRef.current;
    if (!sessionRunningRef.current ||
        (current.pointTimesSeconds.length === 0 && current.passageTimesSeconds.length === 0)) {
      return;
    }
    const now = performance.now();
    if (!canRecordCompletion(now, lastCompletionActionRef.current)) return;
    lastCompletionActionRef.current = now;
    const lastPoint = current.pointTimesSeconds.at(-1) ?? -1;
    const lastPassage = current.passageTimesSeconds.at(-1) ?? -1;
    const next = lastPoint >= lastPassage
      ? { ...current, pointTimesSeconds: current.pointTimesSeconds.slice(0, -1) }
      : { ...current, passageTimesSeconds: current.passageTimesSeconds.slice(0, -1) };
    pointProgressRef.current = next;
    setPointProgress(next);
    deliverCustomFeedback(
      `undo_point_${Math.round(performance.now())}`,
      "Última confirmação removida da contagem desta sessão.",
      "neutral",
      true,
    );
  };

  const changeInstructionStep = (nextIndex: number) => {
    if (!activeTechnique) return;
    const bounded = Math.min(
      activeTechnique.steps.length - 1,
      Math.max(0, nextIndex),
    );
    resetCompletionCandidate();
    setTechniqueStepIndex(bounded);
    const step = activeTechnique.steps[bounded];
    deliverCustomFeedback(step.id, step.instruction, "neutral", true);
  };

  const clearInstrumentTracking = () => {
    resetCompletionCandidate();
    colorTargetsRef.current = { needle: null, thread: null };
    needleTrackRef.current = null;
    threadTrackRef.current = null;
    setNeedleColor(null);
    setThreadColor(null);
    setNeedleTrack(null);
    setThreadTrack(null);
    setTrackingTarget(null);
  };

  const handleGoogleSignIn = async () => {
    setSyncStatus("loading");
    try {
      await signInWithGoogle();
    } catch (error) {
      console.error("Falha no login Google", error);
      setSyncStatus("error");
      setFeedback({
        code: "google_login_error",
        text: "Não foi possível entrar com o Google. Verifique se o provedor está habilitado no Firebase.",
        tone: "attention",
      });
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      await signOutGoogle();
      profileRef.current = null;
      setProfile(null);
      setDominantHand("Right");
      dominantHandRef.current = "Right";
      localStorage.removeItem("sutura-guiada:calibration");
      setSessionHistory([]);
      setSyncStatus("local");
    } catch (error) {
      console.error("Falha ao sair da conta", error);
      setSyncStatus("error");
    }
  };

  const handleCloudSyncChange = async (enabled: boolean) => {
    setCloudSyncEnabled(enabled);
    cloudSyncEnabledRef.current = enabled;

    if (!enabled || !currentUser) {
      setSyncStatus("local");
      return;
    }

    setSyncStatus("loading");
    try {
      const [cloudProfile, history] = await Promise.all([
        loadMovementProfile(currentUser.uid),
        loadSessionHistory(currentUser.uid),
      ]);
      if (cloudProfile) {
        profileRef.current = cloudProfile;
        dominantHandRef.current = cloudProfile.dominantHand;
        setProfile(cloudProfile);
        setDominantHand(cloudProfile.dominantHand);
        localStorage.setItem(
          "sutura-guiada:calibration",
          JSON.stringify(cloudProfile),
        );
      } else if (profileRef.current) {
        await saveMovementProfile(currentUser.uid, profileRef.current);
      }
      setSessionHistory(history);
      setSyncStatus("synced");
    } catch (error) {
      console.error("Falha ao reativar a sincronização", error);
      setSyncStatus("error");
    }
  };

  const changeDominantHand = (hand: "Left" | "Right") => {
    if (hand === dominantHand) return;
    dominantHandRef.current = hand;
    setDominantHand(hand);
    profileRef.current = null;
    setProfile(null);
    localStorage.removeItem("sutura-guiada:calibration");
    setFeedback({
      code: "welcome",
      text: "Mão principal alterada. Faça uma nova calibração antes do treino.",
      tone: "neutral",
    });
  };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setFocusMode(false); return; }
      const target = event.target as HTMLElement | null;
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || target?.closest("input, select, textarea, button, [contenteditable]")) return;
      if (event.code === "Space") {
        event.preventDefault();
        if (sessionRunningRef.current) pauseSession();
        else if (!isCalibrating && !isSwitchingCamera) startSession();
      }
      if (event.key.toLowerCase() === "r") void voiceCoachRef.current.speakText(feedback.code, feedback.text, volume);
    };
    const handleVisibility = () => {
      if (document.hidden) {
        if (sessionRunningRef.current) pauseSession();
        if (isCalibratingRef.current) {
          isCalibratingRef.current = false; setIsCalibrating(false); setCalibrationProgress(0);
        }
        voiceCoachRef.current.stop();
      }
    };
    window.addEventListener("keydown", handleKey);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  });

  return (
    <div className={`app-shell ${focusMode ? "focus-mode" : ""}`}>
      <header className="topbar">
        <div className="brand" aria-label="Sutura Guiada">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
          </span>
          <span>
            <strong>Sutura</strong> Guiada
          </span>
        </div>
        <div className="header-actions">
          <div className={`sync-pill sync-${syncStatus}`}>
            <Icon name="shield" />
            {currentUser
              ? syncStatus === "synced"
                ? "Dados sincronizados"
                : syncStatus === "loading"
                  ? "Sincronizando…"
                  : syncStatus === "error"
                    ? "Falha na sincronização"
                    : "Somente local"
              : "Vídeo somente local"}
          </div>
          {currentUser ? (
            <div className="account-menu">
              <span aria-hidden="true">
                {(currentUser.displayName ?? currentUser.email ?? "U")
                  .charAt(0)
                  .toUpperCase()}
              </span>
              <div>
                <strong>{currentUser.displayName ?? "Conta Google"}</strong>
                <small>Firebase</small>
              </div>
              <button onClick={handleGoogleSignOut}>Sair</button>
            </div>
          ) : (
            <button
              className="google-button"
              onClick={handleGoogleSignIn}
              disabled={!authReady || syncStatus === "loading"}
            >
              <b aria-hidden="true">G</b>
              Entrar com Google
            </button>
          )}
        </div>
      </header>

      <main>
        <section className="hero">
          <div>
            <p className="eyebrow">TREINO ASSISTIVO</p>
            <h1>Seu movimento. Seu ritmo. Sua evolução.</h1>
            <p>
              Feedback acessível e específico para cinco técnicas essenciais,
              calibrado a partir do seu próprio padrão motor.
            </p>
          </div>
          <div className="exercise-chip">
            <span>Técnica atual</span>
            <strong>
              {activeTechnique?.shortName ??
                (isIdentifyingTechnique ? "Identificando…" : "Modo automático")}
            </strong>
          </div>
        </section>

        <section className="technique-selector-card" aria-labelledby="technique-selector-title">
          <div className="technique-selector-heading">
            <div>
              <p className="section-kicker">TIPO DE SUTURA</p>
              <h2 id="technique-selector-title">Escolha ou deixe o app sugerir</h2>
            </div>
            <span className="beta-badge">Detecção automática · beta</span>
          </div>
          <div className="technique-selector-body">
            <div>
              <div className="segmented-control mode-control">
                <button
                  className={techniqueMode === "manual" ? "active" : ""}
                  onClick={() => changeTechniqueMode("manual")}
                  disabled={isSessionRunning || isCalibrating}
                >
                  Seleção manual
                </button>
                <button
                  className={techniqueMode === "automatic" ? "active" : ""}
                  onClick={() => changeTechniqueMode("automatic")}
                  disabled={isSessionRunning || isCalibrating}
                >
                  Detectar automaticamente
                </button>
              </div>

              {techniqueMode === "manual" ? (
                <label className="technique-select-label">
                  <span>Técnica para o treino</span>
                  <select
                    value={selectedTechniqueId ?? "simple-interrupted"}
                    onChange={(event) =>
                      selectTechnique(event.target.value as SutureTechniqueId)
                    }
                    disabled={isSessionRunning || isCalibrating}
                  >
                    {SUTURE_TECHNIQUES.map((technique) => (
                      <option key={technique.id} value={technique.id}>
                        {technique.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="automatic-note">
                  <strong>Como funciona</strong>
                  <span>
                    Alinhe a incisão simulada na horizontal. O app compara dez
                    segundos de trajetória, ritmo e pausas. Confirme sempre a
                    sugestão antes de continuar.
                  </span>
                </div>
              )}
            </div>

            <div className="technique-summary">
              {activeTechnique ? (
                <>
                  <strong>{activeTechnique.name}</strong>
                  <span>{activeTechnique.summary}</span>
                  <small>Meta: {activeTechnique.trainingGoal}</small>
                </>
              ) : prediction ? (
                <>
                  <strong>
                    Sugestão: {TECHNIQUE_BY_ID[prediction.techniqueId].name}
                  </strong>
                  <span>
                    Sugestão por movimento, ainda não validada
                    · fonte: {trajectorySourceRef.current === "needle" ? "ponta" : "mão"}
                  </span>
                  <button className="button secondary" onClick={confirmPrediction}>
                    Confirmar e continuar
                  </button>
                </>
              ) : (
                <>
                  <strong>
                    {isIdentifyingTechnique
                      ? "Analisando o padrão…"
                      : "Pronto para identificar"}
                  </strong>
                  <span>
                    A trajetória da ponta tem prioridade; sem ela, o app usa a
                    mão e limita a confiança da sugestão.
                  </span>
                </>
              )}
            </div>
          </div>
        </section>

        <div className="workspace-grid">
          <section className="camera-card" aria-labelledby="camera-title">
            <div className="card-heading">
              <button className="button secondary" onClick={() => setFocusMode(!focusMode)}>{focusMode ? "Sair do modo foco" : "Ampliar treino"}</button>
              <div>
                <p className="section-kicker">CÂMERA</p>
                <h2 id="camera-title">Campo de treino</h2>
              </div>
              <span className={`status-dot status-${cameraState}`}>
                <i />
                {cameraState === "ready"
                  ? trackedSides || "Confirmando mãos"
                  : cameraState === "loading"
                    ? "Preparando"
                    : cameraState === "error"
                      ? "Atenção"
                      : "Desativada"}
              </span>
            </div>

            <PracticeRecording
              recording={recording}
              cameraReady={cameraState === "ready"}
              cameraBusy={cameraState === "loading" || isSwitchingCamera}
              onStart={async () => {
                if (cameraState !== "ready") await startCamera();
                if (streamRef.current) recording.start(streamRef.current);
              }}
            />
            {cameraState === "ready" && (
              <div className="training-strip">
                <button className={isSessionRunning ? "button pause" : "button primary"}
                  disabled={isSwitchingCamera || isCalibrating}
                  onClick={isSessionRunning ? pauseSession : prediction && !selectedTechniqueId ? confirmPrediction : startSession}>
                  {isCalibrating ? "Calibrando…" : isSessionRunning ? "Pausar treino" :
                    prediction && !selectedTechniqueId ? "Confirmar técnica" : profile ? "Iniciar treino" : "Calibrar mão"}
                </button>
                <div>
                  <strong>{isCalibrating ? "Calibração · " + calibrationProgress + "%" :
                    isSessionRunning ? "Treino ativo · " + formatTime(stats.elapsedSeconds)
                    : prediction && !selectedTechniqueId ? TECHNIQUE_BY_ID[prediction.techniqueId].name
                    : "Gravar vídeo e iniciar treino são ações separadas."}</strong>
                  <div aria-live="polite">{feedback.text}</div>
                </div>
              </div>
            )}

            <div
              className={`video-stage ${cameraFacing === "user" ? "is-user-facing" : "is-environment-facing"}`}
            >
              <video ref={videoRef} muted playsInline aria-label="Imagem da câmera" />
              <canvas
                ref={canvasRef}
                className={trackingTarget ? "tracking-calibration-active" : ""}
                aria-hidden={!trackingTarget}
                aria-label={
                  trackingTarget
                    ? `Clique sobre ${trackingTarget === "needle" ? "o corpo visível da agulha de treino" : "o fio de treino"}`
                    : undefined
                }
                onClick={handleTrackingCalibrationClick}
              />
              {cameraState !== "ready" && (
                <div className="camera-placeholder">
                  <span className="placeholder-icon">
                    <Icon name="camera" />
                  </span>
                  <strong>
                    {cameraState === "loading"
                      ? "Carregando análise de movimento…"
                      : "Prepare sua câmera"}
                  </strong>
                  <p>
                    Posicione-a acima do pad, com boa iluminação e fundo simples.
                  </p>
                  {cameraError && <p className="error-message">{cameraError}</p>}
                  {cameraState !== "loading" && (
                    <button className="button primary" onClick={startCamera}>
                      <Icon name="camera" />
                      Ativar câmera
                    </button>
                  )}
                </div>
              )}
              {isCalibrating && (
                <div className="calibration-overlay" role="status">
                  <strong>Calibrando seu movimento</strong>
                  <span>Use o instrumento no seu ritmo confortável.</span>
                  <div className="progress-track">
                    <i style={{ width: `${calibrationProgress}%` }} />
                  </div>
                  <b>{calibrationProgress}%</b>
                </div>
              )}
              {cameraState === "ready" && (
                <div className="guide-frame" aria-hidden="true">
                  <span>{isSessionRunning ? trackedSides || "Procurando mãos" :
                    isCalibrating ? "Calibrando" : "Prévia · treino parado"}</span>
                </div>
              )}
              {cameraState === "ready" && (
                <button
                  type="button"
                  className="camera-switch-button"
                  onClick={() => void switchCamera()}
                  disabled={
                    isSwitchingCamera ||
                    recording.state !== "idle" ||
                    isSessionRunning ||
                    isCalibrating ||
                    Boolean(trackingTarget)
                  }
                  aria-label={`Trocar para câmera ${cameraFacing === "environment" ? "frontal" : "traseira"}`}
                  title={
                    recording.state !== "idle"
                      ? "Encerre a gravação para trocar de câmera"
                      : isSessionRunning || isCalibrating
                        ? "Pause o treino ou a calibração para trocar de câmera"
                        : undefined
                  }
                >
                  <Icon name="cameraSwitch" />
                  <span>
                    {isSwitchingCamera
                      ? "Trocando…"
                      : cameraFacing === "environment"
                        ? "Frontal"
                        : "Traseira"}
                  </span>
                </button>
              )}
              {trackingTarget && (
                <div className="tracking-calibration-overlay" role="status">
                  <strong>
                    Toque na imagem sobre {trackingTarget === "needle" ? "o corpo da agulha" : "o fio"}
                  </strong>
                  <span>Mantenha a peça parada sobre fundo liso e contrastante. Afaste outras peças da área.</span>
                </div>
              )}
            </div>

            <PostureFeedback key={cameraFacing + cameraState} video={videoRef} ready={cameraState === "ready" && !isSwitchingCamera} source={cameraFacing} />

            <div className="instrument-tracker">
              <div className="instrument-tracker-heading">
                <div>
                  <strong>Agulha e fio de treino</strong>
                  <span>Câmera · contraste e forma · simulador</span>
                </div>
                <span className="beta-badge">beta</span>
              </div>
              <div className="tracking-target-grid">
                <button
                  className={needleColor ? "tracking-target configured" : "tracking-target"}
                  onClick={() => setTrackingTarget("needle")}
                  disabled={cameraState !== "ready" || isSessionRunning || isCalibrating}
                >
                  <i
                    style={
                      needleColor
                        ? { background: `rgb(${needleColor.r} ${needleColor.g} ${needleColor.b})` }
                        : undefined
                    }
                  />
                  <span>
                    <strong>{needleColor ? "Agulha calibrada" : "Calibrar agulha"}</strong>
                    <small>{needleTrack ? "Sinal visível" : needleColor ? "Sem sinal confiável" : "Toque para começar"}</small>
                  </span>
                </button>
                <button
                  className={threadColor ? "tracking-target configured" : "tracking-target"}
                  onClick={() => setTrackingTarget("thread")}
                  disabled={cameraState !== "ready" || isSessionRunning || isCalibrating}
                >
                  <i
                    style={
                      threadColor
                        ? { background: `rgb(${threadColor.r} ${threadColor.g} ${threadColor.b})` }
                        : undefined
                    }
                  />
                  <span>
                    <strong>{threadColor ? "Fio calibrado" : "Calibrar fio"}</strong>
                    <small>{threadTrack ? "Sinal visível" : threadColor ? "Sem sinal confiável" : "Toque para começar"}</small>
                  </span>
                </button>
              </div>
              <div className="tracker-disclaimer">
                <span>
                  Apenas bancada de treino. Use fundo liso, boa luz e fio contrastante. O amarelo indica a região visível da agulha e o azul, o fio. Oclusão, reflexos e objetos parecidos podem interromper a detecção.
                </span>
                {trackingTarget ? (
                  <button className="text-button" onClick={() => setTrackingTarget(null)}>
                    Cancelar seleção
                  </button>
                ) : (needleColor || threadColor) && (
                  <button className="text-button" onClick={clearInstrumentTracking}>
                    Limpar calibração
                  </button>
                )}
              </div>
            </div>

            <div className="camera-footer">
              <span>
                <Icon name="shield" /> Imagem processada no aparelho
              </span>
              {cameraState === "ready" && (
                <button className="text-button" onClick={stopCamera}>
                  Desligar câmera
                </button>
              )}
            </div>
          </section>

          <aside className="coach-column">
            <section className={`feedback-card tone-${feedback.tone}`} aria-live="polite">
              <div className="feedback-icon">
                <Icon name={feedback.tone === "success" ? "hand" : "voice"} />
              </div>
              <div>
                <p>ORIENTAÇÃO ATUAL</p>
                <h2>{feedback.text}</h2>
              </div>
            </section>

            <section className="control-card">
              <div className="card-heading compact">
                <div>
                  <p className="section-kicker">PREPARAÇÃO</p>
                  <h2>Configuração pessoal</h2>
                </div>
                {profile && <span className="saved-badge">Calibrado {profileDate}</span>}
              </div>
              {profile && !profile.trackingMethod && (
                <p>Seu perfil usa o punho. Recalibre por 10 segundos para acompanhar também a palma, o polegar e o indicador.</p>
              )}

              <label className="field-label" htmlFor="dominant-hand">
                Mão principal
              </label>
              <div className="segmented-control" id="dominant-hand">
                <button
                  className={dominantHand === "Right" ? "active" : ""}
                  onClick={() => changeDominantHand("Right")}
                  disabled={isSessionRunning || isCalibrating}
                >
                  Direita
                </button>
                <button
                  className={dominantHand === "Left" ? "active" : ""}
                  onClick={() => changeDominantHand("Left")}
                  disabled={isSessionRunning || isCalibrating}
                >
                  Esquerda
                </button>
              </div>
              <small>O círculo amarelo indica a posição acompanhada. Se ele não aparecer, confira qual mão a câmera reconhece e ajuste a seleção.</small>

              <div className="settings-row">
                <label className="switch-label">
                  <span>
                    <Icon name="voice" /> Feedback por voz
                  </span>
                  <input
                    type="checkbox"
                    checked={voiceEnabled}
                    onChange={(event) => setVoiceEnabled(event.target.checked)}
                  />
                  <i aria-hidden="true" />
                </label>
              </div>

              <div className="settings-row cloud-row">
                <label className="switch-label">
                  <span>
                    <Icon name="shield" /> Salvar progresso no Firebase
                  </span>
                  <input
                    type="checkbox"
                    checked={cloudSyncEnabled}
                    onChange={(event) =>
                      void handleCloudSyncChange(event.target.checked)
                    }
                    disabled={!currentUser}
                  />
                  <i aria-hidden="true" />
                </label>
                <small>
                  {currentUser
                    ? "Sincroniza calibração e métricas agregadas. Vídeos e imagens não são enviados."
                    : "Entre com Google para recuperar seu padrão e histórico em outros dispositivos."}
                </small>
              </div>

              <label className="volume-control">
                <span>Volume</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={volume}
                  onChange={(event) => setVolume(Number(event.target.value))}
                  disabled={!voiceEnabled}
                />
                <b>{Math.round(volume * 100)}%</b>
              </label>

              <div className="action-stack">
                <small>{usual === null ? "Referência pessoal disponível após 3 treinos de 30 s com a mesma técnica, calibração nova e pelo menos 75% de visibilidade." :
                  "Estabilidade habitual nesta técnica · " + usual + "%"}</small>
                <small>Movimento simultâneo · {formatOptionalPercent(practice.current.overlap)} dos quadros ativos com ambas as mãos visíveis. Uma mão pode ficar parada para apoiar.</small>
                {cameraState === "ready" && <Commands run={word => {
                  if (isSwitchingCamera || isCalibratingRef.current) return false;
                  if (word === "repetir") void voiceCoachRef.current.speakText(feedback.code, feedback.text, volume);
                  else if (word === "iniciar" && !sessionRunningRef.current && profile && (!prediction || selectedTechniqueId)) startSession();
                  else if (word === "pausar" && sessionRunningRef.current) pauseSession();
                  else if (word === "confirmar" && completionSuggestionRef.current) confirmCompletionSuggestion();
                  else if (word === "rejeitar" && completionSuggestionRef.current) rejectCompletionSuggestion();
                  else if (word === "confirmar" && prediction && !selectedTechniqueId) confirmPrediction();
                  else if (activeTechnique && (word === "avançar" || word === "voltar"))
                    changeInstructionStep(techniqueStepIndex + (word === "avançar" ? 1 : -1));
                  else return false;
                  return true;
                }} />}
                <small>Teclado ou acionador: Espaço inicia/pausa · R repete · Esc sai do modo foco.</small>
                <label>Velocidade da voz: {speechRate.toFixed(2)}×
                  <input aria-label="Velocidade da voz" type="range" min="0.65" max="1.25" step="0.01" value={speechRate} onChange={(event) => {
                    const rate = Number(event.target.value);
                    setSpeechRate(rate); voiceCoachRef.current.rate = rate;
                  }} />
                </label>
                <label>Intervalo entre orientações: {feedbackInterval} s
                  <input aria-label="Intervalo entre orientações" type="range" min="5.5" max="30" step="0.5" value={feedbackInterval} onChange={(event) => {
                    const seconds = Number(event.target.value);
                    setFeedbackInterval(seconds); feedbackIntervalRef.current = seconds * 1000;
                  }} />
                </label>
                <button className="button secondary" onClick={() => void voiceCoachRef.current.speakText(feedback.code, feedback.text, volume)}>Repetir orientação</button>
                <button
                  className="button secondary"
                  onClick={startCalibration}
                  disabled={cameraState !== "ready" || isCalibrating}
                >
                  {profile ? "Refazer calibração" : "Calibrar meu movimento"}
                </button>
                <button
                  className={`button ${isSessionRunning ? "pause" : "primary"}`}
                  onClick={isSessionRunning ? pauseSession : prediction && !selectedTechniqueId ? confirmPrediction : startSession}
                  disabled={cameraState !== "ready" || isCalibrating || isSwitchingCamera}
                >
                  {isSessionRunning ? "Pausar sessão" : prediction && !selectedTechniqueId ? "Confirmar técnica" : "Iniciar sessão"}
                </button>
              </div>
            </section>
          </aside>
        </div>

        <section className="technique-guide" aria-labelledby="technique-guide-title">
          {activeTechnique ? (
            <>
              <div className="technique-guide-heading">
                <div>
                  <p className="section-kicker">INSTRUÇÃO ESPECÍFICA</p>
                  <h2 id="technique-guide-title">{activeTechnique.name}</h2>
                </div>
                <span>
                  Etapa {techniqueStepIndex + 1} de {activeTechnique.steps.length}
                </span>
              </div>
              <div className="instruction-layout">
                <ol className="step-list">
                  {activeTechnique.steps.map((step, index) => (
                    <li key={step.id}>
                      <button
                        className={index === techniqueStepIndex ? "active" : ""}
                        onClick={() => changeInstructionStep(index)}
                      >
                        <span>{index + 1}</span>
                        <strong>{step.title}</strong>
                      </button>
                    </li>
                  ))}
                </ol>
                <div className="instruction-detail">
                  <TechniqueIllustration technique={activeTechnique.id} />
                  <p>{activeTechnique.steps[techniqueStepIndex].instruction}</p>
                  <div>
                    <span>O app observa</span>
                    <strong>{activeTechnique.steps[techniqueStepIndex].observableCue}</strong>
                  </div>
                  <small>{activeTechnique.caution}</small>
                  <section
                    className="completion-panel"
                    aria-labelledby="completion-panel-title"
                  >
                    <div className="completion-panel-heading">
                      <div>
                        <span>SUGESTÃO EXPERIMENTAL</span>
                        <strong id="completion-panel-title">Conclusão de pontos</strong>
                      </div>
                      <div className="completion-counts" aria-live="polite">
                        <span><b>{pointProgress.pointTimesSeconds.length}</b> pontos</span>
                        <span><b>{pointProgress.passageTimesSeconds.length}</b> passagens</span>
                      </div>
                    </div>

                    {completionSuggestion ? (
                      <div className="completion-suggestion" role="status" aria-live="assertive">
                        <strong>
                          Padrão compatível com {completionSuggestion.kind === "point" ? "um ponto finalizado" : "uma passagem concluída"}
                        </strong>
                        <span>
                          Confirme apenas se você observou a conclusão. O app não confirma nó, tensão ou qualidade clínica.
                        </span>
                        <div>
                          <button className="button primary" onClick={confirmCompletionSuggestion}>
                            Confirmar {completionSuggestion.kind === "point" ? "ponto" : "passagem"}
                          </button>
                          <button className="button secondary" onClick={rejectCompletionSuggestion}>
                            Rejeitar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p role="status">
                        {isSessionRunning
                          ? techniqueStepIndex === 0
                            ? "Avance para a etapa de passagem para habilitar sugestões; nas técnicas interrompidas, selecione a etapa final para sugerir pontos. Você também pode marcar manualmente."
                            : "Aguardando movimento seguido de pausa observada. A sugestão precisa da sua confirmação; perda do sinal não conta como conclusão."
                          : "Inicie a sessão para acompanhar conclusões."}
                      </p>
                    )}

                    <div className="completion-manual-actions">
                      <button
                        className="button secondary"
                        onClick={markPointManually}
                        disabled={!isSessionRunning}
                      >
                        {activeTechnique.id === "simple-continuous" || activeTechnique.id === "running-subcuticular"
                          ? "Marcar finalização da sutura" : "Marcar ponto manualmente"}
                      </button>
                      <button
                        className="button secondary"
                        onClick={undoLastPoint}
                        disabled={!isSessionRunning || (pointProgress.pointTimesSeconds.length === 0 && pointProgress.passageTimesSeconds.length === 0)}
                      >
                        Desfazer última confirmação
                      </button>
                    </div>
                    <small>Proteção contra cliques repetidos: aguarde 1,2 segundo entre marcações e antes de desfazer. Os tempos incluem o tempo até sua confirmação.</small>
                    {(activeTechnique.id === "simple-continuous" ||
                      activeTechnique.id === "running-subcuticular") && (
                      <small>
                        Nesta técnica contínua, a sugestão registra passagens. A finalização só entra como ponto quando você a marca manualmente.
                      </small>
                    )}
                  </section>
                  <div className="instruction-actions">
                    <button
                      className="button secondary"
                      onClick={() => changeInstructionStep(techniqueStepIndex - 1)}
                      disabled={techniqueStepIndex === 0}
                    >
                      Anterior
                    </button>
                    <button
                      className="button secondary"
                      onClick={() => changeInstructionStep(techniqueStepIndex)}
                    >
                      Ouvir instrução
                    </button>
                    <button
                      className="button primary"
                      onClick={() => changeInstructionStep(techniqueStepIndex + 1)}
                      disabled={techniqueStepIndex === activeTechnique.steps.length - 1}
                    >
                      Próxima etapa
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="guide-placeholder">
              <p className="section-kicker">INSTRUÇÃO ESPECÍFICA</p>
              <h2 id="technique-guide-title">Aguardando identificação</h2>
              <p>Execute a técnica no modo automático ou altere para seleção manual.</p>
            </div>
          )}
        </section>

        <section className="metrics-section" aria-labelledby="metrics-title">
          <div className="metrics-heading">
            <div>
              <p className="section-kicker">SESSÃO</p>
              <h2 id="metrics-title">Leitura em tempo real</h2>
            </div>
            <span>{isSessionRunning ? "Sessão em andamento" : "Sessão pausada"}</span>
          </div>
          <div className="metric-grid">
            <article>
              <span>Tempo</span>
              <strong>{formatTime(stats.elapsedSeconds)}</strong>
              <small>Duração desta sessão</small>
            </article>
            <article>
              <span>Estabilidade</span>
              <strong>{stats.steadiness}%</strong>
              <div className="mini-progress">
                <i style={{ width: `${stats.steadiness}%` }} />
              </div>
            </article>
            <article>
              <span>Mão visível</span>
              <strong>{stats.visibility}%</strong>
              <small>Detectada: {detectedHand}</small>
            </article>
            <article>
              <span>Velocidade</span>
              <strong>{stats.speed.toFixed(2)}</strong>
              <small>Unidades normalizadas/s</small>
            </article>
            <article>
              <span>Orientações</span>
              <strong>{stats.feedbackCount}</strong>
              <small>Sem mensagens repetitivas</small>
            </article>
          </div>
        </section>

        {lastReport && !isSessionRunning && (
          <section className="history-section" aria-labelledby="report-title">
            <h2 id="report-title">Relatório do último treino registrado</h2>
            <p>Gere o PDF das métricas deste treino, sem enviar imagens ou dados adicionais.</p>
            <SessionReportButton session={lastReport} />
          </section>
        )}

        <section className="history-section" aria-labelledby="history-title">
          <div className="metrics-heading">
            <div>
              <p className="section-kicker">PROGRESSÃO</p>
              <h2 id="history-title">Histórico da sua conta</h2>
            </div>
            <span>
              {currentUser
                ? `${sessionHistory.length} sessões carregadas`
                : "Entre com Google para sincronizar"}
            </span>
          </div>
          {currentUser ? (
            sessionHistory.length > 0 ? (
              <>
                <ProgressDashboard sessions={sessionHistory} />
                <button className="button secondary" disabled={loadingHistory} onClick={async () => {
                  const uid = currentUser.uid;
                  setLoadingHistory(true); setHistoryMessage("");
                  try {
                    const oldest = sessionHistory.filter((session) => session.id && !session.id.startsWith("local-")).at(-1);
                    const older = await loadSessionHistory(uid, 30, oldest?.id);
                    if (authUserRef.current?.uid !== uid) return;
                    setSessionHistory((current) => [...current, ...older.filter((item) => !current.some((existing) => existing.id === item.id))]);
                    if (!older.length) setHistoryMessage("Você chegou ao início do histórico.");
                  } catch {
                    setHistoryMessage("Não foi possível carregar mais sessões. Tente novamente.");
                  } finally { setLoadingHistory(false); }
                }}>{loadingHistory ? "Carregando…" : "Carregar sessões anteriores"}</button>
                <p role="status">{historyMessage}</p>
              </>
            ) : (
              <div className="empty-history">
                <strong>Nenhuma sessão salva ainda</strong>
                <span>Conclua e pause um treino para registrar o primeiro resultado.</span>
              </div>
            )
          ) : (
            <div className="empty-history sign-in-history">
              <strong>Seu progresso disponível em qualquer dispositivo</strong>
              <span>
                A conta armazena somente calibração e métricas agregadas. Nenhum vídeo é enviado.
              </span>
              <button className="google-button" onClick={handleGoogleSignIn} disabled={!authReady}>
                <b aria-hidden="true">G</b> Entrar com Google
              </button>
            </div>
          )}
        </section>

        <section className="safety-note">
          <Icon name="shield" />
          <p>
            <strong>Ferramenta educacional.</strong> O Sutura Guiada não substitui
            orientação médica, fisioterapêutica, terapêutica ocupacional ou de um
            instrutor de sutura. Interrompa o treino se sentir dor ou desconforto.
          </p>
        </section>
      </main>

      <footer>
        <span>Sutura Guiada · MVP 0.4</span>
        <span>Privacidade por padrão</span>
      </footer>
    </div>
  );
}
