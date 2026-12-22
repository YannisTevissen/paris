import * as THREE from "./vendor/three.module.js";
import { dice } from "./foliage.js";
import { pavement } from "./pavement.js";
import { KIND, frameAt } from "./fabric.js";
import { sitsAs, sitsOut } from "./portrait.js";
import { NEAR, WATER, QUAY, TOWER_Z, course, land, smooth } from "./land.js";
// The Seine in front of the tower: water, stone quays, the Pont d'Iéna with its four horsemen,
// boats that come and go, cars on both banks.
const STONE = [0.5, 0.45, 0.36],
  PALE = [0.58, 0.53, 0.44],
  ASPHALT = [0.1, 0.1, 0.105],
  WALK = [0.3, 0.28, 0.25],
  BRONZE = [0.2, 0.25, 0.22];

// Midstream points with the direction across the river, towards the Trocadéro.
const stations = course.map(([x, z], i) => {
  const [a, b] = [course[Math.max(0, i - 1)], course[Math.min(course.length - 1, i + 1)]],
    len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { x, z, nx: -(b[1] - a[1]) / len, nz: (b[0] - a[0]) / len };
});
// Offset point; the skirt under the gardens stops where they start.
function across({ x, z, nx, nz }, d) {
  const px = x + nx * d,
    pz = z + nz * d;
  return [px, Math.abs(px) < NEAR.x + 1 && pz > NEAR.south && d > 0 ? NEAR.south - 0.02 : pz];
}

export function quays(m) {
  const low = { 1: -29.7, "-1": -30.4 };
  let along = 0;
  for (let i = 1; i < stations.length; i++) {
    const A = stations[i - 1],
      B = stations[i],
      len = Math.hypot(B.x - A.x, B.z - A.z),
      middle = Math.hypot((A.x + B.x) / 2, 40);
    for (const s of [1, -1]) {
      const top = s > 0 ? QUAY.north : QUAY.south,
        rail = top + 1.05,
        skirt = middle < 700 ? 152 : 260,
        // [distance, height, what faces up from here to the next, colour, sky hidden in front]
        profile = [
          [72, WATER - 1.5, KIND.stone, [0.3, 0.29, 0.24]],
          [72, low[s], KIND.paving, [0.34, 0.31, 0.26]],
          [83, low[s], KIND.stone, STONE],
          [83.6, rail, KIND.stone, PALE],
          [84.1, rail, KIND.stone, PALE],
          [84.1, top + 0.12, KIND.paving, WALK],
          [89.4, top + 0.12, KIND.stone, WALK],
          [89.5, top, KIND.road, ASPHALT],
          [101.5, top, KIND.stone, WALK],
          [101.6, top + 0.12, KIND.paving, WALK],
          [107.6, top + 0.12, KIND.earth, [0.24, 0.23, 0.15]],
          [skirt, null],
        ];
      for (let k = 1; k < profile.length; k++) {
        const [d0, h0, kind, colour] = profile[k - 1],
          [d1, h1] = profile[k],
          corner = (S, d, h) => {
            const [x, z] = across(S, d * s);
            return [x, h ?? land(x, z) - 0.02, z];
          };
        if (Math.abs(A.x + B.x) < 30 && d0 >= 83 && d0 < 84.2) continue; // the bridge comes through
        const q = [corner(A, d0, h0), corner(B, d0, h0), corner(B, d1, h1), corner(A, d1, h1)],
          road = kind === KIND.road,
          rise = Math.abs((h1 ?? h0) - h0),
          uv = road ? [along, -6, along + len, 6] : [along, d0, along + len, d0 + Math.max(rise, d1 - d0)];
        if (s > 0) q.splice(0, 4, q[1], q[0], q[3], q[2]);
        // Lanes are measured across the road, so turn the face a quarter.
        if (road) m.quad(q[1], q[2], q[3], q[0], kind, colour, [-6, along + (s < 0 ? len : 0), 6, along + (s < 0 ? 0 : len)], 3.2 / 40, [0.2, 0.2]);
        else m.quad(...q, kind, colour, uv, 0.3, [0.15, 0.15]);
      }
    }
    along += len;
  }
}

// ---- Pont d'Iéna ---------------------------------------------------------------------------
const MID = -370,
  HALF = 17.5,
  END = 91;
export function bridge(m) {
  const deck = (z) => -24.75 + 0.75 * (1 - ((z - MID) / END) ** 2) - 0.9 * smooth(0, -END, z - MID) * smooth(40, END, MID - z),
    n = 18;
  for (let i = 0; i < n; i++) {
    const [z0, z1] = [i, i + 1].map((k) => MID + END - (2 * END * k) / n),
      [y0, y1] = [deck(z0), deck(z1)],
      flat = (x0, x1, up, kind, colour, uv, seed = 0) => m.quad([x0, y0 + up, z0], [x1, y0 + up, z0], [x1, y1 + up, z1], [x0, y1 + up, z1], kind, colour, uv, seed);
    flat(-10.6, 10.6, 0, KIND.road, ASPHALT, [-10.6, -z0, 10.6, -z1], 5.6 / 40);
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-HALF, -10.6] : [10.6, HALF];
      flat(a, b, 0.16, KIND.paving, WALK, [a, z0, b, z1]);
      flat(...(s < 0 ? [-HALF - 0.35, -HALF + 0.15] : [HALF - 0.15, HALF + 0.35]), 1.2, KIND.stone, PALE, [0, z0, 0.5, z1]);
      for (const [x, face] of [[s * (HALF - 0.15), -s], [s * (HALF + 0.35), s]]) {
        const [p, q, hp, hq] = face > 0 ? [z0, z1, y0, y1] : [z1, z0, y1, y0];
        m.quad([x, hp - (face === s ? 0.6 : 0), p], [x, hq - (face === s ? 0.6 : 0), q], [x, hq + 1.2, q], [x, hp + 1.2, p], KIND.stone, PALE, [p, 0, q, 1.6]);
      }
    }
  }
  // Five segmental arches with their spandrels, seen from up and down river.
  const span = 144 / 5;
  for (let a = 0; a < 5; a++) {
    const start = MID + 72 - a * span,
      steps = 12,
      low = (t) => WATER + 1.6 + 4.6 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
    for (let i = 0; i < steps; i++) {
      const [t0, t1] = [i / steps, (i + 1) / steps],
        [z0, z1] = [t0, t1].map((t) => start - 2 - (span - 4) * t),
        [l0, l1] = [low(t0), low(t1)];
      for (const s of [-1, 1]) {
        const x = s * (HALF + 0.1),
          ends = [[z0, l0], [z1, l1]];
        if (s < 0) ends.reverse();
        const [[p, lp], [q, lq]] = ends;
        m.quad([x, lp, p], [x, lq, q], [x, deck(q) - 0.5, q], [x, deck(p) - 0.5, p], KIND.stone, STONE, [p, lp, q, deck(q)]);
      }
      m.quad([-HALF, l0, z0], [-HALF, l1, z1], [HALF, l1, z1], [HALF, l0, z0], KIND.stone, [0.3, 0.27, 0.22], [0, z0, 35, z1], 0, [1.5, 1.5]);
    }
    // Piers with rounded cutwaters.
    for (const z of a ? [start] : [MID + 72, MID - 72]) {
      const p = frameAt(0, 0, z, 1, 0);
      m.box(p, -HALF - 0.1, HALF + 0.1, WATER - 1, -25.4, -2, 2, KIND.stone, STONE);
      for (const s of [-1, 1]) m.lathe([s * (HALF + 0.1), WATER - 1, z], [[2, 0], [2, 5.4], [1.4, 6], [0.02, 6.6]], 8, KIND.stone, PALE);
    }
  }
  for (const [s, e] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) horseman(m, s * (HALF + 2.4), deck(MID + e * END), MID + e * (END - 3), s);
  for (let z = MID + 78; z > MID - 80; z -= 26)
    for (const s of [-1, 1]) {
      const at = [s * (HALF - 0.6), deck(z), z];
      m.lathe(at, [[0.22, 0], [0.16, 0.9], [0.07, 1.2], [0.06, 5.2], [0.3, 5.4, { colour: [0.75, 0.72, 0.62], seed: 0 }], [0.36, 6], [0.05, 6.4]], 5, KIND.stone, BRONZE);
    }
}
// A warrior standing at his horse's shoulder on a tall plinth.
function horseman(m, x, y, z, s) {
  const p = frameAt(x, y, z, 0, s),
    stone = [0.52, 0.48, 0.4];
  m.box(p, -2.1, 2.1, -4, 0.9, -1.5, 1.5, KIND.stone, PALE);
  m.box(p, -1.75, 1.75, 0.9, 4.4, -1.15, 1.15, KIND.stone, PALE);
  m.box(p, -2, 2, 4.4, 4.8, -1.4, 1.4, KIND.stone, PALE);
  const blob = (u, h, w, ru, rh, rw, tip = 0) => {
    const rings = 5,
      sides = 7,
      at = (i, k) => {
        const a = (i / sides) * Math.PI * 2,
          e = -Math.PI / 2 + (k / rings) * Math.PI,
          du = Math.sin(e) * ru,
          c = Math.cos(e);
        return p(u + du * Math.cos(tip) - Math.cos(a) * c * rh * Math.sin(tip), h + du * Math.sin(tip) + Math.cos(a) * c * rh * Math.cos(tip), w + Math.sin(a) * c * rw);
      };
    for (let k = 0; k < rings; k++) for (let i = 0; i < sides; i++) m.quad(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k), KIND.stone, stone, [i, k, i + 1, k + 1]);
  };
  blob(-0.1, 6.75, -0.2, 1.35, 0.56, 0.5);
  blob(1.2, 7.55, -0.2, 0.85, 0.36, 0.26, 1.05);
  blob(1.72, 8.15, -0.2, 0.5, 0.2, 0.17, -0.55);
  for (const u of [-1.05, 0.85]) for (const w of [-0.45, 0.05]) blob(u, 5.6, w, 0.95, 0.16, 0.15, Math.PI / 2 + (w > 0 ? 0.14 : -0.1));
  blob(-1.5, 6.2, -0.2, 0.7, 0.13, 0.13, 1.9);
  blob(0.75, 6.85, 0.72, 0.72, 0.34, 0.27, Math.PI / 2);
  blob(0.75, 7.85, 0.72, 0.24, 0.2, 0.2, Math.PI / 2);
  for (const u of [0.58, 0.92]) blob(u, 5.55, 0.72, 0.85, 0.16, 0.16, Math.PI / 2);
  blob(1.05, 7.15, 0.45, 0.5, 0.11, 0.11, 0.5);
}

// ---- Water ---------------------------------------------------------------------------------
export function seine() {
  const position = [],
    index = [];
  stations.forEach((S, i) => {
    for (const d of [73, -73]) position.push(S.x + S.nx * d, WATER, S.z + S.nz * d);
    if (i) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  const m = new THREE.MeshStandardMaterial({ color: "#1c2620", roughness: 0.16, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { waterClock: pavement.waterClock, cityNight: pavement.nightLight });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vStream;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvStream=position;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec3 vStream;uniform float waterClock,cityNight;vec3 stream;float bank,iron;
float swell(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+1.,vec2(127.1,311.7))))*43758.55);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
float waves(vec2 p){float t=waterClock;return swell(p*.09+vec2(t*.05,0.))*2.2+swell(p*.31+vec2(-t*.16,t*.21))+swell(p*.8+vec2(t*.5,-t*.38))*.42;}`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `{vec2 p=vStream.xz;float away=length(vStream-cameraPosition),e=.35+away*.0022,h=waves(p);
 stream=normalize(vec3((h-waves(p+vec2(e,0.)))*.055/e*min(1.,120./away+.4),1.,(h-waves(p+vec2(0.,e)))*.055/e*min(1.,120./away+.4)));
 normal=normalize(mat3(viewMatrix)*stream);
 // What the water mirrors just above the far bank: the quay wall, its trees, the tower's legs.
 vec3 ray=reflect(normalize(vStream-cameraPosition),stream);ray.y=abs(ray.y);
 float run=(-452.-vStream.z)/min(-.05,ray.z),high=run*ray.y,side=vStream.x+ray.x*run;
 bank=ray.z<0.?1.-smoothstep(9.,17.+5.*swell(vec2(side*.12,3.)),high):.3;
 float back=(${TOWER_Z.toFixed(1)}-vStream.z)/min(-.05,ray.z),tall=back*ray.y,off=abs(vStream.x+ray.x*back),leg=62.-tall*.56;
 iron=ray.z<0.?step(tall,58.)*smoothstep(leg+3.,leg,off)*smoothstep(leg-22.,leg-17.,off)*(1.-bank*.6):0.;}`
      )
      // Far off, one pixel holds many ripples: the sun's glint spreads out instead of burning.
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor+=min(.2,length(vStream-cameraPosition)*.0004);")
      .replace("#include <aomap_fragment>", "reflectedLight.directSpecular*=(1.-.9*bank)/(1.+.9*max(reflectedLight.directSpecular.r,reflectedLight.directSpecular.g));reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,vec3(.05,.052,.035)*(.25+reflectedLight.indirectSpecular),max(bank*.82,iron*.6));")
      // Lamps and floodlit iron stretch down the river at night.
      .replace(
        "#include <emissivemap_fragment>",
        `totalEmissiveRadiance+=cityNight*(vec3(1.,.55,.18)*iron*.42+vec3(1.,.6,.28)*bank*.2*smoothstep(.62,.95,swell(vec2(vStream.x*.21,vStream.z*.012+stream.z*3.))));`
      );
  };
  m.customProgramCacheKey = () => "seine";
  const mesh = new THREE.Mesh(g, m);
  mesh.name = "seine";
  const still = new THREE.MeshStandardMaterial({ color: "#26332f", roughness: 0.12 });
  sitsAs(mesh, (sheets) => sheets.geometry(g, () => still, (i) => [position.slice(i * 3, i * 3 + 3), [0, 1, 0], [0, 0], [1, 1, 1]]));
  return mesh;
}

// ---- Things that move ----------------------------------------------------------------------
const PART = { body: 0, glass: 1, dark: 2, head: 3, tail: 4, deck: 5, foam: 6 };
// Sections along the length (z forward): [z, half width, bottom, top, part of the sides, part of the top]
function loft(sections, out) {
  const push = (pts, part) => {
    const base = out.position.length / 3;
    for (const p of pts) {
      out.position.push(...p);
      out.part.push(part);
    }
    out.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 1; i < sections.length; i++) {
    const [z0, w0, b0, t0, side, top] = sections[i - 1],
      [z1, w1, b1, t1] = sections[i];
    push([[w0, b0, z0], [w1, b1, z1], [w1 * 0.94, t1, z1], [w0 * 0.94, t0, z0]].reverse(), side);
    push([[-w1, b1, z1], [-w0, b0, z0], [-w0 * 0.94, t0, z0], [-w1 * 0.94, t1, z1]].reverse(), side);
    push([[-w0 * 0.94, t0, z0], [w0 * 0.94, t0, z0], [w1 * 0.94, t1, z1], [-w1 * 0.94, t1, z1]].reverse(), top);
  }
  for (const [s, i] of [[-1, 0], [1, sections.length - 1]]) {
    const [z, w, b, t, side] = sections[i];
    push(s < 0 ? [[-w, b, z], [-w, t, z], [w, t, z], [w, b, z]].reverse() : [[w, b, z], [w, t, z], [-w, t, z], [-w, b, z]].reverse(), side);
  }
}
function shaped(build) {
  const out = { position: [], part: [], index: [] };
  build((sections) => loft(sections, out), out);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out.position, 3));
  g.setAttribute("part", new THREE.Float32BufferAttribute(out.part, 1));
  g.setIndex(out.index);
  g.computeVertexNormals();
  return g;
}
const { body, glass, dark, head, tail, deck: planks, foam } = PART;
const carShape = () =>
  shaped((add) => {
    add([[-2.1, 0.78, 0.35, 0.8, body, body], [-1.9, 0.86, 0.22, 0.95, body, body], [0.9, 0.88, 0.2, 0.9, body, body], [1.9, 0.84, 0.22, 0.72, body, body], [2.1, 0.72, 0.32, 0.6, body, body]]);
    add([[-1.75, 0.72, 0.93, 0.96, glass, body], [-1.1, 0.72, 0.93, 1.42, glass, body], [0.1, 0.72, 0.9, 1.44, glass, body], [0.95, 0.74, 0.88, 0.91, glass, glass]]);
    for (const z of [-1.3, 1.3]) add([[z - 0.32, 0.9, 0.02, 0.4, dark, dark], [z, 0.9, 0, 0.62, dark, dark], [z + 0.32, 0.9, 0.02, 0.4, dark, dark]]);
    add([[-2.16, 0.7, 0.62, 0.78, tail, tail], [-2.08, 0.7, 0.62, 0.78, tail, tail]]);
    add([[2.06, 0.68, 0.5, 0.66, head, head], [2.15, 0.62, 0.5, 0.66, head, head]]);
  });
// A long glass-roofed sightseeing boat with an open stern deck.
const boatShape = () =>
  shaped((add, out) => {
    add([[-29, 3.6, -0.6, 1.3, body, planks], [-24, 5, -0.6, 1.2, body, planks], [18, 5, -0.6, 1.2, body, planks], [26, 3.4, -0.5, 1.6, body, planks], [30.5, 0.4, 0.2, 2.2, body, planks]]);
    add([[-9, 4.4, 1.2, 3.7, glass, body], [14, 4.4, 1.2, 3.7, glass, glass], [19, 3.6, 1.2, 1.6, glass, glass]]);
    add([[-25, 3.4, 1.2, 3.4, glass, planks], [-9, 4, 1.2, 3.4, glass, planks]]);
    add([[-9, 1.8, 3.4, 5.2, glass, body], [-6, 1.8, 3.4, 5.2, glass, body]]);
    for (const z of [-24, -20, -16, -12]) add([[z, 3.2, 4.2, 4.3, dark, dark], [z + 3.6, 3.2, 4.2, 4.3, dark, dark]]);
    wake(out, 5, 34);
  });
const bargeShape = () =>
  shaped((add) => {
    add([[-19, 2.2, -0.5, 1.5, body, planks], [-16, 2.6, -0.5, 1.1, body, planks], [14, 2.6, -0.5, 1, body, planks], [19.5, 0.5, 0, 1.9, body, planks]]);
    add([[-15, 2, 1, 3, glass, body], [-9, 2, 1, 3, glass, body]]);
    add([[-7, 2, 1, 1.9, dark, planks], [12, 2, 1, 1.9, dark, planks]]);
  });
function wake(out, half, length) {
  for (const s of [-1, 1]) {
    const base = out.position.length / 3;
    out.position.push(s * half * 0.5, 0.06, 28, s * (half + 0.4), 0.06, 20, s * (half + 11), 0.06, -length, s * (half + 4), 0.06, -length - 6);
    out.part.push(foam, foam, foam, foam);
    out.index.push(...(s > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((k) => base + k));
  }
}

function moverMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { waterClock: pavement.waterClock, cityNight: pavement.nightLight });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 from,via,to;attribute vec3 tint;attribute float part;uniform float waterClock;varying vec3 vTint,vShape;flat varying int vPart;")
      // A quadratic curve through three points, travelled over and over.
      .replace(
        "#include <beginnormal_vertex>",
        `float trip=fract(from.w+waterClock*via.w);vec3 legA=mix(from.xyz,via.xyz,trip),legB=mix(via.xyz,to.xyz,trip),ahead=normalize(to.xyz-from.xyz+(legB-legA)*1e-3);
 ahead=normalize(mix(ahead,normalize(legB-legA),step(.01,length(legB-legA))));vec3 aside=normalize(cross(vec3(0.,1.,0.),ahead)),over=cross(ahead,aside);
 vec3 objectNormal=aside*normal.x+over*normal.y+ahead*normal.z;`
      )
      .replace(
        "#include <begin_vertex>",
        `float whole=via.w==0.?1.:smoothstep(0.,.015,trip)*smoothstep(1.,.985,trip);
 vec3 transformed=mix(legA,legB,trip)+(aside*position.x+over*(position.y+to.w*sin(waterClock*.9+from.w*40.))+ahead*position.z)*whole;vTint=tint;vShape=position;vPart=int(part+.5);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float cityNight,waterClock;varying vec3 vTint,vShape;flat varying int vPart;
float froth(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+1.,vec2(127.1,311.7))))*43758.55);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}`)
      .replace(
        "#include <color_fragment>",
        `// The wake slides astern and breaks up into rags of foam.
 if(vPart==6){vec2 at=vec2(vShape.x*.9,vShape.z*.28+waterClock*.9);if(froth(at)*.6+froth(at*2.7)*.4<.5+.3*smoothstep(26.,-36.,vShape.z))discard;}
 diffuseColor.rgb=vPart==0?vTint:vPart==1?vec3(.03,.038,.045):vPart==2?vec3(.02):vPart==5?vec3(.24,.19,.14):vec3(.3,.32,.31);`
      )
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=vPart==3?vec3(1.,.93,.8)*(.15+6.*cityNight):vPart==4?vec3(1.,.05,.03)*(.12+2.6*cityNight):vPart==1?vec3(1.,.74,.42)*cityNight*vTint.r*.35:vec3(0.);");
  };
  m.customProgramCacheKey = () => "far-traffic";
  return m;
}
function movers(geometry, material, list) {
  const mesh = new THREE.InstancedMesh(geometry, material, list.length),
    same = new THREE.Matrix4();
  for (const [name, size] of [["from", 4], ["via", 4], ["to", 4], ["tint", 3]]) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((q) => q[name])), size));
  list.forEach((_, i) => mesh.setMatrixAt(i, same));
  mesh.frustumCulled = false;
  sitsOut(mesh);
  return mesh;
}
// A lane at a constant distance from midstream, from one x to another.
function lane(d, x0, x1, y) {
  const at = (x) => {
    let best = stations[0];
    for (const s of stations) if (Math.abs(s.x - x) < Math.abs(best.x - x)) best = s;
    return [best.x + best.nx * d, y, best.z + best.nz * d];
  };
  const [a, b, c] = [at(x0), at((x0 + x1) / 2), at(x1)];
  return [a, b.map((v, k) => 2 * v - (a[k] + c[k]) / 2), c];
}
const personShape = () =>
  shaped((add) => {
    add([[-0.12, 0.17, 0, 0.86, dark, dark], [0.12, 0.17, 0, 0.86, dark, dark]]);
    add([[-0.14, 0.25, 0.84, 1.48, body, body], [0.14, 0.23, 0.84, 1.46, body, body]]);
    add([[-0.1, 0.09, 1.5, 1.74, planks, dark], [0.1, 0.09, 1.5, 1.74, planks, dark]]);
  });
const PAINTS = [[0.55, 0.56, 0.57], [0.03, 0.03, 0.035], [0.2, 0.21, 0.22], [0.6, 0.6, 0.58], [0.05, 0.08, 0.16], [0.28, 0.03, 0.03], [0.35, 0.36, 0.37], [0.09, 0.13, 0.1]];
export function traffic(roads) {
  const rnd = dice(31),
    cars = [],
    people = [],
    boats = [];
  const drive = ([a, b, c], speed, count) => {
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]) + Math.hypot(c[0] - b[0], c[2] - b[2]);
    for (let i = 0; i < count; i++) {
      const phase = (i + rnd() * 0.75) / count;
      cars.push({ from: [...a, phase], via: [...b, speed / length], to: [...c, 0], tint: PAINTS[Math.floor(rnd() * PAINTS.length)] });
    }
  };
  for (const [d, y] of [[95.5, QUAY.north], [-95.5, QUAY.south]])
    for (const side of [-1, 1]) for (const off of [1.6, 4.7]) {
      const way = lane(d + side * off, -420, 430, y);
      drive(side > 0 ? way : way.reverse(), 9.5 + rnd() * 3, 7);
    }
  for (const side of [-1, 1]) for (const off of [2.6, 7.4]) {
    const way = [[side * off, -24.75, MID + 95], [side * off, -23.35, MID], [side * off, -25.6, MID - 95]];
    drive(side > 0 ? way : way.reverse(), 8 + rnd() * 2, 3);
  }
  for (const { path, half } of roads) {
    const at = (t, side) => {
      const k = Math.min(path.length - 2, Math.floor(t * (path.length - 1))),
        f = t * (path.length - 1) - k,
        [a, b] = [path[k], path[k + 1]],
        dx = b[0] - a[0],
        dz = b[2] - a[2],
        len = Math.hypot(dx, dz);
      return [a[0] + dx * f - (dz / len) * side, a[1] + (b[1] - a[1]) * f + 0.02, a[2] + dz * f + (dx / len) * side];
    };
    for (const side of [-1, 1]) {
      const off = side * half * 0.34,
        [a, b, c] = [at(0.06, off), at(0.5, off), at(1, off)],
        way = [a, b.map((v, k) => 2 * v - (a[k] + c[k]) / 2), c];
      drive(side > 0 ? way : way.reverse(), 7 + rnd() * 3, 5);
    }
  }
  // Strollers on the bridge, the quays and round the tower's feet.
  const COATS = [[0.05, 0.06, 0.09], [0.3, 0.26, 0.2], [0.35, 0.06, 0.05], [0.1, 0.16, 0.12], [0.45, 0.44, 0.42], [0.12, 0.12, 0.13], [0.2, 0.26, 0.4]];
  const stroll = ([a, b, c], count) => {
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]) + Math.hypot(c[0] - b[0], c[2] - b[2]);
    for (let i = 0; i < count; i++) {
      const aside = (rnd() - 0.5) * 3.4,
        speed = 0.9 + rnd() * 0.6;
      people.push({ from: [a[0] + aside, a[1], a[2], rnd()], via: [b[0] + aside, b[1], b[2], speed / length], to: [c[0] + aside, c[1], c[2], 0], tint: COATS[Math.floor(rnd() * COATS.length)] });
    }
  };
  for (const s of [-1, 1]) {
    const x = s * (HALF - 3.4),
      way = [[x, -24.59, MID + 95], [x, -23.19, MID], [x, -25.44, MID - 95]],
      plaza = [[s * 15, -26.6, -470], [s * 8, -26.6, -540], [s * 40, -26.6, -640]];
    for (const path of [way, way.slice().reverse()]) stroll(path, 15);
    for (const path of [plaza, plaza.slice().reverse()]) stroll(path, 14);
    for (const [d, y] of [[104, QUAY.north + 0.12], [-104, QUAY.south + 0.12]]) stroll(lane(d, s * 24, s * 210, y), 8);
  }
  const sail = ([a, b, c], speed, phase, bob, tint) => {
    const length = Math.hypot(c[0] - a[0], c[2] - a[2]);
    return { from: [...a, phase], via: [...b, speed / length], to: [...c, bob], tint };
  };
  const down = lane(24, -1100, 1300, WATER),
    up = lane(-26, 1300, -1100, WATER);
  boats.push(sail(down, 3.4, 0.43, 0.05, [0.62, 0.62, 0.6]), sail(up, 3, 0.5, 0.05, [0.6, 0.6, 0.6]), sail(down, 3.4, 0.86, 0.05, [0.5, 0.52, 0.55]), sail(up, 3, 0.1, 0.05, [0.62, 0.6, 0.56]));
  const moored = [];
  for (const [d, xs] of [[67.5, [-330, -250, -160, -108, -62, 70, 116, 190, 236, 330]], [-67.5, [-300, -210, -140, -84, 58, 104, 170, 260, 306]]])
    for (const x of xs) {
      const [a, b, c] = lane(d, x - 20, x + 20, WATER);
      moored.push({ from: [...a, 0.5 + rnd() * 0.02], via: [...b, 0], to: [...c, 0.03], tint: [[0.05, 0.07, 0.1], [0.1, 0.03, 0.03], [0.04, 0.06, 0.045], [0.3, 0.28, 0.24]][Math.floor(rnd() * 4)] });
    }
  const material = moverMaterial();
  return [movers(carShape(), material, cars), movers(boatShape(), material, boats), movers(bargeShape(), material, moored), movers(personShape(), material, people)];
}

// Street lamps are too thin to see by day. At night each is a point of light with a small halo.
export function lampPoints(spots) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(spots.flat(), 3));
  const m = new THREE.PointsMaterial({ color: "#ffb066", size: 2.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.cityNight = pavement.nightLight;
    shader.vertexShader = shader.vertexShader.replace("#include <fog_vertex>", "#include <fog_vertex>\nif(cityNight<.02)gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=max(gl_PointSize,2.2);").replace("#include <common>", "#include <common>\nuniform float cityNight;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float cityNight;")
      .replace("#include <color_fragment>", "#include <color_fragment>\nfloat glow=length(gl_PointCoord-.5)*2.;diffuseColor.rgb*=cityNight*(3.4*exp(-glow*glow*9.)+.35*max(0.,1.-glow));")
      .replace("#include <fog_fragment>", "#ifdef USE_FOG\n gl_FragColor.rgb*=1.-hazeAmount(vHazeRay);\n#endif");
  };
  const points = new THREE.Points(g, m);
  points.name = "far-lamps";
  points.frustumCulled = false;
  return points;
}
