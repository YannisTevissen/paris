import * as THREE from "./vendor/three.module.js";
import { groundHeight } from "./terrain.js";

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Critically damped follower, solved exactly: the picture moves the same way
// at 30, 60 or 144 frames a second.
export class Follow {
  constructor(rate) {
    this.rate = rate;
    this.set(0);
  }
  set(x) {
    this.x = this.lead = x;
    this.v = 0;
  }
  to(target, dt, rate = this.rate) {
    const off = this.x - target,
      step = (this.v + rate * off) * dt,
      fade = Math.exp(-rate * dt);
    this.v = (this.v - rate * step) * fade;
    this.x = target + (off + step) * fade;
    if (!Number.isFinite(this.x)) this.set(Number.isFinite(target) ? target : 0);
    return this.x;
  }
  // For a target that jumps: sets off gently as well as it arrives.
  ease(target, dt, rate = this.rate) {
    this.lead += (target - this.lead) * (1 - Math.exp(-2 * rate * dt));
    return this.to(this.lead, dt, rate);
  }
  // The same, but never faster than so much a second either way.
  pace(target, dt, rate, down, up = down) {
    const from = this.x;
    this.ease(target, dt, rate);
    const x = clamp(this.x, from - down * dt, from + up * dt);
    if (x !== this.x) {
      this.x = x;
      this.v = x > from ? up : -down;
    }
    return x;
  }
  // The same for a heading, the short way round.
  turn(target, dt, rate) {
    return this.to(this.x + wrap(target - this.x), dt, rate);
  }
}

// The camera operator: looks where the ride is going and has the arm out of
// the way before the leaves, or the wall, arrive.
// `stoop` brings a raised arm down under the crowns, 0 to 1, and `brow` is how
// high it can be there. `swing` takes the arm round the rider, in radians, and
// `hand` over the other shoulder. `length` is how much arm there is, in metres.
export const STOOPED = { distance: 8.4, height: 2.95, aim: 0.6 };
const LOWEST = 1.9;
// The arm is held at the rider's neck, metres above the ground: a bench or a low
// bush behind the chair is no reason to come in.
export const NECK = 1.4;
const TICK = 1 / 15,
  MOMENTS = [0, 0.35, 0.75, 1.2, 1.75, 2.4, 3.2], // seconds
  PATH = Array.from({ length: 17 }, (_, i) => i * 0.15),
  // Ways round the rider, for the right shoulder and for the left. The widest
  // are for somebody with his back to a wall. To stay is for somebody who turns
  // on the spot in front of one: the lens keeps its place and he turns alone.
  // The last three go back behind him past his front.
  STAY = 9,
  WAYS = [0, 0.12, -0.12, 0.26, -0.26, 0.45, -0.45, 0.72, -0.72, 1.1, -1.1, 1.55, -1.55, 2.1, -2.1, STAY]
    .map((w) => [w, 1])
    .concat([0, 0.26, -0.26, 0.6, -0.6].map((w) => [w, -1]))
    .concat([0, 0.72, -0.72].map((w) => [w, 1, true])),
  MANY = [0.1, 0.2, 0.32, 0.46, 0.62, 0.8, 1], // points along the arm
  FEW = [0.2, 0.6, 1],
  SKY = 11, // looks at the crowns ahead, half a second apart
  PULL = 3.5, // metres a second: the arm comes in this fast without anybody noticing
  BACK = 2.6, // and goes out again this fast
  SWEEP = 15; // and never flies round the rider faster than this

export class Framing {
  constructor(sight) {
    this.sight = sight;
    this.stoop = new Follow(2.1);
    this.brow = new Follow(1.6);
    this.swing = new Follow(1.7);
    this.hand = new Follow(2.2);
    this.length = new Follow(6);
    this.head = new Follow(5);
    this.veer = new Follow(20); // a scrape along a wall is not a turn
    this.slip = new Follow(2);
    this.dodge = { x: new Follow(5.5), z: new Follow(5.5) };
    this.stops = MOMENTS.map(() => ({ x: 0, y: 0, z: 0, heading: 0 }));
    this.between = { x: 0, y: 0, z: 0, heading: 0 };
    this.room = PATH.map(() => 0);
    this.full = PATH.map(() => 0);
    this.sure = [Infinity, Infinity, Infinity];
    this.from = new THREE.Vector3();
    this.eye = new THREE.Vector3();
    this.reset();
  }
  reset() {
    for (const f of [this.stoop, this.swing, this.veer, this.slip, this.dodge.x, this.dodge.z]) f.set(0);
    this.brow.set(STOOPED.height);
    this.hand.set(1);
    this.head.set(9);
    this.way = this.side = this.low = this.due = this.turn = this.settled = this.patience = this.wait = this.touched = this.speed = 0;
    this.grip = 1; // Which shoulder: 1 right, -1 left.
    this.haste = 1.7;
    this.soon = 1;
    this.trouble = 0;
    this.here = 0;
    this.under = this.settledLow = 0;
    this.best = null;
    this.around = null;
    this.thin = [];
    this.step = { x: 0, z: 0 };
    this.inward = this.outward = this.held = Infinity;
    this.sure.fill(Infinity);
    this.rise = 0;
    this.fresh = true; // Put down somewhere new: be there at once, do not travel.
  }

  // ---- Where the ride is going ----

  // `heading` is where the arm points now, `aim` where it is turning to.
  look(dt, pos, vehicle, heading, aim, crane) {
    this.speed = Math.hypot(vehicle.vx, vehicle.vz);
    this.veer.to(vehicle.yawRate, dt);
    this.due -= dt;
    this.tick = this.due <= 0;
    this.settledLow += dt;
    if (this.tick) {
      this.due = Math.max(0, this.due + TICK);
      this.foresee(pos, vehicle, heading, aim);
      this.chooseHeight(crane);
    }
    if (this.fresh) {
      this.stoop.set(this.low);
      this.brow.set(this.under);
    }
    this.stoop.ease(this.low, dt);
    this.brow.ease(this.under, dt);
  }

  // Where the rider will be, and which way the arm will point by then. A wall
  // ends the ride: what lies behind it is of no interest.
  foresee(pos, { vx, vz, grounded }, heading, aim) {
    const { from, eye } = this;
    let x = pos.x,
      z = pos.z,
      before = 0,
      free = 1;
    from.set(x, pos.y + 1, z);
    MOMENTS.forEach((t, i) => {
      // Nobody steers one way for ever: a turn fades out of the forecast.
      const turned = (this.veer.x * (1 - Math.exp(-1.1 * t))) / 1.1,
        half = turned * 0.5,
        step = t - before,
        c = Math.cos(half),
        s = Math.sin(half);
      eye.set(x + (vx * c + vz * s) * step, from.y, z + (vz * c - vx * s) * step);
      if (i && grounded) eye.y = groundHeight(eye.x, eye.z) + 1;
      if (i && free === 1) free = this.sight.reach(from, eye, true);
      else if (i) free = 0;
      from.lerp(eye, free);
      ({ x, z } = from);
      before = t;
      const at = this.stops[i];
      at.x = x;
      at.z = z;
      at.y = from.y - 1;
      at.heading = heading + wrap(aim + turned - heading) * (1 - Math.exp(-6 * t));
    });
  }
  // The same between two moments, or a little beyond the last.
  moment(t) {
    const { stops, between } = this;
    let i = 1;
    while (i < MOMENTS.length - 1 && MOMENTS[i] < t) i++;
    const a = stops[i - 1],
      b = stops[i],
      k = (t - MOMENTS[i - 1]) / (MOMENTS[i] - MOMENTS[i - 1]);
    for (const key of ["x", "y", "z", "heading"]) between[key] = a[key] + (b[key] - a[key]) * (key === "heading" || key === "y" ? Math.min(k, 1) : k);
    return between;
  }

  // ---- Under the leaves ----

  // High up, or down under the crowns? One tree on a lawn is passed in a second
  // and its leaves make way; a wood or an avenue is a reason to come down, and
  // to stay there until the sky is open for a good while.
  chooseHeight(crane) {
    const { sight, from, eye } = this;
    let share = 0,
      whole = 0,
      soon = 0;
    for (let i = 0; i < SKY; i++) {
      const at = this.moment(i * 0.5);
      this.pose(at, 0, crane);
      const met = sight.thickness(eye.x, eye.y, eye.z, lerp(eye.x, from.x, 0.7), lerp(eye.y, from.y, 0.7), lerp(eye.z, from.z, 0.7)),
        shut = smoothstep(met, 0.4, 1.6),
        weight = 1 - i * 0.05;
      share += shut * weight;
      whole += weight;
      if (i < 4) soon = Math.max(soon, shut);
    }
    share /= whole;
    const was = this.low;
    if (this.fresh) this.low = share > 0.3 ? 1 : 0;
    else if (!this.low && share > 0.5 && soon > 0.3) this.low = 1;
    else if (this.low && share < 0.1 && this.settledLow > 4) this.low = 0;
    if (this.low !== was) this.settledLow = 0;
    // Down there, as high as the lowest branches allow.
    let brow = STOOPED.height;
    for (let i = 0; i < 5; i++) {
      this.pose(this.moment(i * 0.5), 0, STOOPED);
      while (brow > LOWEST && (sight.leafy(eye.x, eye.y - STOOPED.height + brow, eye.z) || sight.leafy(lerp(eye.x, from.x, 0.25), eye.y - STOOPED.height + brow, lerp(eye.z, from.z, 0.25)))) brow -= 0.15;
    }
    this.under = brow;
  }

  // ---- Round the rider ----

  // The lens and the rider at one moment, for a way of holding the arm.
  pose(at, swing, arm, side = 0) {
    const heading = at.heading + swing,
      s = Math.sin(heading),
      c = Math.cos(heading);
    this.from.set(at.x, at.y + NECK, at.z);
    this.eye.set(at.x - s * arm.distance - c * side, at.y + arm.height, at.z - c * arm.distance + s * side);
  }

  // Where round the rider the arm will be after `t` seconds, on its way to `side`.
  bearing(side, t, heading, rate) {
    const { x } = this.swing;
    return side === STAY ? wrap(this.here - heading) : x + (side - x) * (1 - (1 + rate * t) * Math.exp(-rate * t));
  }
  // The angle to turn to for one of the ways, from where the arm is: `past` the
  // front is the longer way round.
  toward(way, past) {
    if (way === STAY) return STAY;
    if (way === this.way && !past) return this.side;
    const { x } = this.swing,
      d = wrap(way - x);
    return x + (past ? d - Math.sign(d) * 2 * Math.PI : d);
  }

  // `arm`: distance, height and side offset as they are now, `aside`, the offset
  // this view will have, `least`, the nearest it may come to the rider, and
  // `fixed` when somebody else is holding it.
  choose(dt, arm) {
    const { swing } = this;
    this.settled += dt;
    if (this.side !== STAY) this.here = arm.heading + swing.x;
    if (this.tick) {
      this.decide(arm);
      this.gather(arm);
      this.makeRoom(arm);
    }
    // One look round takes a tick, a few ways at a time, in the frames that have
    // nothing else to do.
    const spare = this.fresh || dt > TICK * 0.7 ? dt : this.tick ? 0 : TICK - dt,
      all = this.fresh ? WAYS.length : Math.ceil((WAYS.length * Math.min(dt, spare)) / Math.max(spare, 1e-3));
    for (let n = 0; n < all && this.turn < WAYS.length; n++) this.weigh(arm);
    if (this.fresh) {
      this.decide(arm);
      swing.set(this.side);
      this.hand.set(this.grip);
      this.makeRoom(arm);
      this.length.set((this.held = this.outward));
    }
    if (this.side === STAY) swing.turn(this.here - arm.heading, dt, 9);
    else swing.pace(this.side, dt, this.haste, Math.min(2.6, SWEEP / arm.distance));
    // Once round is where it began.
    const over = swing.x - wrap(swing.x);
    swing.x -= over;
    swing.lead -= over;
    if (this.side !== STAY) this.side -= over;
    if (Math.abs(arm.side) < 0.05) this.hand.set(this.grip); // nobody sees it change
    else this.hand.ease(this.grip, dt);
    this.dodge.x.ease(this.step.x, dt);
    this.dodge.z.ease(this.step.z, dt);
  }
  // Posts, trunks and people close enough to get in the way.
  gather({ distance }) {
    const { sight, stops } = this,
      a = stops[0],
      b = stops[stops.length - 1],
      reach = distance + 2,
      left = Math.min(a.x, b.x) - reach,
      right = Math.max(a.x, b.x) + reach,
      top = Math.min(a.z, b.z) - reach,
      bottom = Math.max(a.z, b.z) + reach;
    this.thin.length = 0;
    for (const list of [sight.posts, sight.people]) for (const o of list) if (o.x > left && o.x < right && o.z > top && o.z < bottom) this.thin.push(o);
  }
  // Does something slender stand on the line from the lens to the rider?
  crossed({ x, y, z }, eye) {
    const dx = eye.x - x,
      dz = eye.z - z,
      long = dx * dx + dz * dz || 1;
    let n = 0;
    for (const o of this.thin) {
      const t = ((o.x - x) * dx + (o.z - z) * dz) / long;
      if (t < 0.08 || t > 1.05) continue;
      const u = o.x - x - dx * t,
        v = o.z - z - dz * t,
        near = o.radius + 0.3;
      if (u * u + v * v < near * near && lerp(y, eye.y, t) < o.h + 0.2) n++;
    }
    return Math.min(n, 2);
  }

  // What is the matter with one way of holding the arm, over the next seconds?
  weigh(arm) {
    const [way, grip, past] = WAYS[this.turn++],
      { sight, from, eye, stops } = this;
    if ((grip < 0 && !arm.aside) || (way === STAY && this.fresh) || (past && Math.abs(this.swing.x) < 1)) return;
    const side = this.toward(way, past);
    let sum = 0,
      whole = 0,
      round = 0;
    MOMENTS.forEach((t, i) => {
      // It takes a moment to get there.
      const at = stops[i],
        turned = this.fresh ? way : this.bearing(side, t, at.heading, 2.4);
      this.pose(at, turned, arm, t ? arm.aside * grip : arm.side * this.hand.x);
      eye.y += this.lift(from, eye, true);
      const far = from.distanceTo(eye),
        room = sight.reach(from, eye) * far,
        short = 1 - room / far,
        cramped = Math.max(0, 1 - room / (arm.least * 1.35));
      let bad = 2.2 * short * Math.sqrt(short) + 2.6 * cramped;
      if (!short) bad += 0.45 * Math.min(1.6, sight.thickness(eye.x, eye.y, eye.z, from.x, from.y - 0.4, from.z)) + 0.35 * this.crossed(from, eye);
      const weight = 1 / (1 + 0.3 * t);
      sum += bad * weight;
      whole += weight;
      round += Math.abs(way === STAY ? turned : way) * weight;
    });
    round /= whole;
    // Best is straight behind, the more so the faster it goes, and best of all is
    // to leave things as they are. With no room left at all, any way out will do.
    const same = way === this.way && grip === this.grip && !past,
      calm = 1 - smoothstep(this.trouble, 0.5, 0.9),
      far = (0.3 * round + 0.25 * round * round) * (0.8 + this.speed * 0.05) + (way !== STAY && this.way !== STAY ? 0.2 * Math.abs(way - this.way) : 0),
      cost = sum / whole + far * lerp(0.15, 1, calm) + (same ? 0.6 * this.trouble : 0.06) + (grip < 0 ? 0.08 : 0) + (grip !== this.grip ? 0.15 : 0);
    if (same) this.now = cost;
    if (!this.best || cost < this.best.cost) this.best = { way, grip, side, cost };
  }
  // Step aside if that shows clearly more, and does so for a fifth of a second,
  // or it was a passing lamp post.
  decide(arm) {
    const { best } = this;
    this.turn = 0;
    this.best = null;
    if (!best) return;
    if (arm.fixed) best.way = best.side = 0;
    const gain = (this.now ?? Infinity) - best.cost,
      where = Math.sign(best.way - this.way) + 3 * best.grip;
    this.patience = gain > 0.1 && where === this.where ? this.patience + 1 : 0;
    this.where = where;
    this.now = undefined;
    // With a wall closing in there is no time to be sure.
    const urgent = gain > 0.6;
    if (!this.fresh && !arm.fixed && (this.patience < (urgent ? 1 : 3) || (this.settled < 1.2 && !urgent))) return;
    if (best.way !== this.way || best.grip !== this.grip) this.settled = 0;
    ({ way: this.way, side: this.side, grip: this.grip } = best);
  }

  // ---- How much arm ----

  // Ride over whatever lies under the arm: a slope, steps, a low wall, a car.
  // The rider stays in sight from the wheels up.
  lift(from, eye, roughly) {
    const { sight } = this;
    let need = 0;
    for (const t of roughly ? FEW : MANY) {
      const x = lerp(from.x, eye.x, t),
        z = lerp(from.z, eye.z, t),
        top = roughly ? sight.top(x, z, sight.earth(x, z)) : sight.top(x, z);
      need = Math.max(need, (top + 0.12 + 0.3 * t - lerp(from.y - NECK + 0.35, eye.y, t)) / t, t === 1 ? top + 0.45 - eye.y : 0);
    }
    return Math.min(need, 3.4);
  }
  // The shortest arm of the next seconds, the nearer in time the more it counts,
  // and how high the ground will push it. What hides the rider for a blink, like
  // a pillar, is not worth coming in for, unless the lens itself would hit it.
  makeRoom(arm) {
    const { sight, from, eye, room, full, sure } = this;
    this.rise = 0;
    let post = null,
      x,
      z;
    PATH.forEach((t, i) => {
      const at = this.moment(t);
      this.pose(at, this.bearing(this.side, t, at.heading, this.haste), arm, arm.side * lerp(this.hand.x, this.grip, Math.min(1, t)));
      const climb = this.lift(from, eye);
      eye.y += climb;
      if (t < 0.7) this.rise = Math.max(this.rise, climb);
      full[i] = from.distanceTo(eye);
      room[i] = sight.reach(from, eye) * full[i];
      if (i && !post) post = this.stepRound(x, z);
      ({ x, z } = eye);
      // Negative: only a glimpse is lost, the lens itself goes free, be the arm
      // out as far as it goes or still on its way there.
      if (room[i] < full[i] - 0.05 && sight.roomy(x, eye.y, z)) {
        eye.lerpVectors(from, eye, Math.min(1, (this.length.x + BACK * t) / full[i]));
        if (sight.roomy(eye.x, eye.y, eye.z)) room[i] = -room[i];
      }
    });
    if (!post) this.step.x = this.step.z = 0;
    this.around = post;
    this.forgive();
    let near = Infinity,
      later = Infinity;
    this.outward = Infinity;
    this.soon = 1;
    PATH.forEach((t, i) => {
      if (room[i] > full[i] - 0.05) return;
      this.outward = Math.min(this.outward, room[i]);
      if (t < 0.4) {
        if (near === Infinity) this.soon = t;
        near = Math.min(near, room[i]);
      }
      else later = Math.min(later, room[i] + Math.max(0, t - 0.6) * PULL);
    });
    // What is still some way off has to be there for three looks running.
    sure.shift();
    sure.push(later);
    this.inward = Math.min(near, Math.max(...sure));
    this.trouble = this.outward < arm.distance ? 1 - this.outward / arm.distance : 0;
    // Get round in time.
    const wall = room.findIndex((r) => r < arm.distance * 0.75);
    this.haste = wall < 0 ? 1.7 : clamp(3 / Math.max(PATH[wall], 0.5), 1.7, 5);
  }
  // Glimpses that last less than half a second are given back, and so are longer
  // ones when it is too late to come in front of what hides him.
  forgive() {
    const { room, full, length } = this;
    for (let i = 0, from = -1; i <= room.length; i++) {
      if (room[i] < 0 || Object.is(room[i], -0)) {
        if (from < 0) from = i;
        continue;
      }
      if (from >= 0) {
        const late = -room[from] < length.x - 8 * Math.max(0, PATH[from] - 0.15);
        for (let k = from; k < i; k++) room[k] = i - from < (late ? 8 : 4) ? full[k] : -room[k];
      }
      from = -1;
    }
  }
  // A trunk or a lamp post on the way of the lens itself: pass beside it, on the
  // side that is closer, and stay on that side until it is behind.
  stepRound(x, z) {
    const { eye, step } = this,
      dx = eye.x - x,
      dz = eye.z - z,
      length = Math.hypot(dx, dz);
    for (const o of this.thin) {
      if (o.actor || Math.abs(o.x - x) > length + 1 || Math.abs(o.z - z) > length + 1 || eye.y > o.h) continue;
      const along = length > 0.05 ? clamp(((o.x - x) * dx + (o.z - z) * dz) / (length * length), 0, 1) : 0,
        px = o.x - x - dx * along,
        pz = o.z - z - dz * along,
        away = Math.hypot(px, pz) || 0.01,
        clear = o.radius + 0.5;
      if (away > clear) continue;
      if (this.around !== o) this.beside = -1;
      // Square to the way it moves, or straight back if it hardly does.
      let nx = px / away,
        nz = pz / away;
      if (length > 0.05) {
        const s = Math.sign(nx * dz - nz * dx) || 1;
        if (this.around !== o) this.beside = s;
        nx = (dz / length) * this.beside;
        nz = (-dx / length) * this.beside;
      }
      const by = px * nx + pz * nz - clear;
      step.x = nx * by;
      step.z = nz * by;
      return o;
    }
    return null;
  }

  // The nearest place to either side of the lens that will do, if there is one.
  skirt(free) {
    const { x } = this.slip;
    for (let d = 0.05; d < 0.6; d += 0.05) for (const s of [x + d, x - d]) if (Math.abs(s) < 0.8 && free(s)) return s;
  }

  // Metres of free arm in some other direction, for a camera that wanders.
  open(neck, heading, { distance, height }) {
    const { from, eye } = this;
    from.copy(neck);
    eye.set(neck.x - Math.sin(heading) * distance, neck.y - NECK + height, neck.z - Math.cos(heading) * distance);
    return this.sight.reach(from, eye) * distance;
  }
  // Is there something solid between where the lens is and where another view
  // would have it? Then that view starts afresh.
  apart(lens, neck, heading, view) {
    this.open(neck, heading, view);
    this.fresh ||= this.sight.reach(lens, this.eye) < 1;
    return this.fresh;
  }
  // The arm has been taken over as it stands.
  yield() {
    this.swing.set(0);
    this.way = this.side = 0;
  }

  // The lens for this very frame, written into `eye`. Close to the rider there
  // is nothing to see but his back: as the arm shortens the lens climbs, and
  // looks over his head.
  place(dt, neck, eye, least) {
    const { sight, length } = this,
      far = neck.distanceTo(eye),
      full = Math.min(this.inward, far);
    if (full < this.held) {
      this.held = full;
      this.wait = 0.5;
    } else if ((this.wait -= dt) <= 0) this.held = Math.max(this.held, Math.min(this.outward, far));
    if (this.fresh) length.set(Math.min(this.held, far));
    this.fresh = false;
    const coming = this.held < length.x;
    if (coming) length.lead = this.held; // no time to set off gently
    length.pace(Math.min(this.held, far), dt, coming ? clamp(3 / (this.soon + 0.1), 6, 14) : 1.7, 8, BACK);
    let arm = Math.min(length.x, far);
    if ((this.touched -= dt) <= 0) this.slip.ease(0, dt);
    const at = (k, slip = this.slip.x) => [lerp(neck.x, eye.x, k) - ((eye.z - neck.z) / far) * slip, lerp(neck.y, eye.y, k), lerp(neck.z, eye.z, k) + ((eye.x - neck.x) / far) * slip];
    // Whatever the forecast missed still holds. Past a corner the lens slips on
    // the nearer side. Otherwise one clean cut to where there is room for a while,
    // rather than along the wall frame by frame.
    if (sight.solid(...at(arm / far))) {
      const slip = this.skirt((s) => !sight.solid(...at(arm / far, s)));
      if (slip === undefined) arm = Math.min(arm, Math.max(this.held, least));
      else {
        this.slip.set(slip);
        this.touched = 0.5;
      }
    }
    while (arm > 0.05 && sight.solid(...at(arm / far))) arm -= 0.05;
    if (arm < length.x) {
      length.x = length.lead = arm;
      length.v = Math.min(length.v, 0);
    }
    const [x, y, z] = at(arm / far),
      close = clamp((least * 1.75 - arm) / (least * 1.75 - 0.2), 0, 1),
      over = this.head.ease(sight.headroom(x, y, z, least), dt);
    this.close = close;
    eye.set(x, y + Math.min(least * Math.pow(close, 1.3), over), z);
    return arm / far;
  }
}
