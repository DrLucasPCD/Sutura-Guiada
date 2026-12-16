import type { SessionSummary } from "./firebase";
import { TECHNIQUE_BY_ID } from "./sutureTechniques";

export type ReportRow = readonly [string, string];

export function sessionReportRows(session: SessionSummary): ReportRow[] {
  const value = (n: number | null | undefined, suffix = "") =>
    typeof n === "number" && Number.isFinite(n) && n >= 0
      ? n.toLocaleString("pt-BR", { maximumFractionDigits: 3 }) + suffix
      : "Não registrado";
  const date = session.createdAt ? new Date(session.createdAt) : null;
  const recordedAt = date && Number.isFinite(date.getTime())
    ? date.toLocaleString("pt-BR") : "Não registrada";
  return [
    ["Técnica", TECHNIQUE_BY_ID[session.techniqueId]?.shortName ?? "Não identificada"],
    ["Data do registro", recordedAt],
    ["Duração", value(session.durationSeconds, " s")],
    ["Estabilidade média estimada", value(session.averageSteadiness, "%")],
    ["Visibilidade da mão", value(session.handVisibility, "%")],
    ["Velocidade média normalizada", value(session.averageSpeed, " unid./s")],
    ["Fonte da trajetória", session.averageSpeed == null ? "Não registrada" : session.trajectorySource === "needle" ? "Ponta da agulha" : "Mão"],
    ["Movimento bilateral simultâneo", value(session.overlap, "%")],
    ["Orientações emitidas", value(session.feedbackCount)],
    ["Pontos confirmados no simulador", value(session.completedPointCount)],
    ["Passagens confirmadas no simulador", value(session.completedPassageCount)],
  ];
}
