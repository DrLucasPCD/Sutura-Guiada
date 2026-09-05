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

export class VoiceCoach {
  rate = 0.92;
  private activeAudio: HTMLAudioElement | null = null;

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

    if (!(audioId in voicePhrases)) {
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
