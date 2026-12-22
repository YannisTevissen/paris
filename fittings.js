import * as THREE from "./vendor/three.module.js";
import { map } from "./geodata.js";
import { segment } from "./contacts.js";
import { pavement } from "./pavement.js";
import { groundHeight, grade, carriageway, wells, wellDepth } from "./terrain.js";
import { Part, streetMaterial, clearMaterial, lamps } from "./foundry.js";
import { doubleBench, gondolaBench, bollard, treeGrate, cover, litterHoop, signal, namePost, letterBox, cabinet, planPost } from "./castings.js";
import { wallace } from "./wallace.js";
import { metro, metroRails, metroLamps } from "./metro.js";
import { bicycle, hoop, lock, dock, terminal } from "./cycles.js";
import { COURT_BIKES } from "./court-plan.js";
import { kiosk, sandwichBoard, chestnutCart, chimney, bistroChair, bistroTable, windscreen, tub, trough, lightString } from "./stalls.js";

// Where every fixed object of the square stands, and what the chair can bump into.
// Objects are drawn once per kind, near and far, then stamped into blocks: one mesh a block,
// skipped when out of sight. It holds both versions and draws the light one from afar.
const { PI, sin, cos, hypot, atan2, max, min, floor } = Math;
const CELL = 52,
  FAR = 24;
let seed = 7;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const spread = (v) => (rand() - 0.5) * 2 * v;

// Traffic lights: two groups of crossings half a cycle apart. Cars and lamps read the same clock.
const CYCLE = 46;
export function trafficPhase(group, time = pavement.waterClock.value) {
  const t = (time + group * 23) % CYCLE;
  return t < 20 ? "green" : t < 23 ? "amber" : "red";
}
export function mayWalk(group, time = pavement.waterClock.value) {
  const t = (time + group * 23) % CYCLE;
  return t > 25 && t < 40;
}
// Lamp numbers written on the vertices: 1 to 5 and 6 to 10 are the two groups of signals.
let lit = -1;
function updateLamps() {
  const time = pavement.waterClock.value;
  if (time === lit) return;
  lit = time;
  const v = lamps.value,
    night = pavement.nightLight.value;
  for (const g of [0, 1]) {
    const phase = trafficPhase(g, time),
      walk = mayWalk(g, time);
    ["red", "amber", "green"].forEach((c, i) => (v[1 + g * 5 + i] = phase === c ? 1 : 0.012));
    v[4 + g * 5] = walk ? 0.012 : 0.7;
    v[5 + g * 5] = walk ? 0.7 : 0.012;
  }
  v[11] = 0.55 + 0.45 * night; // inside the kiosk
  v[12] = 0.7 + 0.5 * night; // metro lamps
  v[13] = 0.12 + 0.88 * night; // lit panels
  v[14] = 1; // stations never close
  v[15] = 0.55 + 0.45 * night; // winter strings
  v[16] = 0.8 + 0.14 * sin(time * 7.3) + 0.1 * sin(time * 17.1); // embers
}

class Yard {
  constructor() {
    this.kinds = new Map();
    this.blocks = new Map();
    this.clear = new Part();
  }
  kind(name, draw) {
    if (!this.kinds.has(name)) {
      const near = new Part(1),
        far = new Part(0.42),
        clear = new Part(1);
      draw(near, clear);
      draw(far);
      this.kinds.set(name, { near, far, clear });
    }
    return this.kinds.get(name);
  }
  block(x, z) {
    const i = floor(x / CELL),
      j = floor(z / CELL),
      key = i + ":" + j;
    if (!this.blocks.has(key)) this.blocks.set(key, { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, near: new Part(1), far: new Part(1) });
    return this.blocks.get(key);
  }
  // drape follows the slope under wide flat things instead of standing level.
  put(name, draw, x, z, yaw = 0, { y = groundHeight(x, z), tint = 0.9 + rand() * 0.2, scale = 1, lean = 0, tip = 0, group = 0, drape = false } = {}) {
    const k = this.kind(name, draw),
      b = this.block(x, z);
    E.set(tip, yaw, lean, "YXZ");
    M.compose(new THREE.Vector3(x, drape ? y - grade(x, z) : y, z), Q.setFromEuler(E), new THREE.Vector3(scale, scale, scale));
    for (const [to, from] of [[b.near, k.near], [b.far, k.far], [this.clear, k.clear]]) {
      const first = to.count;
      to.stamp(from, M, tint, group * 5);
      if (drape) for (let i = 3 * first; i < to.pos.length; i += 3) to.pos[i + 1] += grade(to.pos[i], to.pos[i + 2]);
    }
  }
  build(scene) {
    const add = (geometry, material, x = 0, z = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, 0, z);
      mesh.receiveShadow = true;
      mesh.userData.static = true;
      mesh.onBeforeRender = updateLamps;
      mesh.updateMatrixWorld(true);
      scene.add(mesh);
      return mesh;
    };
    for (const b of this.blocks.values()) {
      const split = b.near.idx.length;
      b.near.stamp(b.far, M.identity());
      const g = b.near.geometry(b.x, b.z),
        mesh = add(g, streetMaterial(), b.x, b.z);
      g.computeBoundingBox();
      const box = g.boundingBox.clone().translate(mesh.position),
        light = () => g.setDrawRange(split, Infinity);
      let close = true;
      mesh.userData.halves = true;
      mesh.castShadow = true;
      mesh.onBeforeRender = (_renderer, _scene, camera) => {
        updateLamps();
        // A little slack, so that a block does not flicker between the two at the limit.
        close = box.distanceToPoint(EYE.setFromMatrixPosition(camera.matrixWorld)) < FAR + (close ? 2 : 0);
        close ? g.setDrawRange(0, split) : light();
      };
      // Shadows are blurred anyway: the light version is enough.
      mesh.onBeforeShadow = light;
    }
    add(this.clear.geometry(), clearMaterial()).renderOrder = 2;
  }
}
const EYE = new THREE.Vector3();
const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  E = new THREE.Euler();

// Nearest edge of the road: distance and the direction towards it.
function kerb(x, z, reach = 9) {
  let best = { d: reach, nx: 0, nz: 1 };
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * 2 * PI,
      nx = sin(a),
      nz = cos(a);
    for (let d = 0.1; d < best.d; d += 0.1)
      if (carriageway(x + nx * d, z + nz * d)) {
        best = { d, nx, nz };
        break;
      }
  }
  return best;
}
const facing = (nx, nz) => atan2(nx, nz);
const local = (x, z, yaw, u, v) => [x + u * cos(yaw) + v * sin(yaw), z - u * sin(yaw) + v * cos(yaw)];

export function fitOut(scene, obstacles, LAMPS) {
  const yard = new Yard();
  const disc = (x, z, radius, h, label) => obstacles.push({ x, z, w: 2 * radius, d: 2 * radius, radius, h: groundHeight(x, z) + h, label });
  // A long thing as a capsule: half its length, its half width, where its middle sits.
  const bar = (x, z, yaw, half, radius, h, label, v = 0, base = groundHeight(x, z)) => {
    const o = { h: base + h, label };
    segment(o, ...local(x, z, yaw, -half + radius, v), ...local(x, z, yaw, half - radius, v), radius);
    obstacles.push(o);
  };

  for (const w of wells) {
    const yaw = facing(w.a, w.b),
      base = grade(w.x, w.z);
    yard.put("metro", metro, w.x, w.z, yaw, { y: base, drape: true, tint: 0.95 + rand() * 0.1 });
    for (const [u0, v0, u1, v1, r] of metroRails) {
      const o = { h: base + 1.12, label: "Metro railing impact" };
      obstacles.push(segment(o, ...local(w.x, w.z, yaw, u0, v0), ...local(w.x, w.z, yaw, u1, v1), r));
    }
    for (const [u, y, v] of metroLamps) {
      const [x, z] = local(w.x, w.z, yaw, u, v);
      LAMPS.push({ x, z, y: base + y, r: 6, power: 0.3, color: 0xff9a4c });
    }
  }

  // People sit on the park benches near the monument (life.js), so those keep the place and
  // angle of the map. The double ones line the kerbs.
  for (const [x, z] of map.benches) {
    if (Math.abs(x) > 80 || z > 165) continue;
    const yaw = atan2(-x, 116 - z);
    yard.put("gondola", gondolaBench, x, z, yaw, { scale: 1.06 });
    bar(x, z, yaw, 1.06, 0.34, 0.92, "Bench impact", -0.04);
  }
  for (const [x, z, turn = 0] of [[10.2, 218.1], [-19.6, 192.4], [-49.9, 170.7], [57.6, 166.2], [-101.4, 156], [64.1, 76.9], [79.8, 77.0, 0.03], [90.6, 76.4], [-66.0, 125.2], [74.6, 72.2], [-24.7, 157.9], [28.4, 157.9]]) {
    const k = kerb(x, z),
      gap = k.d < 1 && !carriageway(x - k.nx, z - k.nz) ? 1 - k.d : 0,
      X = x - k.nx * gap,
      Z = z - k.nz * gap,
      yaw = facing(k.nx, k.nz) + turn + spread(0.025);
    yard.put("double", (P) => doubleBench(P), X, Z, yaw);
    bar(X, Z, yaw, 1.2, 0.56, 0.84, "Bench impact");
  }

  for (const s of [-1, 1]) {
    yard.put("wallace", wallace, s * 14, 139, s * 0.35);
    disc(s * 14, 139, 0.6, 2.7, "Fountain impact");
  }

  // Signals stand at the stop lines, heads towards the oncoming cars.
  const right = (P) => signal(P, PI / 2),
    left = (P) => signal(P, -PI / 2);
  for (const [x, z, yaw, side, group] of [
    [32.7, 77.4, PI / 2, left, 0],
    [32.8, 109.4, PI / 2, right, 0],
    [-27.3, 77.4, PI / 2, left, 0],
    [-27.3, 109.3, PI / 2, right, 0],
    [-65.6, 131.0, PI, left, 1],
    [-41.6, 129.0, PI, right, 1],
    [66.3, 137.7, 0, left, 1],
    [40.5, 137.2, 0, right, 1],
  ]) {
    yard.put(side === left ? "signalL" : "signalR", side, x, z, yaw + spread(0.05), { group });
    disc(x, z, 0.115, 3.5, "Feu");
  }

  for (const [x, z, a] of [[-30, 95, 0], [29, 95, 0], [-54, 133, PI / 2], [54, 135, PI / 2]]) posts(yard, disc, x, z, a);

  const grated = map.trees.filter(([x, z]) => z > 60 && hypot(x, z - 115) < 95 && !wellDepth(x, z, 1.4));
  for (const [x, z] of grated) yard.put("grate", treeGrate, x, z, floor(rand() * 4) * (PI / 2) + spread(0.06), { drape: true, y: groundHeight(x, z) });

  for (const [x, z, yaw] of [[-69.8, 71.7, 0.3], [65.2, 70.1, -0.4], [-52.4, 172.4, 1], [18.3, 194.9, 2.4], [73.2, 119.2, -1.4], [35.4, 77.2, 3.3], [-33.6, 77.1, 2.9], [48.9, 76.7, 2.8], [-11.8, 126.9, 0.7], [11.6, 127.4, -0.6], [-20.1, 35.2, 1.7], [20.3, 19.9, -1.5], [-67.1, 135.6, 1.4], [68.2, 143.2, -1.5], [-8.9, 194.6, 3.4], [0.9, 163.5, 0.2]]) {
    yard.put("litter" + (floor(x * 7) & 1), (P, G) => litterHoop(P, G, floor(x * 7) & 1 ? 0.9 : 0.4), x, z, yaw);
    const [u, v] = local(x, z, yaw, 0, 0.25);
    disc(u, v, 0.24, 1.3, "Litter bin impact");
  }

  for (const [x, z, plates] of [
    [-66.3, 141.6, [[0, 0.1], [1, 1.9]]],
    [-66.9, 115.0, [[0, -0.2], [6, -1.7]]],
    [-40.6, 187.4, [[0, 0.5], [2, 2.2]]],
    [-6.9, 196.7, [[0, 1.6], [3, 0.1]]],
    [26.4, 192.4, [[0, 1.4], [4, -0.6]]],
    [67.5, 112.1, [[0, -1.6], [5, 0.1]]],
  ]) {
    yard.put("names" + plates[1][0], (P) => namePost(P, plates), x, z, 0);
    disc(x, z, 0.06, 3, "Post impact");
  }

  for (const [x, z, yaw] of [[-46.2, 176.9, 0.9], [58.2, 70.3, 0.06]]) {
    yard.put("letters", letterBox, x, z, yaw);
    bar(x, z, yaw, 0.32, 0.2, 1.44, "Letter box impact");
  }
  for (const [x, z, yaw, size] of [[-55.9, 65.15, 0.01, 0], [-54.7, 65.1, -0.02, 1], [40.4, 65.6, 0.015, 0], [-80.7, 119.6, PI / 2, 1], [78.6, 109.4, PI, 0]]) {
    const w = size ? 0.66 : 0.92;
    yard.put("cabinet" + size, (P) => cabinet(P, w, size ? 1.08 : 1.28, 0.38), x, z, yaw);
    bar(x, z, yaw, w / 2 + 0.03, 0.21, 1.42, "Cabinet impact");
  }
  yard.put("plan", planPost, -20.2, 61.3, 0.5);
  bar(-20.2, 61.3, 0.5, 0.49, 0.07, 2.7, "Map impact");

  market(yard, disc, bar, obstacles, LAMPS);
  cafe(yard, disc, bar);
  cycles(yard, disc, bar);
  covers(yard);
  yard.build(scene);
  scene.add(smoke());
}

// Bollards follow the kerb on both sides of a crossing. The chair fits between two of them.
function posts(yard, disc, x, z, a) {
  const dx = -sin(a),
    dz = cos(a);
  for (const side of [-1, 1])
    for (const lateral of [-7.1, -5.6, -4.2, -2.75, 2.7, 4.15, 5.7, 7.0]) {
      if (rand() < 0.12) continue;
      const u = x + (lateral + spread(0.13)) * dz,
        v = z - (lateral + spread(0.13)) * dx;
      let d = 0;
      while (d < 26 && carriageway(u + side * d * dx, v + side * d * dz)) d += 0.05;
      const X = u + side * (d + 0.44) * dx,
        Z = v + side * (d + 0.44) * dz;
      if (d < 3 || d > 25 || carriageway(X, Z) || kerb(X, Z, 1).d < 0.25) continue;
      // A few have been nudged by a bumper.
      const hit = rand() < 0.12 ? 0.09 : 0.012;
      yard.put(side * a > 0 ? "bollardBall" : "bollard", (P) => bollard(P, side * a > 0), X, Z, rand() * 6, { lean: spread(hit), tip: spread(hit) });
      disc(X, Z, 0.07, 1.03, "Bollard impact");
    }
}

const CART = [-18.3, 62.9, 0.42];
function market(yard, disc, bar, obstacles, LAMPS) {
  const [kx, kz, kyaw] = [42.4, 76.45, PI + 0.02];
  yard.put("kiosk", kiosk, kx, kz, kyaw);
  bar(kx, kz, kyaw, 1.5, 0.93, 3.4, "Kiosk impact");
  bar(kx, kz, kyaw, 1.45, 0.3, 3.4, "Kiosk impact", -0.62);
  bar(kx, kz, kyaw, 1.45, 0.3, 3.4, "Kiosk impact", 0.62);
  // The folded doors, and the papers stacked at the foot of the counter.
  for (const s of [-1, 1]) {
    const o = { h: groundHeight(kx, kz) + 2.1, label: "Kiosk impact" };
    obstacles.push(segment(o, ...local(kx, kz, kyaw, s * 1.41, 1.0), ...local(kx, kz, kyaw, s * 1.98, 1.4), 0.06));
  }
  for (const [u, v, h] of [[-0.8, 1.25, 0.24], [1.02, 1.2, 0.3]]) disc(...local(kx, kz, kyaw, u, v), 0.2, h, "Kiosk impact");
  const [ix, iz] = local(kx, kz, kyaw, 0, 1.3);
  LAMPS.push({ x: ix, z: iz, y: groundHeight(ix, iz) + 1.9, r: 4.5, power: 0.42, color: 0xffd9a0 });
  const board = (name, back, x, z, yaw) => {
    yard.put("board" + name, (P) => sandwichBoard(P, name, back), x, z, yaw);
    bar(x, z, yaw, 0.32, 0.2, 1.05, "Sign impact");
  };
  board("poster1", "paper0", 39.7, 75.6, PI + 0.35);

  const [cx, cz, cyaw] = CART;
  yard.put("cart", chestnutCart, cx, cz, cyaw);
  bar(cx, cz, cyaw, 0.78, 0.42, 1.4, "Cart impact");
  LAMPS.push({ x: cx + 0.4, z: cz + 0.2, y: groundHeight(cx, cz) + 2, r: 3.6, power: 0.3, color: 0xffa65c });

  for (const [x, z, kind] of [[-38.6, 65.8, 0], [-35.4, 63.6, 0], [38.2, 66.4, 2], [-76.4, 137.2, 0], [39.4, 77.3, 2]]) {
    yard.put("tub" + kind, (P) => tub(P, kind), x, z, spread(0.12), { scale: 0.95 + rand() * 0.12 });
    bar(x, z, 0, 0.33, 0.32, 1.2, "Planter impact");
  }
}

// The fixed half of the corner café: a row of tables against the house, chairs turned to the
// street as they should be. The tables further out are loose and can be pushed (dynprops.js).
function cafe(yard, disc, bar) {
  [126.0, 127.8, 129.7, 131.4, 134.9].forEach((z, i) => {
    const X = -75.17 + spread(0.07),
      Z = z + spread(0.08),
      laid = [7, 0, 3, 1, 5][i];
    yard.put("table" + laid, (P, G) => bistroTable(P, G, laid), X, Z, rand() * 6);
    disc(X, Z, 0.3, 0.75, "Café table impact");
    for (const s of [-1, 1]) {
      const tone = (i + (s > 0 ? 1 : 0)) % 5 === 0 ? "weaveGreen" : "weaveRed",
        cx = X - 0.62 + spread(0.06),
        cz = Z + s * 0.29 + spread(0.04);
      yard.put(tone, (P) => bistroChair(P, tone), cx, cz, PI / 2 - s * 0.16 + spread(0.2));
      disc(cx, cz, 0.23, 0.9, "Café chair impact");
    }
  });
  for (const [x, z, yaw] of [[-72.35, 126.2, PI / 2 + 0.02], [-72.3, 128.3, PI / 2 - 0.03], [-72.4, 130.7, PI / 2 + 0.01]]) {
    yard.put("trough", (P) => trough(P), x, z, yaw);
    bar(x, z, yaw, 0.77, 0.2, 0.85, "Planter impact");
  }
  for (const [x, z] of [[-73.3, 125.05], [-75.28, 125.0]]) {
    yard.put("screen", (P, G) => windscreen(P, G), x, z, spread(0.02));
    bar(x, z, 0, 0.98, 0.05, 1.42, "Screen impact");
  }
  // Winter lights cross from the façade to the plane trees and back.
  const wall = [[-77.05, 4.75, 125], [-77.05, 4.7, 130.6], [-77.05, 4.8, 135.6]],
    trees = [[-66, 4.35, 120.1], [-66.2, 4.4, 129.2], [-65.7, 4.35, 137.8], [-73.2, 4.5, 133.7]];
  const y = groundHeight(-71, 129);
  const hang = [[wall[0], trees[0], 0.55], [wall[0], trees[1], 0.75], [wall[1], trees[1], 0.6], [wall[1], trees[2], 0.8], [wall[2], trees[2], 0.5], [trees[0], trees[1], 0.5], [trees[1], trees[2], 0.62]];
  yard.put("lights", (P) => hang.forEach(([a, b, sag], i) => lightString(P, a.map((v, k) => v - [-71, 0, 129][k]), b.map((v, k) => v - [-71, 0, 129][k]), sag, i)), -71, 129, 0, { y, tint: 1 });
}

function cycles(yard, disc, bar) {
  // Docks for the hire bikes, behind the row of loose ones. One is out of order.
  for (let i = 0; i < 9; i++) {
    const x = -42.9 + i * 1.05;
    yard.put(i === 7 ? "dockRed" : "dock", (P) => dock(P, i !== 7), x, 66.8, spread(0.015));
    disc(x, 66.8, 0.17, 0.79, "Dock impact");
  }
  yard.put("terminal", terminal, -44.8, 67.0, 0.03);
  bar(-44.8, 67.0, 0.03, 0.27, 0.11, 2.13, "Terminal impact");
  const looks = [
    { color: "#27465f", basket: true, step: true, turn: 0.42 },
    { color: "#7d2a22", flat: true, rack: false, turn: -0.3 },
    { color: "#1f2322", turn: 0.05 },
    { color: "#c9b98a", step: true, turn: -0.5 },
    { color: "#3f6b52", basket: true, turn: 0.2 },
  ];
  const rack = (x, z, yaw, bikes) => {
    yard.put("hoop", hoop, x, z, yaw);
    bar(x, z, yaw + PI / 2, 0.42, 0.03, 0.82, "Bike rack impact");
    bikes.forEach(([i, side, slide], n) => {
      const [u, v] = local(x, z, yaw, side * 0.2, slide),
        turn = yaw + spread(0.05) + (slide < 0 ? PI : 0);
      yard.put("bike" + i, (P) => bicycle(P, looks[i]), u, v, turn, { lean: side * (slide < 0 ? -1 : 1) * 0.075, tint: 0.95 });
      bar(u, v, turn + PI / 2, 0.86, 0.12, 1.02, "Bicycle impact");
      if (!n) yard.put("lock" + (i % 2), (P) => lock(P, i % 2 ? "#5a1f2a" : "#23262b"), x, z, yaw);
    });
  };
  rack(68.0, 128.8, PI / 2 + 0.02, [[0, 1, 0.12]]);
  rack(68.05, 129.85, PI / 2 - 0.03, [[1, 1, -0.1], [2, -1, 0.2]]);
  rack(68.0, 130.9, PI / 2, []);
  rack(68.1, 132.0, PI / 2 + 0.04, [[3, -1, 0.05]]);
  rack(-13.9, 195.9, 0.12, [[4, 1, 0.1]]);
  rack(-12.9, 196.05, 0.08, []);
  rack(-11.8, 196.2, 0.15, [[2, -1, -0.15]]);
  // Left against the stone under the terrace, by people who only meant to be a minute.
  for (const [i, x, z, yaw, lean] of COURT_BIKES) {
    yard.put("bike" + i, (P) => bicycle(P, looks[i]), x, z, yaw, { lean, tint: 0.95 });
    bar(x, z, yaw + PI / 2, 0.86, 0.12, 1.02, "Bicycle impact");
  }
}

// Iron set in the paving: water, gas, telephone. Nobody ever lined them up.
function covers(yard) {
  const kinds = [["water", 0.6], ["sewer", 0.72], ["telecom", 0.95, 0.65], ["gas", 0.32, 0.32], ["telecom", 0.62, 0.43], ["water", 0.44]];
  for (const [x, z, k, yaw] of [
    [-61.3, 73.4, 0, 0.4], [-58.9, 75.2, 2, 0.02], [-48.6, 72.6, 3, 0], [-12.4, 75.6, 2, 0.01], [3.2, 72.9, 1, 1], [22.6, 75.8, 0, 2], [37.6, 72.7, 3, 0.1], [50.8, 74.8, 2, -0.02], [58.4, 73.2, 5, 0.6],
    [-69.4, 117.6, 2, 1.55], [-69.9, 131.9, 0, 0.3], [-68.2, 140.2, 3, 0.7], [69.4, 121.5, 0, 0.3], [70.6, 130.4, 4, 1.5], [66.4, 152.2, 1, 0.2], [-6.4, 116.9, 5, 0], [9.6, 146.7, 1, 0.4], [-21.4, 129.5, 2, 0.4],
    [24.9, 133.8, 0, 1.2], [-11.6, 47.3, 1, 0], [8.4, 38.6, 5, 0], [12.7, 57.2, 4, 0.01], [-15.7, 22.9, 3, 0], [-54.8, 163.8, 4, 0.9], [20.4, 200.4, 0, 0], [-19.1, 199.6, 2, 0.3],
  ]) {
    const [name, w, d] = kinds[k];
    if (carriageway(x, z) || wellDepth(x, z, 1)) continue;
    yard.put("cover" + k, (P) => cover(P, name, w, d), x, z, yaw, { drape: true, y: groundHeight(x, z), tint: 0.75 + rand() * 0.4 });
  }
}

// Chestnut smoke: soft puffs that rise, drift with the wind and thin out.
function smoke() {
  const n = 16,
    g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("puff", new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => [i / n, rand()]).flat()), 2));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { clock: pavement.waterClock, night: pavement.nightLight },
    vertexShader: `
      attribute vec2 puff;uniform float clock;varying vec2 at;varying float age,kind;
      void main(){
        age=fract(clock*.17+puff.x);kind=puff.y;at=position.xy;
        float drift=age*age;
        vec3 p=vec3(.75*drift+.09*sin(clock*.9+puff.y*20.)*age,1.75*age-.35*drift,-.34*drift+.07*cos(clock*.7+puff.y*31.)*age);
        vec4 v=modelViewMatrix*vec4(p,1.);
        float turn=puff.y*6.3+age*1.4,c=cos(turn),s=sin(turn);
        v.xy+=mat2(c,s,-s,c)*position.xy*(.045+.42*age);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `
      uniform float night,clock;varying vec2 at;varying float age,kind;
      float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        float r=length(at),wisp=noise(at*2.1+kind*40.)*.65+noise(at*4.7+kind*70.+age)*.35;
        float a=smoothstep(1.,.15,r+(.5-wisp)*.9)*smoothstep(0.,.07,age)*pow(1.-age,1.6)*.2;
        gl_FragColor=vec4(mix(vec3(.62,.6,.58),vec3(.075,.07,.07),night),a);
      }`,
  });
  const mesh = new THREE.Mesh(g, m),
    [x, z] = local(...CART, chimney[0], chimney[2]);
  g.instanceCount = n;
  mesh.position.set(x, groundHeight(x, z) + chimney[1], z);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.3, 0.9, 0), 1.7);
  mesh.renderOrder = 4;
  mesh.userData.static = true;
  return mesh;
}
