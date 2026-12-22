import * as THREE from "./vendor/three.module.js";
import { grade, groundHeight } from "./terrain.js";
import { pavement } from "./pavement.js";
import { segment } from "./contacts.js";
import { paintLayers, LAYERS } from "./kit-sheets.js";
// Everything that lines the avenues, from shop fronts to crates of leeks, is
// drawn with one material. Its surfaces are layers of a texture array picked
// per vertex, so a whole city block is a single draw call, and a block behind
// the camera or its small objects far away cost nothing.
const BLOCK = 60,
  NEAR = 78,
  FAR = 430;

// skin("#colour", { layer, rough, metal, glow, foot })
// rough multiplies the layer's own roughness; foot: false keeps street grime off.
export function skin(colour, { layer = "paint", rough = 1, metal = 0, glow = 0, scale = 1, foot = true } = {}) {
  const c = new THREE.Color(colour).convertLinearToSRGB();
  if (!(layer in LAYERS)) throw new Error("No such layer: " + layer);
  return {
    c: [c.r, c.g, c.b].map((v) => Math.round(255 * Math.min(1, v))),
    s: [LAYERS[layer].index, Math.round(127 * Math.min(2, rough)), Math.round(255 * metal), Math.round(255 * glow)],
    tile: LAYERS[layer].tile * scale,
    foot,
  };
}
export const shade = (s, k) => ({ ...s, c: s.c.map((v) => Math.max(0, Math.min(255, Math.round(v * k)))) });

class Batch {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.tint = [];
    this.skin = [];
    this.idx = [];
  }
  mesh(material, depth) {
    const g = new THREE.BufferGeometry(),
      n = this.pos.length / 3;
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(Int8Array.from(this.nor, (v) => Math.round(v * 127)), 3, true));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("aTint", new THREE.BufferAttribute(Uint8Array.from(this.tint), 4, true));
    g.setAttribute("aSkin", new THREE.BufferAttribute(Uint8Array.from(this.skin), 4));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? Uint32Array.from(this.idx) : Uint16Array.from(this.idx), 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.userData.static = true;
    return mesh;
  }
}

const V = new THREE.Vector3(),
  N = new THREE.Vector3(),
  T = new THREE.Vector3(),
  A = new THREE.Vector3(),
  C = new THREE.Vector3(),
  NM = new THREE.Matrix3();
export class Kit {
  constructor(obstacles = []) {
    this.obstacles = obstacles;
    this.blocks = new Map();
    this.frames = [];
    this.m = new THREE.Matrix4();
    // Small things live in a second mesh per block that fades out with distance.
    this.small = false;
    // What is only ever seen from afar can share larger blocks.
    this.size = BLOCK;
    this.ground = 0;
    // Set by `on`: the slope to settle on, as [x, z, height] of the origin.
    this.slope = null;
  }
  // Work in a local frame: x along, y up, z out. `on` stands it on the ground.
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    this.frames.push([this.m.clone(), this.ground, this.slope]);
    const f = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")),
      new THREE.Vector3(s, s, s)
    );
    this.m.multiply(f);
    return this;
  }
  on(x, z, ry = 0, y = groundHeight(x, z)) {
    this.push(x, y, z, ry);
    this.ground = y;
    this.slope = grade(x, z);
    return this;
  }
  pop() {
    [this.m, this.ground, this.slope] = this.frames.pop();
    return this;
  }
  inside(small, draw) {
    const was = this.small;
    this.small = small;
    draw();
    this.small = was;
  }
  batch() {
    const e = this.m.elements,
      key = [this.size, Math.floor(e[12] / this.size), Math.floor(e[14] / this.size)].join();
    if (!this.blocks.has(key)) this.blocks.set(key, [new Batch(), new Batch()]);
    return this.blocks.get(key)[this.small ? 1 : 0];
  }
  // Contact shapes, given in the frame of the thing they belong to. h is its
  // height above the ground it stands on.
  rod(ax, az, bx, bz, radius, h, label, extra) {
    const a = V.set(ax, 0, az).applyMatrix4(this.m).toArray(),
      b = V.set(bx, 0, bz).applyMatrix4(this.m).toArray();
    this.obstacles.push(segment({ label, h: this.ground + h, ...extra }, a[0], a[2], b[0], b[2], radius));
    return this;
  }
  disc(x, z, radius, h, label) {
    V.set(x, 0, z).applyMatrix4(this.m);
    this.obstacles.push({ x: V.x, z: V.z, radius, w: 2 * radius, d: 2 * radius, h: this.ground + h, label });
    return this;
  }
  // A rectangle at any angle: four thin sides and a core, true to 3 cm.
  body(w, d, h, label, x = 0, z = 0) {
    const r = 0.03,
      a = w / 2 - r,
      b = d / 2 - r;
    this.rod(x - a, z - b, x + a, z - b, r, h, label).rod(x - a, z + b, x + a, z + b, r, h, label);
    this.rod(x - a, z - b, x - a, z + b, r, h, label).rod(x + a, z - b, x + a, z + b, r, h, label);
    const core = Math.min(a, b) - 0.02;
    if (core > 0.03) this.rod(x - Math.max(0, a - b), z - Math.max(0, b - a), x + Math.max(0, a - b), z + Math.max(0, b - a), core, h, label);
    return this;
  }
  // Raw surface: flat arrays of points, normals and coordinates in the frame.
  add(s, pos, nor, uv, idx) {
    const b = this.batch(),
      first = b.pos.length / 3;
    NM.getNormalMatrix(this.m);
    for (let i = 0; i < pos.length; i += 3) {
      V.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(this.m);
      N.set(nor[i], nor[i + 1], nor[i + 2]).applyMatrix3(NM).normalize();
      // Wide things follow the street down instead of floating at one end.
      const rise = this.slope === null ? 0 : grade(V.x, V.z) - this.slope;
      b.pos.push(V.x, V.y + rise, V.z);
      b.nor.push(N.x, N.y, N.z);
      const lift = s.foot ? Math.max(0, Math.min(1, (V.y - this.ground) / 1.6)) : 1;
      b.tint.push(...s.c, Math.round(lift * 255));
      b.skin.push(...s.s);
    }
    for (const v of uv) b.uv.push(v);
    for (const i of idx) b.idx.push(first + i);
    return this;
  }
  // Box with worn arrises: the faces keep their own normals and the chamfer
  // blends from one to the next, so an edge catches light like a real one.
  box(s, w, h, d, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, bevel = Math.min(w, h, d) * 0.12) {
    if (w <= 0 || h <= 0 || d <= 0) return this;
    const turned = ry || rx || rz;
    if (turned) this.push(x, y, z, ry, rx, rz);
    const ox = turned ? 0 : x,
      oy = turned ? 0 : y,
      oz = turned ? 0 : z;
    const half = [w / 2, h / 2, d / 2],
      pos = [],
      nor = [],
      uv = [],
      idx = [],
      at = {};
    for (let a = 0; a < 3; a++)
      for (const sign of [1, -1]) {
        const u = (a + 1) % 3,
          v = (a + 2) % 3,
          first = pos.length / 3;
        for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const c = [0, 0, 0];
          c[a] = sign * half[a];
          c[u] = p * (half[u] - bevel);
          c[v] = q * (half[v] - bevel);
          at[[a, sign, u === 0 ? p : v === 0 ? q : sign, u === 1 ? p : v === 1 ? q : sign, u === 2 ? p : v === 2 ? q : sign]] = pos.length / 3;
          pos.push(c[0] + ox, c[1] + oy, c[2] + oz);
          const n = [0, 0, 0];
          n[a] = sign;
          nor.push(...n);
          // Grain runs along the longest side, whatever the face.
          const g = a === 0 ? [c[2], c[1]] : a === 1 ? [c[0], c[2]] : [c[0], c[1]];
          uv.push((g[0] + x * 0.37 + z * 0.21) / s.tile, (g[1] + y * 0.31) / s.tile);
        }
        idx.push(...(sign > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => first + i));
      }
    if (bevel > 0.0011) {
      const id = (a, k) => at[[a, k[a], ...k]];
      const quad = (i, j, k, l, out) => {
        A.fromArray(pos, j * 3).sub(V.fromArray(pos, i * 3));
        C.fromArray(pos, k * 3).sub(V);
        idx.push(...(A.cross(C).dot(out) > 0 ? [i, j, k, i, k, l] : [i, k, j, i, l, k]));
      };
      for (let a = 0; a < 3; a++) {
        const u = (a + 1) % 3,
          v = (a + 2) % 3;
        for (const p of [-1, 1])
          for (const q of [-1, 1]) {
            const k0 = [0, 0, 0],
              k1 = [0, 0, 0];
            k0[a] = -1;
            k1[a] = 1;
            k0[u] = k1[u] = p;
            k0[v] = k1[v] = q;
            const out = new THREE.Vector3();
            out.setComponent(u, p);
            out.setComponent(v, q);
            quad(id(u, k0), id(u, k1), id(v, k1), id(v, k0), out);
          }
      }
      for (const i of [-1, 1])
        for (const j of [-1, 1])
          for (const k of [-1, 1]) {
            const c = [i, j, k],
              t = [id(0, c), id(1, c), id(2, c)];
            idx.push(...(i * j * k > 0 ? t : [t[0], t[2], t[1]]));
          }
    }
    this.add(s, pos, nor, uv, idx);
    if (turned) this.pop();
    return this;
  }
  span(s, x0, x1, y0, y1, z0, z1, bevel) {
    return this.box(s, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, bevel);
  }
  // Six triangles fewer than a box's twelve: only what faces the street.
  slab(s, x0, x1, y0, y1, z) {
    return this.quad(s, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);
  }
  // Four corners, counter-clockwise from the front. cell: [u0, v0, u1, v1] of
  // the layer, otherwise the surface repeats at its true size.
  quad(s, a, b, c, d, cell) {
    A.fromArray(b).sub(V.fromArray(a));
    C.fromArray(d).sub(V);
    const w = A.length() / s.tile,
      h = C.length() / s.tile,
      [u0, v0, u1, v1] = cell ?? [a[0] * 0.37, a[1] * 0.31, a[0] * 0.37 + w, a[1] * 0.31 + h];
    N.crossVectors(A, C).normalize();
    const n = [N.x, N.y, N.z];
    return this.add(s, [...a, ...b, ...c, ...d], [...n, ...n, ...n, ...n], [u0, v0, u1, v0, u1, v1, u0, v1], [0, 1, 2, 0, 2, 3]);
  }
  both(s, a, b, c, d, cell) {
    const back = cell && [cell[2], cell[1], cell[0], cell[3]];
    return this.quad(s, a, b, c, d, cell).quad(s, b, a, d, c, back);
  }
  // Surface from a function of (u, v); normals from its slopes.
  drape(s, f, nu, nv, { cell, twoSided = false } = {}) {
    const pos = [],
      nor = [],
      uv = [],
      idx = [],
      e = 1e-3;
    const w = A.fromArray(f(1, 0.5)).distanceTo(V.fromArray(f(0, 0.5))) / s.tile,
      h = A.fromArray(f(0.5, 1)).distanceTo(V.fromArray(f(0.5, 0))) / s.tile,
      [u0, v0, u1, v1] = cell ?? [0, 0, w, h];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv,
          p = f(u, v);
        // Where the sheet runs to a point it has no slope: read it just inside.
        for (const inset of [0, 0.02]) {
          const p = Math.max(inset, Math.min(1 - inset, u)),
            q = Math.max(inset, Math.min(1 - inset, v));
          A.fromArray(f(Math.min(1, p + e), q)).sub(T.fromArray(f(Math.max(0, p - e), q)));
          C.fromArray(f(p, Math.min(1, q + e))).sub(T.fromArray(f(p, Math.max(0, q - e))));
          N.crossVectors(A, C);
          if (N.lengthSq() > 1e-18) break;
        }
        N.normalize();
        pos.push(...p);
        nor.push(N.x, N.y, N.z);
        uv.push(u0 + (u1 - u0) * u, v0 + (v1 - v0) * v);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i,
          b = a + nu + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    this.add(s, pos, nor, uv, idx);
    if (twoSided) {
      const back = [];
      for (let i = 0; i < idx.length; i += 3) back.push(idx[i], idx[i + 2], idx[i + 1]);
      this.add(s, pos, nor.map((v) => -v), uv, back);
    }
    return this;
  }
  // Round bar through points, its section following every bend.
  tube(s, points, r, sides = 6, closed = false) {
    const P = points.map((p) => new THREE.Vector3(...p)),
      n = P.length,
      pos = [],
      nor = [],
      uv = [],
      idx = [];
    let run = 0,
      side = null;
    const rings = closed ? n + 1 : n;
    for (let i = 0; i < rings; i++) {
      const p = P[i % n],
        before = closed ? P[(i + n - 1) % n] : P[Math.max(0, i - 1)],
        after = closed ? P[(i + 1) % n] : P[Math.min(n - 1, i + 1)];
      const t = after.clone().sub(before).normalize();
      if (!side) side = new THREE.Vector3(Math.abs(t.y) > 0.9 ? 1 : 0, Math.abs(t.y) > 0.9 ? 0 : 1, 0);
      side.addScaledVector(t, -side.dot(t)).normalize();
      const up = t.clone().cross(side);
      if (i) run += p.distanceTo(P[(i - 1) % n]);
      const radius = Array.isArray(r) ? r[Math.min(i, r.length - 1)] : r;
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * 2 * Math.PI,
          c = Math.cos(a),
          q = Math.sin(a);
        const nx = side.x * c + up.x * q,
          ny = side.y * c + up.y * q,
          nz = side.z * c + up.z * q;
        pos.push(p.x + nx * radius, p.y + ny * radius, p.z + nz * radius);
        nor.push(nx, ny, nz);
        uv.push((k / sides) * Math.max(0.1, (6.28 * radius) / s.tile), run / s.tile);
      }
    }
    for (let i = 0; i < rings - 1; i++)
      for (let k = 0; k < sides; k++) {
        const a = i * (sides + 1) + k,
          b = a + sides + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    if (!closed)
      for (const [ring, flip] of [[0, true], [rings - 1, false]]) {
        const base = ring * (sides + 1);
        for (let k = 1; k < sides - 1; k++) idx.push(base, base + (flip ? k + 1 : k), base + (flip ? k : k + 1));
      }
    return this.add(s, pos, nor, uv, idx);
  }
  // Turned shape: profile of [radius, height] from bottom to top.
  lathe(s, profile, seg = 12, x = 0, y = 0, z = 0) {
    const pos = [],
      nor = [],
      uv = [],
      idx = [],
      n = profile.length;
    profile.forEach(([r, h], i) => {
      const [r0, h0] = profile[Math.max(0, i - 1)],
        [r1, h1] = profile[Math.min(n - 1, i + 1)],
        l = Math.hypot(r1 - r0, h1 - h0) || 1;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * 2 * Math.PI,
          c = Math.cos(a),
          q = Math.sin(a);
        pos.push(x + r * c, y + h, z + r * q);
        nor.push((c * (h1 - h0)) / l, -(r1 - r0) / l, (q * (h1 - h0)) / l);
        uv.push(((k / seg) * Math.max(0.12, 6.28 * r)) / s.tile, h / s.tile);
      }
    });
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < seg; k++) {
        const a = i * (seg + 1) + k,
          b = a + seg + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    return this.add(s, pos, nor, uv, idx);
  }
  build(scene) {
    const { material, depth } = kitMaterial(),
      stats = { blocks: 0, triangles: 0 };
    const until = (mesh, distance) => {
      const centre = mesh.geometry.boundingSphere.center.clone(),
        lod = new THREE.LOD();
      mesh.geometry.translate(-centre.x, -centre.y, -centre.z);
      lod.position.copy(centre);
      lod.addLevel(mesh, 0);
      lod.addLevel(new THREE.Object3D(), distance, 0.06);
      lod.userData.static = true;
      lod.updateMatrixWorld(true);
      return lod;
    };
    for (const [key, [big, small]] of this.blocks) {
      stats.blocks++;
      stats.triangles += (big.idx.length + small.idx.length) / 3;
      if (big.idx.length) {
        const mesh = big.mesh(material, depth);
        scene.add(parseInt(key) > BLOCK ? until(mesh, FAR) : mesh);
      }
      if (small.idx.length) scene.add(until(small.mesh(material, depth), NEAR));
    }
    this.blocks.clear();
    return stats;
  }
}

const DECODE = `
uniform highp sampler2DArray kitColour;
flat varying vec4 vSkin;varying vec4 vTint;varying vec2 vKitUv;varying vec3 vKitWorld;varying float vKitUp;
vec4 kitTexel(){
 float layer=floor(vSkin.x+.5);
 vec4 c=texture(kitColour,vec3(vKitUv.x,1.-vKitUv.y,layer));
 // Averaged coverage thins cut-outs in the distance: firm it up again.
 vec2 px=fwidth(vKitUv)*512.;float lod=max(0.,.5*log2(max(1.,dot(px,px))));
 c.a=clamp((c.a*(1.+.22*lod)-.45)/max(fwidth(c.a),.08)+.5,0.,1.);
 return c;
}`;
let made;
function kitMaterial() {
  if (made) return made;
  const { colour, surface } = paintLayers();
  const uniforms = {
    kitColour: { value: colour },
    kitSurface: { value: surface },
    kitNight: pavement.nightLight,
    kitClock: pavement.waterClock,
    kitFilm: pavement.weatherFilm,
  };
  const soft = ["leaves", "flowers", "net", "canvas"].map((n) => LAYERS[n].index);
  const vertex = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec4 aTint;attribute vec4 aSkin;uniform float kitClock;
flat varying vec4 vSkin;varying vec4 vTint;varying vec2 vKitUv;varying vec3 vKitWorld;varying float vKitUp;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vSkin=aSkin;vTint=aTint;vKitUv=uv;
vKitUp=normal.y;
vKitWorld=(modelMatrix*vec4(position,1.)).xyz;
{int l=int(aSkin.x+.5);
 if(${soft.map((i) => `l==${i}`).join("||")}){
  // Air moves anything light: leaves, netting, the skirt of an awning.
  float t=kitClock*1.7+dot(vKitWorld,vec3(1.3,.7,1.1));
  float reach=l==${soft[2]}?.045:l==${soft[3]}?.006:.014;
  transformed+=reach*vec3(sin(t),.35*sin(t*1.7+1.),cos(t*.83+vKitWorld.y*2.));
 }}`
      );
  };
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  material.onBeforeCompile = (shader) => {
    vertex(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
${DECODE}
uniform highp sampler2DArray kitSurface;uniform float kitNight;uniform vec3 kitFilm;
vec4 kitRelief;
float kitHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float kitNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(kitHash(i),kitHash(i+vec2(1,0)),f.x),mix(kitHash(i+vec2(0,1)),kitHash(i+vec2(1,1)),f.x),f.y);}`
      )
      .replace(
        "#include <map_fragment>",
        `vec4 kitC=kitTexel();if(kitC.a<.5)discard;
kitRelief=texture(kitSurface,vec3(vKitUv.x,1.-vKitUv.y,floor(vSkin.x+.5)));
diffuseColor.rgb=kitC.rgb*pow(vTint.rgb,vec3(2.2));
vec2 kitP=abs(vKitUp)>.6?vKitWorld.xz:vec2(vKitWorld.x+vKitWorld.z,vKitWorld.y);
float kitDirt=kitNoise(kitP*2.7)*.6+kitNoise(kitP*9.1+3.)*.4;
// Splashback low down, dust lying on what faces up, a little unevenness all over.
float kitFoot=(1.-smoothstep(0.,.42,vTint.a+.16*(kitDirt-.5)))*(.45+.55*kitDirt);
diffuseColor.rgb*=.9+.2*kitNoise(kitP*.63+7.);
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.42+vec3(.012,.0105,.009),kitFoot*.8*step(-.5,vKitUp));
float kitDust=smoothstep(.75,.98,vKitUp)*smoothstep(.35,.8,kitDirt);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.23,.21,.18),kitDust*.17);`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor=clamp(kitRelief.b*vSkin.y/127.+kitFoot*.25+kitDust*.12,.06,1.);
// Rain leaves a film on level tops.
roughnessFactor=mix(roughnessFactor,.18,smoothstep(.8,.98,vKitUp)*kitFilm.y*.8);`
      )
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=vSkin.z/255.*(1.-.7*max(kitFoot,kitDust));")
      .replace(
        "#include <normal_fragment_maps>",
        `{
 vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);vec2 st0=dFdx(vKitUv),st1=dFdy(vKitUv);
 vec3 q1p=cross(q1,normal),q0p=cross(normal,q0);
 vec3 T=q1p*st0.x+q0p*st1.x,B=q1p*st0.y+q0p*st1.y;float det=max(dot(T,T),dot(B,B));
 float k=det==0.?0.:inversesqrt(det);
 vec2 slope=(kitRelief.rg*255.-128.)/127.;
 normal=normalize(T*(slope.x*k)+B*(slope.y*k)+normal*sqrt(max(.1,1.-dot(slope,slope))));
}`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `{// Lamplight inside is warmer than the tubes behind a lit panel.
 vec3 lamp=int(vSkin.x+.5)==${LAYERS.posters.index}?vec3(.95,1.,1.02):vec3(1.,.67,.36);
 totalEmissiveRadiance+=mix(vec3(.26),kitC.rgb,.72)*vTint.rgb*lamp*(vSkin.w/255.)*kitRelief.a*(.03+2.1*kitNight);
}`
      );
  };
  material.customProgramCacheKey = () => "street-kit-1";
  // Shadows need the same cut-outs and the same breeze.
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (shader) => {
    vertex(shader);
    shader.vertexShader = shader.vertexShader.replace("vKitUp=normal.y;", "vKitUp=1.;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + DECODE)
      .replace("#include <map_fragment>", "if(kitTexel().a<.5)discard;");
  };
  depth.customProgramCacheKey = () => "street-kit-depth-1";
  return (made = { material, depth });
}
