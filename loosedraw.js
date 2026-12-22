import * as THREE from "./vendor/three.module.js";
import { looseSheet } from "./looseprint.js";
import { MODELS, sculpt } from "./loosemodels.js";

// One material for everything. Each copy brings two texels: its colour and
// dirt, then a seed, how dented it is and how wet the ground has made it.
export function looseMaterial(sheet, copies) {
  const m = new THREE.MeshStandardMaterial({ ...sheet, alphaTest: 0.42, bumpScale: 1.1, roughness: 1, metalness: 1 });
  m.name = "loose";
  m.onBeforeCompile = (shader) => {
    shader.uniforms.copies = { value: copies };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec4 tone, surf;
uniform highp sampler2D copies;
varying vec4 vTone, vSurf;
varying vec3 vSpot, vOut;
flat varying vec4 vOwn, vKind;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
int own = int(getIndirectIndex(gl_DrawID)) * 2, wide = textureSize(copies, 0).x;
vOwn = texelFetch(copies, ivec2(own % wide, own / wide), 0);
vKind = texelFetch(copies, ivec2((own + 1) % wide, (own + 1) / wide), 0);
vTone = tone; vSurf = surf; vSpot = position; vOut = normal;
// Card gives way where it was hit: corners fold in, faces buckle.
if (vKind.y > 0.) {
  vec3 k = vec3(vKind.x * 7., vKind.x * 13., vKind.x * 3.);
  float hit = sin(position.x * 17. + k.x) * sin(position.y * 19. + k.y) * sin(position.z * 15. + k.z);
  transformed -= normal * vKind.y * (.012 + .055 * max(0., hit));
}`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec4 vTone, vSurf;
varying vec3 vSpot, vOut;
flat varying vec4 vOwn, vKind;
float lsHash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float lsNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(lsHash(i), lsHash(i + vec3(1,0,0)), f.x), mix(lsHash(i + vec3(0,1,0)), lsHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(lsHash(i + vec3(0,0,1)), lsHash(i + vec3(1,0,1)), f.x), mix(lsHash(i + vec3(0,1,1)), lsHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float lsWear, lsDirt;`
      )
      .replace(
        "#include <map_fragment>",
        `vec4 ink = mix(vec4(1.), texture2D(map, vMapUv), step(.5, vTone.a));
diffuseColor.a = ink.a;
ink.rgb /= max(ink.a, .01);
// Red ink, and whatever is marked as painted, takes the colour of this copy.
if (vSurf.z > .5) {
  float base = min(ink.g, ink.b);
  ink.rgb = vTone.a > .5 ? vec3(base) + vOwn.rgb * max(0., ink.r - base) : ink.rgb * vOwn.rgb;
}
diffuseColor.rgb = ink.rgb * vTone.rgb * vTone.rgb;
vec3 at = vSpot + vKind.x * 5.;
float broad = lsNoise(at * 7.), fine = lsNoise(at * 46.), grit = lsNoise(at * 190.);
diffuseColor.rgb *= .84 + .22 * broad + .1 * fine;
// Sun and rain take the colour out in patches.
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3, .5, .2))) * 1.08, (.08 + .22 * broad) * vOwn.a);
// Corners rub through first, then grime from the ground up and dust from above.
lsWear = smoothstep(.45, .8, vSurf.w * (.55 + .5 * fine + .35 * broad)) * (.4 + .6 * vOwn.a);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 1.5 + .04, vec3(.36, .34, .31), .45), lsWear * .8);
float low = 1. - smoothstep(0., .34, vSpot.y + .12 * broad);
float scuff = smoothstep(.62, .8, lsNoise(at * vec3(9., 74., 9.))) * smoothstep(.45, .7, broad);
lsDirt = vOwn.a * clamp(low * (.45 + .75 * fine) + .6 * smoothstep(.45, .8, broad) * fine + .55 * scuff + .25 * smoothstep(.7, .9, grit), 0., 1.);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.105, .088, .068), lsDirt * .62);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .38, .32), vOwn.a * .2 * smoothstep(.75, 1., vOut.y) * (.4 + .6 * broad));`
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(vSurf.x * (.84 + .3 * fine) + lsWear * .18 + lsDirt * .35, .06, 1.);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vSurf.y * (1. - .8 * lsDirt);")
      .replace("#include <normal_fragment_maps>", "if (vTone.a > .5) {\n#include <normal_fragment_maps>\n}");
  };
  return m;
}

// Every loose thing in one batch: one draw call, each copy with its own place,
// colour, dirt and level of detail. Copies at rest cost nothing to keep.
export class LooseBatch {
  constructor(room) {
    const shapes = Object.keys(MODELS).map((name) => [name, sculpt(name, true), sculpt(name, false)]);
    const total = (pick) => shapes.reduce((n, [, a, b]) => n + pick(a) + pick(b), 0);
    const side = Math.ceil(Math.sqrt(room * 2) / 2) * 2;
    this.own = new THREE.DataTexture(new Float32Array(side * side * 4), side, side, THREE.RGBAFormat, THREE.FloatType);
    const mesh = (this.mesh = new THREE.BatchedMesh(
      room,
      total((g) => g.attributes.position.count),
      total((g) => g.index.count),
      looseMaterial(looseSheet(), this.own)
    ));
    this.kinds = {};
    for (const [name, fine, plain] of shapes) this.kinds[name] = [mesh.addGeometry(fine), mesh.addGeometry(plain)];
    mesh.sortObjects = false;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = "loose things";
    // Static: keep it out of the merge at start-up. Far: the ray-traced photo
    // cannot read batches, and would pile every model on the spawn point.
    Object.assign(mesh.userData, { static: true, far: true });
    this.copies = [];
    this.x = this.z = 1e9;
    mesh.onBeforeRender = (renderer, scene, camera, ...rest) => {
      this.look(camera.matrixWorld.elements);
      THREE.BatchedMesh.prototype.onBeforeRender.call(mesh, renderer, scene, camera, ...rest);
    };
  }
  // reach: seen up to this far. detail: seen in full up to this near.
  add(kind, { tint = "#ffffff", dirt = 0.5, seed = 0, dent = 0, reach = 90, detail = 16 } = {}) {
    const c = { id: this.mesh.addInstance(this.kinds[kind][1]), kind, reach, detail, fine: false, shown: true, on: true, m: new THREE.Matrix4() };
    this.copies[c.id] = c;
    const t = new THREE.Color(tint);
    this.own.image.data.set([t.r, t.g, t.b, dirt, seed, dent, 0, 0], c.id * 8);
    this.own.needsUpdate = true;
    return c;
  }
  dent(c, amount) {
    this.own.image.data[c.id * 8 + 5] = amount;
    this.own.needsUpdate = true;
  }
  place(c, matrix) {
    c.m.copy(matrix);
    this.mesh.setMatrixAt(c.id, matrix);
  }
  show(c, on) {
    c.on = on;
    this.choose(c);
  }
  // Pick the copies worth drawing, and how finely, when the eye has moved.
  // Across the ground only, so that the mirrored eye of a puddle agrees.
  look(eye) {
    if (Math.hypot(eye[12] - this.x, eye[14] - this.z) < 1) return;
    this.x = eye[12];
    this.z = eye[14];
    for (const c of this.copies) this.choose(c);
  }
  choose(c) {
    const d = Math.hypot(c.m.elements[12] - this.x, c.m.elements[14] - this.z),
      shown = c.on && d < c.reach * (c.shown ? 1.04 : 1),
      fine = d < c.detail * (c.fine ? 1.1 : 1);
    if (shown !== c.shown) this.mesh.setVisibleAt(c.id, (c.shown = shown));
    if (fine !== c.fine) this.mesh.setGeometryIdAt(c.id, this.kinds[c.kind][(c.fine = fine) ? 0 : 1]);
  }
}
