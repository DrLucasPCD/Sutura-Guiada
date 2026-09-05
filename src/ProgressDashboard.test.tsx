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
  it("keeps confirmed counts when motion metrics are unavailable", () => {
    const session = {
      ...makeSessions(1)[0],
      averageSteadiness: null,
      handVisibility: null,
      averageSpeed: null,
      completionTrackingVersion: 1,
      completedPointCount: 2,
      confirmedPointTimesSeconds: [30, 70],
      completedPassageCount: 3,
    };
    const html = renderToStaticMarkup(<ProgressDashboard sessions={[session]} />);
    expect(html).toContain("Pontos confirmados");
    expect(html).toContain("<dd>2</dd>");
    expect(html).toContain("<dd>3</dd>");
    expect(html).toContain("<dd>—</dd>");
    expect(html).not.toContain("NaN");
    expect(html).not.toContain("Contagem não registrada");
  });

  it("does not present legacy sessions as zero completed points", () => {
    const html = renderToStaticMarkup(<ProgressDashboard sessions={makeSessions(1)} />);
    expect(html).toContain("Contagem não registrada nesta sessão antiga.");
  });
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
