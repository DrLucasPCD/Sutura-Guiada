import { describe, expect, it } from "vitest";
import { measurePosture, medianBaseline, type Landmark } from "./posture";
const pt=(x:number,y:number,visibility=1):Landmark=>({x,y,visibility});
describe("posture in the image",()=>{
  it("never reports absent or clipped shoulders",()=>{
    expect(measurePosture([],1)).toBeNull();
    const p=[] as Landmark[];p[11]=pt(.3,.3);p[12]=pt(.6,-.1);expect(measurePosture(p,1)).toBeNull();
  });
  it("supports seated geometry with optional hips and elbows",()=>{
    const p=[] as Landmark[];
    p[11]=pt(.3,.2);p[12]=pt(.6,.2);p[13]=pt(.3,.4);p[15]=pt(.4,.4);p[23]=pt(.3,.8,.2);
    expect(measurePosture(p,1)).toEqual({shoulders:0,torso:undefined,leftElbow:90,rightElbow:undefined});
    p[23]=pt(.3,.8);p[24]=pt(.6,.8);expect(measurePosture(p,1)?.torso).toBeCloseTo(0);
  });
  it("does not reject a naturally tilted pose; calibrates from repeated samples",()=>{
    const p=[] as Landmark[];p[11]=pt(.3,.2);p[12]=pt(.6,.28);
    const pose=measurePosture(p,1)!;
    expect(pose.shoulders).toBeLessThan(-10);
    expect(medianBaseline([pose])).toBeNull();
    expect(medianBaseline(Array.from({length:8},()=>pose))).toMatchObject({shoulders:pose.shoulders});
  });
});
