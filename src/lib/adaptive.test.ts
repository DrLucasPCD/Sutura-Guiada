import { expect, it } from "vitest";
import { Practice, reference, command } from "./adaptive";
import type { SessionSummary } from "./firebase";

it("exige palavra de ativação e comando completo", () => {
  expect(command("Guia avançar.")).toBe("avançar");
  expect(command("confirmar")).toBeUndefined();
  expect(command("guia confirmar ponto")).toBeUndefined();
});
it("compara apenas treinos compatíveis", () => {
  const s = {techniqueId:"simple-interrupted", calibrationId:"a", measurementVersion:4,
    durationSeconds:40, handVisibility:80, averageSteadiness:75} as SessionSummary;
  expect(reference([s,s,{...s, calibrationId:"b"}],s.techniqueId,"a")).toBeNull();
  expect(reference([s,s,{...s,averageSteadiness:50}],s.techniqueId,"a")).toBe(75);
});
it("exige queda sustentada e interrompe janela após pausa", () => {
  const p = new Practice();
  for(let i=0;i<34;i++) expect(p.sample(i*1000,i<20?80:40)).toBe(false);
  expect(p.sample(40000,40)).toBe(false);
  for(let i=41;i<54;i++) p.sample(i*1000,40);
  expect(p.sample(54000,40)).toBe(true);
});
it("exclui oclusões da simultaneidade", () => {
  const p = new Practice();
  for(let i=0;i<30;i++) p.hands([null,null],100*i);
  expect(p.overlap).toBeNull();
  for(let i=0;i<25;i++) p.hands([0,1].map(y=>({x:i/50,y,z:0})), 4000+100*i);
  expect(p.overlap).toBe(100);
});
