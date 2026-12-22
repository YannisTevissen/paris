import * as THREE from "./vendor/three.module.js";
import { avenues, at } from "./avenues.js";
import { map } from "./geodata.js";
import { carriageway, groundHeight, ramps } from "./terrain.js";
import { lanes, bays, between, straight, spot, zebraDistance } from "./lanes.js";
import { closeStreets } from "./limits.js";
import { hangSheets } from "./hoardings.js";
import * as T from "./trades.js";
// Life on the pavements of the avenues: shops spill out where the map has
// shops, kerbs carry what kerbs carry, and a passage always stays free that a
// wheelchair can take.
const { PI } = Math,
  { rand } = T;

// Where someone walks on each pavement, between the trees and the shop fronts:
// [avenue, side, distance from its axis, from, to, width of the free passage]
const WALKS = [
  ["wilson", "l", -17, 24, 160, 1.6], ["wilson", "r", 21.7, 30, 158, 2.4], ["wilson", "m", 0.5, 32, 156, 3],
  ["kleber", "l", -7.4, 18, 156, 2.2], ["kleber", "r", 13.6, 18, 156, 2.4],
  ["poincare", "l", -9.2, 14, 115, 1.7], ["poincare", "r", 8.6, 14, 115, 1.7],
  ["eylau", "l", -11.6, 12, 94, 3], ["eylau", "r", 11.6, 12, 94, 3],
  ["mandel", "l", -20, 18, 118, 3], ["mandel", "r", 19.4, 26, 118, 4], ["mandel", "m", -1.2, 20, 118, 4],
  ["doumer", "l", -17.4, 8, 60, 2], ["tour", "r", 3, 10, 30, 2],
  ["franklin", "l", -7.6, 8, 44, 2], ["franklin", "r", 8.6, 10, 44, 1.8],
  ["chaillot", "l", -4.3, 14, 46, 1.4], ["chaillot", "r", 4.6, 14, 46, 1.6],
];
// Pavement polylines, one per direction, for whoever walks there.
//   { name, side, heading: 1 away from the square, -1 towards it, width, points }
export const strolls = WALKS.flatMap(([name, side, t, from, to, width]) =>
  [1, -1].map((heading) => {
    const points = [];
    for (let s = from; s <= to; s += 6) points.push(at(avenues[name], s, t + heading * Math.min(0.5, width / 4)));
    return { name, side, heading, width, points: heading > 0 ? points : points.reverse() };
  })
);

// Bays the works and deliveries have taken; the rest are free to park in.
const TAKEN = [["mandel", 58], ["kleber", 71], ["poincare", 44]];
const taken = (b) =>
  (b.lane.a === "mandel" && b.s > 113) || TAKEN.some(([a, s]) => b.lane.a === a && b.side === "r" && Math.abs(b.s + 2.6 - s) < 5.2);
// { x, y, z, heading, side, street }: centre of a car, heading as rotation.y for
// a model that faces +z. Cars on the left of the axis point to the square.
export const parking = bays
  .filter((b) => !taken(b))
  .map(({ x, z, heading, side, lane }) => ({ x, y: groundHeight(x, z), z, side, street: lane.a, heading: heading + (side === "l" ? PI : 0) }));

// Lamp posts along the kerbs, between two trees and clear of the crossings.
export const avenueLamps = [];
for (const [a, seed, side, from, to] of [
  ["wilson", 10, "r", 58, 160], ["wilson", -9, "l", 72, 160], ["kleber", 3, "r", 50, 156], ["kleber", 3, "l", 64, 156],
  ["poincare", 0, "r", 30, 116], ["poincare", 0, "l", 44, 116], ["mandel", 8, "r", 34, 118], ["mandel", -10, "l", 48, 118],
  ["doumer", -4, "l", 26, 62], ["franklin", 0, "r", 12, 46], ["chaillot", 0, "l", 14, 46],
])
  for (let s = from; s < to; s += 29) {
    const lane = lanes.find((l) => l.a === a && l.seed === seed);
    const spots = [0, 1, -1, 2, -2, 3, -3, 4, -4].map((d) => spot(lane, s + d, side, a === "chaillot" ? -0.4 : -0.75));
    const free = spots.find(([x, z]) => zebraDistance(x, z) > 3.2 && map.trees.every(([u, v]) => Math.hypot(u - x, v - z) > 1.9));
    if (free) avenueLamps.push(free);
  }

// ---- Placing things ----
const busy = [];
const fixed = () => [
  ...map.trees.map(([x, z]) => [x, z, 0.55]),
  ...map.metro.map(([, x, z]) => [x - 2.8, z, 3.6]),
  ...map.benches.map(([x, z]) => [x, z, 1.4]),
  ...ramps.map(({ x, z, nx, nz }) => [x + nx, z + nz, 2.2]),
  ...avenueLamps.map(([x, z]) => [x, z, 0.4]),
];
const clear = (x, z, r) => busy.every(([u, v, q]) => Math.hypot(u - x, v - z) > r + q);
const claim = (x, z, r) => busy.push([x, z, r]);
// Stands draw() at s, t of an avenue; it faces the road it lines.
function stand(K, a, s, t, r, draw, turn = t < 0 ? 0 : PI) {
  const [x, z] = at(avenues[a], s, t);
  if (!clear(x, z, r)) return false;
  claim(x, z, r);
  K.on(x, z, avenues[a].yaw + turn);
  draw();
  K.pop();
  return true;
}
// Pavement left between a shop front and the kerb, trees included.
function room(shop) {
  let d = 0.5;
  while (d < 16 && !carriageway(shop.x + shop.nx * d, shop.z + shop.nz * d)) d += 0.25;
  return d;
}

// What each trade puts out, on the side of its window and never at its door.
function dressShop(K, shop) {
  const deep = room(shop),
    off = shop.door - shop.along,
    [a, b] = off > 0 ? [-shop.w / 2, off - 0.8] : [off + 0.8, shop.w / 2],
    w = b - a,
    mid = (a + b) / 2;
  if (deep < 4.6 || w < 1.3) return;
  const px = shop.x + Math.cos(shop.ry) * mid,
    pz = shop.z - Math.sin(shop.ry) * mid;
  const put = (d, r, draw) => {
    const x = px + shop.nx * d,
      z = pz + shop.nz * d;
    if (!clear(x, z, r)) return;
    claim(x, z, r);
    K.on(px, pz, shop.ry);
    draw();
    K.pop();
  };
  const reach = deep > 9 ? 2.6 : 1.55;
  ({
    0: () => put(0.9, 0.6, () => T.menuBoardAt(K, 0, 0.75)),
    1: () => put(0.7, w / 2, () => T.greengrocer(K, Math.min(3.4, w))),
    2: () => put(0.6, 0.5, () => T.menuBoardAt(K, -0.3, 0.6)),
    3: () => (w > 2.7 ? put(reach / 2, w / 2, () => T.terrace(K, w, reach)) : put(0.8, 0.7, () => T.menuBoardAt(K, 0, 0.7))),
    4: () => put(0.5, 0.5, () => T.cardRack(K)),
    5: () => put(0.7, w / 2, () => T.greengrocer(K, Math.min(2.4, w))),
    6: () => put(0.5, 0.9, () => T.bookTrolley(K)),
    7: () => put(0.8, w / 2, () => T.florist(K, Math.min(3.2, w))),
  })[shop.name]();
  K.push(shop.x, shop.y, shop.z, shop.ry);
  if (rand() < 0.45) T.flagSign(K, shop.w / 2 + 0.12, 3.05, rand() < 0.16 ? "cross" : "disc");
  K.pop();
}

// ---- Set pieces ----
function scenes(K, glass) {
  // Moving day on avenue Kléber, plasterers on avenue d'Eylau.
  stand(K, "kleber", 71, 21.7, 5, () => T.removal(K, 12.6));
  stand(K, "eylau", 40, -16.7, 6, () => T.scaffold(K, 14.4, 16.4));
  // A rubble skip takes two bays, coned off from the traffic.
  stand(K, "mandel", 58, 11.55, 2.4, () => T.skip(K));
  for (const s of [55.4, 60.6]) stand(K, "mandel", s, 10.2, 0.3, () => T.cone(K, 0, 0));
  stand(K, "mandel", 58, 14.6, 1, () => T.sack(K, -0.4, 0) || T.sack(K, 0.25, 0.15));
  for (const [a, s, t] of [["wilson", 71.8, 16.35], ["mandel", 38.6, 14.9], ["kleber", 31.6, 12], ["eylau", 80, -8.6], ["doumer", 34, -14.7]])
    stand(K, a, s, t, 2.2, () => T.busShelter(K, glass));
  for (const [a, s, t] of [["wilson", 95, 16.2], ["mandel", 84, 14.4], ["kleber", 126, 11.7], ["eylau", 37, 8.6], ["poincare", 87, 6.3]])
    stand(K, a, s, t, 0.8, () => T.bottleBank(K));
  for (const [a, s, t] of [["kleber", 84.5, -4.2], ["poincare", 50, -6.5], ["eylau", 26, -7.4], ["mandel", 94.5, 14], ["wilson", 64, -14.5], ["doumer", 43, -14.2], ["franklin", 30, 6.6]])
    stand(K, a, s, t, 0.7, () => T.cabinet(K));
  for (const [a, s, t] of [["poincare", 44, 10.9], ["kleber", 96, -11.4], ["eylau", 50, 15.8]]) stand(K, a, s, t, 0.7, () => T.trolley(K, s > 45), PI / 3);
  // Cafés under the big houses near the square, whose ground floors are glass.
  for (const [a, s, t, w] of [["kleber", 26, 21.5, 7.5], ["kleber", 44, -12.2, 6], ["poincare", 30, -11.8, 5.6], ["eylau", 24, 17.3, 7.5], ["mandel", 50, 28, 8]])
    stand(K, a, s, t, w / 2, () => T.terrace(K, w, a === "poincare" ? 1.55 : 2.6));
  stand(K, "eylau", 33.5, 17.2, 2, () => T.florist(K, 3));
  stand(K, "kleber", 34, -12.2, 2, () => T.florist(K, 2.6));
  stand(K, "poincare", 38, 11.8, 1.6, () => T.greengrocer(K, 2.6));
  // The market spills over its own barriers on avenue du Président Wilson.
  for (let s = 127; s < 156; s += 4.7) {
    stand(K, "wilson", s, 17.1, 2, () => T.stall(K, 4), 0);
    stand(K, "wilson", s, 26.6, 2, () => T.stall(K, 4));
  }
}

// ---- Along the kerbs ----
function kerbside(K) {
  // Slim posts keep wheels off the corners, either side of each dropped kerb.
  for (const { x, z, tx, tz, nx, nz } of ramps) {
    if (Math.hypot(x, z - 125) < 74) continue;
    for (const d of [-5.6, -4.2, -2.8, 2.8, 4.2, 5.6]) {
      const u = x + tx * d + nx * 0.5,
        v = z + tz * d + nz * 0.5;
      if (carriageway(u, v) || !clear(u, v, 0.1)) continue;
      claim(u, v, 0.3);
      K.on(u, v);
      T.bollard(K, 0, 0);
      K.pop();
    }
  }
  for (const lane of lanes)
    for (const side of ["l", "r"]) {
      const off = lane[side]?.cycle;
      if (!off) continue;
      for (let s = lane.from + 2; s < lane.to; s += 3.4) {
        const [x, z] = spot(lane, s, side, off);
        if (zebraDistance(x, z) < 3.4 || !straight(lane, s, side)) continue;
        K.on(x, z, avenues[lane.a].yaw);
        T.cycleSeparator(K);
        K.pop();
      }
    }
  for (const b of bays) {
    if (!b.first) continue;
    const [l, r] = between(b.lane, b.s - 0.3);
    stand(K, b.lane.a, b.s - 0.3, b.side === "l" ? l - 0.5 : r + 0.5, 0.2, () => T.signPost(K, ["noParking", "permit"], 0.45), b.side === "l" ? PI / 2 : -PI / 2);
  }
  for (const [a, s, t, names, turn = -PI / 2, size] of [
    ["wilson", 27, -4, ["noEntry"], PI / 2], ["mandel", 17, -5.6, ["noEntry"], PI / 2], ["mandel", 17, 14, ["busLane"]], ["wilson", 31, 15.4, ["busLane"]],
    ["kleber", 20, -4, ["cycle"], -PI / 2, 0.45], ["kleber", 98, 10.9, ["crossing"]], ["poincare", 76, 6, ["crossing"]], ["eylau", 56, 7.6, ["crossing"]],
    ["eylau", 14, 7.3, ["thirty"]], ["doumer", 10, -13.6, ["thirty"], PI / 2], ["franklin", 8, 7, ["oneWay"], -PI / 2, 0.5], ["greuze", 2, 4, ["noEntry"], -PI / 2, 0.5],
  ])
    stand(K, a, s, t, 0.2, () => T.signPost(K, names, size), turn);
}
// Enamel plates at the corners, read from the square.
function plates(K) {
  for (const [name, a, s, t] of [
    ["wilson", "wilson", 27, -19], ["kleber", "kleber", 27, -12.6], ["kleber", "kleber", 27, 22.2], ["poincare", "poincare", 26, -12.3], ["poincare", "poincare", 27, 12.5],
    ["eylau", "eylau", 26, -18], ["eylau", "eylau", 20, 18], ["mandel", "mandel", 27, 28.7], ["doumer", "doumer", 6, -19.7], ["franklin", "franklin", 9, 12.1],
  ]) {
    const [x, z] = at(avenues[a], s, t - Math.sign(t) * 0.6);
    K.on(x, z, avenues[a].yaw + (t < 0 ? 0 : PI));
    T.streetPlate(K, name);
    K.pop();
  }
}

// Clear glass of the shelters, one mesh for all of them.
function shelterGlass() {
  const pos = [],
    v = new THREE.Vector3();
  const add = (K, a, b, c, d) => {
    for (const p of [a, b, c, a, c, d]) pos.push(...v.fromArray(p).applyMatrix4(K.m));
  };
  const build = (scene) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({ color: "#a9bab6", roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide })
    );
    mesh.userData.static = true;
    scene.add(mesh);
  };
  return { add, build };
}
export function dressStreets(scene, { K, B, M, trees, shops }) {
  busy.length = 0;
  busy.push(...fixed());
  const glass = shelterGlass();
  closeStreets(K, B, M, trees);
  scenes(K, glass.add);
  for (const shop of shops.filter((s) => Math.abs(s.x) < 222 && s.z < 304)) dressShop(K, shop);
  kerbside(K);
  plates(K);
  glass.build(scene);
  K.build(scene);
  hangSheets(scene);
}
