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
  private activeAudio: HTMLAudioElement | null = null;

  stop(): void {
    this.activeAudio?.pause();
    this.activeAudio = null;
    window.speechSynthesis?.cancel();
  }

  async speak(code: FeedbackCode, volume = 0.85): Promise<void> {
    this.stop();

    const audio = new Audio(`/audio/${code}.wav`);
    audio.volume = volume;
    this.activeAudio = audio;

    try {
      await audio.play();
    } catch {
      this.speakWithBrowser(FEEDBACK_MESSAGES[code], volume);
    }
  }

  private speakWithBrowser(text: string, volume: number): void {
    if (!("speechSynthesis" in window)) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "pt-BR";
    utterance.rate = 0.92;
    utterance.pitch = 1;
    utterance.volume = volume;
    const brazilianVoice = window.speechSynthesis
      .getVoices()
      .find((voice) => voice.lang.toLowerCase().startsWith("pt-br"));
    if (brazilianVoice) utterance.voice = brazilianVoice;
    window.speechSynthesis.speak(utterance);
  }
}
