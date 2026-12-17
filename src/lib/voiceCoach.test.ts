import { expect, it } from "vitest";
import { edgeCue, signalCue } from "./voiceCoach";

it("distingue mão secundária, perda parcial e ponta ainda visível", () => {
  expect(signalCue(true,true,false,false)).toContain("Só vejo a direita");
  expect(signalCue(false,false,true,false)).toContain("identifiquei a direita");
  expect(signalCue(true,false,false,true)).toContain("ponta continua");
});

it("orienta pela borda exibida ao trocar câmera", () => {
  expect(edgeCue(0.02, 0.5, false)).toContain("esquerda");
  expect(edgeCue(0.02, 0.5, true)).toContain("direita");
  expect(edgeCue(0.5, 0.97, true)).toContain("inferior");
  expect(edgeCue(0.5, 0.01, false)).toContain("superior");
});
