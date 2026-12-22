// Everything you hear is made here out of noise and a few oscillators: the
// chair on whatever it rolls over, what it knocks into, and the city around it.
// Nothing is downloaded, and nothing plays before the first key or touch.
import { Gravel } from "./gravel.js";
const { min, max, abs, hypot, exp, sin, cos, random, PI } = Math;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v)),
  ease = (v, a, b) => ((v = clamp((v - a) / (b - a))), v * v * (3 - 2 * v)),
  between = (a, b) => a + (b - a) * random();

// How each ground sounds under a small solid tyre: pitch and breadth of the
// rumble, its level, and how much of it is loose grains. The crunch of gravel is
// made in gravel.js: here is only the soft bed under it, whose pitch stays put.
const GROUND = {
  stone: { hz: 230, q: 0.7, level: 0.16, grain: 0.02, joint: 0.62 },
  ledge: { hz: 250, q: 0.8, level: 0.16, grain: 0.01, joint: 0.8 },
  road: { hz: 390, q: 0.5, level: 0.13, grain: 0.05, joint: 0 },
  gravel: { hz: 520, q: 0.5, level: 0.05, grain: 0, joint: 0, loose: 1 },
  grass: { hz: 260, q: 0.4, level: 0.08, grain: 0.07, joint: 0 },
  water: { hz: 1000, q: 0.35, level: 0.2, grain: 0, joint: 0 },
};
// What a thing rings like when it is knocked: partials in hertz, how long they
// last in seconds, how loud they are against the thud.
const MATTER = {
  metal: { tones: [410, 987, 1630, 2710], last: 0.42, ring: 0.5 },
  wood: { tones: [185, 412, 690], last: 0.09, ring: 0.8 },
  stone: { tones: [140, 330], last: 0.05, ring: 0.35 },
  glass: { tones: [1240, 2890, 4310], last: 0.3, ring: 0.3 },
  plastic: { tones: [260, 545], last: 0.07, ring: 0.6 },
  soft: { tones: [90], last: 0.05, ring: 0.2 },
  leaves: { tones: [], last: 0, ring: 0, rustle: 1 },
};
const LABELS = [
  [/vitre|abribus|bottle|screen/i, "glass"],
  [/car|bus|voiture|barrière|barrier|potelet|rail|arceau|panneau|sign|lamp|lampadaire|corbeille|colonne morris|mât|bin|bike|vélo|scooter|weight|pied|plot|portique|kiosk|terminal|parcm/i, "metal"],
  [/banc|bench|chaise|chair|table|crate|cageot|menu|ardoise|palissade|présentoir|souche|platane|arbre|tree/i, "wood"],
  [/cone|can|football|beachball|toboggan|parasol/i, "plastic"],
  [/buis|haie|topiaire|massif|saule|olive|planter|bac/i, "leaves"],
  [/papers|tapis|passant|person|walker|dog|chien/i, "soft"],
];
export const matterOf = (label = "") => LABELS.find(([like]) => like.test(label))?.[1] ?? "stone";

// The point of a row of jets that is nearest to you.
function nearest({ ax, az, bx, bz }, x, z) {
  const u = bx - ax,
    v = bz - az,
    t = clamp(((x - ax) * u + (z - az) * v) / (u * u + v * v || 1));
  return { x: ax + u * t, z: az + v * t };
}
const memory = {
  get: () => {
    try {
      return localStorage.getItem("sound") !== "off";
    } catch {
      return true;
    }
  },
  set: (on) => {
    try {
      localStorage.setItem("sound", on ? "on" : "off");
    } catch {}
  },
};

export class Sound {
  // world: { cars, people, trees, flocks, fountain, shelter }
  constructor(world = {}) {
    this.world = world;
    world.trees = world.trees?.map((t) => ({ x: t.x ?? t[0], z: t.z ?? t[1] }));
    this.on = memory.get();
    this.ears = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
    this.flown = new Map();
    this.steps = new Map();
    this.travel = 0;
    this.nextBird = 1.5;
    this.calm = 0;
  }
  // From a key, a click or a touch: browsers stay silent until then.
  wake(context) {
    if (!this.ctx) {
      const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!context && !Context) return;
      try {
        this.build(context ?? new Context({ latencyHint: "interactive" }));
        // A hidden tab stops drawing: it should not go on humming.
        if (!context) document.addEventListener("visibilitychange", () => (document.hidden ? this.ctx.suspend() : this.ctx.resume()).catch(() => {}));
      } catch (e) {
        console.warn("No sound", e);
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === "suspended" && !context) this.ctx.resume().catch(() => {});
  }
  toggle() {
    this.on = !this.on;
    memory.set(this.on);
    if (this.on) this.wake();
  }
  build(ctx) {
    this.ctx = ctx;
    const master = (this.master = ctx.createGain());
    master.gain.value = 0;
    const squeeze = ctx.createDynamicsCompressor();
    Object.assign(squeeze.threshold, { value: -16 });
    squeeze.knee.value = 14;
    squeeze.ratio.value = 5;
    squeeze.attack.value = 0.004;
    squeeze.release.value = 0.22;
    // Nothing under 40 Hz: small speakers only choke on it.
    const floor = ctx.createBiquadFilter();
    floor.type = "highpass";
    floor.frequency.value = 40;
    squeeze.connect(floor).connect(master).connect(ctx.destination);
    this.bus = squeeze;
    // Facades and pavement throw a little of everything back.
    this.room = ctx.createGain();
    this.room.gain.value = 0.1;
    const echo = ctx.createConvolver();
    echo.buffer = this.tail(1.5);
    this.room.connect(echo).connect(squeeze);

    this.white = this.fill(3, (d) => {
      for (let i = 0; i < d.length; i++) d[i] = random() * 2 - 1;
    });
    this.brown = this.fill(7, (d) => {
      let v = 0;
      for (let i = 0; i < d.length; i++) d[i] = (v = (v + 0.03 * (random() * 2 - 1)) / 1.008) * 5;
      // No click where the loop closes.
      const n = 4000, tail = d.slice(-n);
      for (let i = 0; i < n; i++) d[i] = d[i] * (i / n) + tail[i] * (1 - i / n);
    });
    this.grit = this.grains(3, 420, 1500, 6200);
    this.crumble = this.fill(0.16, (d, rate) => {
      for (let i = 0; i < d.length; i++) d[i] = (random() * 2 - 1) * exp(-i / rate / 0.028);
    });

    // --- The chair ---
    const chair = (this.chair = ctx.createGain());
    chair.connect(squeeze);
    chair.connect(this.room);
    this.motor = this.engine(chair);
    this.roll = this.voice(this.white, "bandpass", 300, 0.6, chair);
    this.hiss = this.voice(this.white, "highpass", 2600, 0.3, chair);
    this.crunch = this.voice(this.grit, "highpass", 500, 0.2, chair);
    this.gravel = new Gravel(ctx, chair);
    this.scrub = this.voice(this.white, "bandpass", 1050, 5, chair);
    this.squeal = this.voice(this.white, "bandpass", 1610, 14, chair);
    this.wind = this.voice(this.white, "bandpass", 320, 0.6, squeeze);

    // --- The city ---
    this.hum = this.voice(this.brown, "bandpass", 135, 0.45, squeeze);
    this.far = this.voice(this.white, "bandpass", 520, 0.4, squeeze);
    this.leaves = this.voice(this.white, "bandpass", 3600, 0.5, squeeze);
    this.rain = this.voice(this.white, "highpass", 1700, 0.2, squeeze);
    this.drops = this.voice(this.grit, "bandpass", 2400, 0.4, squeeze);
    this.fall = this.voice(this.white, "bandpass", 460, 0.35, null, true);
    this.spray = this.voice(this.white, "highpass", 2100, 0.2, null, true);
    this.passing = Array.from({ length: 4 }, () => this.car());
  }

  // --- Building blocks --------------------------------------------------------
  fill(seconds, draw) {
    const { ctx } = this,
      b = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
    draw(b.getChannelData(0), ctx.sampleRate);
    return b;
  }
  // Many tiny pebbles, each a short ring of its own pitch.
  grains(seconds, perSecond, low, high) {
    return this.fill(seconds, (d, rate) => {
      for (let n = seconds * perSecond; n > 0; n--) {
        const at = Math.floor(random() * d.length), hz = low * (high / low) ** random(),
          loud = random() ** 3 * 0.9 + 0.04, last = between(0.0008, 0.0042) * rate;
        for (let i = 0; i < last * 5; i++) d[(at + i) % d.length] += loud * exp(-i / last) * sin((i / rate) * hz * 2 * PI);
      }
    });
  }
  tail(seconds) {
    const { ctx } = this,
      b = ctx.createBuffer(2, seconds * ctx.sampleRate, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let soft = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / d.length;
        // Early slaps from the fronts, then a tail that loses its brightness.
        soft += ((random() * 2 - 1) - soft) * (0.75 - 0.6 * t);
        d[i] = soft * (1 - t) ** 3.2 * (i < 900 ? 0 : 1);
      }
    }
    return b;
  }
  // A loop of noise through one filter, with its own level and, if placed, a side.
  voice(buffer, type, hz, q, out, placed) {
    const { ctx } = this,
      source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    filter.type = type;
    filter.frequency.value = hz;
    filter.Q.value = q;
    gain.gain.value = 0;
    source.connect(filter).connect(gain);
    let side = null;
    if (placed) {
      side = ctx.createStereoPanner();
      gain.connect(side).connect(this.bus);
      side.connect(this.room);
    } else gain.connect(out);
    source.start(0, random() * buffer.duration);
    return { rate: source.playbackRate, hz: filter.frequency, q: filter.Q, level: gain.gain, side: side?.pan };
  }
  // Two small geared hub motors: a light electric whir, one for each side, with
  // the breath of the gears round it. Nothing in it is low enough to be an engine.
  engine(out) {
    const { ctx } = this,
      soft = ctx.createBiquadFilter(), gain = ctx.createGain();
    soft.type = "lowpass";
    soft.frequency.value = 1500;
    gain.gain.value = 0;
    const sides = [0, 1].map(() => {
      const o = ctx.createOscillator(), over = ctx.createOscillator(), g = ctx.createGain();
      o.type = "triangle";
      over.type = "sine";
      g.gain.value = 0.22;
      o.connect(soft);
      over.connect(g).connect(soft);
      o.start();
      over.start();
      return { hz: o.frequency, over: over.frequency };
    });
    soft.connect(gain).connect(out);
    return { sides, level: gain.gain, gears: this.voice(this.white, "bandpass", 1500, 5, out) };
  }
  car() {
    const { ctx } = this,
      tyres = this.voice(this.white, "bandpass", 680, 0.5, null, true),
      side = ctx.createStereoPanner(), gain = ctx.createGain(), soft = ctx.createBiquadFilter(), o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = 40;
    soft.type = "lowpass";
    soft.frequency.value = 190;
    gain.gain.value = 0;
    o.connect(soft).connect(gain).connect(side).connect(this.bus);
    o.start();
    return { tyres, hz: o.frequency, level: gain.gain, side: side.pan, soft: soft.frequency, who: null, d: 1e9 };
  }
  // Parameters glide: nothing in the world changes in one sample.
  to(param, value, tau = 0.05) {
    param.setTargetAtTime(value, this.ctx.currentTime, tau);
  }
  // How a point sounds from here: which side, and how far.
  hear(x, y, z) {
    const e = this.ears, dx = x - e.x, dz = z - e.z, d = hypot(dx, y - e.y, dz),
      side = (dx * e.rx + dz * e.rz) / max(d, 0.5);
    return { d, side: clamp(side * 0.85 * ease(d, 0, 3), -0.85, 0.85) };
  }
  // One sound of its own at a place: returns where to plug it in.
  place(x, y, z, level, near = 4, life = 3) {
    const { ctx } = this, { d, side } = this.hear(x, y, z),
      gain = ctx.createGain(), pan = ctx.createStereoPanner(), dull = ctx.createBiquadFilter();
    gain.gain.value = level / (1 + (d / near) ** 1.6);
    pan.pan.value = side;
    dull.type = "lowpass";
    dull.frequency.value = 14000 / (1 + d / 45);
    dull.connect(gain).connect(pan).connect(this.bus);
    pan.connect(this.room);
    this.later(life, () => (pan.disconnect(), gain.disconnect(), dull.disconnect()));
    return dull;
  }
  later(seconds, fn) {
    if (this.ctx.startRendering) return;
    setTimeout(fn, seconds * 1000 + 100);
  }
  tone(out, type, from, to, start, last, level, attack = 0.004) {
    const { ctx } = this, t = ctx.currentTime + start, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(max(20, to), t + last);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(level * 0.001, t + max(attack + 0.005, last));
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + last + 0.02);
  }
  puff(out, type, hz, q, start, last, level, attack = 0.002) {
    const { ctx } = this, t = ctx.currentTime + start,
      s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.white;
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(level * 0.001, t + attack + last);
    s.connect(f).connect(g).connect(out);
    s.start(t, random() * 2, last + attack + 0.03);
  }

  // --- The chair ----------------------------------------------------------------
  get awake() {
    return this.ctx && this.on && !this.broken && (this.ctx.state === "running" || this.ctx.startRendering);
  }
  // Both wheels of an axle over the joint between two slabs.
  joint(power) {
    const { ctx } = this, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.crumble;
    s.playbackRate.value = between(0.8, 1.25);
    f.type = "bandpass";
    f.frequency.value = between(260, 420);
    f.Q.value = 1.1;
    g.gain.value = power;
    s.connect(f).connect(g).connect(this.chair);
    s.start();
  }
  tick(level) {
    if (!this.awake) return;
    for (const [hz, at] of [[2350, 0], [1480, 0.011]]) this.tone(this.chair, "sine", hz, hz * 0.96, at, 0.018, level, 0.0008);
  }
  // A small solid tyre and 150 kilos meeting an edge.
  thump(power, g) {
    if (!this.awake) return;
    const now = this.ctx.currentTime, p = clamp(power / 4);
    if (p < 0.06 || now - (this.hit ?? -1) < 0.08) return;
    // One kerb is a clear knock. Blow upon blow up a flight of steps is a patter.
    this.patter = (this.patter ?? 0) * exp(-(now - (this.hit ?? now)) / 0.6) + 1;
    this.hit = now;
    const soft = 1 / (1 + 0.22 * (this.patter - 1));
    this.tone(this.chair, "sine", 128 * between(0.92, 1.08), 62, 0, 0.09, (0.07 + 0.3 * p) * soft);
    this.puff(this.chair, "bandpass", g.hz * 2.4 * between(0.85, 1.2), 0.8, 0, 0.04, (0.05 + 0.2 * p) * soft);
    // Something on the frame always rattles.
    if (p > 0.3) this.tone(this.chair, "sine", between(1500, 2100), 1500, 0.015, 0.05, 0.02 * p * soft);
  }
  // Back on the ground: the weight, the tyres, then the frame settling.
  land(power, kind = "stone") {
    if (!this.awake) return;
    const p = clamp(power / 7), out = this.chair, soft = kind === "grass" || kind === "gravel" || kind === "water";
    this.tone(out, "sine", 118, 44, 0, 0.13 + 0.1 * p, 0.35 + 0.5 * p);
    this.puff(out, soft ? "bandpass" : "lowpass", soft ? 900 : 700, 0.6, 0, 0.07 + 0.06 * p, 0.25 + 0.45 * p);
    if (kind === "water") this.puff(out, "highpass", 1400, 0.3, 0.02, 0.5, 0.3 + 0.4 * p, 0.03);
    for (const [hz, at] of [[640, 0.012], [1130, 0.03], [1870, 0.021]]) this.tone(out, "sine", hz * between(0.97, 1.03), hz * 0.98, at, 0.09, 0.035 + 0.06 * p);
  }
  hop() {
    if (!this.awake) return;
    this.puff(this.chair, "bandpass", 620, 0.7, 0, 0.1, 0.16, 0.02);
    this.tone(this.chair, "triangle", 130, 235, 0, 0.13, 0.12, 0.02);
  }
  knock(power, label, x, y, z) {
    if (!this.awake) return;
    const now = this.ctx.currentTime;
    // A pile coming down is many knocks, not one wall of noise.
    this.calm = max(0, this.calm - (now - (this.knocked ?? now)) * 9);
    this.knocked = now;
    if (this.calm > 5) return;
    this.calm++;
    const p = clamp(power / 9), m = MATTER[matterOf(label)],
      out = x === undefined ? this.chair : this.place(x, y ?? this.ears.y, z, 1, 5, 1.2);
    if (m.rustle) return this.puff(out, "bandpass", 3100, 0.4, 0, 0.28, 0.14 + 0.3 * p, 0.03);
    this.tone(out, "sine", 150, 58, 0, 0.1, 0.15 + 0.5 * p);
    this.puff(out, "lowpass", 900 + 2600 * p, 0.4, 0, 0.045, 0.14 + 0.4 * p);
    const tune = between(0.88, 1.14);
    m.tones.forEach((hz, i) => this.tone(out, "sine", hz * tune, hz * tune * 0.995, 0, m.last * (1 - i * 0.16) * (0.6 + 0.6 * p), (m.ring * (0.05 + 0.2 * p)) / (1 + i * 0.7), 0.001));
  }
  // What the tyres are on together: passing from slabs to gravel takes as long as the wheels do.
  under(wheels, ground, v) {
    const m = { hz: 0, q: 0, level: 0, grain: 0, hard: 0, loose: 0 };
    let all = 0;
    const add = (kind, k) => {
      const g = GROUND[kind] ?? GROUND.stone, soft = g.loose ?? 0;
      all += k;
      m.hz += k * g.hz * (soft ? 1 : 0.72 + 0.075 * v);
      m.q += k * g.q;
      m.level += k * g.level;
      m.grain += k * g.grain;
      m.hard += k * (g.grain < 0.06 && !soft);
      m.loose += k * soft;
    };
    for (const w of wheels) if (w.contact && w.load > 0) add(w.ground?.kind ?? ground.kind, w.load);
    if (!all) add(ground.kind, 1);
    for (const key in m) m[key] /= all;
    return m;
  }
  ride({ vehicle: s, ground, speed, throttle, rolling }, dt) {
    const g = GROUND[ground.kind] ?? GROUND.stone, on = s.wheels.filter((w) => w.contact).length / s.wheels.length,
      v = rolling ? speed : 0, pace = clamp(v / 9);
    // Slip: the scrub of tyres pushed sideways or spun.
    let slip = 0, load = 0;
    for (const w of s.wheels)
      if (w.contact) {
        slip += w.load * hypot(w.slipLong, w.slipLat);
        load += w.load;
      }
    slip = rolling && load ? slip / load : 0;
    const mix = this.under(s.wheels, ground, v), { hard } = mix, wet = clamp(ground.wet), slide = ease(slip, 0.7, 4.2) * on;
    this.to(this.roll.hz, mix.hz);
    this.to(this.roll.q, mix.q);
    // What stays the same stops being noticed: an even roll sinks away in a few seconds,
    // and anything new, a turn, a push, another ground, brings it back.
    const pull = dt ? abs(v - (this.v ?? v)) / dt : 0;
    this.v = v;
    this.pull = (this.pull ?? 0) + (pull - (this.pull ?? 0)) * (1 - exp(-dt * (pull > (this.pull ?? 0) ? 14 : 2.2)));
    this.news = ground.kind === this.last ? max(0, (this.news ?? 0) - dt) : 0.25;
    this.last = ground.kind;
    const fresh = this.pull > 1.6 || slip > 0.9 || this.news > 0 || on < 0.6;
    this.used = clamp((this.used ?? 0) + dt * (fresh ? -2.5 : 0.4));
    const heard = 1 - 0.7 * this.used;
    this.to(this.roll.level, (mix.level * pace ** 0.9 * 0.95 * heard + 0.05 * mix.loose * slide) * on, 0.08);
    this.to(this.hiss.level, (0.045 * wet * pace + (ground.kind === "water" ? 0.12 * pace : 0)) * on * heard);
    this.to(this.crunch.rate, 0.55 + 0.075 * v);
    this.to(this.crunch.level, (mix.grain * (0.5 * pace ** 0.7 * heard + 0.7 * slide) + 0.008 * (1 - mix.loose) * pace * heard) * on, 0.04);
    this.gravel.roll(dt, s, this.ears, v, heard);
    this.to(this.scrub.hz, (wet > 0.5 ? 1700 : 900) + 60 * slip);
    this.to(this.scrub.q, wet > 0.5 ? 0.8 : 3.2);
    this.to(this.scrub.level, slide * hard * (wet > 0.5 ? 0.09 : 0.2), 0.04);
    this.to(this.squeal.hz, 1900 + 45 * slip + 120 * sin(this.travel * 0.7));
    this.to(this.squeal.level, ease(slip, 3.4, 7) * hard * (1 - wet) * on * 0.1, 0.06);
    // The motors sing while they push or brake, labour when something holds them, and are
    // all but silent once the chair runs by itself.
    const work = rolling ? abs(throttle) : 0, free = on < 0.3 ? 2.5 * work : 0,
      stuck = work * (1 - ease(v, 0.4, 3)), strain = clamp(max(this.pull / 6, 0.75 * stuck)) * (work || v > 0.3 ? 1 : 0),
      hz = 190 + 34 * (v + free) + 26 * stuck, lean = clamp((s.yawRate ?? 0) * 0.012, -0.05, 0.05);
    this.effort = (this.effort ?? 0) + (strain - (this.effort ?? 0)) * (1 - exp(-dt * (strain > (this.effort ?? 0) ? 11 : 3)));
    this.motor.sides.forEach((m, i) => {
      const side = hz * (1 + (i ? 1 : -1) * (0.004 + lean)) * (1 + 0.006 * sin(this.travel * (1.7 + i)));
      this.to(m.hz, side, 0.07);
      this.to(m.over, side * 2.98, 0.07);
    });
    const singing = min(1, (v + free + stuck) / 1.2);
    this.to(this.motor.level, singing * (0.0016 + 0.017 * this.effort), 0.07);
    this.to(this.motor.gears.hz, 1100 + 95 * (v + free));
    this.to(this.motor.gears.level, singing * (0.002 + 0.02 * this.effort), 0.07);
    // The parking brake lets go with a small click, and takes hold again.
    const parked = v < 0.12 && !work;
    if (parked !== this.parked && this.parked !== undefined && on) this.tick(parked ? 0.014 : 0.02);
    this.parked = parked;
    // A wheel against a kerb or the edge of a step. The jolt upwards tells what has no
    // edge to strike: a wheel dropping off a step. A blow just heard covers its own bounce.
    const jolt = abs((s.vy ?? 0) - (this.rise ?? s.vy ?? 0)) + 0.35 * abs((s.wx ?? 0) - (this.nod ?? s.wx ?? 0));
    this.rise = s.vy ?? 0;
    this.nod = s.wx ?? 0;
    if (s.strikeId !== this.blow) this.thump(s.strike ?? 0, g);
    else if (on && this.stood && jolt > 0.3 && this.ctx.currentTime - (this.hit ?? -1) > 0.1) this.thump(jolt * 1.5, g);
    this.blow = s.strikeId;
    // Slab after slab, front axle then back.
    this.travel += v * dt;
    if (g.joint && on > 0.4 && v > 0.4) {
      this.gone = (this.gone ?? 0) + v * dt;
      this.quiet = (this.quiet ?? 0) - dt;
      // Never so close together that they join into a tone.
      if (this.gone > g.joint && this.quiet < 0) {
        this.gone = 0;
        this.quiet = between(0.17, 0.42);
        this.joint(min(0.34, 0.09 + 0.03 * v) * between(0.35, 1) * (0.35 + 0.65 * heard));
      }
    }
    if (s.grounded !== this.stood && this.stood && s.vy > 1.2) this.hop();
    this.stood = s.grounded;
    return { v, on };
  }

  // --- The city -------------------------------------------------------------------
  // `now` holds what changed since the last frame; see game.js.
  update(dt, now) {
    if (!this.ctx || this.broken) return;
    try {
      this.hearAll(dt, now);
    } catch (e) {
      // A silent ride beats no ride.
      console.warn("Sound stopped", e);
      this.broken = true;
      this.master.gain.value = 0;
    }
  }
  hearAll(dt, now) {
    const { ctx } = this;
    this.to(this.master.gain, this.on ? (now.paused ? 0.12 : 0.62) : 0, this.on && !now.paused ? 0.35 : 0.12);
    if (!this.awake || !dt) return;
    const { camera, weather, night, vehicle: s } = now,
      e = camera.matrixWorld.elements, ears = this.ears;
    // Heard from between the chair and the camera.
    ears.x = s.x * 0.6 + e[12] * 0.4;
    ears.y = s.y * 0.6 + e[13] * 0.4 + 0.6;
    ears.z = s.z * 0.6 + e[14] * 0.4;
    const flat = hypot(e[0], e[2]) || 1;
    ears.rx = e[0] / flat;
    ears.rz = e[2] / flat;
    const { v, on } = this.ride(now, dt), inside = this.world.shelter?.(s.x, s.z) ? 1 : 0,
      rain = weather.rain ?? 0, snow = weather.snow ?? 0, wind = weather.wind ?? 2;
    this.to(this.wind.hz, 240 + 26 * v);
    this.to(this.wind.level, clamp((v / 17) ** 2 * 0.13 + (on < 0.2 ? 0.03 : 0) + wind * 0.0018, 0, 0.3), 0.12);
    this.to(this.room.gain, inside ? 0.5 : 0.1, 0.3);
    // The avenues are a hum that the gardens and fresh snow keep out.
    const streets = clamp((s.z + 90) / 170) * (1 - 0.55 * snow) * (1 - 0.6 * inside) * (1 - 0.4 * night), gust = 0.7 + 0.3 * sin(ctx.currentTime * 0.31) * sin(ctx.currentTime * 0.13 + 1);
    this.to(this.hum.level, (0.018 + 0.05 * streets) * gust, 0.5);
    this.to(this.far.level, (0.004 + 0.009 * streets) * gust, 0.5);
    this.to(this.rain.level, 0.06 * rain * (1 - 0.8 * inside), 0.4);
    this.to(this.drops.level, 0.16 * rain * (1 - 0.7 * inside), 0.4);
    this.drops.rate.value = 0.9;
    this.water(night);
    this.traffic();
    this.foot(dt);
    this.wings();
    this.nature(dt, { rain, snow, wind, night, inside });
  }
  water() {
    const f = this.world.fountain;
    if (!f) return;
    const at = nearest(f, this.ears.x, this.ears.z), { d, side } = this.hear(at.x, f.y, at.z),
      near = 1 / (1 + (d / 13) ** 1.7);
    this.to(this.fall.level, 1.9 * near, 0.2);
    this.to(this.spray.level, 0.34 * near ** 1.5, 0.2);
    this.to(this.fall.side, side * 0.7, 0.1);
    this.to(this.spray.side, side * 0.7, 0.1);
  }
  // The nearest cars each get an engine and tyres, higher coming than going.
  traffic() {
    const { cars } = this.world, e = this.ears;
    if (!cars) return;
    const close = cars
      .filter((c) => c.trip)
      .map((c) => ({ c, d: hypot(c.car.x - e.x, c.car.z - e.z) }))
      .filter((o) => o.d < 75)
      .sort((a, b) => a.d - b.d)
      .slice(0, this.passing.length);
    // A car keeps its voice for as long as it is one of the nearest.
    for (const p of this.passing) if (p.who && !close.some((o) => o.c === p.who)) p.who = null;
    for (const { c } of close) {
      if (this.passing.some((p) => p.who === c)) continue;
      const free = this.passing.find((p) => !p.who);
      if (free) (free.who = c), (free.d = null);
    }
    for (const p of this.passing) {
      if (!p.who) {
        this.to(p.level, 0, 0.15);
        this.to(p.tyres.level, 0, 0.15);
        continue;
      }
      const { car, speed, push, bus } = p.who, { d, side } = this.hear(car.x, 0.6 + (car.y ?? 0), car.z),
        closing = p.d === null ? 0 : clamp((p.d - d) * 60, -22, 22);
      p.d = d;
      p.shift = (p.shift ?? 0) + (closing - (p.shift ?? 0)) * 0.08;
      const near = 1 / (1 + (d / 6.5) ** 1.7), pitch = 1 + p.shift / 343,
        // Up through the gears.
        gear = 1 + Math.floor(speed / 4.2), revs = 24 + (speed / gear) * 6.5 + max(0, push ?? 0) * 3;
      this.to(p.hz, revs * (bus ? 0.8 : 1.15) * pitch, 0.09);
      this.to(p.soft, (bus ? 260 : 190) + max(0, push ?? 0) * 70, 0.1);
      this.to(p.level, near * (bus ? 0.4 : 0.2) * (0.55 + 0.25 * max(0, push ?? 0)), 0.08);
      this.to(p.side, side, 0.06);
      this.to(p.tyres.hz, (560 + 28 * speed) * pitch, 0.09);
      this.to(p.tyres.level, near * 0.85 * clamp(speed / 11) ** 1.3, 0.08);
      this.to(p.tyres.side, side, 0.06);
    }
  }
  // Heels of whoever walks past.
  foot(dt) {
    const { people } = this.world, e = this.ears;
    for (const p of people ?? []) {
      if (!(p.v > 0.3) || p.child || abs(p.x - e.x) > 9 || abs(p.z - e.z) > 9) continue;
      const gone = (this.steps.get(p) ?? random() * 0.7) + p.v * dt;
      if (gone < 0.72) {
        this.steps.set(p, gone);
        continue;
      }
      this.steps.set(p, gone - 0.72);
      const out = this.place(p.x, e.y - 1, p.z, 0.5, 2.4, 0.3);
      this.puff(out, "bandpass", between(900, 1500), 1.4, 0, 0.022, 0.16);
      this.puff(out, "lowpass", 380, 0.6, 0.004, 0.04, 0.2);
    }
  }
  // A flock going up: a clatter of wings that thins out as they leave.
  wings() {
    for (const f of this.world.flocks ?? []) {
      const up = f.air > 0, was = this.flown.get(f);
      this.flown.set(f, up);
      if (!up || was !== false) continue;
      const b = f.birds[0], { d } = this.hear(b.x, b.y, b.z);
      if (d > 40) continue;
      const out = this.place(b.x, b.y, b.z, 1.1, 7, 3);
      for (let k = 0; k < min(9, f.birds.length); k++) {
        const start = random() * 0.35, beat = between(0.085, 0.115);
        for (let i = 0; i < 11; i++) this.puff(out, "bandpass", between(700, 1500), 0.8, start + i * beat, 0.045, 0.13 * (1 - i / 13), 0.012);
      }
    }
  }
  // A pigeon that feels at home.
  coo(x, y, z) {
    if (!this.awake) return;
    const out = this.place(x, y, z, 0.5, 5, 3);
    for (const [hz, at, last] of [[330, 0.5, 0.16], [395, 0.72, 0.5], [340, 1.32, 0.42]]) {
      this.tone(out, "sine", hz, hz * 0.9, at, last, 0.16, 0.06);
      this.tone(out, "sine", hz * 2.01, hz * 1.8, at, last * 0.8, 0.02, 0.06);
      this.puff(out, "bandpass", hz * 1.5, 3, at, last * 0.7, 0.03, 0.05);
    }
  }
  // One pair of wings, leaving in a hurry.
  flap(x, y, z) {
    if (!this.awake) return;
    const out = this.place(x, y, z, 0.8, 5, 2);
    for (let i = 0; i < 9; i++) this.puff(out, "bandpass", between(800, 1400), 0.8, i * 0.1, 0.05, 0.16 * (1 - i / 11), 0.012);
  }
  // The small robot: a question going up, a goodbye coming down.
  chirp(x, y, z, way) {
    if (!this.awake) return;
    const out = this.place(x, y, z, 0.5, 4, 2);
    for (const [hz, to, at] of way > 0 ? [[640, 830, 0], [860, 1240, 0.17]] : [[980, 760, 0], [720, 520, 0.2]]) this.tone(out, "triangle", hz, to, at, 0.15, 0.11, 0.015);
  }
  // Winter birds in the plane trees, by day and when it is dry.
  nature(dt, { rain, snow, wind, night, inside }) {
    const { trees } = this.world, e = this.ears;
    if (!trees?.length) return;
    let near = 1e9;
    for (const t of trees) near = min(near, (t.x - e.x) ** 2 + (t.z - e.z) ** 2);
    this.to(this.leaves.level, 0.0042 * min(9, wind) * (1 / (1 + near / 110)) * (1 - snow) * (0.6 + 0.4 * sin(this.ctx.currentTime * 0.7)), 0.6);
    this.nextBird -= dt;
    if (this.nextBird > 0) return;
    this.nextBird = between(0.7, 4.5) * (1 + 3 * snow);
    if (night > 0.4 || rain > 0.25 || inside) return;
    for (let i = 0; i < 12; i++) {
      const { x, z } = trees[Math.floor(random() * trees.length)], d = hypot(x - e.x, z - e.z);
      if (d < 6 || d > 60) continue;
      return this.sing(this.place(x, e.y + 6, z, 1.5, 14, 4));
    }
  }
  sing(out) {
    const kind = random();
    if (kind < 0.5) {
      // Sparrows, quarrelling.
      const n = 2 + Math.floor(random() * 6);
      for (let i = 0; i < n; i++) {
        const hz = between(3100, 4300);
        this.tone(out, "sine", hz, hz * between(0.72, 1.2), i * between(0.12, 0.17), between(0.04, 0.08), between(0.05, 0.11), 0.01);
      }
    } else if (kind < 0.72) {
      // A great tit: tea-cher, tea-cher.
      const hz = between(3900, 4500), n = 2 + Math.floor(random() * 3);
      for (let i = 0; i < n; i++) {
        this.tone(out, "sine", hz * 1.24, hz * 1.2, i * 0.36, 0.09, 0.07, 0.015);
        this.tone(out, "sine", hz * 0.96, hz * 0.94, i * 0.36 + 0.14, 0.12, 0.08, 0.015);
      }
    } else if (kind < 0.92) {
      // A robin, thin and falling.
      let t = 0;
      for (let i = 0; i < 9; i++) {
        const hz = between(2600, 5600) * (1 - i * 0.03), last = between(0.05, 0.16);
        this.tone(out, "sine", hz, hz * between(0.7, 1.25), t, last, 0.06, 0.012);
        t += last * between(0.8, 1.3);
      }
    } else {
      // A crow over the roofs.
      const n = 2 + Math.floor(random() * 2);
      for (let i = 0; i < n; i++) {
        this.puff(out, "bandpass", 1150, 3.5, i * 0.52, 0.24, 0.34, 0.03);
        this.tone(out, "sawtooth", 480, 390, i * 0.52, 0.26, 0.05, 0.03);
      }
    }
  }
}
