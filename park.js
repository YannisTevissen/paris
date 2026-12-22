import * as THREE from "./vendor/three.module.js";
import { map } from "./geodata.js";
import { groundHeight } from "./terrain.js";
import { pavement } from "./pavement.js";
import { BEDS, BRIDGE, KICKERS, PADS, POND, STREAM, bedAt, brookAt, cleared, gravelAt, parkLamps, strolls, turfAt, verge, wearAt } from "./park-plan.js";
import { Kit, dice, kitMaterial } from "./park-kit.js";
import { prints } from "./park-prints.js";
import { Leaves, flowerBed, hedge, leafMaterial, rock, roots, shrub, stump, topiary, tufts, willow } from "./park-plants.js";
import * as made from "./park-things.js";
import { buildCarousel } from "./carousel.js";
import { shadeFoot, sowLawns } from "./grass.js";
import { plantCourt } from "./court.js";
import { COURT_CHAIRS } from "./court-plan.js";

// The Jardins du Trocadéro: a formal garden along the basin and a winding
// English one on either side. park-plan.js draws it; this file plants and
// furnishes it. Everything is gathered in cells that are shown by distance:
// small things close by, built things further, hedges and leaves always.
export { strolls };
export const seats = made.seats;
const { PI, sin, cos, hypot } = Math;
const rnd = dice(8);
const CELL = [56, 46];
let turf, wheel, blocks, cells;

const trees = map.trees.filter(([x, z]) => z < -52 && z > -232 && Math.abs(x) < 224 && !cleared(x, z));
const treeNear = (x, z, r) => trees.some(([u, v]) => hypot(u - x, v - z) < r);
const lampNear = (x, z, r) => parkLamps.some((l) => hypot(l.x - x, l.z - z) < r);
const rampNear = (x, z, r) => KICKERS.some(([u, v]) => hypot(u - x, v - z) < r);

export function plantGardens(scene, obstacles) {
  made.seats.length = 0;
  blocks = Array.from({ length: 8 }, () => new Kit(groundHeight));
  cells = Array.from({ length: 32 }, (_, i) => {
    const small = new Kit(groundHeight);
    return { small, kit: new Kit(groundHeight, small), leaves: new Leaves(), x: -196 + (i % 8) * CELL[0], z: -209 + (i >> 3) * CELL[1] };
  });
  const place = (v, from, size, n) => Math.min(n - 1, Math.max(0, Math.floor((v - from) / size)));
  const at = (x, z) => cells[place(x, -224, CELL[0], 8) + 8 * place(z, -232, CELL[1], 4)];
  // The same places, for things too small to matter from across the garden,
  const near = (x, z) => ({ kit: at(x, z).small, leaves: at(x, z).leaves });
  // and for hedges, shrubs and beds, which are always there.
  const wide = (x, z) => ({ kit: blocks[place(x, -224, 112, 4) + 4 * place(z, -232, 92, 2)], leaves: at(x, z).leaves });
  formalGarden(at, near, wide, obstacles);
  englishGarden(at, near, wide, obstacles);
  rockGarden(at, near, wide, obstacles);
  seating(at, near, obstacles);
  plantCourt(at, wide, obstacles);

  const material = kitMaterial(prints()),
    leaf = leafMaterial();
  for (const b of blocks) b.build(scene, material);
  for (const c of cells) {
    c.things = c.kit.build(scene, material);
    c.near = c.small.build(scene, material);
    c.foliage = c.leaves.build(scene, leaf);
  }
  basinChairs(scene, material, obstacles);
  scene.add(water());
  const c = PADS.carousel;
  wheel = buildCarousel(scene, material, { x: c.x, y: groundHeight(c.x, c.z), z: c.z });
  wheel.update(0, 0, new THREE.Vector3(0, 0, 0));
  obstacles.push({ x: c.x, z: c.z, radius: 5, w: 10, d: 10, h: groundHeight(c.x, c.z) + 4.4, label: "Manège" });
  turf = sowLawns(scene);
}
export function updateGardens(dt, now, vehicle, wind, eye) {
  if (!turf) return;
  turf.update(dt, now, vehicle, wind);
  if (hypot(eye.x - PADS.carousel.x, eye.z - PADS.carousel.z) < 240) wheel.update(dt, now, eye);
  for (const c of cells) {
    const away = hypot(Math.max(0, Math.abs(eye.x - c.x) - CELL[0] / 2), Math.max(0, Math.abs(eye.z - c.z) - CELL[1] / 2));
    if (c.near) c.near.visible = away < 26;
    if (c.things) c.things.visible = away < 120;
    c.foliage?.thin(Math.max(0.3, Math.min(1, 1.2 - away / 70)));
  }
  for (const m of chairs) m.visible = m.boundingSphere.center.distanceTo(eye) < 65;
}

// ---- Along the basin -----------------------------------------------------------------
const arc = (p, r, from, to, n = 28) => Array.from({ length: n + 1 }, (_, i) => [p.x + sin(from + ((to - from) * i) / n) * r, p.z + cos(from + ((to - from) * i) / n) * r]);
function formalGarden(at, near, wide, obstacles) {
  for (const s of [-1, 1]) {
    const allee = s < 0 ? -64.4 : 60.9;
    hedge(wide, [[allee, -51], [allee, -217]], { w: 0.78, h: 1.02, size: 0.17, density: 24 }, obstacles);
    for (const [a, b] of [[-127, -165], [-177, -215]])
      for (const e of [-1.12, 1.12]) hedge(wide, [[s * 21.7 + e, a], [s * 21.7 + e, b]], { w: 0.34, h: 0.34, size: 0.1, density: 44, solid: false, need: 0.12, label: "Buis" }, obstacles);
    for (const z of [-125.8, -166 + 0.6, -175.6, -216.6]) if (turfAt(s * 21.7, z) > 0.4) topiary(at, s * 21.7, z, "cone", 0.9, obstacles);
    for (const [x, z] of [[17.6, -72.8], [40.5, -72.8], [17.6, -78], [40.5, -78]]) if (turfAt(s * x, z) > 0.6 && !treeNear(s * x, z, 2)) topiary(at, s * x, z, "ball", 0.95, obstacles);
    made.urn(at, s * 18.4, -124.4, obstacles, 1.05, 0.9);
    made.urn(at, s * 18.4, -218.6, obstacles, 1.05, 0.9);
  }
  for (const b of BEDS) {
    flowerBed(wide, b);
    if (b.ribbon) continue;
    const ring = Array.from({ length: 49 }, (_, i) => [b.x + sin((i / 48) * 2 * PI) * (b.a + 0.28), b.z + cos((i / 48) * 2 * PI) * (b.b + 0.28)]);
    made.hoops(near, ring, obstacles);
  }
  // The two circles by the head of the basin: crêpes on one side, a great vase on the other.
  const { kiosk, urn, carousel, bandstand } = PADS;
  made.kiosk(at, { x: kiosk.x + 1.6, z: kiosk.z - 1.6 }, -PI / 4, obstacles);
  made.urn(at, urn.x, urn.z, obstacles, 1.7, 1.25);
  for (let i = 0; i < 4; i++) topiary(at, urn.x + sin(i * 1.571 + 0.785) * 2.7, urn.z + cos(i * 1.571 + 0.785) * 2.7, "tiers", 0.85, obstacles);
  for (const p of [kiosk, urn]) hedge(wide, arc(p, p.r + 0.75, 0, 2 * PI, 60), { w: 0.42, h: 0.5, size: 0.12, density: 36, solid: false }, obstacles);
  for (const p of [carousel, bandstand]) hedge(wide, arc(p, p.r + 0.9, 0, 2 * PI, 80), { w: 0.55, h: 0.72, size: 0.14, density: 30 }, obstacles);
  made.bandstand(at, bandstand, obstacles);
  made.picnic(near, -43, -138, 0.4);
  willow(at, -28, -210.5, 8.6, [0.9, 0.5], obstacles);
  // A tall hedge closes the gardens towards the quay, open only on the axis.
  for (const s of [-1, 1]) hedge(wide, [[s * 24, -226.6], [s * 219, -226.6]], { w: 1.1, h: 1.7, cell: "yew", size: 0.3, density: 9, label: "Haie d'ifs" }, obstacles);
}

// ---- Lawns, shrubs and curiosities -------------------------------------------------------
function englishGarden(at, near, wide, obstacles) {
  const free = (x, z, r) => turfAt(x, z) > r && bedAt(x, z) > r && brookAt(x, z) > r + 0.6 && !treeNear(x, z, r + 1) && !rampNear(x, z, 9) && wearAt(x, z) < 0.25;
  // Masses of evergreen shrubs, tallest at the back, where paths bend.
  const taken = [];
  for (let way = 9; way < strolls.length; way++) {
    const { half, points } = strolls[way];
    for (let i = 4 + (way % 3) * 2; i < points.length - 3; i += 9) {
      const [x, z] = points[i],
        [u, v] = points[i + 1],
        l = hypot(u - x, v - z),
        side = i % 2 ? 1 : -1,
        nx = (-(v - z) / l) * side,
        nz = ((u - x) / l) * side,
        kind = rnd.of(["laurel", "bud", "berry", "laurel", "bud"]);
      for (let k = 0; k < 5; k++) {
        const back = k > 2,
          along = (back ? k - 3.5 : k - 1) * 2 + (rnd() - 0.5),
          deep = half + (back ? 4 : 2.3) + rnd() * 0.7,
          sx = x + nx * deep - nz * along,
          sz = z + nz * deep + nx * along,
          r = (back ? 1.25 : 0.8) * rnd.between(0.85, 1.2);
        if (!free(sx, sz, r) || taken.some(([a, b, c]) => hypot(a - sx, b - sz) < (c + r) * 0.72)) continue;
        taken.push([sx, sz, r]);
        shrub(wide, sx, sz, r, r * rnd.between(1, 1.3), back ? "laurel" : kind, obstacles, kind === "berry" && !back ? { size: 0.26, cards: 52 } : { tone: rnd.between(0.85, 1.15) });
        shadeFoot(sx, sz, r);
      }
    }
  }
  made.playground(at, PADS.play, obstacles);
  made.horseOnPlinth(at, -74, -132.5, 0, obstacles);
  for (const [x, z, r, h] of [[-128, -125, 0.36, 0.42], [-171, -153, 0.3, 0.34], [85, -184, 0.4, 0.38], [163, -174, 0.33, 0.5]]) {
    stump(at, x, z, r, h, obstacles);
    tufts(at, x + 0.7, z + 0.3, "fern", 2, 0.4, 0.4);
  }
  // Trees near a path show their roots; the finest carry a label.
  let named = 0;
  for (const [x, z] of trees) {
    shadeFoot(x, z, 0.4, 0.45);
    const d = gravelAt(x, z);
    if (d < 9) roots(near, x, z, rnd.between(0.85, 1.15));
    if (d < 4 && named++ % 4 === 0) {
      const out = Math.atan2(gravelAt(x - 0.5, z) - gravelAt(x + 0.5, z), gravelAt(x, z - 0.5) - gravelAt(x, z + 0.5));
      made.label(near, x + sin(out) * 1.1, z + cos(out) * 1.1, out);
    }
  }
}

// ---- Spring, stream and pond ---------------------------------------------------------------
function rockGarden(at, near, wide, obstacles) {
  const [sx, sz] = [121, -97];
  // Boulders shoulder the spring, bedded into the mound, with ferns between them.
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4,
      r = 1.1 + 0.92 * Math.sqrt(i),
      x = sx + sin(a) * r,
      z = sz + cos(a) * r * 0.92;
    if (gravelAt(x, z) < 1.1 || brookAt(x, z) < 0.25) continue;
    rock(at, x, z, rnd.between(0.55, 1.35) * (1.2 - r * 0.08), obstacles, { sink: 0.22 });
    if (i % 3 === 0) tufts(at, x + 0.8, z - 0.5, "fern", 2, 0.5, 0.42);
    if (i % 4 === 1) shrub(wide, x - 0.9, z + 0.6, 0.42, 0.34, "berry", null, { size: 0.2, cards: 60 });
  }
  for (let i = 3; i < STREAM.length - 1; i++) {
    const [x, z] = STREAM[i],
      [u, v] = STREAM[i + 1],
      l = hypot(u - x, v - z);
    if (hypot(x - BRIDGE.x, z - BRIDGE.z) < 4) continue;
    for (const s of [-1, 1]) {
      if (rnd() < 0.2) continue;
      const out = 1.15 + rnd() * 0.6;
      const px = x - ((v - z) / l) * s * out,
        pz = z + ((u - x) / l) * s * out;
      rock(near, px, pz, rnd.between(0.14, 0.44), null, { sink: 0.25, flat: 0.65 });
      if (i % 5 === 0) tufts(at, px + s * 0.5, pz, rnd() < 0.5 ? "reed" : "fern", 2, 0.4, 0.5);
    }
  }
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 2 * PI + rnd() * 0.15;
    let r = POND.r - 1.5;
    while (brookAt(POND.x + sin(a) * r, POND.z + cos(a) * r) < 0.12 && r < 9) r += 0.1;
    const x = POND.x + sin(a) * r,
      z = POND.z + cos(a) * r;
    if (i % 3) rock(near, x, z, rnd.between(0.2, 0.5), null, { flat: 0.6 });
    else tufts(at, x, z, "reed", 5, 0.6, 1.05, 0.95);
  }
  willow(at, 113, -200.5, 8, [-1.2, 0.8], obstacles);
  willow(at, 96.5, -186.5, 6.8, [0.8, -0.6], obstacles);
  made.footbridge(at, BRIDGE, obstacles);
  // Ivy climbs the pergola above the spring.
  for (const [x, z, y] of made.pergola(at, PADS.belvedere, -0.21, obstacles)) {
    const { leaves } = at(x, z);
    for (let k = 0; k < 90; k++) {
      const h = 2.75 * Math.sqrt(rnd()),
        a = h * 2.1 + rnd() * 2.2 + (h > 2.3 ? rnd() * 4 : 0),
        r = h > 2.3 ? 0.3 + rnd() * 0.75 : 0.21,
        n = [sin(a), 0.25, cos(a)],
        v = rnd.between(0.5, 0.9);
      leaves.card([x + n[0] * r, y + h, z + n[2] * r], [n[0] * 0.3 + rnd() * 0.4 - 0.2, h > 2.3 ? -0.8 : 0.9, n[2] * 0.3], n, 0.3, 0.32, "ivy", [v, v, v], 0.02);
    }
  }
  made.bench(at, PADS.belvedere.x, PADS.belvedere.z + 1.9, PI, obstacles);
}
// The stream runs in a ribbon down its bed and spreads into the pond.
function water() {
  const pos = [],
    uv = [],
    index = [],
    n = STREAM.length;
  STREAM.forEach(([x, z], i) => {
    const wide = Math.min(1.6, 0.4 + i * 0.15); // It wells up between the rocks.
    const [a, b] = STREAM[Math.max(0, i - 1)],
      [c, d] = STREAM[Math.min(n - 1, i + 1)],
      l = hypot(c - a, d - b),
      y = Math.max(groundHeight(x, z) + (i < 6 ? 0.05 : 0.1), groundHeight(POND.x, POND.z) + 0.53);
    for (let k = 0; k < 5; k++) {
      const s = ((k - 2) / 2) * wide;
      pos.push(x - ((d - b) / l) * s, y, z + ((c - a) / l) * s);
      uv.push(s, i);
      if (i < n - 1 && k < 4) {
        const o = i * 5 + k;
        index.push(o, o + 1, o + 5, o + 1, o + 6, o + 5);
      }
    }
  });
  const y = groundHeight(POND.x, POND.z) + 0.525,
    o = pos.length / 3;
  for (let j = 0; j <= 4; j++)
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * 2 * PI,
        r = (j / 4) * 8.4;
      pos.push(POND.x + sin(a) * r, y, POND.z + cos(a) * r);
      uv.push(sin(a) * r, n + 6 - cos(a) * r);
      if (j < 4 && i < 32) {
        const k = o + j * 33 + i;
        index.push(k, k + 33, k + 1, k + 1, k + 33, k + 34);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const m = new THREE.MeshStandardMaterial({ color: "#10190f", roughness: 0.13, envMapIntensity: 2.4, transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.waterClock = pavement.waterClock;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vFlow;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvFlow=uv;");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec2 vFlow;uniform float waterClock;
float fHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float fNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(fHash(i),fHash(i+vec2(1,0)),f.x),mix(fHash(i+vec2(0,1)),fHash(i+vec2(1,1)),f.x),f.y);}
float fWave(vec2 p){float still=smoothstep(${n - 8}.,${n - 1}.,p.y),t=waterClock*mix(1.5,.18,still);return fNoise(p*vec2(3.1,1.7)-vec2(0.,t))+.5*fNoise(p.yx*vec2(3.6,5.7)-vec2(t*1.5,.3*t))+.25*fNoise(p*vec2(11.,7.)-vec2(.2*t,t*2.1));}`
      )
      .replace(
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
 float still=smoothstep(${n - 8}.,${n - 1}.,vFlow.y),e=.06,h=fWave(vFlow);
 vec2 tilt=vec2(fWave(vFlow+vec2(e,0.))-h,fWave(vFlow+vec2(0.,e))-h)/e*mix(.03,.012,still);
 normal=normalize((viewMatrix*vec4(-tilt.x,1.,tilt.y,0.)).xyz);
 // White water where it hurries over the stones.
 float foam=smoothstep(1.2,1.5,h)*(1.-still);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.78,.76),foam*.35);diffuseColor.a=mix(diffuseColor.a,.95,foam);`
      )
      // A thread of water glitters; it is no mirror for the whole sun.
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(1.6));");
  };
  m.userData.ground = true;
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = mesh.userData.static = true;
  return mesh;
}

// ---- Places to sit ---------------------------------------------------------------------------
function seating(at, near, obstacles) {
  const allees = [verge(0, 28, 23, 1, 0.62), verge(1, 28, 23, -1, 0.62)].flat(),
    winding = [9, 10, 11, 12, 13, 14, 15, 16].flatMap((way) => verge(way, 40, 9 + way, 0, 0.62));
  [...allees, ...winding].forEach(({ x, z, yaw }, i) => {
    if (brookAt(x, z) < 2 || rampNear(x, z, 4) || lampNear(x, z, 1.7)) return;
    made.bench(at, x, z, yaw, obstacles);
    const s = lampNear(x + cos(yaw) * 1.75, z - sin(yaw) * 1.75, 0.8) ? -1.75 : 1.75;
    if (i % 3 === 0) made.bin(near, x + cos(yaw) * s, z - sin(yaw) * s, yaw, obstacles);
  });
  for (const [way, side] of [[0, 1], [1, -1], [9, 1], [13, -1]]) {
    const spot = verge(way, 4, way > 1 ? 14 : 6, side, 0.5).find(({ x, z }) => !lampNear(x, z, 1.4) && !made.seats.some((s) => hypot(s.x - x, s.z - z) < 1.6));
    if (spot) made.boardPanel(at, spot.x, spot.z, spot.yaw, obstacles);
  }
  const p = PADS.play;
  for (const a of [2.5, 3.6]) made.bench(at, p.x + sin(a) * (p.r - 0.5), p.z + cos(a) * (p.r - 0.5), a + PI, obstacles);
}
// Loose groups of metal chairs on the gravel, turned to the water or the sun.
const chairs = [];
function basinChairs(scene, material, obstacles) {
  const k = new Kit();
  made.chairShape(k);
  const geometry = k.geometry();
  chairs.length = 0;
  for (const s of [-1, 1])
    for (const from of [-130, -174]) {
      const spots = [];
      for (let z = from; z > from - 38; z -= rnd.between(6, 10)) {
        const n = rnd.of([1, 2, 2, 3]),
          x = s * rnd.between(15.6, 17.4);
        for (let i = 0; i < n; i++) spots.push([x + s * rnd.between(-0.4, 0.5), z - i * rnd.between(0.8, 1.05), (-s * PI) / 2 - s * rnd.between(-0.1, 0.9)]);
      }
      made.gardenChairs(scene, material, geometry.clone(), spots, obstacles);
      chairs.push(scene.children.at(-1));
    }
  made.gardenChairs(scene, material, geometry.clone(), COURT_CHAIRS, obstacles);
  chairs.push(scene.children.at(-1));
}
