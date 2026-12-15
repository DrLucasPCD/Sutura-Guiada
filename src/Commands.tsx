import { useEffect, useRef, useState } from "react";
import { command } from "./lib/adaptive";

interface Listener {
  lang: string;
  continuous: boolean;
  start(): void;
  abort(): void;
  onend(): void;
  onerror(): void;
  onresult(e: {resultIndex: number; results: ArrayLike<{0: {transcript: string}; isFinal: boolean}>}): void;
}

export function Commands({run}: {run: (word: string) => boolean}) {
  const browser = globalThis as typeof globalThis & {
    SpeechRecognition?: new () => Listener;
    webkitSpeechRecognition?: new () => Listener;
  };
  const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  const current = useRef<Listener | null>(null);
  const action = useRef(run);
  useEffect(() => { action.current = run; });
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("");
  function stop() {
    const listener = current.current;
    current.current = null;
    listener?.abort();
    setActive(false);
    setMessage("");
  }
  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      stop();
    };
  }, []);
  function start() {
    if (!Engine || current.current) return;
    try {
      const listener = new Engine();
      current.current = listener;
      listener.lang = "pt-BR";
      listener.continuous = true;
      listener.onend = () => {
        if (current.current !== listener) return;
        current.current = null;
        setActive(false);
        setMessage("Escuta encerrada. Toque para reativar.");
      };
      listener.onerror = () => {
        if (current.current !== listener) return;
        stop();
        setMessage("Escuta indisponível. Verifique a permissão de microfone.");
      };
      listener.onresult = e => {
        if (current.current !== listener || document.hidden) return;
        const result = e.results[e.resultIndex];
        if (!result?.isFinal) return;
        const word = command(result[0].transcript);
        setMessage(word && action.current(word) ? "Comando recebido · " + word : "Comando indisponível ou não reconhecido.");
      };
      listener.start();
      setActive(true);
      setMessage("Escutando em português");
    } catch { stop(); setMessage("Não foi possível iniciar a escuta."); }
  }
  if (!Engine) return <small>Comandos de voz indisponíveis neste navegador.</small>;
  return <>
    <small>O navegador pode enviar áudio ao serviço de reconhecimento dele. Diga “Guia” seguido de iniciar, pausar, repetir, avançar, voltar, confirmar ou rejeitar.</small>
    <button className="button secondary" aria-pressed={active} onClick={active ? stop : start}>
      {active ? "Desligar microfone" : "Ativar comandos por voz"}
    </button>
    <small role="status">{message}</small>
  </>;
}
