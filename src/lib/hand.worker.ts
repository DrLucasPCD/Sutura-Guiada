import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

let detector: HandLandmarker | undefined;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === "init") {
      const vision = await FilesetResolver.forVisionTasks(data.wasm);
      detector = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: data.model, delegate: "CPU" },
        runningMode: "VIDEO", numHands: 2,
        minHandDetectionConfidence: 0.55, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
      });
      self.postMessage({ id: data.id, result: null });
    } else {
      if (!detector) throw new Error("Detector não inicializado");
      const result = detector.detectForVideo(data.bitmap, data.timestamp);
      self.postMessage({ id: data.id, result });
    }
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : "Falha na análise" });
  } finally {
    data.bitmap?.close();
  }
};
