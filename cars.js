import * as THREE from "./vendor/three.module.js";
import { segment } from "./contacts.js";
import { grade } from "./terrain.js";
import { Fleet, MODELS } from "./fleet.js";
import { bays } from "./carlanes.js";
import { Traffic, TRAFFIC } from "./traffic.js";

let seed = 777;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// Draw from [weight, value] pairs.
const draw = (table) => {
  let t = rand() * table.reduce((n, [w]) => n + w, 0);
  for (const [w, v] of table) if ((t -= w) < 0) return v;
};
// What Paris drives: greys, black and white, then a little blue and red. The
// second value is how much metal flake the paint carries.
const PAINTS = [
  [9, ["#e3e4e2", 0]],
  [7, ["#d6d8d9", 0.35]],
  [9, ["#0b0c0e", 0.35]],
  [6, ["#15171a", 0.9]],
  [9, ["#4a4e53", 1]],
  [8, ["#777c81", 1]],
  [6, ["#a3a7aa", 1]],
  [5, ["#2b2f36", 1]],
  [5, ["#142a48", 0.9]],
  [3, ["#2a5674", 1]],
  [3, ["#7a0f14", 0.7]],
  [1.5, ["#8f1218", 0]],
  [1.5, ["#5a4a3c", 1]],
  [1.5, ["#b7aa92", 1]],
  [1, ["#28433a", 0.8]],
  [0.6, ["#a8481c", 0.8]],
];
const PARKED = [
  [34, "hatch"],
  [20, "suv"],
  [13, "saloon"],
  [14, "estate"],
  [12, "van"],
];
const RIMS = [[5, "sport"], [4, "fine"], [4, "cover"]];
function dressed(name) {
  const [colour, flake] = name === "bus" ? ["#dfe1de", 0] : name === "taxi" ? draw([[5, ["#0b0c0e", 0.5]], [2, ["#33373c", 1]], [1, ["#dcdedd", 0]]]) : name === "van" && rand() < 0.7 ? ["#dfe0dd", 0] : draw(PAINTS);
  return { colour, flake, dirt: 0.2 + 0.75 * rand() ** 2, rims: name === "van" ? "cover" : draw(RIMS) };
}

// The body as the chair feels it: rounded corners, a bowed nose, and a cabin
// that stands higher than the bonnet. [x0, x1, z, radius, height] in car space.
function shell({ L, W, H, belt, screen, back, cabin }) {
  const r = Math.min(0.66, W * 0.255),
    end = L / 2 - r,
    side = W / 2 - r,
    low = screen ? belt(0) + 0.03 : H;
  const parts = [
    [-end + 0.06, end - 0.1, -side, r, low],
    [-end + 0.06, end - 0.1, side, r, low],
    [-end, end, 0, r, low],
  ];
  if (screen) {
    const half = cabin(0) - 0.06;
    parts.push([back[0][0] + half - 0.05, screen[0][0] - half - 0.25, 0, half, H]);
  }
  return parts;
}

// A car in the world: its shape in the fleet, its hull in the list of
// obstacles, and a body that rocks on its springs when something runs into it.
class Car {
  constructor(fleet, name, look, obstacles, moving) {
    this.shape = fleet.add(name, { ...look, driven: moving });
    this.shape.road.order = "YZX";
    this.fleet = fleet;
    this.type = MODELS[name];
    this.hull = shell(this.type).map((part) => {
      const o = { label: "Car impact", part, onContact: (speed, nx, nz) => this.knock(speed, nx, nz) };
      if (moving) o.vx = o.vz = 0;
      obstacles.push(o);
      return o;
    });
    // Pitch, roll and heave with their speeds, and where they settle.
    this.lean = [0, 0, 0];
    this.swing = [0, 0, 0];
    this.rest = [0, 0, 0];
  }
  // (x, z) is the middle of the car, (dx, dz) where its nose points.
  put(x, z, dx, dz, speed = 0) {
    const [f, r] = this.type.axles,
      w = this.type.W / 2 - 0.12,
      { shape } = this;
    const nose = grade(x + dx * f, z + dz * f),
      tail = grade(x + dx * r, z + dz * r),
      left = grade(x + dz * w, z - dx * w),
      right = grade(x - dz * w, z + dx * w);
    const y = tail + ((nose - tail) * -r) / (f - r) - 0.13;
    shape.road.set(Math.atan2(left - right, 2 * w), Math.atan2(-dz, dx), Math.atan2(nose - tail, f - r));
    this.fleet.pose(shape, x, y, z);
    Object.assign(this, { x, z, dx, dz });
    for (const o of this.hull) {
      const [x0, x1, side, radius, h] = o.part;
      segment(o, x + dx * x0 - dz * side, z + dz * x0 + dx * side, x + dx * x1 - dz * side, z + dz * x1 + dx * side, radius);
      o.h = y + h;
      o.minY = y + 0.08;
      if (o.vx === undefined) continue;
      o.vx = dx * speed;
      o.vz = dz * speed;
    }
  }
  // The normal points from the car to whatever hit it.
  knock(speed, nx, nz) {
    if (speed < 0.3) return;
    const push = Math.min(speed, 6) * 0.14;
    this.swing[0] += (nx * this.dx + nz * this.dz) * push * 0.6;
    this.swing[1] -= (nz * this.dx - nx * this.dz) * push;
    this.swing[2] -= push * 0.08;
    rocking.add(this);
  }
  // True while there is still something to see.
  rock(dt) {
    let left = 0;
    for (let i = 0; i < 3; i++) {
      this.swing[i] += (-78 * (this.lean[i] - this.rest[i]) - 3.4 * this.swing[i]) * dt;
      this.lean[i] += this.swing[i] * dt;
      left += Math.abs(this.lean[i] - this.rest[i]) + Math.abs(this.swing[i]) * 0.1;
    }
    this.shape.sway = this.lean;
    this.fleet.stale.add(this.shape);
    return left > 0.0004;
  }
}
const rocking = new Set();
let fleet;

export function parkCars(scene, obstacles) {
  const spots = bays(rand, () => {
    const name = draw(PARKED),
      { L, W } = MODELS[name];
    return { name, L, W };
  });
  fleet = new Fleet(scene, spots.length + TRAFFIC.length);
  let last;
  for (const { name, x, z, angle } of spots) {
    // Two of a colour side by side look like a car dealer's.
    let look = dressed(name);
    if (look.colour === last) look = dressed(name);
    last = look.colour;
    const car = new Car(fleet, name, look, obstacles, false);
    // Wheels are seldom left quite straight.
    car.shape.steer = (rand() - 0.5) * 0.5 * rand();
    car.shape.roll = rand() * 6;
    car.put(x, z, Math.cos(angle), -Math.sin(angle));
  }
}
export function createTraffic(scene, obstacles) {
  const cars = TRAFFIC.map((name) => new Car(fleet, name, dressed(name), obstacles, true)),
    traffic = new Traffic(scene, fleet, cars, obstacles, rand);
  const step = (dt, player) => {
    traffic.step(dt, player);
    for (const car of rocking) if (!car.rock(dt)) rocking.delete(car);
  };
  step.cars = traffic.cars;
  return step;
}
