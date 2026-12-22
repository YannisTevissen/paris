import * as THREE from "./vendor/three.module.js";
import { B, BONES, Puppet, meanPose, motion } from "./puppet.js";
import { groundHeight } from "./terrain.js";
import { Crowd } from "./crowd.js";
import { buildCast, wardrobe } from "./cast.js";

// Brings the cast to life. Recorded clips give the base movement; on top of
// them everyone breathes, shifts weight, blinks, looks around, holds things
// and keeps planted feet planted.
const { sin, cos, abs, max, min, PI, hypot, atan2, exp, floor } = Math;
const clamp = (x, a, b) => max(a, min(b, x)),
  smooth = (a, b, x) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x));
export const toward = (from, to, rate, dt) => from + (to - from) * (1 - exp(-rate * dt));
export const turnBy = (a, b) => atan2(sin(b - a), cos(b - a));
const SIDES = [
  { s: 1, clavicle: B.LClavicle, arm: B.LUpperArm, hand: B.LHand, thigh: B.LThigh, calf: B.LCalf, foot: B.LFoot, fingers: B.LFinger0 },
  { s: -1, clavicle: B.RClavicle, arm: B.RUpperArm, hand: B.RHand, thigh: B.RThigh, calf: B.RCalf, foot: B.RFoot, fingers: B.RFinger0 },
];
const V = new THREE.Vector3(),
  Q = new THREE.Quaternion(),
  U = new THREE.Vector3(1, 1, 1),
  M = new THREE.Matrix4(),
  E = new THREE.Euler();

// When each foot is on the ground during a walk, and how fast it goes by.
function footfall(rig, clip) {
  const p = new Puppet(rig), n = 48;
  const y = [[], []], z = [[], []];
  for (let i = 0; i < n; i++) {
    p.clear().play(clip, (clip.duration * i) / n);
    p.solve();
    SIDES.forEach(({ foot }, k) => {
      const toe = foot + 1;
      y[k].push(min(p.pos[foot * 3 + 1] - rig.at.LFoot.y, p.pos[toe * 3 + 1] - rig.at.LToe0.y));
      z[k].push(p.pos[foot * 3 + 2]);
    });
  }
  const down = [[], []];
  let sum = 0, count = 0;
  for (const k of [0, 1]) {
    const low = min(...y[k]);
    for (let i = 0; i < n; i++) {
      const v = ((z[k][(i + 1) % n] - z[k][(i + n - 1) % n]) * n) / (2 * clip.duration);
      down[k][i] = y[k][i] - low < 0.028 && v < -0.35 ? 1 : 0;
      if (down[k][i]) (sum -= v), count++;
    }
  }
  return { down, pace: sum / count, n };
}

// Joints that give under a blow and swing back.
const JOINTS = [
  [[B.Spine], 0.7, 100], [[B.Spine1], 0.6, 93], [[B.Neck], -0.65, 69], [[B.Head], -0.46, 62],
  [[B.LUpperArm, B.RUpperArm], -1.6, 45], [[B.LForearm, B.RForearm], 1.3, 55], [[B.LThigh, B.RThigh], -0.78, 61], [[B.LCalf, B.RCalf], 1.1, 52],
];
class Springs {
  constructor() {
    this.links = JOINTS.map(([bones, gain, k]) => ({ bones, gain, k, angle: 0, v: 0 }));
    this.x = 1;
    this.z = 0;
    this.energy = 0;
  }
  kick(speed) {
    this.energy = 1;
    for (const l of this.links) l.v += l.gain * clamp(speed * 0.53, -5, 5);
  }
  restore() {}
  // `axis` is the world axis the body tips about.
  step(dt, axis, tilt) {
    this.energy = 1;
    this.x = axis.x;
    this.z = axis.z;
    this.advance(dt, sin(tilt));
  }
  advance(dt, lean) {
    const n = max(1, Math.ceil(dt * 120)), h = dt / n;
    let e = 0;
    for (const l of this.links) {
      for (let i = 0; i < n; i++) {
        l.v += h * ((l.gain * 0.105 * lean - l.angle) * l.k - l.v * 7.7);
        l.angle = clamp(l.angle + l.v * h, -0.58, 0.58);
      }
      e += abs(l.angle) + abs(l.v) * 0.05;
    }
    if (!lean && e < 0.004) this.energy = 0;
  }
  apply(puppet, yaw) {
    const x = this.x * cos(yaw) - this.z * sin(yaw), z = this.x * sin(yaw) + this.z * cos(yaw);
    for (const l of this.links) for (const b of l.bones) puppet.bend(b, x * l.angle, 0, z * l.angle);
  }
}

export function assemble(scene, walkers, kids, clips, seed = 5) {
  const cast = buildCast([...walkers, ...kids]);
  const dress = wardrobe(cast, seed),
    crowd = new Crowd(scene, cast.scans, cast.store, 170);
  const walkOf = (sex) => walkers.find((g) => (g.userData.sex || "m") === sex)?.animations[0] ?? walkers[0].animations[0];
  const moves = {};
  for (const sex of ["m", "f"]) {
    moves[sex] = { walk: motion(walkOf(sex)) };
    for (const [k, c] of Object.entries(clips[sex] ?? {})) moves[sex][k] = motion(c);
  }
  // Children borrow the grown-ups' movements, on their own bones.
  for (const info of cast.scans) {
    info.moves = moves[info.sex] ?? moves.m;
    info.mean = meanPose(info.rig, info.moves.walk);
    info.step = footfall(info.rig, info.moves.walk);
    if (info.moves.sit) {
      const p = new Puppet(info.rig);
      p.play(info.moves.sit, 1);
      p.solve();
      info.seat = p.pos[1] - 0.115;
    }
  }
  let frame = 0;
  const people = [];
  const crew = {
    crowd,
    people,
    // Someone new. `wish` narrows the clothes, `carry` is what they hold.
    recruit(wish = {}, rnd = Math.random) {
      const p = dress(wish);
      p.puppet = new Puppet(p.info.rig, p.build);
      p.springs = new Springs();
      Object.assign(p, {
        x: 0, z: 0, yaw: 0, v: 0, y: null,
        body: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), traverse() {}, scale: U },
        place: { x: 0, y: 0, z: 0, q: [0, 0, 0, 1] },
        act: "walk", clip: p.info.moves.walk, t: rnd() * 30, rate: 0.88 + rnd() * 0.22, old: null, oldT: 0, mix: 0,
        pace: p.info.step.pace * p.build.height,
        phase: rnd(), breath: rnd() * 9, sway: rnd() * 99, blink: rnd() * 4,
        look: { yaw: 0, pitch: 0, wantYaw: 0, wantPitch: 0, next: rnd() * 4, target: null },
        locks: [{ on: false, k: 0, x: 0, z: 0 }, { on: false, k: 0, x: 0, z: 0 }],
        arms: [0, 0], grips: [0, 0], carry: null, swing: 0.85 + rnd() * 0.3, lean: 0, crouch: 0, flinch: 0, hang: 0, hangV: 0,
        slot: people.length, skipped: 0, eyes: { x: 0, y: 0, z: 0 }, handAt: new THREE.Vector3(), pocket: rnd() < 0.3, rail: 0,
      });
      p.flex = p.springs;
      p.feet = SIDES.map(({ foot }) => ({ getWorldPosition: (out) => p.puppet.locate(...p.puppet.pos.subarray(foot * 3, foot * 3 + 3), p.place, out) }));
      p.wears = p.wears.slice();
      crowd.join(p);
      people.push(p);
      return p;
    },
    give(p, thing) {
      p.carry = thing;
      if (thing) p.wears.push(cast.things[thing]);
      p.reach = thing === "stroller" || thing === "umbrella" ? 2 : 1.25;
    },
    drop(p) {
      const i = p.wears.indexOf(cast.things[p.carry]);
      if (i >= 0) p.wears.splice(i, 1);
      p.carry = null;
    },
    // Move to another recorded action, blending.
    play(p, act, fade = 0.45) {
      if (p.act === act) return;
      p.old = p.clip;
      p.oldT = p.t;
      p.mix = 1;
      p.fade = fade;
      p.act = act;
      p.clip = p.info.moves[act] ?? p.info.moves.walk;
      if (act !== "walk") p.t = (p.sway * 3.7) % p.clip.duration;
    },
    update(dt, player) {
      frame++;
      const cam = crowd.camera?.position ?? player;
      for (const p of people) {
        p.skipped += dt;
        const d = hypot(p.body.position.x - cam.x, p.body.position.z - cam.z);
        const every = !crowd.camera || d < 13 ? 1 : d < 42 ? 2 : 3;
        if (!p.posed || (frame + p.slot) % every === 0) {
          animate(p, min(p.skipped, 0.12), d, player);
          p.skipped = 0;
          p.posed = true;
        }
      }
    },
  };

  function animate(p, dt, d, player) {
    const { puppet, info } = p,
      near = d < 13,
      walk = info.moves.walk,
      down = p.contact ? p.contact.phase !== "up" : false;
    // Cadence and stride both grow with speed, as they do in life.
    const ratio = p.v / p.pace,
      stride = clamp(Math.pow(max(ratio, 0.02), 0.5), 0.35, 1.6),
      runs = smooth(1.55, 2.3, ratio);
    if (p.act === "walk") {
      p.phase = (p.phase + (dt * ratio) / (stride * walk.duration)) % 1;
      p.t = p.phase * walk.duration;
    } else p.t += dt * p.rate;
    p.oldT += p.old === walk ? 0 : dt;
    p.mix = max(0, p.mix - dt / (p.fade || 0.45));
    puppet.clear().play(p.clip, p.t, p.old, p.oldT, smooth(0, 1, p.mix));
    const still = p.act === "walk" ? smooth(0.32, 0.06, ratio) : 1;
    if (p.act === "walk") {
      for (const { thigh, calf, arm } of SIDES) {
        puppet.exaggerate(thigh, info.mean, stride * (1 - still * 0.9));
        puppet.exaggerate(calf, info.mean, (stride + runs * 0.5) * (1 - still * 0.9));
        puppet.exaggerate(arm, info.mean, stride * p.swing * (1 - still));
      }
      puppet.lift += runs * 0.045 * abs(sin(p.phase * PI * 2 + 0.6)) - 0.012 * (stride - 1);
    }
    // Breath in the ribs, shoulders last; harder after a run or a fright.
    p.breath += dt * (1.45 + 1.6 * runs + 1.8 * p.flinch);
    p.sway += dt;
    const air = sin(p.breath + 0.4 * sin(p.breath)), size = 0.013 + 0.012 * runs + 0.016 * p.flinch;
    puppet.bend(B.Spine2, -air * size, 0, 0);
    puppet.bend(B.LClavicle, 0, 0, air * size * 0.8);
    puppet.bend(B.RClavicle, 0, 0, -air * size * 0.8);
    puppet.bend(B.Neck, air * size * 0.7, 0, 0);
    const lean = p.lean + runs * 0.16 + 0.02 * smooth(1, 1.5, ratio);
    if (lean) {
      puppet.bend(B.Spine, lean * 0.45, 0, 0);
      puppet.bend(B.Spine1, lean * 0.3, 0, 0);
      puppet.bend(B.Spine2, lean * 0.25, 0, 0);
      puppet.bend(B.Neck, -lean * 0.35, 0, 0);
      puppet.bend(B.Head, -lean * 0.4, 0, 0);
    }
    glance(p, dt, player);
    if (p.flinch > 0.002) {
      // Shoulders up, hands coming off the sides, weight away.
      const f = p.flinch;
      puppet.bend(B.Spine1, -0.14 * f, 0.1 * f * p.flinchSide, 0.16 * f * p.flinchSide);
      for (const { s, clavicle, arm } of SIDES) {
        puppet.bend(clavicle, 0, 0, 0.1 * f * s);
        puppet.bend(arm, -0.3 * f, 0, 0.08 * f * s);
        puppet.bend(arm + 1, -0.85 * f, 0, 0);
      }
      p.flinch = max(0, p.flinch - dt * (p.flinch > 0.5 ? 1.1 : 0.7));
    }
    if (p.springs.energy) {
      if (!down) p.springs.advance(dt, 0);
      p.springs.apply(puppet, p.yaw);
    }
    const { place, body } = p;
    place.x = body.position.x;
    place.y = body.position.y;
    place.z = body.position.z;
    body.quaternion.toArray(place.q);
    // Weight rolls from one leg to the other while standing.
    const shift = p.act === "sit" || down ? 0 : still * 0.022 * sin(p.sway * 0.42 + 1.7 * sin(p.sway * 0.13));
    puppet.solve();
    if (shift || p.crouch) {
      for (let b = 0; b < BONES.length; b++) (puppet.pos[b * 3] += shift), (puppet.pos[b * 3 + 1] -= abs(shift) * 0.25 + p.crouch);
    }
    if (d < 26 && !down && !p.seat) plant(p, dt, still, shift, near);
    else for (const l of p.locks) l.on = false;
    if (d < 40 && p.seat) rest(p);
    hold(p, dt, d, down);
    crowd.pose(p, near);
  }

  // Eyes first, then the head, then a little of the chest.
  function glance(p, dt, player) {
    const { look, puppet } = p;
    look.next -= dt;
    let yaw = look.wantYaw, pitch = look.wantPitch;
    const t = look.target;
    if (t) {
      const dx = t.x - p.x, dz = t.z - p.z;
      yaw = clamp(turnBy(p.yaw, atan2(dx, dz)), -1.25, 1.25);
      pitch = clamp(atan2(p.body.position.y + 1.55 * p.size - (t.y ?? p.body.position.y + 1.2), hypot(dx, dz)), -0.62, 0.5);
      if (abs(turnBy(p.yaw, atan2(dx, dz))) > 2.1) yaw *= 0.25;
    } else if (look.next < 0) {
      look.next = 0.9 + ((p.sway * 7.13) % 1) * 4.2;
      const r = sin(p.sway * 91.7);
      look.wantYaw = r * abs(r) * (p.act === "walk" ? 0.62 : 0.85);
      look.wantPitch = 0.05 + 0.1 * sin(p.sway * 57.3);
    }
    look.yaw = toward(look.yaw, yaw, t ? 5 : 3.4, dt);
    look.pitch = toward(look.pitch, pitch, 4, dt);
    const k = p.act === "sit" || p.act === "talk" || p.act === "phone" || p.act === "look" ? (t ? 0.8 : 0.3) : 1;
    puppet.bend(B.Spine2, 0, look.yaw * 0.12 * k, 0);
    puppet.bend(B.Neck, look.pitch * 0.3 * k, look.yaw * 0.3 * k, 0);
    puppet.bend(B.Head, look.pitch * 0.6 * k, look.yaw * 0.5 * k, 0);
    const ex = clamp((pitch - look.pitch) * 0.8, -0.25, 0.25) + 0.02 * sin(p.sway * 9.1), ey = clamp((yaw - look.yaw) * 0.8, -0.45, 0.45) + 0.03 * sin(p.sway * 3.7 + sin(p.sway * 5.3));
    p.blink -= dt;
    const lid = p.blink < 0.16 ? sin((max(0, p.blink) / 0.16) * PI) : 0;
    if (p.blink < 0) p.blink = 1.4 + ((p.sway * 3.31) % 1) * 4.4;
    for (const b of [B.LEye, B.REye]) puppet.bend(b, ex, ey, 0);
    if (lid) for (const b of [B.LEyeBlinkTop, B.REyeBlinkTop]) puppet.bend(b, lid * 0.62, 0, 0);
  }

  // Hold each planted foot where it landed, at the height of the ground there.
  const goal = [0, 0, 0], pole = [0, 0, 0];
  function plant(p, dt, still, shift, near) {
    const { puppet, place, info, locks } = p, { pos } = puppet, s = sin(p.yaw), c = cos(p.yaw), n = info.step.n;
    SIDES.forEach(({ s: side, foot, thigh }, i) => {
      const l = locks[i], o = foot * 3;
      const planted = still > 0.5 || (p.act === "walk" && p.v < p.pace * 1.7 && info.step.down[i][floor(p.phase * n) % n]);
      const wx = place.x + pos[o] * c + pos[o + 2] * s, wz = place.z - pos[o] * s + pos[o + 2] * c;
      if (!l.on && planted) (l.on = true), (l.x = wx - l.ex * l.k || wx), (l.z = wz - l.ez * l.k || wz);
      if (l.on) {
        l.ex = wx - l.x;
        l.ez = wz - l.z;
        if (!planted || hypot(l.ex, l.ez) > (still > 0.5 ? 0.24 : 0.16)) l.on = false;
        l.k = 1;
      } else l.k = max(0, l.k - dt * 6);
      l.ex ??= 0;
      l.ez ??= 0;
      if (l.on === false && l.k === 0) l.ex = l.ez = 0;
      const k = l.k * l.k * (3 - 2 * l.k), dx = -l.ex * k, dz = -l.ez * k;
      const x = wx + dx, z = wz + dz;
      const rise = near ? clamp(groundHeight(x, z) - place.y, -0.24, 0.24) : 0;
      l.rise = toward(l.rise ?? rise, rise, 14, dt);
      if (abs(dx) + abs(dz) + abs(l.rise) + abs(shift) + p.crouch < 0.004) return;
      goal[0] = pos[o] + dx * c - dz * s - shift;
      goal[1] = pos[o + 1] + l.rise + abs(shift) * 0.25 + p.crouch;
      goal[2] = pos[o + 2] + dx * s + dz * c;
      pole[0] = side * 0.12;
      pole[1] = 0.1;
      pole[2] = 1;
      const w = puppet.world.slice(foot * 4, foot * 4 + 4);
      puppet.reach(thigh, goal, pole);
      puppet.world.set(w, foot * 4);
      puppet.follow(foot + 1);
    });
  }

  // Seated: soles on the ground whatever the height of the seat.
  function rest(p) {
    const { puppet, place, info } = p, { pos } = puppet, s = sin(p.yaw), c = cos(p.yaw);
    SIDES.forEach(({ s: side, foot, thigh }) => {
      const o = foot * 3, floor = groundHeight(place.x + pos[o] * c + pos[o + 2] * s, place.z - pos[o] * s + pos[o + 2] * c) - place.y;
      goal[0] = pos[o];
      goal[1] = max(floor + info.rig.at.LFoot.y, pos[o + 1] - 0.25);
      goal[2] = pos[o + 2];
      pole[0] = side * 0.15;
      pole[1] = 0.6;
      pole[2] = 1;
      const w = puppet.world.slice(foot * 4, foot * 4 + 4);
      puppet.reach(thigh, goal, pole);
      puppet.world.set(w, foot * 4);
      puppet.follow(foot + 1);
    });
  }

  // --- Hands -----------------------------------------------------------------
  // Where each hand goes, in the body's frame at normal height, and how the
  // thing it holds sits in it.
  function hold(p, dt, d, down) {
    const { puppet, place } = p, k = p.size, { pos } = puppet;
    const want = [0, 0], at = [[0, 0, 0], [0, 0, 0]], elbow = [[0.5, -1, -0.25], [-0.5, -1, -0.25]], curl = [0.12, 0.12];
    const breeze = sin(p.sway * 1.1) * 0.006, ease = p.act === "walk" ? sin(p.phase * PI * 4) * 0.012 * min(1, p.v) : 0;
    const face = B.Head * 3, hx = pos[face], hy = pos[face + 1], hz = pos[face + 2], fy = look(p);
    // `F` is where the fingers point and `T` the thumb, for the left hand;
    // the right one mirrors it.
    const palm = [null, null];
    const put = (i, x, y, z, w = 1, F = null, T = null) => ((want[i] = w), (at[i] = [x, y, z]), (palm[i] = F && [F, T]));
    const { carry } = p;
    if (!down) {
      if (p.photo) {
        // Both hands up to the eye, or out in front for a phone.
        const far = p.photo === "camera" ? 0.15 : 0.38, y = hy + (p.photo === "camera" ? 0.02 : 0) * k - sin(p.look.pitch) * far * 0.5;
        const sx = sin(p.look.yaw * 0.8), sz = cos(p.look.yaw * 0.8);
        for (const [i, s] of [[0, 1], [1, -1]]) put(i, hx + sx * far * k + s * 0.075 * k * sz, y + breeze - 0.035, hz + (0.07 + sz * far) * k - s * 0.075 * k * sx, 1, [-0.25, 0.85, 0.35], [-0.6, 0.2, -0.75]);
        curl[0] = curl[1] = 0.55;
        elbow[0] = [0.45, -1, 0.1];
        elbow[1] = [-0.45, -1, 0.1];
      } else if (p.rail) {
        // Forearms on a parapet.
        put(0, 0.05 * k, p.rail + 0.065, 0.42 * k, 1, [-0.7, -0.15, 0.6], [-0.5, 0.5, -0.4]);
        put(1, -0.1 * k, p.rail + 0.085, 0.4 * k, 1, [-0.7, -0.1, 0.6], [-0.5, 0.5, -0.4]);
        elbow[0] = [1, -0.35, -0.1];
        elbow[1] = [-1, -0.35, -0.1];
        curl[0] = curl[1] = 0.3;
      } else if (carry === "stroller") {
        for (const [i, s] of [[0, 1], [1, -1]]) put(i, s * 0.17, 1.04 + ease * 0.3, 0.35, 1, [0, -0.25, 1], [-1, 0.1, 0]);
        curl[0] = curl[1] = 0.95;
      } else {
        if (carry === "umbrella") put(1, -0.15 * k, 1.16 * k + ease, 0.23 * k, 1, [-0.35, 0.1, 1], [0, 1, 0]), (curl[1] = 1);
        else if (carry === "cup") put(1, -0.15 * k, (1.08 + 0.02 * fy) * k + ease, 0.27 * k, 1, [-0.35, 0.1, 1], [0, 1, 0]), (curl[1] = 0.7);
        else if (carry === "phone" && p.act !== "phone") put(1, -0.05 * k, 1.17 * k + ease, 0.3 * k, 1, [-0.3, 0.45, 0.85], [1, 0.1, 0.2]), (curl[1] = 0.55), (elbow[1] = [-0.35, -1, 0]);
        else if (carry === "suitcase") put(1, -0.24 * k, 0.8 * k + ease * 0.5, -0.2, 1, [0, -0.9, -0.45], [-1, 0, 0]), (curl[1] = 0.95), (elbow[1] = [-0.4, -0.2, -1]);
        else if (carry === "cane") {
          const a = (p.phase * 2 * PI + 0.4) % (2 * PI), go = min(1, p.v / 0.6);
          put(1, -0.27 * k, (0.83 + 0.025 * max(0, sin(a)) * go) * k, (0.1 + 0.13 * cos(a) * go) * k, 1, [0, -0.45, 0.9], [-1, 0.1, 0]);
          curl[1] = 0.95;
        } else if (p.dog) put(1, -0.22 * k, 0.86 * k + ease, 0.2 * k, 0.85, [0, -0.3, 1], [-0.2, 1, 0.1]), (curl[1] = 0.9);
        else if (p.pocket && p.act === "walk") put(1, -0.215 * k, 0.88 * k, 0.095 * k, 0.94, [-0.15, -0.9, 0.35], [0, 0.35, 1]), (elbow[1] = [-0.75, -0.3, -1]);
        if (carry === "shopping") (curl[0] = 0.95), put(0, 0.27 * k, 0.74 * k, 0.02 + ease, 0.72);
        
        else if (p.pocket && p.act === "walk") put(0, 0.215 * k, 0.88 * k, 0.095 * k, 0.94, [-0.15, -0.9, 0.35], [0, 0.35, 1]), (elbow[0] = [0.75, -0.3, -1]);
        // Hand in hand: which hand, and where it is held.
        if (p.link) put(p.link[0], p.link[1], p.link[2], p.link[3], 0.92), (curl[p.link[0]] = 0.7);
        if (p.act === "walk" && p.v > p.pace * 1.6) for (const [i, s] of [[0, 1], [1, -1]]) {
          // Elbows bent, fists driving, when running.
          const a = sin(p.phase * PI * 2 + (i ? PI : 0) + 0.5) * 0.22;
          put(i, s * 0.17 * k, (1.0 + a * 0.55) * k, (0.12 + a) * k, 0.8 * smooth(1.5, 2.2, p.v / p.pace), [-0.2, 0.35, 1], [0, 1, -0.3]);
          elbow[i] = [s * 0.4, -0.4, -1];
          curl[i] = 0.6;
        }
      }
    }
    SIDES.forEach(({ arm, hand, fingers }, i) => {
      p.arms[i] = toward(p.arms[i], want[i], 6, dt);
      p.grips[i] = toward(p.grips[i], curl[i], 7, dt);
      const g = (p.goals ??= [at[0].slice(), at[1].slice()])[i];
      if (want[i]) for (let c = 0; c < 3; c++) g[c] = p.arms[i] < 0.06 ? at[i][c] : toward(g[c], at[i][c], 9, dt);
      if (p.arms[i] > 0.01) puppet.reach(arm, g, elbow[i], p.arms[i]);
      if (palm[i]) facePalm(puppet, hand, i, palm[i], p.arms[i]);
      if (d < 13) grasp(puppet, fingers, hand, p.grips[i], i);
      else for (let b = hand + 1; b < hand + 11; b++) puppet.follow(b);
    });
    const H = B.RHand * 3 + 0;
    puppet.locate(pos[H], pos[H + 1], pos[H + 2], place, p.handAt);
    if (carry && !down) thing(p, dt, carry);
    else if (carry) crowd.hold(p, 0, M.makeScale(0, 0, 0)), carry === "stroller" || carry === "suitcase" || crowd.hold(p, 1, M);
  }
  const look = (p) => sin(p.sway * 0.31);
  // How each hand lies in the rest pose: along the fingers, across to the
  // thumb, and out of the palm.
  const basis = (F, T, side) => {
    const x = new THREE.Vector3(...F).normalize(), y = new THREE.Vector3(...T);
    y.addScaledVector(x, -y.dot(x)).normalize();
    return new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y).multiplyScalar(side)).transpose();
  };
  function restHand(rig, i) {
    if (rig.hands) return rig.hands[i];
    rig.hands = ["L", "R"].map((s, n) => {
      const at = (k) => rig.at[s + k];
      const F = at("Finger2").clone().sub(at("Hand")), T = at("Finger1").clone().sub(at("Finger4"));
      return basis(F.toArray(), T.toArray(), n ? -1 : 1);
    });
    return rig.hands[i];
  }
  const spin = new Float32Array(4), R = new THREE.Matrix4();
  function facePalm(puppet, hand, i, [F, T], amount) {
    const s = i ? -1 : 1;
    // Mirrored bases on both sides cancel out into a plain rotation.
    R.copy(basis([F[0] * s, F[1], F[2]], [T[0] * s, T[1], T[2]], s)).transpose().multiply(restHand(puppet.rig, i));
    Q.setFromRotationMatrix(R).toArray(spin);
    puppet.orient(hand, spin, amount);
  }
  // Curl the fingers into the palm.
  function grasp(puppet, first, hand, amount, i) {
    const o = hand * 4, rest = puppet.restWorld();
    Q.fromArray(puppet.world, o).multiply(QR.fromArray(rest, o).invert());
    const e = restHand(puppet.rig, i).elements;
    const F = AF.set(e[0], e[4], e[8]).applyQuaternion(Q), T = AT.set(e[1], e[5], e[9]).applyQuaternion(Q), N = AN.set(e[2], e[6], e[10]).applyQuaternion(Q);
    for (let n = 0; n < 10; n++) {
      const b = first + n, thumb = n < 2, a = amount * (thumb ? 0.5 : n % 2 ? 1.35 : 1.15) + (thumb ? 0 : 0.03 * (n >> 1));
      puppet.follow(b);
      if (thumb) V.copy(F).add(T).cross(N).normalize();
      else V.copy(F).cross(N).normalize();
      puppet.twist(b, V.x * a, V.y * a, V.z * a);
    }
  }
  const QR = new THREE.Quaternion(), AF = new THREE.Vector3(), AT = new THREE.Vector3(), AN = new THREE.Vector3();
  // Matrices for what is carried: some follow the hand, some gravity.
  const world = new THREE.Matrix4();
  function thing(p, dt, kind) {
    const { puppet, place } = p, { pos } = puppet, k = p.size;
    const grip = (side, out) => {
      // Between the wrist and the knuckles.
      const h = side.hand * 3, m = (side.fingers + 4) * 3;
      return out.set(pos[h] * 0.3 + pos[m] * 0.7, pos[h + 1] * 0.3 + pos[m + 1] * 0.7, pos[h + 2] * 0.3 + pos[m + 2] * 0.7);
    };
    world.compose(V.set(place.x, place.y, place.z), Q.fromArray(place.q), U);
    const a = grip(SIDES[1], new THREE.Vector3());
    if (kind === "stroller") {
      crowd.hold(p, 1, M.makeRotationX(0).setPosition(0, 0, 0.4 + 0.425).premultiply(world));
    } else if (kind === "suitcase") {
      // Rolls on its wheels, tipped until the handle meets the hand.
      const tip = Math.acos(clamp((a.y + 0.01) / 0.985, -1, 1));
      E.set(tip, 0, 0);
      M.makeRotationFromEuler(E).setPosition(a.x, a.y - 0.985 * cos(tip) + 0.06 * sin(tip), a.z - 0.985 * sin(tip) + 0.06 * cos(tip) );
      crowd.hold(p, 1, M.premultiply(world));
    } else if (kind === "umbrella") {
      E.set(0.1 + 0.02 * sin(p.sway * 1.3), 0, -0.1 + 0.02 * sin(p.sway));
      crowd.hold(p, 0, M.makeRotationFromEuler(E).setPosition(a).premultiply(world));
    } else if (kind === "camera" || kind === "phone") {
      const b = p.photo ? grip(SIDES[0], new THREE.Vector3()) : a;
      const m = V.addVectors(a, b).multiplyScalar(0.5);
      if (p.photo) E.set(p.look.pitch, p.look.yaw * 0.8, kind === "phone" ? PI / 2 : 0, "YXZ");
      else if (kind === "camera") E.set(0.5, 0, 0.3);
      else if (p.act === "phone") return void besideEar(p, a);
      else E.set(-0.75, 0.25, 0, "YXZ");
      crowd.hold(p, 0, M.makeRotationFromEuler(E).setPosition(m.x, m.y + 0.03 * k, m.z + 0.02).premultiply(world));
    } else if (kind === "cup") {
      crowd.hold(p, 0, M.makeRotationZ(0.06).setPosition(a.x + 0.015, a.y + 0.03, a.z + 0.03).premultiply(world));
    } else if (kind === "shopping") {
      // Hangs plumb, a beat behind the step.
      const b = grip(SIDES[0], new THREE.Vector3());
      p.hangV += ((p.act === "walk" ? sin(p.phase * PI * 2) * 0.16 * min(1, p.v) : 0) - p.hang) * 38 * dt - p.hangV * 2.6 * dt;
      p.hang += p.hangV * dt;
      E.set(p.hang, PI / 2, 0, "XYZ");
      crowd.hold(p, 0, M.makeRotationFromEuler(E).setPosition(b).premultiply(world));
    } else if (kind === "cane") {
      const foot = a.z - 0.1 * k;
      E.set(-foot * 0.45, 0, 0.05);
      crowd.hold(p, 0, M.makeRotationFromEuler(E).setPosition(a).premultiply(world));
    }
  }
  function besideEar(p, a) {
    const { pos } = p.puppet, h = B.Head * 3;
    E.set(0.25, PI / 2, 0.2, "YXZ");
    crowd.hold(p, 0, M.makeRotationFromEuler(E).setPosition(a.x * 0.75 + pos[h] * 0.25, a.y + 0.02, a.z + 0.02).premultiply(world));
  }
  return crew;
}

