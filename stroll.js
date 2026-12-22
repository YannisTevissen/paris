import { groundHeight } from "./terrain.js";
import { toward, turnBy } from "./crew.js";

// What people do with themselves: stroll between places worth stopping at,
// keep out of each other's way, and mind the wheelchair.
const { sin, cos, abs, max, min, hypot, atan2 } = Math;
export const TOWER = { x: 0, y: 105, z: -620 };

export function strollers(crew, nav, obstacles, rand) {
  const { people } = crew;
  const pv = { x: 0, z: 0 };
  let last = null;

  // --- Going places -----------------------------------------------------------
  function plan(p) {
    const open = p.places.filter((s) => !s.taken && s !== p.spot && hypot(s.x - p.x, s.z - p.z) > 5);
    // Nearer places are likelier, but not always the choice. In a street people
    // are on their way somewhere: they go further between stops.
    let best = null, score = -1;
    for (const s of open) {
      const v = rand() * (s.pull ?? 1) * (14 / (14 + abs(hypot(s.x - p.x, s.z - p.z) - (p.stride ?? 18))));
      if (v > score) (score = v), (best = s);
    }
    if (p.spot) p.spot.taken = false;
    p.spot = best;
    // Close against a wall is off the grid: step away from it first, and
    // walk the last step up to one directly.
    const from = nav.free(p.x, p.z) ? [p.x, p.z] : nav.settle(p.x, p.z, 2) ?? [p.x, p.z],
      way = best && nav.route(...from, ...(best.via ?? [best.x, best.z]));
    if (!way) {
      p.spot = null;
      p.path = nav.free(p.x, p.z) ? null : [from];
      p.wait = 1 + rand() * 2;
      if (p.path) leave(p);
      return;
    }
    p.path = [...(nav.free(p.x, p.z) ? [] : [from]), ...way, ...(best.via ? [[best.x, best.z]] : [])];
    best.taken = true;
    leave(p);
  }
  const party = (p) => (p.mates ? [p, ...p.mates] : [p]);
  function leave(p) {
    for (const q of party(p)) {
      q.photo = null;
      q.rail = 0;
      q.face = null;
      q.state = "walk";
      crew.play(q, "walk");
    }
  }
  // Arrived: settle into whatever the place is for.
  function arrive(p) {
    const s = p.spot;
    p.path = null;
    p.stay = (s?.time ?? 7) * (0.6 + rand() * 0.9);
    party(p).forEach((q, i) => {
      q.state = "stay";
      q.face = s?.face ?? TOWER;
      q.turnTo = null;
      const idle = i ? "look" : rand() < 0.3 && (!q.carry || q.carry === "phone") ? "phone" : "look";
      if (s?.kind === "rail" && !q.child && (!q.carry || q.carry === "phone" || q.carry === "camera")) {
        q.rail = s.rail;
        crew.play(q, "look");
      } else crew.play(q, s?.kind === "photo" || q.carry === "stroller" ? "look" : idle);
      if (s?.kind === "photo") q.shots = i ? 0 : 1 + Math.floor(rand() * 3);
      q.shotIn = 1 + rand() * 1.5;
    });
  }
  // Already there when the visitor arrives.
  function begin(p) {
    const s = p.places.filter((s) => !s.taken).sort((a, b) => (b.pull ?? 1) * rand() - (a.pull ?? 1) * rand())[0];
    if (!s) return;
    s.taken = true;
    p.spot = s;
    p.x = s.x;
    p.z = s.z;
    p.yaw = atan2(s.face.x - s.x, s.face.z - s.z);
    for (const m of p.mates ?? []) {
      m.yaw = p.yaw;
      m.x = m.leader.x + cos(p.yaw) * m.side + sin(p.yaw) * (m.back ?? 0);
      m.z = m.leader.z - sin(p.yaw) * m.side + cos(p.yaw) * (m.back ?? 0);
    }
    arrive(p);
    p.stay *= 0.3 + rand();
  }
  function linger(p, dt) {
    for (const q of party(p)) {
      const goal = q.face ? atan2(q.face.x - q.x, q.face.z - q.z) : q.yaw;
      const dy = turnBy(q.yaw, goal);
      q.yaw += dy * (1 - Math.exp(-dt * 2.6));
      q.v = toward(q.v, 0, 6, dt);
      q.lean = toward(q.lean, q.rail ? 0.52 : 0, 2.5, dt);
      if (q.shots > 0 && (q.carry === "phone" || q.carry === "camera")) {
        q.shotIn -= dt;
        if (q.shotIn < 0) {
          q.photo = q.photo ? null : q.carry;
          q.shotIn = q.photo ? 2.5 + rand() * 3 : 1.5 + rand() * 3;
          if (!q.photo) q.shots--;
        }
      }
      if (!q.watch) q.look.target = q.photo ? TOWER : null;
    }
    p.stay -= dt;
    if (p.stay < 0) plan(p);
  }

  // One step towards a point, round whoever is in the way.
  function step(p, dt, gx, gz, want) {
    let dx = gx - p.x, dz = gz - p.z;
    const l = hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const nx = dz, nz = -dx;
    let side = 0, slow = 1;
    if (p.d < 160)
      for (const o of people) {
        if (o === p || o.party === p.party) continue;
        const ex = o.x - p.x, ez = o.z - p.z;
        if (abs(ex) > 3 || abs(ez) > 3) continue;
        const ahead = ex * dx + ez * dz, off = ex * nx + ez * nz;
        if (ahead < -0.2 || ahead > 2.9 || abs(off) > 0.9) continue;
        if (want - o.v * cos(o.yaw - p.yaw) < 0.12) {
          if (ahead < 0.9 && abs(off) < 0.5) slow = min(slow, 0.75);
          continue;
        }
        // Strangers keep to the right when they meet head on.
        side += (abs(off) < 0.07 ? -1 : -Math.sign(off)) * (1 - abs(off) / 0.9) * (1 - max(0, ahead) / 2.9) * 1.7;
        if (ahead < 0.8 && abs(off) < 0.45) slow = min(slow, 0.4);
      }
    side = max(-1.3, min(1.3, side));
    p.aside = toward(p.aside ?? 0, side, 5, dt);
    const goal = atan2(dx + nx * p.aside, dz + nz * p.aside),
      dy = turnBy(p.yaw, goal);
    p.yaw += max(-2.7 * dt, min(2.7 * dt, dy * (1 - Math.exp(-dt * 5))));
    p.v = toward(p.v, want * slow * max(0.12, 1 - abs(dy) * 0.62), 3.2, dt);
    p.x += sin(p.yaw) * p.v * dt;
    p.z += cos(p.yaw) * p.v * dt;
  }
  // Nobody walks through anybody: too close, and both give way a little.
  function apart(p, dt) {
    for (const o of people) {
      if (o === p || o.seat) continue;
      const dx = p.x - o.x, dz = p.z - o.z, reach = o.party === p.party ? 0.52 : 0.66;
      if (abs(dx) > reach || abs(dz) > reach) continue;
      const d = hypot(dx, dz) || 0.01;
      if (d >= reach) continue;
      const k = min(0.9 * dt, (reach - d) * 4 * dt) / d;
      const x = p.x + (dx || 0.01) * k, z = p.z + dz * k;
      if (!nav.free(x, z) && nav.free(p.x, p.z)) continue;
      p.x = x;
      p.z = z;
    }
  }
  function walk(p, dt) {
    const wp = p.path[0], next = p.path[1], d = hypot(wp[0] - p.x, wp[1] - p.z);
    if (d < (next ? 1.1 : 0.32)) {
      p.path.shift();
      if (!p.path.length) arrive(p);
      return;
    }
    // Cut corners in a curve, and wander a little off the straight line.
    let [gx, gz] = wp;
    if (next && d < 3.4) {
      const k = 0.5 * (1 - d / 3.4);
      gx += (next[0] - gx) * min(1, (k * 5) / hypot(next[0] - gx, next[1] - gz));
      gz += (next[1] - gz) * min(1, (k * 5) / hypot(next[0] - gx, next[1] - gz));
    } else if (d > 4) {
      const w = 0.5 * sin(p.sway * 0.23 + p.slot);
      gx += ((wp[1] - p.z) / d) * w;
      gz -= ((wp[0] - p.x) / d) * w;
    }
    const slack = p.mates?.reduce((s, m) => max(s, m.lag ?? 0), 0) ?? 0;
    step(p, dt, gx, gz, p.speed * (next ? 1 : min(1, 0.35 + d * 0.5)) * (slack > 1.2 ? 0.6 : 1));
    // Caught on something: think again.
    p.stuck = p.v < 0.15 ? (p.stuck ?? 0) + dt : 0;
    if (p.stuck > 2.5) (p.stuck = 0), plan(p);
  }
  // Companions keep beside the one who leads, or fall behind where it narrows.
  function follow(p, dt) {
    const a = p.leader, s = sin(a.yaw), c = cos(a.yaw),
      tight = a.state === "walk" && nav.room(a.x, a.z) < 1.7;
    p.fall = toward(p.fall ?? 0, tight ? 1 : 0, 1.5, dt);
    const side = p.side * (1 - 0.75 * p.fall), back = (p.back ?? 0) - 0.75 * p.fall;
    const tx = a.x + c * side + s * back, tz = a.z - s * side + c * back;
    if (a.state !== "walk") {
      const d = hypot(tx - p.x, tz - p.z);
      if (d > 0.35 && !p.rail) {
        crew.play(p, "walk");
        step(p, dt, tx, tz, min(1.1, 0.3 + d));
        p.closing = true;
      } else if (p.closing) (p.closing = false), crew.play(p, p.carry === "phone" ? "phone" : "look");
      return;
    }
    const along = (tx - p.x) * s + (tz - p.z) * c;
    p.lag = max(0, along);
    step(p, dt, tx + s * 1.7, tz + c * 1.7, max(0, a.v + along * 1.1));
  }

  // --- Company ---------------------------------------------------------------
  // In a pair or a circle one speaks at a time and the others look at them.
  function converse(group, dt) {
    group.turn -= dt;
    if (group.turn < 0 || !group.speaker) {
      group.turn = 2.5 + rand() * 6;
      group.speaker = group.members[Math.floor(rand() * group.members.length)];
      group.quiet = rand() < 0.25;
      if (group.standing) for (const q of group.members) if (!q.watch && !q.photo) crew.play(q, q === group.speaker && !q.carry ? "talk" : q.carry === "phone" && rand() < 0.4 ? "phone" : "look", 0.8);
    }
    const s = group.speaker;
    for (const q of group.members) {
      if (q.watch || q.photo) continue;
      const to = q === s ? group.members[(group.members.indexOf(s) + 1) % group.members.length] : s;
      // Walking side by side you glance over, you do not stare.
      const glance = group.standing || (q === s ? sin(q.sway * 0.9) > 0.1 : sin(q.sway * 0.7 + 1) > -0.2);
      q.look.target = !group.quiet && glance && to !== q ? to.eyes : null;
    }
  }

  // --- The chair ---------------------------------------------------------------
  const chair = { x: 0, y: 0, z: 0 };
  function mind(p, dt, player, speed) {
    p.cool = max(0, (p.cool ?? 0) - dt);
    p.watch = max(0, (p.watch ?? 0) - dt);
    const dx = p.x - player.x, dz = p.z - player.z, d = p.d;
    if (d < 9) {
      const vx = pv.x - sin(p.yaw) * p.v, vz = pv.z - cos(p.yaw) * p.v, s2 = vx * vx + vz * vz;
      const t = s2 > 0.12 ? (dx * vx + dz * vz) / s2 : 9;
      const mx = dx - vx * t, mz = dz - vz * t, miss = hypot(mx, mz);
      const coming = t > 0 && t < 1.9 && miss < 1.1 && speed > 0.35;
      if (coming || d < 2.4 || (d < 5.5 && speed > 0.8 && sin(p.slot * 12.9) > -0.2 && dx * pv.x + dz * pv.z > 0)) p.watch = max(p.watch, 0.6);
      if (coming && !p.seat) {
        // Step out of its line, to whichever side is nearer.
        const k = 1 / (miss || 1), w = (1.9 - t) * (1.1 - miss) * 1.9;
        p.sx = toward(p.sx ?? 0, (miss > 0.06 ? mx * k : -vz) * w, 7, dt);
        p.sz = toward(p.sz ?? 0, (miss > 0.06 ? mz * k : vx) * w, 7, dt);
      } else (p.sx = toward(p.sx ?? 0, 0, 4, dt)), (p.sz = toward(p.sz ?? 0, 0, 4, dt));
      if (d < 1.25 && speed > 1.15 && p.cool === 0) {
        // It brushed past: a start, a step back, and a long look after it.
        p.flinch = min(1, 0.45 + speed * 0.13);
        p.flinchSide = sin(turnBy(p.yaw, atan2(dx, dz))) > 0 ? -1 : 1;
        p.cool = 5;
        p.watch = 2.8;
        p.photo = null;
        if (!p.seat) (p.sx = (dx / d) * 1.3), (p.sz = (dz / d) * 1.3);
      }
    } else p.sx = p.sz = 0;
    const l = hypot(p.sx ?? 0, p.sz ?? 0);
    if (l > 0.03) {
      const k = min(1, 1.5 / l) * dt;
      p.x += p.sx * k;
      p.z += p.sz * k;
    }
    if (p.watch > 0) p.look.target = chair;
    else if (p.look.target === chair) p.look.target = null;
  }

  // --- Each frame --------------------------------------------------------------
  // Only what stands nearby can be bumped into.
  function neighbours(p, dt) {
    p.sweep = (p.sweep ?? p.slot * 0.03) - dt;
    if (p.near && p.sweep > 0) return;
    p.sweep = 1.3;
    p.near = obstacles.filter((o) => abs(o.x - p.x) < 5 + o.w / 2 && abs(o.z - p.z) < 5 + o.d / 2);
  }
  function settle(p, dt) {
    const s = sin(p.yaw) * 0.32, c = cos(p.yaw) * 0.32;
    const y = p.seat ? p.seat : 0.5 * (groundHeight(p.x + s, p.z + c) + groundHeight(p.x - s, p.z - c));
    p.y = p.y === null || abs(p.y - y) > 1.5 ? y : toward(p.y, y, 9, dt);
    p.body.position.set(p.x, p.y, p.z);
    p.body.quaternion.set(0, sin(p.yaw / 2), 0, cos(p.yaw / 2));
    p.eyes.x = p.x;
    p.eyes.z = p.z;
    p.eyes.y = p.y + (p.seat ? 1.15 : 1.55) * p.size;
  }
  return {
    begin,
    // `extra` runs for each person still on their feet, before they are placed.
    update(dt, player, groups, extra) {
      if (last && dt > 0) {
        pv.x = toward(pv.x, (player.x - last.x) / dt, 12, dt);
        pv.z = toward(pv.z, (player.z - last.z) / dt, 12, dt);
      }
      // Being moved across the map is not speed.
      if (hypot(pv.x, pv.z) > 9) pv.x = pv.z = 0;
      last = { x: player.x, z: player.z };
      chair.x = player.x;
      chair.z = player.z;
      chair.y = groundHeight(player.x, player.z) + 1.15;
      const speed = hypot(pv.x, pv.z);
      for (const g of groups) if (g.members[0].d < 60) converse(g, dt);
      for (const p of people) {
        if (!p.role) continue;
        p.d = hypot(p.x - player.x, p.z - player.z);
        if (p.d < 44) neighbours(p, dt);
        if (p.contact.update(dt)) {
          p.path = null;
          p.photo = null;
          p.y = null;
          p.rose = true;
          continue;
        }
        if (p.rose) {
          // Back on their feet: dust off, then carry on.
          p.rose = false;
          p.watch = 4;
          p.state = "stay";
          p.stay = 3.5;
          p.v = 0;
          p.rail = 0;
          crew.play(p, "look", 0.2);
        }
        if (p.role === "walk") {
          if (p.leader) follow(p, dt);
          else if (p.state === "stay") linger(p, dt);
          else if (p.path) walk(p, dt);
          else if ((p.wait = (p.wait ?? 0) - dt) < 0) plan(p);
          else p.v = toward(p.v, 0, 5, dt);
          if (p.d < 160 && !p.rail) apart(p, dt);
        } else if (p.role === "stand") {
          // Drift back to where the conversation is.
          const dx = p.home.x - p.x, dz = p.home.z - p.z;
          if (!p.watch && hypot(dx, dz) > 0.12) (p.x += dx * min(1, dt * 0.8)), (p.z += dz * min(1, dt * 0.8));
          p.yaw += turnBy(p.yaw, p.home.yaw) * (1 - Math.exp(-dt * 2));
          p.v = 0;
        }
        mind(p, dt, player, speed);
        extra?.(p, dt, player);
        p.contact.sync(p.d < 44 && !p.seat);
        settle(p, dt);
      }
    },
  };
}

