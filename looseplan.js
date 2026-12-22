import { BOXES, TOWERS } from "./looseforms.js";

// Where the loose things stand. Groups, because nothing in a street is alone:
// a terrace, a delivery, a row of bikes, cones left behind by a crew.
// Each group is placed as one; positions inside it are metres from its middle.
let seed = 77;
const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const between = (a, b) => a + (b - a) * rand();
const pick = (list) => list[Math.floor(rand() * list.length)];

const CLAY = ["#8f5f45", "#7d5743", "#9a6d50", "#6f6a62"],
  CRATE = ["#2f5a44", "#33507c", "#6d6f70", "#7a2f2a", "#2f5a44"],
  CAP = ["#7a1f22", "#b08d3c", "#1f2c4a", "#2b2b2b"],
  TIN = ["#a3271f", "#24508c", "#c46a1c", "#2c6a48", "#8a8d90"],
  METAL = ["#a9803a", "#3b332c", "#a9803a", "#9ca0a1", "#99614a", "#3b332c", "#b0606c"],
  PAINT = ["#6f887b", "#2c5f8a", "#8c2f2a", "#c9c1a8", "#33383a", "#6f887b"],
  SHARE = ["#a7b34c", "#2f8f86", "#a7b34c", "#c9502f"],
  LID = ["#b99a2c", "#2f4f3c", "#b8b9b2", "#2f4f3c"];

const thing = (kind, x, z, yaw = between(0, 6.28), more = {}) => ({ kind, x, z, yaw, y: 0, dirt: between(0.35, 0.95), ...more });
const bottle = (x, z, y = 0) => thing("bottle", x, z, undefined, { y, tint: pick(CAP) });
const can = (x, z, y = 0) => thing("can", x, z, undefined, { y, tint: pick(TIN) });
const carton = (x, z, size, yaw, y = 0) => thing("carton" + size, x, z, yaw, { y, scale: BOXES[size], dent: rand() < 0.4 ? between(0.15, 0.5) : 0.04 });
const crate = (x, z, yaw, y = 0, tint = pick(CRATE)) => thing("crate", x, z, yaw, { y, tint });
const cone = (x, z) => thing("cone", x, z, undefined, { dirt: between(0.6, 1) });
const bin = (x, z, yaw) => thing("bin", x, z, yaw + between(-0.14, 0.14), { tint: "#2f4f3c", lid: pick(LID), dirt: between(0.6, 1) });
const olive = (x, z) => thing("olive", x, z, undefined, { tint: pick(CLAY) });
const parked = (kind, x, z, yaw, tints) => thing(kind, x, z, yaw, { tint: pick(tints), lean: kind === "bike" ? 0.105 : 0.12 });
const fallen = (kind, x, z, yaw, tints) => thing(kind, x, z, yaw, { tint: pick(tints), lean: 1.42 });
// A table with chairs pulled up to it, or pushed back by whoever just left.
function table(x, z, tint, seats, extras = []) {
  const list = [thing("table", x, z)];
  for (const a of seats) {
    const r = between(0.56, 0.74),
      at = a + between(-0.16, 0.16);
    list.push(thing("chair", x + Math.sin(at) * r, z + Math.cos(at) * r, at + Math.PI + between(-0.3, 0.3), { tint, dirt: between(0.2, 0.7) }));
  }
  return [...list, ...extras.map((make) => make(x + between(-0.14, 0.14), z + between(-0.14, 0.14), 0.749))];
}
const row = (n, from, step, make) => Array.from({ length: n }, (_, i) => make(from + i * step + between(-0.12, 0.12), i));
const fence = (x, z, yaw) => thing("barrier", x, z, yaw, { dirt: between(0.4, 1) });
const [N, E, S, W] = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];

export const groups = () => [
  // The museum café, either side of its door.
  { x: 20.1, z: 31.4, things: [...table(0, 0, "#6d2226", [0.4, 2.6, 4.4], [bottle]), thing("parasol", -0.95, 0.75, 0.2, { tint: "#c8bc9b" })] },
  { x: 17.4, z: 29.1, things: table(0, 0, "#6d2226", [1.2, 4.1], [can]) },
  { x: 20.3, z: 39.4, things: [...table(0, 0, "#6d2226", [0.9, 3.2, 5.2]), thing("parasol", -0.9, -0.85, 0.5, { tint: "#c8bc9b" })] },
  { x: 17.6, z: 41.4, things: table(0, 0, "#6d2226", [0.1, 3.4], [bottle]) },
  { x: 22.3, z: 37.4, things: [thing("menu", 0, 0, W + 0.35)] },
  { x: 25.1, z: 33, things: [olive(0, 0)] },
  { x: 25.1, z: 38.3, things: [olive(0, 0)] },
  // The corner café on the square.
  { x: -73.9, z: 127, things: table(0, 0, "#274a3a", [0.2, 3.1], [can]) },
  { x: -70.8, z: 129.2, things: [...table(0, 0, "#274a3a", [1.1, 3.6, 5.1], [bottle]), thing("parasol", 0.8, -0.95, 0.1, { tint: "#5f2126" })] },
  { x: -74, z: 131.6, things: table(0, 0, "#274a3a", [0.3, 2.9]) },
  { x: -71.2, z: 133.4, things: table(0, 0, "#274a3a", [1.9, 4.6], [bottle, can]) },
  { x: -69.4, z: 136.4, things: [thing("menu", 0, 0, E - 0.3)] },
  { x: -75.8, z: 124, things: [olive(0, 0)] },
  { x: -75.4, z: 137.4, things: [thing("papers", 0, 0, 0.2)] },
  // Avenue: a small terrace, then a delivery nobody has carried in yet.
  { x: 15.2, z: 222, things: table(0, 0, "#2b3c5c", [0.3, 3.3], [bottle]) },
  { x: 15.4, z: 225.6, things: table(0, 0, "#2b3c5c", [0.1, 2.8]) },
  { x: 12.4, z: 219.6, things: [thing("menu", 0, 0, N + 0.4)] },
  { x: 16, z: 230, things: [crate(0, 0, 0.1), crate(0.03, 0.02, 0.16, 0.291), crate(-0.72, 0.2, 0.5), carton(0.02, 0.9, 0, 0.05), carton(0.06, 0.88, 1, 0.3, 0.362), carton(-0.62, 1, 2, 1.45)] },
  { x: 16.6, z: 235, things: [bin(0, 0, W), bin(0, 0.72, W)] },
  // Across the road, bin day.
  { x: -16.4, z: 214, things: [bin(0, 0, E), bin(0.05, 0.75, E), carton(0.7, 1.4, 1, 0.8), carton(0.1, 1.55, 0, 0.1), carton(0.2, 1.5, 1, 1.2, 0.362)] },
  { x: -15.8, z: 224.4, things: [thing("menu", 0, 0, E + 0.3), thing("papers", -1.1, 1.3, 1.4)] },
  { x: -9.6, z: 206.5, things: [parked("scooter", 0, 0, 0.5, SHARE), parked("scooter", 0.75, 0.25, 0.62, SHARE)] },
  // Bikes by the west wing, not one of them quite straight.
  { x: -39.5, z: 67.9, things: row(7, -3.4, 1.05, (x, i) => (i === 4 ? null : parked("bike", x, between(-0.1, 0.1), between(-0.12, 0.12) + (i % 3 ? 0 : N), PAINT))) },
  { x: 33.4, z: 114.6, things: [parked("bike", 0, 0, 0.7, PAINT), parked("scooter", 1.1, 0.7, 1.9, SHARE)] },
  { x: 57.6, z: 68.6, things: [fallen("scooter", 0, 0, 1.2, SHARE)] },
  { x: -22.6, z: 60.8, things: [parked("scooter", 0, 0, 2.4, SHARE), parked("scooter", 0.8, 0.3, 2.1, SHARE)] },
  // Cones in a line, a stride and a half apart: somebody was painting.
  { x: 45, z: -4.7, things: row(7, -7.2, 2.35, (x, i) => cone(x, (i % 2 ? 0.16 : -0.12))) },
  // Barriers waiting for an event at the edge of the parvis, crates behind them.
  { x: 22.6, z: 61.6, things: [fence(-1.2, 1.3, 0.05), fence(1.15, 1.42, -0.04), fence(2.42, 0.16, E + 0.06), cone(-2.7, 1.5), cone(-2.9, 0.2)] },
  { x: 22.8, z: 60, things: [crate(-0.62, 0, 0.03), crate(0, 0.03, -0.04), crate(0.62, 0, 0.05), crate(-0.31, 0.01, 0.02, 0.291), crate(0.31, 0.02, -0.03, 0.291), crate(0.02, 0.01, 0.08, 0.582)] },
  { x: -41, z: -12.6, things: [fence(-2.4, 0, 0.08), fence(0, 0.1, -0.03), fence(2.38, -0.1, 0.05)] },
  { x: -33.8, z: -11.2, things: [cone(0, 0), cone(-0.55, 0.8), cone(0.5, 0.86), cone(-0.95, 1.7), cone(0.06, 1.66), cone(1, 1.74)] },
  { x: 11, z: 204, things: [fence(0, 0, E + 0.05), fence(0.05, 2.42, E - 0.04), cone(1, -1.2)] },
  // Boxes left by a stall, a can on top.
  { x: -23.4, z: 64.2, things: [carton(0, 0, 2, 0.1), carton(0.05, 0.02, 0, 0.35, 0.424), carton(0.04, 0, 1, -0.2, 0.788), carton(0.72, 0.15, 0, 1.2), carton(-0.62, 0.3, 1, 0.7), can(0.7, 0.12, 0.366)] },
  { x: -23.2, z: 66.4, things: [thing("papers", 0, 0, 0.4)] },
  // The souvenir seller, and the one with the balloons.
  { x: -18.9, z: 32, mat: E + 0.06, things: Array.from({ length: 9 }, (_, i) => tower(i)) },
  { x: -17.2, z: 27.4, things: [thing("weight", 0, 0, 0, { tint: "#8f2c33", balloons: 6 })] },
  // Potted olives at the ends of the low walls.
  ...[[18, 45.6], [-18, 45.6], [18, 24], [-18, 24]].map(([x, z]) => ({ x, z, things: [olive(0, 0)] })),
  // The square and the gardens.
  { x: -26, z: 146, things: [thing("football", 0, 0), crate(-2.4, 0.3, 0.8), crate(-2.2, 2.9, 0.2)] },
  { x: 27.6, z: 147, things: [bin(0, 0, -0.6), bin(0.72, 0.3, -0.5)] },
  { x: 23.6, z: -124, things: [thing("beachball", 0, 0), bottle(1.1, 0.7)] },
  { x: -30, z: -141, things: [fallen("bike", 0, 0, 0.8, PAINT), thing("football", 1.9, 1.2)] },
  { x: 35.6, z: -91, things: [bin(0, 0, W)] },
];
function tower(i) {
  const size = [0, 1, 0, 2, 0, 1, 0, 2, 1][i],
    line = i % 2;
  return thing("tower" + size, -0.24 + line * 0.24 + between(-0.02, 0.02), -0.56 + i * 0.138, undefined, {
    y: 0.012,
    scale: Array(3).fill(TOWERS[size]),
    tint: METAL[i % METAL.length],
    dirt: 0.15,
  });
}
