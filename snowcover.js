import * as THREE from "./vendor/three.module.js";
import { pavement } from "./pavement.js";
import { buildCaps, capMaterial, showCaps } from "./snowcaps.js";

// Snow that has settled. Every lit material asks the same three questions: does
// this spot face up, can the sky see it, and how much has fallen. What lies there
// is thickest in the middle of flat tops and breaks into patches on slopes.
//
// A material can opt out or explain itself through a define:
//   SNOW_FREE   none at all: glass, tyres, water, and the ground, which has its own
//   SNOW_RIDES  it moves, so the pattern must travel with it and not swim
//   SNOW_KEEP   an expression from 0 to 1, how much of it stays on
//   SNOW_CAP    it is snow, see snowcaps.js
const PLOT = { x: -232, z: -242, w: 464, d: 556 }, // metres seen by the map of roofs
  SIZE = 2048,
  FULL = 0.88; // pavement.weatherFilm.z when nothing more can lie
const NOWHERE = -1000;

const bare = new THREE.DataTexture(new Float32Array([NOWHERE, NOWHERE, 0, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType);
bare.needsUpdate = true;
const shared = {
  snowFilm: pavement.weatherFilm,
  // Height of the highest solid thing and of the highest crown over each spot.
  snowRoof: { value: bare },
  snowPlot: { value: new THREE.Vector4(PLOT.x, PLOT.z + PLOT.d, 1 / PLOT.w, -1 / PLOT.d) },
};

// How much of the falling snow gets here: none under a roof, some under a tree.
const REACH = `float snowReach(vec3 p){
 vec2 at=(p.xz-snowPlot.xy)*snowPlot.zw;
 if(max(abs(at.x-.5),abs(at.y-.5))>.499)return 1.;
 vec2 e=.27*snowPlot.zw,f=vec2(e.x,-e.y)*.6;
 vec4 roof=vec4(textureLod(snowRoof,at+e,0.).r,textureLod(snowRoof,at-e,0.).r,textureLod(snowRoof,at+f,0.).r,textureLod(snowRoof,at-f,0.).r);
 float crown=textureLod(snowRoof,at,0.).g-p.y;
 return dot(1.-smoothstep(.3,.75,roof-p.y),vec4(.25))*(1.-.68*smoothstep(1.2,4.5,crown));
}`;

const C = THREE.ShaderChunk;
C.logdepthbuf_pars_vertex += `
#ifdef SNOW_RIDES
 varying vec3 vSnowAt;
#endif`;
C.logdepthbuf_vertex += `
#ifdef SNOW_RIDES
 vSnowAt=position;
#endif`;
C.lights_pars_begin += `
#ifndef SNOW_FREE
uniform vec3 snowFilm;
#ifdef SNOW_RIDES
 varying vec3 vSnowAt;
#else
uniform highp sampler2D snowRoof;uniform vec4 snowPlot;
${REACH}
#endif
#endif`;

// `snowA` is how white this pixel is.
const LIE = (rough) => `
float snowA=0.;
#ifndef SNOW_FREE
if(snowFilm.z>.004){
 mat3 snowOut=transpose(mat3(viewMatrix));
 vec3 snowP=cameraPosition-snowOut*vViewPosition;
 float snowUp=(snowOut*normal).y,snowPx=length(fwidth(snowP)),snowKeep=1.;
#ifdef SNOW_KEEP
 snowKeep=SNOW_KEEP;
#elif defined(SNOW_RIDES)
 // What moves shakes some of it off.
 snowKeep=.85;
#endif
#ifdef SNOW_RIDES
 vec3 snowQ=vSnowAt;
#else
 vec3 snowQ=snowP;
 #ifndef SNOW_CAP
 if(snowUp>.2)snowKeep*=snowReach(snowP);
 #endif
#endif
 // Drifts, clumps and crumbs, each let go once it is smaller than a pixel.
 vec2 snowG=snowQ.xz+snowQ.y*vec2(.41,.73);
 float lumps=.5*cloudNoise(snowG*1.7)+.3*mix(cloudNoise(snowG*6.1+3.7),.5,smoothstep(.06,.2,snowPx))+.2*mix(cloudNoise(snowG*27.),.5,smoothstep(.014,.045,snowPx));
 float level=smoothstep(.22,.9,snowUp);
 float depth=min(1.,snowFilm.z*${(1 / FULL).toFixed(4)})*snowKeep*level*1.1-mix(.86,.3,level)*lumps;
 snowA=smoothstep(.03,.13+2.*min(.1,snowPx),depth);
#ifdef SNOW_CAP
 snowA=1.;depth=.5;
#endif
 // The rim of a patch is a slope that catches or loses the light.
 vec3 snowN=normalize(mix(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz,.45*snowA*level));
 float bank=.055*smoothstep(0.,.32,depth)+.012*lumps;
 vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,snowN),r2=cross(snowN,sx);
 float det=dot(sx,r1),near=1.-smoothstep(.012,.05,snowPx);
 vec3 bend=sign(det)*(dFdx(bank)*r1+dFdy(bank)*r2)*near;
 // Seen edge-on a face has no slope to bend: never normalise nothing.
 snowN=normalize((abs(det)+1e-9)*snowN-clamp(bend,-abs(det)*.55,abs(det)*.55));
 diffuseColor.rgb*=1.-.24*smoothstep(-.09,.03,depth)*(1.-snowA)*near;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.79,.845,.915)*(.93+.1*lumps),snowA);
 if(snowA>0.)normal=normalize(mix(normal,snowN,snowA)+1e-5);
${rough ? ` // Here and there a crystal lies flat enough to flash back at the sun.
 float grain=1.-smoothstep(.002,.007,snowPx),fleck=grain>0.?cloudHash(floor(snowG*170.)):0.;
 fleck=step(.988,fleck)*grain*snowA;
 roughnessFactor=mix(mix(roughnessFactor,.93,snowA),.22,fleck);metalnessFactor*=1.-snowA;
 normal=normalize(normal+fleck*.5*(vec3(fract(fleck*7.),fract(snowG*91.))-.5));` : ""}
 totalEmissiveRadiance*=1.-.85*snowA;
}
#endif
`;
C.lights_physical_fragment =
  LIE(true) +
  C.lights_physical_fragment +
  `
#ifdef USE_CLEARCOAT
 material.clearcoat*=1.-snowA;
#endif
#ifdef USE_SHEEN
 material.sheenColor*=1.-snowA;
#endif
`;
C.lights_lambert_fragment = LIE(false) + C.lights_lambert_fragment;

const never = /glass|tyre|water|bulb|lens|led|tail|screen|windows|posters|street cards|ironwork|opacity/i;
// Called for each material before it is first compiled.
export function takesSnow(object, m) {
  if (!m.isMeshStandardMaterial && !m.isMeshLambertMaterial) return;
  if (m.transparent || m.userData.ground || m.userData.snow === false || never.test(m.name)) return void (m.defines = { ...m.defines, SNOW_FREE: "" });
  if (object.isSkinnedMesh || object.isBatchedMesh) m.defines = { ...m.defines, SNOW_RIDES: "" };
}
export const snowUniforms = (shader) => Object.assign(shader.uniforms, shared);

// One look straight down at everything that stands still, kept for good. Solid
// things go in the first channel, tree crowns in the second. A few of them per
// frame, so that the first flakes do not cost a hitch.
function* surveyRoofs(renderer, still, trees) {
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }),
    top = 600,
    eye = new THREE.OrthographicCamera(-PLOT.w / 2, PLOT.w / 2, PLOT.d / 2, -PLOT.d / 2, 1, 1400),
    plan = new THREE.Scene();
  eye.position.set(PLOT.x + PLOT.w / 2, top, PLOT.z + PLOT.d / 2);
  eye.up.set(0, 0, -1);
  eye.lookAt(eye.position.x, 0, eye.position.z);
  eye.updateMatrixWorld();
  const ink = (channel) =>
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      depthTest: false,
      vertexShader: `varying float high;void main(){\n#include <begin_vertex>\n#include <project_vertex>\nhigh=${top.toFixed(1)}+mvPosition.z;}`,
      fragmentShader: `varying float high;void main(){gl_FragColor=${channel ? `vec4(${NOWHERE}.,high,0.,1.)` : `vec4(high,${NOWHERE}.,0.,1.)`};}`,
    });
  const solid = ink(0),
    leafy = ink(1);
  const copies = still.map((o) => {
    const copy = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, solid, 0) : new THREE.Mesh(o.geometry, solid);
    if (o.isInstancedMesh) Object.assign(copy, { instanceMatrix: o.instanceMatrix, count: o.count });
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(o.matrixWorld);
    copy.frustumCulled = false;
    copy.userData.corners = (o.geometry.index ?? o.geometry.attributes.position).count * (o.isInstancedMesh ? o.count : 1);
    return copy;
  });
  // A crown is a dome, so that its own outer leaves still see the sky.
  const crowns = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), leafy, trees.length),
    at = new THREE.Matrix4();
  trees.forEach(({ x, z, y, scale = 1 }, i) => crowns.setMatrixAt(i, at.makeScale(4.3 * scale, 6 * scale, 4.3 * scale).setPosition(x, y + 6 * scale, z)));
  crowns.frustumCulled = false;
  copies.push(crowns);

  // Whatever is drawn between two yields leaves the renderer as it was.
  const aside = (work) => {
    const before = renderer.getRenderTarget(),
      auto = renderer.autoClear;
    renderer.setRenderTarget(target);
    renderer.autoClear = false;
    const result = work();
    renderer.autoClear = auto;
    renderer.setRenderTarget(before);
    return result;
  };
  // Both shaders first, off to the side, one of each kind of mesh.
  let ready = false;
  plan.add(crowns, ...[copies.find((o) => !o.isInstancedMesh), copies.find((o) => o.isInstancedMesh && o !== crowns)].filter(Boolean));
  aside(() => {
    // Not through the clear colour, which three.js believes it alone sets.
    const gl = renderer.getContext();
    renderer.state.buffers.color.setMask(true);
    gl.clearBufferfv(gl.COLOR, 0, [NOWHERE, NOWHERE, 0, 1]);
    return renderer.compileAsync(plan, eye);
  }).then(() => (ready = true), () => (ready = true));
  while (!ready) yield "frame";
  while (copies.length) {
    plan.clear();
    for (let corners = 0; copies.length && plan.children.length < 24 && corners < 4e5; ) {
      const copy = copies.pop();
      corners += copy.userData.corners ?? 0;
      plan.add(copy);
    }
    aside(() => renderer.render(plan, eye));
    yield "frame";
  }
  crowns.geometry.dispose();
  crowns.dispose();
  solid.dispose();
  leafy.dispose();
  shared.snowRoof.value = target.texture;
}

// Everything solid that never moves. `moving` are groups that do.
function standing(scene, moving) {
  const aside = new Set(),
    still = [];
  for (const group of moving) group.traverse((o) => aside.add(o));
  scene.updateMatrixWorld();
  scene.traverse((o) => {
    const m = o.material;
    if (!o.isMesh || o.isSkinnedMesh || o.isBatchedMesh || aside.has(o) || !m?.isMeshStandardMaterial) return;
    if (m.transparent || m.alphaTest > 0 || m.alphaToCoverage || o.geometry.isInstancedBufferGeometry) return;
    if (!o.isInstancedMesh || o.instanceMatrix.usage !== THREE.DynamicDrawUsage) still.push(o);
  });
  return still;
}

// Call before applyClouds, so that the caps get their light like everything else.
// The survey waits for the first flakes, as most rides never need it, and the
// caps are laid a few milliseconds at a time while the first of it comes down.
export function settling(renderer, scene, trees, moving) {
  const caps = new THREE.Group(),
    raised = { value: 0 },
    material = capMaterial(raised, { ...shared, glsl: REACH });
  // One empty triangle, so that the shader is ready before the ride.
  const seed = new THREE.Mesh(new THREE.BufferGeometry(), material);
  for (const [name, size] of [["position", 3], ["normal", 3], ["rise", 1]]) seed.geometry.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(3 * size), size));
  seed.geometry.computeBoundingSphere();
  seed.receiveShadow = true;
  caps.add(seed);
  caps.name = "snow caps";
  scene.add(caps);
  let work = null,
    age = 0;
  function* lay() {
    const still = standing(scene, [...moving, caps]);
    yield "frame";
    yield* surveyRoofs(renderer, still, trees);
    yield* buildCaps(still.filter((o) => !o.isInstancedMesh && !o.material.userData.ground && !never.test(o.material.name)), material, caps);
  }
  return (lying, dt, eye) => {
    if (!work && lying > 0) work = lay();
    // The survey asks for a frame of its own each time, the caps share four milliseconds.
    if (work?.next) for (const end = performance.now() + 4; performance.now() < end; ) {
      const { done, value } = work.next();
      if (done) work = true;
      if (done || value === "frame") break;
    }
    if (work === true) age = Math.min(1, age + dt / 4);
    raised.value = lying * age;
    showCaps(caps, eye, raised.value > 0.1);
  };
}
