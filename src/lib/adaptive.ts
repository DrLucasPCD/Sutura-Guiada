import { median, type Point3D } from "./motionAnalysis";
import { trackMotion, type Track } from "./visualMotion";
import type { SessionSummary } from "./firebase";

export function reference(history: SessionSummary[], id: string, calibration?: string) {
  if (!calibration) return null;
  const valid = history.filter(s => s.techniqueId === id && s.calibrationId === calibration &&
    s.measurementVersion === 4 && s.durationSeconds >= 30 && (s.handVisibility ?? 0) >= 75 &&
    s.averageSteadiness !== null && Number.isFinite(s.averageSteadiness)).slice(0, 8);
  return valid.length >= 3 ? median(valid.map(s => s.averageSteadiness!)) : null;
}

export class Practice {
  previous: (Track | null)[] = [null, null];
  paired = 0;
  together = 0;
  baseline: number[] = [];
  recent: number[] = [];
  last = -Infinity;
  reminded = false;

  hands(points: (Point3D | null)[], now: number) {
    const tracks = points.map((p,i) => p && trackMotion(this.previous[i], p, now));
    this.previous = tracks;
    if (tracks.length !== 2 || tracks.some(t => !t || t.restart)) return;
    const moving = tracks.filter(t => t && t.speed > 0.04).length;
    if (moving) this.paired++;
    if (moving === 2) this.together++;
  }

  get overlap() {
    return this.paired >= 20 ? Math.round(100 * this.together / this.paired) : null;
  }

  sample(now: number, score: number) {
    if (now - this.last < 1000 || this.reminded) return false;
    if (now - this.last > 3000) this.recent = [];
    this.last = now;
    if (this.baseline.length < 20) {
      this.baseline.push(score);
      return false;
    }
    this.recent = [...this.recent.slice(-14), score];
    return this.recent.length === 15 &&
      this.recent.filter(n => n <= median(this.baseline) - 18).length >= 12;
  }
}

export function command(text: string) {
  return /^guia (iniciar|pausar|repetir|avançar|voltar|confirmar|rejeitar)$/.exec(
    text.toLowerCase().trim().replace(/[.!?]+$/, ""))?.[1];
}
