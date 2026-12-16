import { describe, expect, it } from "vitest";
import type { SessionSummary } from "./firebase";
import { sessionReportRows } from "./sessionReport";

const actual: SessionSummary = {
  techniqueId: "simple-interrupted", durationSeconds: 97,
  averageSteadiness: 82, handVisibility: 91, averageSpeed: .23,
  feedbackCount: 5, trajectorySource: "hand", detectionConfidence: null,
  completedPointCount: 0, completedPassageCount: 2,
  createdAt: "2026-12-16T12:17:00Z",
};

describe("sessionReportRows", () => {
  it("prints zero distinct from missing observations and only report-safe fields", () => {
    const rows = Object.fromEntries(sessionReportRows({ ...actual, id:"private-id", calibrationId:"private-calibration" }));
    expect(rows["Pontos confirmados no simulador"]).toBe("0");
    expect(rows["Passagens confirmadas no simulador"]).toBe("2");
    expect(rows["Estabilidade média estimada"]).toBe("82%");
    expect(rows["Duração"]).toBe("97 s");
    expect(JSON.stringify(rows)).not.toMatch(/private-id|private-calibration|postura|fio/);
  });

  it("does not print a trajectory source or make up numbers without motion data", () => {
    const rows = Object.fromEntries(sessionReportRows({
      ...actual, averageSteadiness: null, handVisibility: NaN, averageSpeed: null,
      completedPointCount: undefined, trajectorySource:"needle", createdAt: "bad date",
    }));
    expect(rows["Estabilidade média estimada"]).toBe("Não registrado");
    expect(rows["Visibilidade da mão"]).toBe("Não registrado");
    expect(rows["Fonte da trajetória"]).toBe("Não registrada");
    expect(rows["Pontos confirmados no simulador"]).toBe("Não registrado");
    expect(rows["Data do registro"]).toBe("Não registrada");
  });
});
