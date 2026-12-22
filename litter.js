import * as THREE from "./vendor/three.module.js";
import { map } from "./geodata.js";
import { groundHeight, grade, carriageway, inPool, poolGrade } from "./terrain.js";
import { contactAt, nearbyObstacles } from "./contacts.js";
import { wetness } from "./pavement.js";
import { courtDrift } from "./court-plan.js";
import { leafMesh, leafShade, leafUniforms, STRIDE } from "./leaf.js";

// Plane-tree leaves. They thicken round the feet of the trees and drift along
// kerbs and walls, a few come down all the time, and whatever the chair stirs
// up tumbles, slides and stays where it lands.
const { clamp, smoothstep } = THREE.MathUtils;
const { PI, sin, cos, hypot, exp, floor, min, max, abs } = Math;
const CELL = 8,
  RANGE = 40,
  CLOSE = 8,
  NEAR_ROOM = 2400,
  FAR_ROOM = 8000,
  AIRBORNE = 260;
const key = (i, j) => (i + 512) * 1024 + j + 512;
const cellOf = (x, z) => key(floor(x / CELL), floor(z / CELL));

function hash(x, z) {
  let h = Math.imul(x, 0x1f123bb5) ^ Math.imul(z, 0x05491333);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// Where the wind has let leaves gather, 0 to 1.
function drift(x, z) {
  const i = floor(x),
    j = floor(z),
    u = smoothstep(x - i, 0, 1),
    v = smoothstep(z - j, 0, 1);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
function sorter() {
  const cells = new Map();
  return {
    put(x, z, item) {
      const k = cellOf(x, z);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(item);
    },
    at: (k) => cells.get(k) ?? [],
  };
}

const YXZ = new THREE.Euler(0, 0, 0, "YXZ"),
  Q = new THREE.Quaternion(),
  SLOPE = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0),
  N = new THREE.Vector3();

export function fallenLeaves(scene, trees, obstacles = []) {
  const planes = trees.filter((t) => t.local);
  if (!planes.length) return () => {};
  const uniforms = leafUniforms(),
    near = leafMesh(scene, NEAR_ROOM, 4, 3, uniforms),
    far = leafMesh(scene, FAR_ROOM, 2, 1, uniforms),
    shade = leafShade(scene, near, uniforms);

  // Sources are sorted by cell once; their leaves are only laid out when the
  // chair first comes near, always in the same places.
  const roots = sorter(),
    foot = sorter(),
    grown = new Set(),
    beds = new Map();
  for (const t of planes) roots.put(t.x, t.z, t);
  const around = (x, z, reach, visit) => {
    for (let i = floor((x - reach) / CELL); i <= floor((x + reach) / CELL); i++) for (let j = floor((z - reach) / CELL); j <= floor((z + reach) / CELL); j++) visit(key(i, j), i, j);
  };
  // How much the trees overhead shed on a spot; a little blows in everywhere.
  const shed = (x, z) => {
    let s = 0;
    around(x, z, 13, (k) => {
      for (const t of roots.at(k)) s += exp(-((t.x - x) ** 2 + (t.z - z) ** 2) / 62);
    });
    return min(1.25, 0.04 + s + courtDrift(x, z));
  };
  // Straight runs that catch leaves: kerbs from the road side, feet of walls.
  const run = (ax, az, bx, bz, nx, nz, amount, kerb) => {
    const L = hypot(bx - ax, bz - az),
      n = Math.ceil(L / 3);
    for (let i = 0; i < n; i++) {
      const a = i / n,
        b = (i + 1) / n,
        at = (t) => [ax + (bx - ax) * t, az + (bz - az) * t],
        [x, z] = at((a + b) / 2);
      foot.put(x, z, { from: at(a), to: at(b), nx, nz, length: L / n, amount, kerb });
    }
  };
  for (const region of map.roads)
    for (const ring of region)
      ring.forEach(([x, z], i) => {
        const [u, v] = ring[(i + 1) % ring.length],
          L = hypot(u - x, v - z);
        if (L < 0.1) return;
        const nx = (v - z) / L,
          nz = (x - u) / L,
          side = carriageway((x + u) / 2 + nx * 0.3, (z + v) / 2 + nz * 0.3) ? 1 : -1;
        run(x + nx * side * 0.12, z + nz * side * 0.12, u + nx * side * 0.12, v + nz * side * 0.12, nx * side, nz * side, 26, true);
      });
  const solid = obstacles.filter((o) => !o.soft && !o.actor && !o.loose && o.vx === undefined);
  for (const o of solid) {
    const y = groundHeight(o.x, o.z);
    if (o.h < y + 0.2 || o.minY > y + 0.2 || o.label === "Limite du quartier") continue;
    if (o.ax !== undefined) {
      const L = hypot(o.bx - o.ax, o.bz - o.az) || 1,
        nx = (o.bz - o.az) / L,
        nz = (o.ax - o.bx) / L,
        r = o.radius + 0.02;
      for (const s of [-1, 1]) run(o.ax + nx * s * r, o.az + nz * s * r, o.bx + nx * s * r, o.bz + nz * s * r, nx * s, nz * s, 15);
    } else if (!o.radius && max(o.w, o.d) > 0.7) {
      const w = o.w / 2 + 0.02,
        d = o.d / 2 + 0.02;
      for (const s of [-1, 1]) {
        run(o.x - w, o.z + s * d, o.x + w, o.z + s * d, 0, s, 15);
        run(o.x + s * w, o.z - d, o.x + s * w, o.z + d, s, 0, 15);
      }
    }
  }
  const standing = nearbyObstacles(solid);
  const blocked = (x, z, y) => standing(x, z).some((o) => o.h > y + 0.08 && !(o.minY > y + 0.3) && contactAt(x, z, 0.03, o));

  let seed = 1;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spread = (k) => (rand() - 0.5) * 2 * k;
  const bed = (k) => {
    if (!beds.has(k)) beds.set(k, []);
    return beds.get(k);
  };
  // What a leaf lands on: water in the basin, blades of grass in the gardens.
  const bottom = (x, z) => (inPool(x, z) ? -12.85 + poolGrade : groundHeight(x, z) + (z < -50 ? 0.022 : 0));
  // Rest a leaf there: its lowest corner touches, the rest is air.
  function lay(l, pile = 0) {
    const pool = inPool(l.x, l.z);
    l.floor = bottom(l.x, l.z);
    const sag = l.curl < 0 ? -l.curl * 0.3 : 0,
      lean = min(0.5, 0.42 * (abs(sin(l.tilt)) + abs(sin(l.roll))));
    l.lift = pool ? 0.004 : l.s * (sag + lean) + 0.005 + pile;
    l.y = l.floor + l.lift;
    turn(l);
  }
  function turn(l) {
    Q.setFromEuler(YXZ.set(l.tilt, l.yaw, l.roll));
    if (!l.air) {
      N.set(grade(l.x - 0.4, l.z) - grade(l.x + 0.4, l.z), 0.8, grade(l.x, l.z - 0.4) - grade(l.x, l.z + 0.4)).normalize();
      Q.premultiply(SLOPE.setFromUnitVectors(UP, N));
    }
    l.q = [Q.x, Q.y, Q.z, Q.w];
  }
  function drop(x, z, tilt, pile = 0, yaw = rand() * 2 * PI) {
    // Neither inside a wall nor hanging over the edge of a kerb.
    const road = carriageway(x, z);
    if (road !== carriageway(x + 0.08, z) || road !== carriageway(x - 0.08, z) || road !== carriageway(x, z + 0.08) || road !== carriageway(x, z - 0.08)) return;
    const y = groundHeight(x, z);
    if (inPool(x, z) ? rand() < 0.8 : blocked(x, z, y)) return;
    if (abs(groundHeight(x, z + 0.09) - groundHeight(x, z - 0.09)) > 0.06) return;
    const damp = z > -50 && wetness(x, z) > 0.4 ? 0.7 + 0.28 * rand() : rand() < 0.1 ? 0.55 : 0.12 * rand();
    const flat = 1 - 0.85 * damp;
    const l = {
      x,
      z,
      s: 0.12 + 0.13 * rand() ** 1.3,
      kind: floor(rand() * 8) + damp,
      // Two in three lie like a cup, the others like a turtle.
      curl: (rand() < 0.62 ? 0.25 + 0.75 * rand() : -0.2 - 0.6 * rand()) * flat,
      luck: rand(),
      rank: rand(),
      tilt: spread(tilt) * flat,
      roll: spread(tilt) * flat,
      yaw,
      slot: null,
    };
    lay(l, pile * flat);
    bed(cellOf(x, z)).push(l);
  }
  function grow(k, i, j) {
    if (grown.has(k)) return;
    grown.add(k);
    seed = 1 + floor(hash(i * 3 + 1, j * 7 + 5) * 2147483000);
    for (const t of roots.at(k)) {
      const size = t.scale ?? 1,
        rich = 0.55 + 0.9 * drift(t.x * 0.3, t.z * 0.3);
      for (let n = 0; n < 420 * size * rich; n++) {
        const a = rand() * 2 * PI,
          r = 0.5 + 6.2 * size * rand() ** 0.62,
          x = t.x + cos(a) * r,
          z = t.z + sin(a) * r;
        // Tyres keep the lanes clear.
        if (carriageway(x, z) && rand() < 0.72) continue;
        if (drift(x * 0.9, z * 0.9) < 0.2 + 0.5 * rand()) continue;
        drop(x, z, 0.22);
      }
      // A ring against the trunk, deepest on the lee side.
      for (let n = 0; n < 95 * rich; n++) {
        const a = 0.6 + (rand() + rand() - 1) * PI,
          r = 0.36 + 0.55 * rand() ** 2;
        drop(t.x + cos(a) * r, t.z + sin(a) * r, 0.55, 0.035 * rand() * (1 - (r - 0.36) / 0.55));
      }
    }
    for (const f of foot.at(k)) {
      const [ax, az] = f.from,
        [bx, bz] = f.to,
        supply = shed((ax + bx) / 2, (az + bz) / 2);
      for (let n = 0; n < f.length * f.amount * supply; n++) {
        const t = rand(),
          x = ax + (bx - ax) * t,
          z = az + (bz - az) * t,
          thick = smoothstep(drift(x * 0.55 + 9, z * 0.55), 0.3, 0.75);
        if (rand() > 0.12 + thick) continue;
        const reach = 0.07 + (0.1 + 0.4 * thick) * rand() ** 1.7,
          high = 0.05 * thick * rand() * (1 - reach / 0.6);
        // Some stand propped against the stone.
        const prop = reach < 0.12 && rand() < 0.35;
        drop(x + f.nx * reach, z + f.nz * reach, prop ? 1.1 : 0.5, high, prop ? Math.atan2(f.nx, f.nz) + spread(0.4) : undefined);
      }
    }
    for (let n = 0; n < 3; n++) drop((i + rand()) * CELL, (j + rand()) * CELL, 0.2);
  }

  const write = (set, slot, l, hidden) => {
    const o = slot * STRIDE,
      d = set.data;
    d[o] = l.x;
    d[o + 1] = l.y;
    d[o + 2] = l.z;
    d[o + 3] = hidden ? 0 : l.s * (l.grown ?? 1);
    [d[o + 4], d[o + 5], d[o + 6], d[o + 7]] = l.q;
    d[o + 8] = l.kind;
    d[o + 9] = l.curl;
    d[o + 10] = l.luck;
    d[o + 11] = l.lift;
  };
  const send = (set, slot) => {
    set.buffer.addUpdateRange(slot * STRIDE, STRIDE);
    set.buffer.needsUpdate = true;
  };
  // Leaves in the air fill the first slots of the near set, the rest follow.
  const air = [];
  let px = 1e9,
    pz = 0,
    still = [];
  function gather(x, z) {
    px = x;
    pz = z;
    const cells = [];
    around(x, z, RANGE + 9, (k, i, j) => {
      const d = hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z);
      if (d < RANGE + 14) grow(k, i, j);
      if (d < RANGE + 6) cells.push([d, k]);
    });
    cells.sort((a, b) => a[0] - b[0]);
    for (const l of still) l.slot = null;
    still = [];
    let a = AIRBORNE,
      b = 0;
    for (const [, k] of cells)
      for (const l of beds.get(k) ?? []) {
        const d = hypot(l.x - x, l.z - z);
        if (d > RANGE + 2) continue;
        // Fewer, slightly larger leaves carry the same cover far off.
        const keep = 1 - 0.68 * smoothstep(d, 12, RANGE);
        if (l.rank > keep) continue;
        l.grown = 1 + 0.45 * (1 - keep);
        const set = d < CLOSE && a < NEAR_ROOM ? near : far;
        if (set === far && b >= FAR_ROOM) continue;
        l.set = set;
        l.slot = set === near ? a++ : b++;
        still.push(l);
        write(set, l.slot, l, l.air);
      }
    near.geometry.instanceCount = shade.instanceCount = a;
    far.geometry.instanceCount = b;
    near.buffer.clearUpdateRanges();
    far.buffer.clearUpdateRanges();
    near.buffer.addUpdateRange(0, a * STRIDE);
    far.buffer.addUpdateRange(0, b * STRIDE);
    near.buffer.needsUpdate = far.buffer.needsUpdate = true;
  }
  near.data.fill(0);

  const chance = (k) => (Math.random() - 0.5) * 2 * k;
  function lift(l, vx, vy, vz, tumble) {
    if (l.air || air.length >= AIRBORNE) return false;
    l.air = true;
    l.wait = 0;
    l.vx = vx;
    l.vy = vy;
    l.vz = vz;
    l.spin = tumble ? chance(15) : 0;
    l.beat = 3.8 + Math.random() * 2.4;
    l.phase = Math.random() * 7;
    l.sway = 0.7 + Math.random() * 0.7;
    l.slide = 0;
    if (l.slot !== null) {
      write(l.set, l.slot, l, true);
      send(l.set, l.slot);
    }
    air.push(l);
    return true;
  }
  function settle(l) {
    l.air = false;
    l.tilt = ((l.tilt + PI / 2) % PI) - PI / 2;
    l.tilt = clamp(l.tilt, -0.4, 0.4);
    l.roll = clamp(l.roll, -0.4, 0.4);
    lay(l);
    const k = cellOf(l.x, l.z);
    if (k !== l.home) {
      const old = beds.get(l.home);
      old?.splice(old.indexOf(l), 1);
      bed(k).push(l);
    }
    if (l.slot === null) return;
    write(l.set, l.slot, l);
    send(l.set, l.slot);
  }
  const underfoot = (x, z, reach, visit) => around(x, z, reach, (k) => (beds.get(k) ?? []).forEach((l) => visit(l, k)));

  // One leaf lets go of a crown somewhere in view.
  function shedOne(x, z) {
    const l = still[(Math.random() * still.length) | 0];
    if (!l || l.air || hypot(l.x - x, l.z - z) < 11) return;
    const t = planes[(Math.random() * planes.length) | 0];
    if (hypot(t.x - x, t.z - z) > RANGE - 4) return;
    const home = cellOf(l.x, l.z),
      a = Math.random() * 2 * PI,
      r = 0.8 + Math.random() * 3;
    if (!lift(l, chance(0.4), -0.4, chance(0.4), Math.random() < 0.3)) return;
    l.home = home;
    l.x = t.x + cos(a) * r;
    l.z = t.z + sin(a) * r;
    l.y = t.y + (4.2 + Math.random() * 3.6) * (t.scale ?? 1);
    l.grown = 1;
  }
  let gust = 3;
  // A gust picks up a patch and hustles it along the ground.
  function blow(x, z, vx, vz, wind) {
    const a = Math.random() * 2 * PI,
      r = 4 + Math.random() * 11,
      cx = x + cos(a) * r,
      cz = z + sin(a) * r;
    let n = 0;
    underfoot(cx, cz, 2.2, (l, k) => {
      const d = hypot(l.x - cx, l.z - cz);
      if (d > 2.2 || n > 34 || l.kind % 1 > 0.4 || Math.random() < 0.4) return;
      const push = (0.35 + 0.3 * wind) * (0.6 + Math.random());
      if (!lift(l, vx * push, 0.35 + Math.random() * 0.8, vz * push, true)) return;
      l.home = k;
      l.wait = ((l.x - cx) * vx + (l.z - cz) * vz + 2.2) * 0.22;
      n++;
    });
  }
  function fly(l, dt, s, speed, wx, wz) {
    if ((l.wait -= dt) > 0) return;
    const floorY = bottom(l.x, l.z);
    if (l.slide > 0) {
      // Down, but still skating on its rim before it lies flat.
      l.slide -= dt;
      const k = exp(-dt * 7);
      l.vx *= k;
      l.vz *= k;
      l.tilt += (Math.round(l.tilt / PI) * PI - l.tilt) * (1 - k);
      l.roll *= k;
      l.y += (floorY + 0.012 - l.y) * (1 - k);
      if (l.slide <= 0) return true;
    } else {
      // It rocks from side to side, slipping towards the low edge, and drops
      // fastest as it passes level; a tumbling leaf spins and drifts instead.
      l.phase += l.beat * dt;
      const rock = sin(l.phase),
        drag = 1 - exp(-dt * 2.1);
      const slip = l.spin ? 0.5 : 1.15 * l.sway * cos(l.phase);
      l.vx += (wx + sin(l.yaw) * slip - l.vx) * drag;
      l.vz += (wz + cos(l.yaw) * slip - l.vz) * drag;
      l.vy += ((l.spin ? -1.25 : -0.65 - 0.75 * cos(l.phase) ** 2) - l.vy) * (1 - exp(-dt * 3.2));
      l.yaw += (0.5 + 0.9 * sin(l.luck * 40)) * dt;
      l.spin *= exp(-dt * 0.22);
      if (abs(l.spin) > 2.5) l.tilt += l.spin * dt;
      else {
        l.spin = 0;
        const flat = Math.round(l.tilt / PI) * PI;
        l.tilt += (flat + rock * 0.85 * l.sway - l.tilt) * (1 - exp(-dt * 9));
      }
      l.roll += (0.35 * sin(l.phase * 0.63 + l.luck * 9) - l.roll) * (1 - exp(-dt * 5));
      // The chair drags a pocket of air behind it.
      const dx = l.x - s.x,
        dz = l.z - s.z,
        d2 = dx * dx + dz * dz;
      if (speed > 2.5 && d2 < 5 && l.y - s.y < 1.6 && dx * s.vx + dz * s.vz < 0) {
        const pull = (1 - d2 / 5) * (1 - exp(-dt * 5));
        l.vx += (s.vx * 0.62 - l.vx) * pull;
        l.vz += (s.vz * 0.62 - l.vz) * pull;
        l.vy += (1.1 * sin(l.phase * 1.7) + 0.5 - l.vy) * pull;
      }
    }
    l.x += l.vx * dt;
    l.y += l.vy * dt * (l.slide > 0 ? 0 : 1);
    l.z += l.vz * dt;
    for (const o of standing(l.x, l.z)) {
      if (o.h < l.y + 0.04 || o.minY > l.y) continue;
      const hit = contactAt(l.x, l.z, 0.05, o);
      if (!hit) continue;
      l.x += hit.nx * hit.depth;
      l.z += hit.nz * hit.depth;
      const into = min(0, l.vx * hit.nx + l.vz * hit.nz);
      l.vx -= into * hit.nx;
      l.vz -= into * hit.nz;
    }
    l.floor = floorY;
    if (!l.slide && l.y < floorY + 0.03) {
      l.y = floorY + 0.03;
      l.vy = 0;
      l.slide = 0.25 + Math.random() * 0.45;
    }
    l.lift = max(0.005, l.y - floorY);
  }

  return (dt, s, wind, now) => {
    if (hypot(s.x - px, s.z - pz) > 1.6) gather(s.x, s.z);
    const speed = hypot(s.vx, s.vz),
      heading = 0.64 + 0.5 * sin(now * 0.05),
      wx = cos(heading),
      wz = sin(heading),
      blowing = 0.12 * wind;
    uniforms.rider.value.set(s.x, s.z, RANGE, min(0.5, 0.05 + wind * 0.05));
    uniforms.breeze.value.set(wx, wz, now % 1000);
    if (Math.random() < dt * (1.5 + wind * 0.7)) shedOne(s.x, s.z);
    if ((gust -= dt * (0.4 + wind * 0.2)) < 0) {
      gust = 2.5 + Math.random() * 5;
      blow(s.x, s.z, wx, wz, wind);
    }
    if (speed > 1.2) {
      const reach = 0.62 + min(1, speed * 0.075);
      underfoot(s.x, s.z, reach, (l, k) => {
        const dx = l.x - s.x,
          dz = l.z - s.z,
          d = hypot(dx, dz) || 1;
        // Soaked leaves stick to the stone.
        const power = speed * (1 - 0.6 * (d / reach));
        if (l.air || d > reach || abs(l.y - s.y) > 0.8 || power < (l.kind % 1) * 12) return;
        const out = 0.12 + 0.14 * Math.random(),
          along = 0.12 + 0.34 * Math.random();
        if (Math.random() > dt * 60 * (0.12 + power * 0.05)) return;
        if (lift(l, s.vx * along + (dx / d) * power * out + chance(0.7), min(3.6, 0.4 + power * (0.1 + 0.2 * Math.random())), s.vz * along + (dz / d) * power * out + chance(0.7), true)) l.home = k;
      });
    }
    for (let i = air.length - 1; i >= 0; i--)
      if (fly(air[i], dt, s, speed, wx * blowing, wz * blowing)) {
        settle(air[i]);
        air[i] = air.at(-1);
        air.pop();
      }
    for (let i = 0; i < AIRBORNE; i++) {
      const l = air[i];
      if (l) {
        turn(l);
        write(near, i, l);
      } else near.data[i * STRIDE + 3] = 0;
    }
    near.buffer.addUpdateRange(0, AIRBORNE * STRIDE);
    near.buffer.needsUpdate = true;
  };
}
