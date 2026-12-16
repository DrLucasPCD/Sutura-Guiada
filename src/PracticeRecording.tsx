import { useCallback, useEffect, useRef, useState } from "react";

const maxSeconds = 20 * 60;
const maxBytes = 160 * 1024 * 1024;
const formats = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp8", "video/webm"];
type Clip = { url: string; filename: string };
type State = "idle" | "recording" | "finishing";

export function usePracticeRecording() {
  const recorder = useRef<MediaRecorder | null>(null);
  const clipUrl = useRef<string | null>(null);
  const [state, setState] = useState<State>("idle");
  const [clip, setClip] = useState<Clip | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [message, setMessage] = useState("");

  const stop = useCallback(() => {
    const current = recorder.current;
    if (current && current.state !== "inactive") {
      setState("finishing");
      current.stop();
    }
  }, []);

  const clear = () => {
    if (clipUrl.current) URL.revokeObjectURL(clipUrl.current);
    clipUrl.current = null;
    setClip(null);
    setMessage("");
  };

  const start = (source: MediaStream | null) => {
    if (recorder.current || clipUrl.current) return;
    const track = source?.getVideoTracks().find((item) => item.readyState === "live");
    if (!track || typeof MediaRecorder === "undefined") return;
    const videoOnly = new MediaStream([track]);
    const preferred = formats.filter((type) => MediaRecorder.isTypeSupported?.(type));
    const chunks: Blob[] = [];
    let bytes = 0;
    let limitReached = false;
    const startedAt = new Date();

    for (const mimeType of [...preferred, undefined]) {
      try {
        const active = new MediaRecorder(videoOnly, { mimeType, videoBitsPerSecond: 1_000_000 });
        active.ondataavailable = ({ data }) => {
          if (!data.size) return;
          chunks.push(data);
          bytes += data.size;
          if (bytes >= maxBytes && active.state !== "inactive") {
            limitReached = true;
            stop();
          }
        };
        active.onerror = () => {
          setMessage("O navegador interrompeu a gravação. Confira o vídeo se ele estiver disponível.");
        };
        active.onstop = () => {
          if (recorder.current !== active) return;
          recorder.current = null;
          setState("idle");
          if (!bytes) {
            setMessage("O vídeo ficou vazio. Confira a câmera e tente novamente.");
            return;
          }
          const type = (chunks.find((item) => item.type)?.type || active.mimeType).split(";")[0];
          const ext = type === "video/mp4" ? "mp4" : type === "video/webm" ? "webm" : "";
          const url = URL.createObjectURL(new Blob(chunks, { type }));
          const date = new Intl.DateTimeFormat("sv-SE", {
            year: "numeric", month: "2-digit", day: "2-digit",
            hour: "2-digit", minute: "2-digit", second: "2-digit",
          }).format(startedAt).replace(" ", "_").replace(/:/g, "-");
          clipUrl.current = url;
          setClip({ url, filename: `treino-sutura-${date}${ext ? "." + ext : ""}` });
          if (limitReached) setMessage("Limite de tamanho atingido. Você pode baixar o trecho gravado.");
        };
        active.start(1000);
        recorder.current = active;
        setElapsed(0);
        setMessage("");
        setState("recording");
        return;
      } catch {
        // Some browsers advertise a format they cannot start on this device.
      }
    }
    setMessage("Não foi possível começar a gravação neste navegador.");
  };

  useEffect(() => {
    if (state !== "recording") return;
    const started = performance.now();
    const timer = window.setInterval(() => {
      const seconds = Math.floor((performance.now() - started) / 1000);
      setElapsed(seconds);
      if (seconds >= maxSeconds) {
        setMessage("Limite de 20 minutos atingido. Você pode baixar o trecho gravado.");
        stop();
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [state, stop]);

  useEffect(() => () => {
    const active = recorder.current;
    recorder.current = null;
    if (active) {
      active.ondataavailable = active.onstop = active.onerror = null;
      if (active.state !== "inactive") active.stop();
    }
    if (clipUrl.current) URL.revokeObjectURL(clipUrl.current);
    clipUrl.current = null;
  }, []);

  return { start, stop, state, clip, clear, elapsed, message };
}

export function PracticeRecording({
  recording, cameraReady, cameraBusy, onStart,
}: {
  recording: ReturnType<typeof usePracticeRecording>;
  cameraReady: boolean;
  cameraBusy: boolean;
  onStart: () => Promise<void>;
}) {
  const { state, clip, elapsed, message } = recording;
  const time = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

  return (
    <section className="practice-recording" aria-label="Gravação do treino">
      <div className="practice-recording-actions">
        {state === "recording" ? (
          <>
            <button className="button primary" onClick={recording.stop}>Parar gravação</button>
            <strong className="practice-recording-live" aria-label="Gravando"><i /> Gravando <span role="timer">{time}</span></strong>
          </>
        ) : state === "finishing" ? (
          <span role="status">Preparando o vídeo…</span>
        ) : clip ? (
          <>
            <a className="button primary" href={clip.url} download={clip.filename}>Baixar vídeo</a>
            <button className="text-button" onClick={recording.clear}>Fechar prévia</button>
          </>
        ) : typeof MediaRecorder !== "undefined" ? (
          <button className="button primary" onClick={() => void onStart()} disabled={cameraBusy}>
            <span aria-hidden="true">●</span> Gravar treino
          </button>
        ) : <span>A gravação não está disponível neste navegador. Abra o Sutura Guiada no Safari ou Chrome.</span>}
      </div>
      {clip && <video src={clip.url} playsInline controls preload="metadata" aria-label="Prévia do treino gravado" />}
      {message && <p role="status">{message}</p>}
      <p>{clip ? "Baixe antes de fechar a prévia ou sair da página. O vídeo não é salvo no histórico." : cameraReady ? "Só a imagem da câmera, sem som e sem envio. Até 20 minutos por vídeo." : "O botão ativa a câmera, se necessário, e começa a gravar sem microfone."}</p>
    </section>
  );
}
