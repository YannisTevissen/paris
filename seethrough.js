import * as THREE from "./vendor/three.module.js";

// Cutting away what stands between the lens and the rider.
// Leaves open in a soft tunnel round the line of sight. A trunk is never sawn
// through: it thins out evenly from foot to fork and keeps its outline. People
// go as a whole and come back as a whole. And whatever comes right in front of
// the lens is gone before it can fill the picture.
// It works in the picture alone. Shadows are cast by other materials, and a
// puddle looks from another place than the lens, so both keep the whole thing.
const { clamp } = THREE.MathUtils;
const MOST = 6, // trunks and people in the way at one time
  LEFT = 0.25; // what is left of a trunk: one sample of four
const view = {
  seeLens: { value: new THREE.Vector4() }, // where the lens is, and how far the rider
  seeAt: { value: new THREE.Vector4() }, // the rider in the picture: middle, and one over the half size
  seeWay: { value: Array.from({ length: MOST }, () => new THREE.Vector4()) }, // what stands in the way: x, z, radius, how much of it is left
  seeSamples: { value: 0 }, // to a pixel
};

// `leaves`: does it open in the tunnel? Yes, no, or a GLSL expression for a
// material that is both wood and leaves.
export function seeThrough(material, { leaves = false } = {}) {
  if (material.userData.seeThrough) return material;
  material.userData.seeThrough = true;
  const before = material.onBeforeCompile,
    // Three tells programs apart by the text of this very hook.
    own = material.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey,
    key = own ? before.toString() : material.customProgramCacheKey;
  material.customProgramCacheKey = function () {
    return (own ? key : key.call(this)) + "|see" + leaves;
  };
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    Object.assign(shader.uniforms, view);
    // From the clip space back to the ground plan, whatever moved the vertex.
    shader.vertexShader = atEnd(
      "varying vec3 vSee;varying vec2 vSeePlan;\n" + shader.vertexShader,
      `vSee=gl_Position.xyw;
 vSeePlan=(cameraPosition+transpose(mat3(viewMatrix))*vec3((vSee.xy+vec2(projectionMatrix[2][0],projectionMatrix[2][1])*vSee.z)/vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-vSee.z)).xz;`
    );
    shader.fragmentShader = atEnd(
      shader.fragmentShader.replace(
        /void\s+main\s*\(\s*(void)?\s*\)\s*\{/,
        `varying vec3 vSee;varying vec2 vSeePlan;uniform vec4 seeLens,seeAt,seeWay[${MOST}];uniform float seeSamples;
void main() {
 float seen=1.;
 if(seeLens.w>0.&&distance(cameraPosition,seeLens.xyz)<.01){
  if(${leaves}){
   vec2 off=(vSee.xy/vSee.z-seeAt.xy)*seeAt.zw;
   seen=min(smoothstep(1.8,3.,vSee.z),max(smoothstep(.7,1.3,length(off)),smoothstep(seeLens.w-1.15,seeLens.w-.55,vSee.z)));
  }else{
   // Whatever should have gone before it came this close.
   seen=smoothstep(.35,.7,vSee.z);
   for(int i=0;i<${MOST};i++)if(distance(vSeePlan,seeWay[i].xy)<seeWay[i].z){
    float rim=0.;
#ifndef FLAT_SHADED
    rim=1.-abs(dot(normalize(vNormal),normalize(vViewPosition)));
#endif
    seen=min(seen,seeWay[i].w*(1.+3.*rim*rim*rim));
   }
  }
  float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float steps=1.;
#ifdef ALPHA_TO_COVERAGE
  steps=max(seeSamples,1.);
#endif
  // Four samples to a pixel make this a real veil: grain only between two of its
  // steps, and none on what stays. With fewer, what stays would be nothing but
  // grain, and that may not stand there: it goes, but for its outline.
  if(steps<4.&&!(${leaves}))seen=smoothstep(${LEFT.toFixed(2)},1.,seen);
  seen=floor(seen*steps+grain);
  if(seen<=0.)discard;
  seen=min((seen+.1)/steps,1.);
 }`
      ),
      "gl_FragColor.a*=seen;"
    );
  };
  material.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget();
    view.seeSamples.value = target ? target.samples : renderer.getContextAttributes().antialias * 4;
  };
  material.needsUpdate = true;
  return material;
}
function atEnd(source, line) {
  const end = source.lastIndexOf("}");
  return source.slice(0, end) + line + "\n}";
}

// Once a frame, when the lens has found its place. `near` lists the posts, trunks
// and people round about.
const middle = new THREE.Vector3(),
  facing = new THREE.Vector3(),
  HALF = [1.05, 1.15]; // what has to stay in sight round the rider, in metres
export function aimThrough(dt, camera, rider, near) {
  camera.updateMatrixWorld();
  middle.copy(rider).applyMatrix4(camera.matrixWorldInverse);
  const depth = -middle.z,
    P = camera.projectionMatrix.elements;
  view.seeLens.value.set(...camera.position, depth > 0.3 ? depth : 0);
  camera.getWorldDirection(facing);
  makeWay(dt, camera.position, rider, near);
  if (depth <= 0.3) return;
  middle.applyMatrix4(camera.projectionMatrix);
  view.seeAt.value.set(middle.x, middle.y, depth / (P[0] * HALF[0]), depth / (P[5] * HALF[1]));
}

// Who and what stands on the line from the lens to the rider, and how much of
// it is left: a person nothing, a trunk or a post a quarter.
const inTheWay = new Map(),
  QUICK = 4, // it takes a quarter of a second to go, and to come back
  EARLY = 0.2, // seconds: so it sets off before it is in the way
  last = { lens: new THREE.Vector3(), rider: new THREE.Vector3() },
  soon = { lens: new THREE.Vector3(), rider: new THREE.Vector3() };
function makeWay(dt, lens, rider, near) {
  // A cut or a jump across the map says nothing about where things are going.
  const on = dt > 0 && last.lens.distanceTo(lens) < 40 * dt ? EARLY / dt : 0;
  soon.lens.subVectors(lens, last.lens).multiplyScalar(on).add(lens);
  soon.rider.subVectors(rider, last.rider).multiplyScalar(on).add(rider);
  last.lens.copy(lens);
  last.rider.copy(rider);
  for (const o of near) if (stands(o, lens, rider) || (on && stands(o, soon.lens, soon.rider))) mark(o, o.actor ? 0 : LEFT);
  // Who walks arm in arm goes arm in arm.
  for (const [o, one] of inTheWay) {
    if (!one.wanted || !o.actor) continue;
    for (const p of near) if (p.actor && Math.hypot(p.x - o.x, p.z - o.z) < 0.85 && !inTheWay.get(p)?.wanted && ahead(p, lens, rider) < 0.9) mark(p, 0);
  }
  let n = 0;
  for (const [o, one] of inTheWay) {
    const step = QUICK * dt;
    one.left = clamp(one.wanted ? Math.max(one.least, one.left - step) : one.left + step, 0, 1);
    one.wanted = false;
    if (one.left === 1) inTheWay.delete(o);
    else if (n < MOST) view.seeWay.value[n++].set(o.x, o.z, o.actor ? Math.max(0.5, o.radius * 2.2) : o.radius + 0.35, one.left * one.left * (3 - 2 * one.left));
  }
  while (n < MOST) view.seeWay.value[n++].z = 0;
}
function mark(o, least) {
  if (!inTheWay.has(o)) inTheWay.set(o, { left: 1 });
  Object.assign(inTheWay.get(o), { least, wanted: true });
}
// How far along the way to the rider: 0 at the lens, 1 where he is.
function ahead(o, lens, rider) {
  const dx = rider.x - lens.x,
    dz = rider.z - lens.z;
  return ((o.x - lens.x) * dx + (o.z - lens.z) * dz) / (dx * dx + dz * dz || 1);
}
function stands(o, lens, rider) {
  const x = o.x - lens.x,
    z = o.z - lens.z;
  if (Math.abs(x) > 14 || Math.abs(z) > 14) return false;
  // Right in front of the lens it goes, wherever the rider is.
  if (Math.hypot(x, z) < o.radius + (inTheWay.has(o) ? 1.3 : 1) && x * facing.x + z * facing.z > -o.radius && o.h > lens.y - 0.6) return true;
  const t = ahead(o, lens, rider);
  if (t < 0.02 || t > 0.95) return false;
  const aside = Math.hypot(x - (rider.x - lens.x) * t, z - (rider.z - lens.z) * t),
    // Once it has made way it does not come back for a hair's breadth.
    wide = o.radius + 0.15 + 0.3 * t + (inTheWay.has(o) ? 0.25 : 0);
  return aside < wide && lens.y + (rider.y + 0.4 - lens.y) * t < o.h + 0.4 * t + 0.3;
}
