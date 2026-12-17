import { expect, it } from "vitest";
import { createHandContinuity } from "./handContinuity";

const label = (categoryName: string, score = .95) => [{ categoryName, score }];
it("recovers a nearby wrist after a single empty frame without filling the gap", () => {
  const track = follow(), a = hand(.2);
  for (const t of [100,200,300]) track([a],[label("Left")],t);
  expect(track([],[],400)).toEqual({});
  expect(track([a],[label("Left")],500)).toEqual({Left:a});
  track([],[],600);
  expect(track([hand(.4)],[label("Left")],700)).toEqual({});
});
const hand = (x: number, tipX = x) => Array.from({ length: 21 }, (_, i) => ({
  x: i === 0 ? x : tipX + (i % 4 - 1) * .012,
  y: i === 0 ? .70 : .58 - (i % 4) * .025,
  z: 0,
}));
const follow = () => {
  const track = createHandContinuity();
  return (frames: ReturnType<typeof hand>[], labels: ReturnType<typeof label>[], time: number) => track(frames, frames, labels, time);
};

it("keeps the identities even with reordered output", () => {
  const track = follow(), a = hand(.2), b = hand(.8);
  expect(track([a,b],[label("Left"),label("Right")],100)).toEqual({});
  expect(track([b,a],[label("Right"),label("Left")],200)).toEqual({});
  expect(track([a,b],[label("Left"),label("Right")],300)).toEqual({Left:a,Right:b});
  expect(track([a,b],[label("Right"),label("Left")],400)).toEqual({});
  expect(track([b],[label("Left")],500)).toEqual({});
  expect(track([a,b],[label("Left"),label("Right")],600)).toEqual({});
  expect(track([b,a],[label("Right"),label("Left")],700)).toEqual({});
  expect(track([a,b],[label("Left"),label("Right")],800)).toEqual({Left:a,Right:b});
});

it("allows two grips to meet when the wrists are distinguishable", () => {
  const track = follow(), a = hand(.25,.5), b = hand(.75,.51);
  const next = (t:number) => track([a,b],[label("Left"),label("Right")],t);
  expect(next(100)).toEqual({});
  expect(next(200)).toEqual({});
  expect(next(300)).toEqual({Left:a,Right:b});
  expect(track([hand(.47),hand(.53)],[label("Left"),label("Right")],400)).toEqual({});
});

it("drops a missing or low-confidence hand; the other remains independent", () => {
  const track = follow(), a = hand(.20), b = hand(.7);
  const next = (t:number) => track([a,b],[label("Left"),label("Right")],t);
  next(100); next(200); next(300);
  expect(track([a,b],[label("Left",.54),label("Right")],400)).toEqual({Right:b});
  expect(track([b],[label("Right")],500)).toEqual({Right:b});
  expect(next(600)).toEqual({Right:b});
  expect(next(700)).toEqual({Right:b});
  expect(next(800)).toEqual({Left:a,Right:b});
  expect(next(1400)).toEqual({});
});

it("rejects absent or degenerate 3D estimates even if screen labels are strong", () => {
  const track = createHandContinuity();
  const a = hand(.2);
  const malformed = Array.from({length:21},()=>({x:0,y:0,z:0}));
  for (const t of [100,200,300]) {
    expect(track([a],[],[label("Left")],t)).toEqual({});
    expect(track([a],[malformed],[label("Left")],t+1)).toEqual({});
  }
});
