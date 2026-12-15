import { expect, it } from "vitest";
import { gripCenter, trackMotion } from "./visualMotion";

const p = (x: number) => ({ x, y: 0.5, z: 0 });
const start = { point: p(0.4), time: 100 };

it("observa a pinça mesmo com punho parado", () => {
  const hand = Array.from({ length: 21 }, () => p(0.4));
  hand[4] = hand[8] = p(0.5);
  expect(gripCenter(hand)?.x).toBeCloseTo(0.45);
  expect(gripCenter(hand.slice(0, 9))).toBeNull();
});

it("atenua oscilações pequenas e acompanha deslocamentos rápidos", () => {
  expect(trackMotion(start, p(0.402), 200).speed).toBeLessThan(0.015);
  expect(trackMotion(start, p(0.5), 200).speed).toBeGreaterThan(0.95);
});

it("não mede velocidade entre trajetórias descontínuas", () => {
  expect(trackMotion(start, p(0.8), 200).restart).toBe(true);
  expect(trackMotion(start, p(0.5), 600).speed).toBe(0);
  expect(trackMotion(null, p(0.6), 100).restart).toBe(true);
});
