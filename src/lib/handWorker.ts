import type { HandLandmarkerResult } from "@mediapipe/tasks-vision";

export class HandWorker {
  private worker = new Worker(new URL("./hand.worker.ts", import.meta.url), { type: "module" });
  private pending = new Map<number, { resolve: (value: HandLandmarkerResult) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private serial = 0;
  private closed = false;

  constructor() {
    this.worker.onmessage = ({ data }) => {
      const request = this.pending.get(data.id);
      if (!request) return;
      clearTimeout(request.timer); this.pending.delete(data.id);
      if (data.error) request.reject(new Error(data.error));
      else request.resolve(data.result);
    };
    this.worker.onerror = () => this.close();
  }

  private request(message: object, transfer: Transferable[] = []): Promise<HandLandmarkerResult> {
    if (this.closed) return Promise.reject(new Error("Análise encerrada"));
    const id = ++this.serial;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id); reject(new Error("A análise demorou além do esperado"));
      }, 20000);
      this.pending.set(id, { resolve, reject, timer });
      this.worker.postMessage({ ...message, id }, transfer);
    });
  }

  async initialize(wasm: string, model: string) {
    await this.request({ type: "init", wasm, model });
  }

  async detectForVideo(video: HTMLVideoElement, timestamp: number) {
    const bitmap = await createImageBitmap(video);
    if (this.closed) { bitmap.close(); throw new Error("Análise encerrada"); }
    return this.request({ type: "detect", bitmap, timestamp }, [bitmap]);
  }

  close() {
    this.closed = true;
    this.worker.terminate();
    this.pending.forEach(({ reject, timer }) => { clearTimeout(timer); reject(new Error("Análise encerrada")); });
    this.pending.clear();
  }
}
