import voicePhrases from "./voicePhrases.json";

export type FeedbackCode =
  | "welcome"
  | "hand_missing"
  | "recenter"
  | "slow_down"
  | "stabilize"
  | "good_control"
  | "calibration_complete"
  | "session_paused";

export const FEEDBACK_MESSAGES: Record<FeedbackCode, string> = {
  welcome: "Vamos começar. Posicione as mãos e o material no centro da imagem.",
  hand_missing: "Não consigo ver sua mão. Reposicione-a no campo da câmera.",
  recenter: "Aproxime a mão do centro da imagem.",
  slow_down: "Tente diminuir um pouco a velocidade, se estiver confortável.",
  stabilize: "Faça uma breve pausa e estabilize o movimento.",
  good_control: "Boa estabilidade. Continue nesse ritmo.",
  calibration_complete: "Calibração concluída. Seu padrão de movimento foi salvo.",
  session_paused: "Sessão pausada.",
};

export function edgeCue(x: number, y: number, mirror: boolean) {
  const screenX = mirror ? 1 - x : x;
  const edge = Math.min(screenX, 1 - screenX) < Math.min(y, 1 - y)
    ? (screenX < 0.5 ? "esquerda" : "direita")
    : (y < 0.5 ? "superior" : "inferior");
  return `Mão na borda ${edge} da tela. Volte ao centro.`;
}

export function signalCue(left: boolean, other: boolean, partial: boolean, needle: boolean) {
  const side = left ? "esquerda" : "direita";
  if (needle) return `A ponta continua visível. Perdi a mão ${side}.`;
  if (other) return `Só vejo a ${left ? "direita" : "esquerda"}. Confira se a mão principal é a ${side}.`;
  if (partial) return `Ainda não identifiquei a ${side}. Mantenha o punho e os dedos no quadro.`;
  return "Mãos fora de vista. Inclua os punhos e o simulador no quadro.";
}

export class VoiceCoach {
  rate = 0.92;
  private activeAudio: HTMLAudioElement | null = null;

  get busy() {
    return !!(this.activeAudio && !this.activeAudio.ended && !this.activeAudio.paused) ||
      !!window.speechSynthesis?.speaking || !!window.speechSynthesis?.pending;
  }

  stop(): void {
    this.activeAudio?.pause();
    this.activeAudio = null;
    window.speechSynthesis?.cancel();
  }

  async speak(code: FeedbackCode, volume = 0.85): Promise<void> {
    return this.speakText(code, FEEDBACK_MESSAGES[code], volume);
  }

  async speakText(audioId: string, text: string, volume = 0.85): Promise<void> {
    this.stop();

    if (voicePhrases[audioId as keyof typeof voicePhrases] !== text) {
      this.speakWithBrowser(text, volume);
      return;
    }

    const audio = new Audio(`/audio/${audioId}.wav`);
    audio.volume = volume;
    audio.playbackRate = this.rate;
    this.activeAudio = audio;

    try {
      await audio.play();
    } catch {
      if (this.activeAudio !== audio) return;
      this.speakWithBrowser(text, volume);
    }
  }

  private speakWithBrowser(text: string, volume: number): void {
    if (!("speechSynthesis" in window)) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "pt-BR";
    utterance.rate = this.rate;
    utterance.pitch = 1;
    utterance.volume = volume;
    const brazilianVoice = window.speechSynthesis
      .getVoices()
      .find((voice) => voice.lang.toLowerCase().startsWith("pt-br"));
    if (brazilianVoice) utterance.voice = brazilianVoice;
    window.speechSynthesis.speak(utterance);
  }
}
