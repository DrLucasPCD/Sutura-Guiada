import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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

const WASM_PATH =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm";
const MODEL_PATH = "/models/hand_landmarker.task";
const CALIBRATION_DURATION_MS = 10_000;
const FEEDBACK_COOLDOWN_MS = 5_500;

type CameraState = "idle" | "loading" | "ready" | "error";
type FeedbackTone = "neutral" | "attention" | "success";

type Feedback = {
  code: FeedbackCode;
  text: string;
  tone: FeedbackTone;
};

type SessionStats = {
  elapsedSeconds: number;
  visibility: number;
  steadiness: number;
  speed: number;
  feedbackCount: number;
};

const EMPTY_STATS: SessionStats = {
  elapsedSeconds: 0,
  visibility: 0,
  steadiness: 0,
  speed: 0,
  feedbackCount: 0,
};

function loadCalibration(): CalibrationProfile | null {
  try {
    const value = localStorage.getItem("sutura-guiada:calibration");
    return value ? (JSON.parse(value) as CalibrationProfile) : null;
  } catch {
    return null;
  }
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

function Icon({ name }: { name: "camera" | "shield" | "voice" | "hand" }) {
  const paths = {
    camera: (
      <>
        <path d="M5 7h3l1.5-2h5L16 7h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
        <circle cx="12" cy="13" r="3.5" />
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

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<HandLandmarker | null>(null);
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
  const voiceCoachRef = useRef(new VoiceCoach());
  const lastDetectionAtRef = useRef(0);
  const lastFeedbackAtRef = useRef(0);
  const lastPositiveAtRef = useRef(0);
  const frameCountersRef = useRef({ total: 0, visible: 0 });
  const conditionCountersRef = useRef({ fast: 0, unstable: 0, edge: 0 });

  const [cameraState, setCameraState] = useState<CameraState>("idle");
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
  const [handVisible, setHandVisible] = useState(false);
  const [detectedHand, setDetectedHand] = useState("—");
  const [feedback, setFeedback] = useState<Feedback>({
    code: "welcome",
    text: "Ative a câmera para preparar seu espaço de treino.",
    tone: "neutral",
  });
  const [stats, setStats] = useState<SessionStats>(EMPTY_STATS);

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
  }, [voiceEnabled]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  const profileDate = useMemo(() => {
    if (!profile) return null;
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "short",
    }).format(new Date(profile.createdAt));
  }, [profile]);

  const deliverFeedback = useCallback(
    (
      code: FeedbackCode,
      tone: FeedbackTone = "neutral",
      force = false,
    ): boolean => {
      const now = performance.now();
      if (!force && now - lastFeedbackAtRef.current < FEEDBACK_COOLDOWN_MS) {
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

  const finishCalibration = useCallback(() => {
    isCalibratingRef.current = false;
    setIsCalibrating(false);
    setCalibrationProgress(100);

    const newProfile = buildCalibrationProfile(
      calibrationSamplesRef.current,
      dominantHandRef.current,
    );

    if (newProfile.sampleCount < 20) {
      setFeedback({
        code: "hand_missing",
        text: "Não houve dados suficientes. Reposicione a câmera e tente calibrar novamente.",
        tone: "attention",
      });
      return;
    }

    localStorage.setItem(
      "sutura-guiada:calibration",
      JSON.stringify(newProfile),
    );
    profileRef.current = newProfile;
    setProfile(newProfile);
    deliverFeedback("calibration_complete", "success", true);
  }, [deliverFeedback]);

  const drawHands = useCallback((landmarks: NormalizedLandmark[][]) => {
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

    for (const hand of landmarks) {
      drawing.drawConnectors(hand, HandLandmarker.HAND_CONNECTIONS, {
        color: "#77e2c8",
        lineWidth: 3,
      });
      drawing.drawLandmarks(hand, {
        color: "#ffffff",
        fillColor: "#0b6f67",
        lineWidth: 2,
        radius: 4,
      });
    }
  }, []);

  const processMotion = useCallback(
    (
      wrist: NormalizedLandmark,
      timestamp: number,
      handedness: string,
    ) => {
      const point = { x: wrist.x, y: wrist.y, z: wrist.z };
      const previous = previousWristRef.current;
      const speed = previous
        ? calculateSpeed(previous.point, point, timestamp - previous.time)
        : 0;
      previousWristRef.current = { point, time: timestamp };
      recentSpeedsRef.current = [...recentSpeedsRef.current.slice(-23), speed];
      lastDetectionAtRef.current = timestamp;
      setHandVisible(true);
      setDetectedHand(handedness === "Left" ? "Esquerda" : "Direita");

      if (isCalibratingRef.current) {
        calibrationSamplesRef.current.push({ speed, timestamp });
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
      const counters = conditionCountersRef.current;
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

      if (counters.edge >= 7) {
        if (deliverFeedback("recenter", "attention")) counters.edge = 0;
      } else if (counters.fast >= 5) {
        if (deliverFeedback("slow_down", "attention")) counters.fast = 0;
      } else if (counters.unstable >= 8) {
        if (deliverFeedback("stabilize", "attention")) counters.unstable = 0;
      } else if (
        assessment.steadiness >= 72 &&
        timestamp - lastPositiveAtRef.current > 20_000
      ) {
        if (deliverFeedback("good_control", "success")) {
          lastPositiveAtRef.current = timestamp;
        }
      }
    },
    [deliverFeedback, finishCalibration],
  );

  const runDetectionLoop = useCallback(() => {
    let lastInferenceAt = 0;

    const detect = () => {
      const video = videoRef.current;
      const detector = detectorRef.current;
      const now = performance.now();

      if (video && detector && video.readyState >= 2 && now - lastInferenceAt >= 90) {
        lastInferenceAt = now;
        try {
          const result = detector.detectForVideo(video, now);
          drawHands(result.landmarks);

          if (sessionRunningRef.current) {
            frameCountersRef.current.total += 1;
          }

          if (result.landmarks.length > 0) {
            let selectedIndex = result.handedness.findIndex(
              (categories) =>
                categories[0]?.categoryName === dominantHandRef.current,
            );
            if (selectedIndex < 0) selectedIndex = 0;
            const label =
              result.handedness[selectedIndex]?.[0]?.categoryName ??
              dominantHandRef.current;
            processMotion(result.landmarks[selectedIndex][0], now, label);
          } else {
            setHandVisible(false);
            previousWristRef.current = null;
            if (isCalibratingRef.current) {
              const remaining = Math.max(0, calibrationEndRef.current - now);
              setCalibrationProgress(
                Math.round(100 - (remaining / CALIBRATION_DURATION_MS) * 100),
              );
              if (now >= calibrationEndRef.current) finishCalibration();
            }
            if (sessionRunningRef.current) {
              const missingFor = now - lastDetectionAtRef.current;
              if (missingFor > 1_600) {
                deliverFeedback("hand_missing", "attention");
              }
            }
          }
        } catch (error) {
          console.error("Falha ao analisar o frame", error);
        }
      }

      animationFrameRef.current = requestAnimationFrame(detect);
    };

    animationFrameRef.current = requestAnimationFrame(detect);
  }, [deliverFeedback, drawHands, finishCalibration, processMotion]);

  const startCamera = useCallback(async () => {
    setCameraState("loading");
    setCameraError("");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Este navegador não oferece acesso seguro à câmera.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      streamRef.current = stream;
      if (!videoRef.current) return;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();

      const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
      const commonOptions = {
        runningMode: "VIDEO" as const,
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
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
      const message =
        error instanceof Error ? error.message : "Não foi possível abrir a câmera.";
      setCameraError(message);
      setCameraState("error");
    }
  }, [runDetectionLoop]);

  const stopCamera = useCallback(() => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    detectorRef.current?.close();
    detectorRef.current = null;
    voiceCoachRef.current.stop();
    setCameraState("idle");
    setHandVisible(false);
    setIsSessionRunning(false);
    sessionRunningRef.current = false;
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const startCalibration = () => {
    if (cameraState !== "ready") return;
    setIsSessionRunning(false);
    sessionRunningRef.current = false;
    setIsCalibrating(true);
    isCalibratingRef.current = true;
    setCalibrationProgress(0);
    calibrationSamplesRef.current = [];
    recentSpeedsRef.current = [];
    previousWristRef.current = null;
    calibrationEndRef.current = performance.now() + CALIBRATION_DURATION_MS;
    setFeedback({
      code: "welcome",
      text: "Por 10 segundos, movimente o instrumento no seu ritmo confortável.",
      tone: "neutral",
    });
  };

  const startSession = () => {
    if (cameraState !== "ready") return;
    if (!profileRef.current) {
      startCalibration();
      return;
    }
    setStats(EMPTY_STATS);
    frameCountersRef.current = { total: 0, visible: 0 };
    conditionCountersRef.current = { fast: 0, unstable: 0, edge: 0 };
    recentSpeedsRef.current = [];
    previousWristRef.current = null;
    const now = performance.now();
    sessionStartedAtRef.current = now;
    lastDetectionAtRef.current = now;
    lastPositiveAtRef.current = now;
    sessionRunningRef.current = true;
    setIsSessionRunning(true);
    deliverFeedback("welcome", "neutral", true);
  };

  const pauseSession = () => {
    sessionRunningRef.current = false;
    setIsSessionRunning(false);
    deliverFeedback("session_paused", "neutral", true);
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

  return (
    <div className="app-shell">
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
        <div className="privacy-pill">
          <Icon name="shield" />
          Processamento local
        </div>
      </header>

      <main>
        <section className="hero">
          <div>
            <p className="eyebrow">TREINO ASSISTIVO</p>
            <h1>Seu movimento. Seu ritmo. Sua evolução.</h1>
            <p>
              Feedback acessível para praticar uma passagem simples de sutura,
              calibrado a partir do seu próprio padrão motor.
            </p>
          </div>
          <div className="exercise-chip">
            <span>Exercício atual</span>
            <strong>Passagem simples</strong>
          </div>
        </section>

        <div className="workspace-grid">
          <section className="camera-card" aria-labelledby="camera-title">
            <div className="card-heading">
              <div>
                <p className="section-kicker">CÂMERA</p>
                <h2 id="camera-title">Campo de treino</h2>
              </div>
              <span className={`status-dot status-${cameraState}`}>
                <i />
                {cameraState === "ready"
                  ? handVisible
                    ? "Mão detectada"
                    : "Aguardando mão"
                  : cameraState === "loading"
                    ? "Preparando"
                    : cameraState === "error"
                      ? "Atenção"
                      : "Desativada"}
              </span>
            </div>

            <div className="video-stage">
              <video ref={videoRef} muted playsInline aria-label="Imagem da câmera" />
              <canvas ref={canvasRef} aria-hidden="true" />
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
                  <span>Área recomendada</span>
                </div>
              )}
            </div>

            <div className="camera-footer">
              <span>
                <Icon name="shield" /> Nenhuma imagem é gravada ou enviada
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
                <button
                  className="button secondary"
                  onClick={startCalibration}
                  disabled={cameraState !== "ready" || isCalibrating}
                >
                  {profile ? "Refazer calibração" : "Calibrar meu movimento"}
                </button>
                <button
                  className={`button ${isSessionRunning ? "pause" : "primary"}`}
                  onClick={isSessionRunning ? pauseSession : startSession}
                  disabled={cameraState !== "ready" || isCalibrating}
                >
                  {isSessionRunning ? "Pausar sessão" : "Iniciar sessão"}
                </button>
              </div>
            </section>
          </aside>
        </div>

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
        <span>Sutura Guiada · MVP 0.1</span>
        <span>Privacidade por padrão</span>
      </footer>
    </div>
  );
}
