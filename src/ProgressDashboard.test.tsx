import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProgressDashboard } from "./App";
import type { SessionSummary } from "./lib/firebase";

function makeSessions(count: number): SessionSummary[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `session-${index}`,
    techniqueId:
      index % 2 === 0 ? "simple-interrupted" : "vertical-mattress",
    durationSeconds: 300 + index * 30,
    averageSteadiness: 62 + index,
    handVisibility: 78 + index,
    averageSpeed: 0.18,
    feedbackCount: 2,
    trajectorySource: index % 2 === 0 ? "needle" : "hand",
    detectionConfidence: 0.8,
    createdAt: new Date(Date.UTC(2026, 7, 1 + index)).toISOString(),
  }));
}

describe("ProgressDashboard", () => {
  it("mostra KPIs, filtro e gráfico de linha com oito sessões", () => {
    const html = renderToStaticMarkup(
      <ProgressDashboard sessions={makeSessions(8)} />,
    );

    expect(html).toContain("Visão geral do treino");
    expect(html).toContain("Todas as técnicas");
    expect(html).toContain("Estabilidade média");
    expect(html).toContain("progress-line-chart");
    expect(html).toContain("Treinos por técnica");
  });

  it("usa barras discretas quando ainda não há dados para uma tendência", () => {
    const html = renderToStaticMarkup(
      <ProgressDashboard sessions={makeSessions(3)} />,
    );

    expect(html).toContain("session-bar-chart");
    expect(html).not.toContain("progress-line-chart");
    expect(html).toContain("Sessões recentes");
  });
});
