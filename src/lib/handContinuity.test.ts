import { expect, it } from "vitest";
import { createHandContinuity } from "./handContinuity";
const hand = (x: number) => Array.from({ length: 21 }, () => ({x,y:.5,z:0}));
const label = (categoryName: string, score = .95) => [{categoryName,score}];
it("does not swap sides when the detector changes array order or flips labels", () => {
  const follow = createHandContinuity(), a = hand(.2), b = hand(.8);
  expect(follow([a,b],[label("Left"),label("Right")],100)).toEqual({});
  expect(follow([b,a],[label("Right"),label("Left")],200)).toEqual({Left:a,Right:b});
  expect(follow([a,b],[label("Right"),label("Left")],300)).toEqual({});
  expect(follow([a,b],[label("Left"),label("Right")],400)).toEqual({});
  expect(follow([a,b],[label("Left"),label("Right")],500)).toEqual({Left:a,Right:b});
});
it("clears absent, overlapping and low confidence frames, then reacquires measurements", () => {
  const follow = createHandContinuity(), a = hand(.45), b = hand(.48);
  expect(follow([a,b],[label("Left"),label("Right")],100)).toEqual({});
  expect(follow([a,b],[label("Left"),label("Right")],200)).toEqual({});
  expect(follow([a],[label("Left",.55)],300)).toEqual({});
  expect(follow([a],[label("Left")],400)).toEqual({});
  expect(follow([a],[label("Left")],500)).toEqual({Left:a});
  expect(follow([],[],600)).toEqual({});
  expect(follow([a],[label("Left")],700)).toEqual({});
  expect(follow([a],[label("Left")],800)).toEqual({Left:a});
});
