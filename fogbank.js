// Winter fog lies in a layer over the river and the gardens: thick at the foot of the hill, thin on
// the terrace, with a soft and uneven top from which the tower stands out. How much of it a ray
// crosses has an exact answer, so walls, trees, lamps and the sky behind them all agree.
// Shared by reference with every material, like the rest of the haze.
// How much a metre takes at its thickest, the height at which it has halved, how softly it ends, a clock.
export const bank = new Float32Array([0, -2, 14, 0]);
// The floodlit tower lights the fog around it: where it stands, and how brightly.
export const lampGlow = new Float32Array([0, -620, 0]);
const THICK = 0.021;
export function layFog(amount, now, night) {
  bank[0] = THICK * amount;
  bank[3] = now % 36000;
  lampGlow[2] = night * amount;
}
// What a metre of it takes at this height.
export const fogAt = (y) => bank[0] / (1 + Math.exp((y - bank[1]) / bank[2]));

// The top depends on the bearing alone, never on what is being drawn. A thing and the sky beside
// it therefore look through the same fog, and no outline can show.
export const BANK = `uniform vec4 hazeBank;uniform vec3 hazeLamp;
 float bankTop(vec3 dir){vec2 a=cameraPosition.xz+dir.xz*150.,b=cameraPosition.xz+dir.xz*430.;float t=hazeBank.w;
  // Overhead it lies even: from below, waves would show as rays across the sky.
  return hazeBank.y+hazeBank.z*(1.-.9*smoothstep(.12,.42,dir.y))*(.34*sin(a.x*.043+t*.13+1.7*sin(a.y*.031-t*.07+dir.y*5.))+.3*sin(b.x*.036-t*.06+2.1*sin(b.y*.017+t*.05-dir.y*8.))+.16*sin(b.x*.097+t*.1+dir.y*17.));}
 float bankOver(float y,float top){return hazeBank.z*log(1.+exp((top-y)/hazeBank.z));}
 float bankDepth(vec3 ray){if(hazeBank.x<=0.)return 0.;
  float reach=length(ray),y=cameraPosition.y,top=bankTop(ray/reach);
  return hazeBank.x*reach*(abs(ray.y)<.05?1./(1.+exp((y-top)/hazeBank.z)):(bankOver(y,top)-bankOver(y+ray.y,top))/ray.y);}
 // All of it in this direction, out into the open sky.
 float bankBeyond(vec3 dir){return hazeBank.x<=0.?0.:hazeBank.x*bankOver(cameraPosition.y,bankTop(dir))/max(.003,dir.y);}
 vec3 bankGlow(vec3 dir,float full){if(hazeLamp.z<=0.)return vec3(0.);
  vec2 to=hazeLamp.xy-cameraPosition.xz;float level=max(.05,length(dir.xz)),run=dot(dir.xz,to)/level;
  if(run<=0.)return vec3(0.);
  float off=abs(dir.x*to.y-dir.z*to.x)/level,high=cameraPosition.y+dir.y/level*run;
  return vec3(1.,.55,.2)*hazeLamp.z*full*full*full*(.13/(1.+off*off/4200.)+.05*exp(-off/210.))*smoothstep(-70.,10.,high)*(1.-smoothstep(40.,340.,high));}`;
