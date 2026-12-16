export type Landmark = {x: number; y: number; visibility?: number; presence?: number};
const usable = (p?: Landmark): p is Landmark => Boolean(p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && (p.visibility ?? 0) >= .65 && (p.presence ?? 1) >= .65);
export type Posture = { shoulders: number; torso?: number; leftElbow?: number; rightElbow?: number };
export function measurePosture(points: readonly Landmark[], aspect: number): Posture | null {
  const l=points[11],r=points[12],lh=points[23],rh=points[24];
  if (!usable(l) || !usable(r) || !Number.isFinite(aspect) || aspect <= 0) return null;
  const width=Math.abs(l.x-r.x)*aspect;
  if(width < .10) return null;
  const degrees=(y:number,x:number)=>Math.atan2(y,x)*180/Math.PI;
  const pose: Posture={shoulders:degrees(l.y-r.y,width)};
  if(usable(lh)&&usable(rh)){
    const rise=(lh.y+rh.y-l.y-r.y)/2;
    if(rise > .10) pose.torso=degrees((l.x+r.x-lh.x-rh.x)*aspect/2,rise);
  }
  function elbow(shoulder: Landmark, e?: Landmark,w?: Landmark){
    if(!usable(e)||!usable(w))return undefined;
    const ax=(shoulder.x-e.x)*aspect,ay=shoulder.y-e.y,bx=(w.x-e.x)*aspect,by=w.y-e.y;
    const lengths=Math.hypot(ax,ay)*Math.hypot(bx,by);
    if(lengths < .007)return undefined;
    return Math.acos(Math.min(1,Math.max(-1,(ax*bx+ay*by)/lengths)))*180/Math.PI;
  }
  pose.leftElbow=elbow(l,points[13],points[15]); pose.rightElbow=elbow(r,points[14],points[16]);
  return pose;
}
export function medianBaseline(samples: readonly Posture[]): Posture | null {
  if(samples.length < 6)return null;
  const middle=(key:keyof Posture)=>{const a=samples.map(s=>s[key]).filter((v):v is number=>v!==undefined).sort((a,b)=>a-b);return a.length>=6?a[Math.floor(a.length/2)]:undefined;};
  return {shoulders:middle('shoulders')!,torso:middle('torso'),leftElbow:middle('leftElbow'),rightElbow:middle('rightElbow')};
}
