import * as THREE from "./vendor/three.module.js";
import { groundHeight, inPool, steps } from "./terrain.js";
import { STEP_SEATS } from "./court-plan.js";
import { actor } from "./actors.js";
import { contactAt } from "./contacts.js";
import { map } from "./geodata.js";
import { makeDog, makeLeash } from "./dogs.js";
import { birds } from "./birds.js";
import { pavement } from "./pavement.js";
import { assemble } from "./crew.js";
import { buildNav } from "./nav.js";
import { strollers, TOWER } from "./stroll.js";
import { strolls } from "./streets.js";
// Ambient life: pigeons that peck and take off when the chair comes close, leaves drifting down,
// and the people of the square. Who is there and where is decided here; how they are drawn is in
// crowd.js and skin.js, how they move in crew.js, what they do in stroll.js.
let seed = 31337;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const between = (a, b) => a + rand() * (b - a),
  pick = (list) => list[Math.floor(rand() * list.length)];

// --- Places worth stopping at --------------------------------------------------------------------
// `face` is what one looks at from there.
function buildPlaces(nav, obstacles) {
  const spot = (x, z, kind, opts = {}) => {
    const at = nav.settle(x, z, 1);
    return at && { x: at[0] + between(-0.3, 0.3), z: at[1] + between(-0.3, 0.3), kind, face: TOWER, ...opts };
  };
  const wall = obstacles.find((o) => o.label === "Muret" && o.w > 60);
  const square = [], north = [], island = [], garden = [], west = [], east = [];
  // Along the parapet above the gardens, elbows on the stone.
  if (wall)
    for (const x of [-13, -10.5, -8, -5.5, -3, -0.5, 2, 4.5, 7, 9.5, 12]) {
      const z = wall.z + wall.d / 2 + 0.46;
      // Too close to the stone for the walking grid: come by the free cell behind.
      square.push({ x, z, via: nav.settle(x, z + 0.6, 1), kind: x % 1 ? "rail" : "photo", rail: wall.h - groundHeight(x, z), face: { x: x * 1.4, z: -620, y: 105 }, time: 22, pull: 1.5 });
    }
  for (const [x, z] of [[-6, 9], [5, 7], [0, -4], [-9, -14], [8, -12], [-3, 22], [6, 27], [-8, 33], [2, 41], [9, 48], [-5, 55], [4, 62], [-11, 45]]) square.push(spot(x, z, "photo", { time: 11 }));
  for (const s of [-1, 1]) for (const z of [18.8, 29.5, 40.3, 51.1]) square.push(spot(s * 19.8, z + 1.6, "look", { face: { x: s * 22.6, y: groundHeight(s * 22.6, z) + 3.6, z }, time: 7, pull: 0.7 }));
  for (const s of [-1, 1]) {
    // The posters, the corners of the pavement, the metro stairs.
    north.push(spot(s * 26, 70, "look", { face: { x: s * 26, y: 2.2, z: 68 }, time: 9 }));
    for (const x of [8, 17, 34, 43, 52, 62]) north.push(spot(s * x, between(69, 74), pick(["look", "photo"]), { time: 5, pull: 0.8 }));
    for (const [x, z] of [[8, 118], [14, 126], [10, 134], [17, 142], [7, 150], [20, 119], [21, 133]]) island.push(spot(s * x, z, "look", { face: pick([{ x: 0.2, y: 7, z: 115.5 }, { x: s * 14, y: 1, z: 139 }, TOWER]), time: 7 }));
    for (const [x, z] of [[5, -56], [12, -62], [30, -60], [46, -58], [33, -72], [50, -76], [10, -80], [26, -88], [4, -92], [36, -96], [63, -66]]) garden.push(spot(s * x, z, "photo", { time: 9 }));
  }
  // At the theatre: a look through the tall windows, a word at the doors.
  for (const x of [-21.4, -2.6, 4.4, 14.2]) garden.push(spot(x, -39.6, "look", { time: 9, face: { x: x * 1.05, y: -10, z: -36 } }));
  for (const [x, z] of [[-58, 58], [-66, 64], [-78, 60], [-88, 64], [-97, 60], [-70, 71]]) west.push(spot(x, z, "look", { time: 6, face: { x: x - 2, y: 2, z: z - 12 } }));
  for (const [x, z] of [[66, 118], [72, 124], [78, 119], [90, 122], [70, 142], [82, 146], [98, 128]]) east.push(spot(x, z, "look", { time: 6, face: { x, y: 2, z: z + 9 } }));
  // Along the avenues: shop windows on the house side, a glance at the road now and then.
  const streets = {};
  for (const { name, side, heading, points } of strolls) {
    if (heading < 0) continue;
    const list = (streets[name + side] = []);
    points.forEach(([x, z], i) => {
      const [u, v] = points[i ? i - 1 : 1], l = Math.hypot(x - u, z - v) * (i ? 1 : -1),
        out = (side === "r" ? 1 : side === "l" ? -1 : pick([-1, 1])) * (rand() < 0.8 ? 1 : -1);
      list.push(spot(x, z, "look", { time: 4, face: { x: x - ((z - v) / l) * out * 9, y: 1.5, z: z + ((x - u) / l) * out * 9 } }));
    });
  }
  // Only keep what can be reached from the first of each list.
  const joined = (list) => {
    list = list.filter(Boolean);
    const count = {}, zone = (s) => nav.area(...(s.via ?? [s.x, s.z]));
    for (const s of list) count[zone(s)] = (count[zone(s)] ?? 0) + 1;
    const main = Object.keys(count).filter((k) => +k).sort((a, b) => count[b] - count[a])[0];
    return list.filter((s) => String(zone(s)) === main);
  };
  return { square: joined([...square, ...north.slice(0, 4)]), north: joined(north), island: joined(island), garden: joined(garden), west: joined(west), east: joined(east), ...Object.fromEntries(Object.entries(streets).map(([k, list]) => [k, joined(list)])) };
}
// Seats: public benches, the low walls of the forecourt, the rim of the fountain.
function buildSeats(obstacles) {
  const seats = [];
  for (const [x, z] of map.benches) {
    if (Math.abs(x) > 80 || z > 165) continue;
    const yaw = Math.atan2(-x, 116 - z);
    for (const u of [-0.42, 0.4]) seats.push({ kind: "bench", x: x + Math.cos(yaw) * u - Math.sin(yaw) * 0.12, z: z - Math.sin(yaw) * u - Math.cos(yaw) * 0.12, yaw, top: groundHeight(x, z) + 0.46 });
  }
  for (const o of obstacles) {
    if (o.label === "Muret" && o.w < 1 && Math.abs(o.x) === 18)
      for (const u of [-2.6, -1.9, 2.2]) seats.push({ kind: "wall", x: o.x - Math.sign(o.x) * 0.12, z: o.z + u, yaw: -Math.sign(o.x) * (Math.PI / 2), top: o.h });
    if (o.label === "Banc de pierre") for (const u of [-0.5, 0.35]) seats.push({ kind: "court", x: o.x + u, z: o.z - 0.06, yaw: Math.PI, top: o.h });
    if (o.label === "Fontaine de Varsovie" && o.ax !== undefined) {
      const l = Math.hypot(o.bx - o.ax, o.bz - o.az);
      if (l < 1.2 || o.z < -108) continue;
      // Facing away from the water, where there is dry ground for the feet.
      let nx = (o.bz - o.az) / l, nz = (o.ax - o.bx) / l;
      const dry = (s) => !inPool(o.x + nx * s, o.z + nz * s) && Math.abs(groundHeight(o.x + nx * s, o.z + nz * s) - o.h + 0.5) < 0.3;
      if (!dry(0.9)) (nx = -nx), (nz = -nz);
      const kerb = obstacles.some((q) => q !== o && q.label === o.label && contactAt(o.x + nx * 0.8, o.z + nz * 0.8, 0.15, q));
      if (!dry(0.9) || kerb) continue;
      seats.push({ kind: "basin", x: o.x + nx * 0.12, z: o.z + nz * 0.12, yaw: Math.atan2(nx, nz), top: o.h });
    }
  }
  return seats;
}

// --- Who is there ----------------------------------------------------------------------------------
function crowd(scene, obstacles, models, clips, children) {
  const nav = buildNav(obstacles),
    crew = assemble(scene, models, children, clips),
    places = buildPlaces(nav, obstacles),
    minds = strollers(crew, nav, obstacles, rand),
    groups = [];
  const add = (role, x, z, wish, opts) => {
    const p = crew.recruit(wish, rand);
    Object.assign(p, { role, x, z, yaw: between(0, 6.28), speed: p.pace * between(0.92, 1.2), state: "walk", party: p }, opts);
    p.eyes = { x, y: 0, z };
    return p;
  };
  const equip = (p, thing) => thing && crew.give(p, thing);
  // Walkers start somewhere along one of their own walks.
  const start = (list) => {
    const a = pick(list), b = pick(list), way = a !== b && nav.route(a.x, a.z, b.x, b.z);
    if (!way) return [a.x, a.z];
    const [x, z] = way[0], t = rand() * 0.8;
    return [a.x + (x - a.x) * t, a.z + (z - a.z) * t];
  };
  function stroll(where, wish, thing, opts) {
    const list = places[where];
    if (!list?.length) return null;
    const [x, z] = start(list),
      p = add("walk", x, z, wish, { places: list, ...opts });
    equip(p, thing);
    return p;
  }
  function join(leader, side, wish, thing, back = 0) {
    const p = add("walk", leader.x + Math.cos(leader.yaw) * side, leader.z - Math.sin(leader.yaw) * side, wish, { leader, side, back, party: leader, yaw: leader.yaw });
    p.speed = leader.speed;
    (leader.mates ??= []).push(p);
    equip(p, thing);
    return p;
  }
  const company = (standing, ...members) => groups.push({ members, standing, turn: rand() * 4 });

  // Couples and friends, and a few families.
  const PAIRS = [["square", "phone"], ["square", null], ["square", "camera"], ["square", "cup"], ["north", "shopping"], ["garden", null], ["island", null], ["garden", "camera"], ["square", "shopping"], ["west", null], ["east", "cup"]];
  for (const [where, thing] of PAIRS) {
    const a = stroll(where, {}, thing);
    if (!a) continue;
    a.speed *= 0.88;
    a.pocket = !thing && rand() < 0.6;
    const b = join(a, pick([-1, 1]) * between(0.66, 0.8), {}, rand() < 0.2 ? "cup" : null);
    company(false, a, b);
  }
  for (const where of ["square", "island", "garden"]) {
    const a = stroll(where, {}, where === "garden" ? null : "stroller");
    if (!a) continue;
    a.speed *= 0.8;
    const b = join(a, -0.78, {}, null);
    if (children.length) {
      const c = join(b, -0.46, { child: true }, null, 0.05);
      // Leading by the hand.
      c.link = [0, 0.2 * c.size, 0.93 * c.size, 0.08];
      b.link = [1, -0.24, 0.72, 0.06];
      c.leader = b;
      b.mates = null;
      a.mates = [b, c];
    }
    company(false, a, b);
  }
  // People on their own, each with something to do or carry.
  const SOLO = [
    ["square", "camera"], ["square", "phone"], ["square", null], ["square", "phone"], ["island", "phone"],
    ["north", "suitcase"], ["north", null], ["north", "phone"], ["north", "cup"],
    ["island", "cane"], ["island", null], ["garden", "phone"], ["garden", null],
    ["west", "shopping"], ["west", null], ["west", "cup"], ["west", null], ["east", null], ["east", "shopping"], ["east", "phone"], ["east", "suitcase"],
  ];
  SOLO.forEach(([where, thing], i) => {
    const p = stroll(where, {}, thing);
    if (!p) return;
    if (thing === "cane") p.speed *= 0.62;
    if (thing === "suitcase") p.speed *= 1.12;
    // Some of them walk a dog.
    if ([2, 6, 10, 12, 17].includes(i)) walkDog(p, i + 1);
  });
  // The avenues: residents, shoppers, somebody late for something.
  const STREETS = {
    wilsonl: 2, wilsonr: 4, wilsonm: 1, kleberl: 2, kleberr: 5, poincarel: 2, poincarer: 3, eylaul: 3, eylaur: 4,
    mandell: 3, mandelr: 3, mandelm: 2, doumerl: 2, franklinl: 1, franklinr: 1, chaillotr: 1, garden: 4,
  };
  let nth = 0;
  for (const [where, count] of Object.entries(STREETS))
    for (let i = 0; i < count; i++, nth++) {
      const thing = ["shopping", null, "phone", null, "cup", "shopping", null, "suitcase", null, "stroller", "phone", null, "cane"][nth % 13],
        p = stroll(where, {}, thing);
      if (!p) continue;
      if (where !== "garden") p.stride = 55;
      if (thing === "cane") p.speed *= 0.62;
      if (!thing && nth % 3 === 1) {
        p.speed *= 0.9;
        company(false, p, join(p, pick([-1, 1]) * between(0.62, 0.74), {}, rand() < 0.3 ? "shopping" : null));
      } else if (!thing && nth % 4 === 0) walkDog(p, nth);
    }
  function walkDog(p, i) {
    p.dog = makeDog(i);
    scene.add(p.dog.root);
    p.dg = { x: p.x + 0.72, z: p.z, yaw: p.yaw, v: 0, body: p.dog.root };
    p.leash = makeLeash();
    scene.add(p.leash);
  }
  // Circles of talk, by the cafe and gallery doors, on the terraces, at the corner.
  for (const [x, z, n] of [[-24.6, 33.4, 2], [24.4, 37.2, 3], [-14, 17, 2], [12.5, 9, 2], [-11, -15, 2], [13.5, 64, 2], [-47, 71, 2], [9, 123, 2], [-13, -56, 2]]) {
    const at = nav.settle(x, z, 2);
    if (!at) continue;
    const members = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + between(-0.25, 0.25), r = n > 2 ? 0.72 : 0.56;
      const p = add("stand", at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r, {});
      p.yaw = Math.atan2(at[0] - p.x, at[1] - p.z) + between(-0.3, 0.3);
      p.home = { x: p.x, z: p.z, yaw: p.yaw };
      equip(p, rand() < 0.18 ? "cup" : rand() < 0.14 ? "shopping" : null);
      p.party = members[0] ?? p;
      crew.play(p, "look", 0.01);
      members.push(p);
    }
    company(true, ...members);
  }
  // One poses with the tower behind, the other steps back to get it all in.
  for (const [x, z] of [[-2.5, 30], [4.5, -9]]) {
    const at = nav.settle(x, z, 2);
    if (!at) continue;
    const a = add("stand", at[0], at[1], {}), b = add("stand", at[0] + 0.2, at[1] + 2.9, {}, { party: a });
    a.yaw = 0;
    b.yaw = Math.PI;
    for (const p of [a, b]) (p.home = { x: p.x, z: p.z, yaw: p.yaw }), crew.play(p, "look", 0.01);
    equip(b, "phone");
    b.photo = "phone";
    b.aims = a.eyes;
    a.aims = b.eyes;
  }
  // Sitting: never next to a stranger unless the bench is full.
  const seats = buildSeats(obstacles), taken = { bench: 5, wall: 4, basin: 3, court: 3 };
  for (const s of seats.sort((a, b) => Math.sin(a.x * 9 + a.z * 7) - Math.sin(b.x * 9 + b.z * 7))) {
    if (!taken[s.kind]) continue;
    taken[s.kind]--;
    const p = add("sit", s.x, s.z, { bag: "none", coat: pick(["peacoat", "puffer"]) });
    p.yaw = s.yaw + between(-0.08, 0.08);
    p.seat = s.top - p.info.seat * p.build.height;
    crew.play(p, "sit", 0.01);
  }
  // On the great stairs, just back from the edge of a tread and turned a little to each other.
  for (const group of STEP_SEATS) {
    const middle = group.reduce((sum, [x]) => sum + x / group.length, 0);
    const members = group.map(([x, z]) => {
      const edge = steps.find(([front]) => front < z)[0],
        p = add("sit", x, edge + 0.17, { bag: "none" }, { yaw: Math.PI - Math.sign(middle - x) * between(0.1, 0.3) });
      p.seat = groundHeight(p.x, p.z) - p.info.seat * p.build.height;
      crew.play(p, "sit", 0.01);
      return p;
    });
    for (const p of members) p.party = members[0];
    company(false, ...members);
  }
  // Many have already got where they were going.
  for (const p of crew.people) {
    if (p.role !== "walk" || p.leader || rand() > 0.45) continue;
    minds.begin(p);
    if (p.dog) (p.dg.x = p.x + 0.72), (p.dg.z = p.z);
  }
  for (const p of crew.people) {
    p.contact = actor(p, obstacles, p.child ? "child" : "adult", p.child ? p.size / 0.79 : p.size);
    if (p.dog) p.dg.contact = actor(p.dg, obstacles, "dog", p.dog.k);
  }

  const hand = new THREE.Vector3(), neck = new THREE.Vector3();
  function leadDog(p, dt, player) {
    const { dg } = p, down = dg.contact.update(dt);
    p.leash.visible = !down && p.d < 60;
    if (down) return p.dog.update(dt, 0, "down");
    // The dog trots at heel on the right, sniffs when its owner stops, and shies away from the chair.
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    let tx = p.x - rx * 0.75 + fx * 0.45, tz = p.z - rz * 0.75 + fz * 0.45;
    const cd = Math.hypot(dg.x - player.x, dg.z - player.z);
    if (cd > 0.001 && cd < 2.2) {
      tx = dg.x + (dg.x - player.x) / cd;
      tz = dg.z + (dg.z - player.z) / cd;
    }
    const dx = tx - dg.x, dz = tz - dg.z, dd = Math.hypot(dx, dz),
      want = dd > 0.15 ? Math.min(4, dd * 3) : 0;
    dg.v += (want - dg.v) * (1 - Math.exp(-dt * 6));
    const yaw = dd > 0.15 ? Math.atan2(dx, dz) : p.yaw;
    dg.yaw += Math.atan2(Math.sin(yaw - dg.yaw), Math.cos(yaw - dg.yaw)) * (1 - Math.exp(-dt * 6));
    dg.x += Math.sin(dg.yaw) * dg.v * dt;
    dg.z += Math.cos(dg.yaw) * dg.v * dt;
    dg.contact.sync(p.d < 45);
    p.dog.root.position.set(dg.x, groundHeight(dg.x, dg.z), dg.z);
    p.dog.root.rotation.y = dg.yaw;
    p.dog.update(dt, dg.v, p.state === "stay" ? "sniff" : dg.v < 0.15 ? "sit" : "walk", player);
    if (!p.leash.visible) return;
    hand.copy(p.handAt);
    p.dog.neck.getWorldPosition(neck);
    p.leash.span(hand, neck, p.dog.root.position.y);
  }
  // Umbrellas go up with the first real rain, and come down after it.
  let shower = 0;
  function weather(dt) {
    const wet = pavement.weatherFilm.value.y > 0.15;
    shower = Math.max(0, Math.min(1, shower + (wet ? dt : -dt) * 0.25));
    for (const p of crew.people) {
      if (p.child || p.seat || p.dog || p.link) continue;
      const mine = Math.sin(p.slot * 7.7) * 0.5 + 0.5;
      if (!p.carry && wet && mine < 0.72 && shower > mine) crew.give(p, "umbrella");
      else if (p.carry === "umbrella" && !wet && shower < mine * 0.6) crew.drop(p);
    }
  }
  let ready = false;
  const extra = (p, dt, player) => {
    if (p.dog) leadDog(p, dt, player);
    if (p.aims && !p.watch) p.look.target = p.aims;
  };
  const update = (dt, player) => {
    // Bicycles, bins and cafe tables arrive after the people do.
    if (!ready) nav.refresh();
    ready = true;
    if (!dt) return;
    weather(dt);
    minds.update(dt, player, groups, extra);
    crew.update(dt, player);
  };
  update.crew = crew;
  return update;
}

export function createLife(scene, obstacles, trees, walkers = [], clips = {}, children = []) {
  const updBirds = birds(scene, obstacles),
    updPeople = walkers.length ? crowd(scene, obstacles, walkers, clips, children) : () => [];
  const update = (dt, player, speed) => {
    const now = performance.now() * 0.001;
    updBirds(dt, player, speed, now);
    const events = updPeople(dt, player, speed) || [];
    return events;
  };
  update.crew = updPeople.crew;
  update.birds = updBirds;
  return update;
}
