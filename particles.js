import * as THREE from "./vendor/three.module.js";
import { groundHeight, inPool } from "./terrain.js";
import { surfaceAt, wetness, pavement } from "./pavement.js";
import { WHEELS } from "./physics.js";
import { Puffs, level } from "./puffs.js";
import { Grains } from "./grains.js";
import { Splash } from "./splash.js";
import { Veil, plainSun } from "./veil.js";

// Everything the tyres throw up. The physics says how each tyre slides, how
// hard and over what; this file decides what that tears loose and which way it
// goes. puffs.js moves the fine part, grains.js the stones and the grass,
// splash.js the water; veil.js draws the air.
const { clamp } = THREE.MathUtils;
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const some = (a = 1) => (Math.random() - 0.5) * 2 * a;
const between = (a, b) => a + (b - a) * Math.random();
const mix = ([a, b], t) => a + (b - a) * t;
// Uneven but unhurried, 0 to 1.
const wave = (u) => 0.5 + 0.28 * Math.sin(u) + 0.22 * Math.sin(u * 2.33 + 1);
// Linear colours of the matter itself. Fine powder is paler than its ground.
const FINES = [0.72, 0.57, 0.44],
  SAND = [0.56, 0.45, 0.31],
  GRIT = [0.4, 0.33, 0.235],
  CITY = [0.64, 0.62, 0.58],
  RUBBER = [0.74, 0.8, 0.88],
  SPRAY = [0.9, 0.95, 1],
  TURF = [0.15, 0.21, 0.055],
  STRAW = [0.36, 0.31, 0.14],
  SOIL = [0.07, 0.047, 0.029],
  ROOT = [0.26, 0.23, 0.12],
  LEAF = [0.34, 0.16, 0.045],
  PETALS = [
    [0.5, 0.12, 0.27],
    [0.38, 0.2, 0.5],
    [0.72, 0.68, 0.6],
    [0.09, 0.15, 0.035],
  ];
const pick = (list) => list[(Math.random() * list.length) | 0];
const pool = (x, z) => (inPool(x, z) ? 1 : wetness(x, z));

export class Particles {
  // `view` holds the sun and the sky light. `view.shade` replaces the plain
  // shadow map where the renderer keeps its own; `view.coarse` is for phones.
  constructor(scene, sunDir, view) {
    this.sunColor = new THREE.Color(1, 0.8, 0.6);
    this.skyColor = new THREE.Color(0.5, 0.6, 0.8);
    this.air = new THREE.Color();
    this.shine = new THREE.Color();
    this.sunDir = sunDir;
    this.scene = scene;
    this.view = view;
    const shade = view.shade ?? plainSun(view.sun);
    this.puffs = new Puffs();
    this.grains = new Grains(scene);
    this.splash = new Splash(scene, shade, {
      toSun: { value: sunDir },
      sunColor: { value: this.sunColor },
      skyColor: { value: this.skyColor },
      toLight: { value: view.sun.shadow.matrix },
    });
    this.veil = new Veil(shade, view.coarse);
    // For each tyre where it stood, and what it still owes.
    this.tyres = WHEELS.map(() => ({ on: false, x: 0, y: 0, z: 0, fine: 0, haze: 0, sand: 0, stone: 0, clod: 0, drop: 0, sheet: 0, mist: 0, crumb: 0, ring: 0, froth: 0, bit: 0, wave: Math.random() * 99 }));
    this.scraped = 0;
    this.chair = null;
    this.ready = false;
    // What the red light at the back does to the dust behind it.
    this.tail = { isSpotLight: false, visible: true, intensity: 0, distance: 2.4, color: new THREE.Color(1, 0.1, 0.04), matrixWorld: new THREE.Matrix4() };
  }

  // One thing at a time, by hand.
  emit(kind, x, y, z, vx, vy, vz, scale = 1) {
    if (kind === "drop") this.splash.drop(x, y, z, vx, vy, vz, 0.003 * scale);
    else if (kind === "spark") this.splash.spark(x, y, z, vx, vy, vz);
    else if (kind === "grit") this.stone(x, y, z, vx, vy, vz, 0.007 * scale);
    else {
      const color = kind === "smoke" ? RUBBER : kind === "mist" ? SPRAY : this.powder(x, y, z);
      this.puffs.add(kind, x, y, z, vx, vy, vz, 0.08 * scale, 0.018 * scale, color);
    }
  }
  powder(x, y, z) {
    const { kind, loose, bed } = surfaceAt(x, z, false, y, y);
    return bed ? SOIL : loose > 0.3 || kind === "gravel" ? FINES : CITY;
  }
  stone(x, y, z, vx, vy, vz, size, color = GRIT, kind = "stone") {
    const tone = between(0.65, 1.35),
      warm = some(0.06);
    this.grains.add(kind, x, y, z, vx, vy, vz, size, color[0] * tone * (1 + warm), color[1] * tone, color[2] * tone * (1 - warm));
  }

  // Throw from each loaded tyre according to how it moves over what.
  ride(s, surface, dt) {
    const speed = Math.hypot(s.vx, s.vz);
    this.chair = s;
    for (let i = 0; i < WHEELS.length; i++) {
      const w = s.wheels[i],
        t = this.tyres[i];
      if (!w.load) {
        t.on = false;
        continue;
      }
      if (!t.on || Math.hypot(w.px - t.x, w.pz - t.z) > 2.5) [t.x, t.y, t.z] = [w.px, w.py, w.pz];
      this.tyre(s, i, w, t, surface, speed, dt);
      [t.x, t.y, t.z, t.on] = [w.px, w.py, w.pz, true];
    }
    if (s.scrape > 0.5 && speed > 3) this.scrape(s, surface, speed, dt);
  }
  // Metal drags along something. Only stone is hard enough to strike sparks from
  // it, and only at speed. In a garden it tears off leaves and petals.
  scrape(s, { kind }, speed, dt) {
    const hard = kind !== "grass" && kind !== "gravel" && kind !== "water";
    if (kind === "water" || (hard && (speed < 5 || s.scrape < 0.62))) return;
    for (this.scraped += dt * (hard ? 180 : 34); this.scraped > 1; this.scraped--) {
      const x = s.x + some(0.24),
        z = s.z + some(0.24);
      if (hard) this.splash.spark(x, s.y + 0.09, z, s.vx * 0.55 + some(1.2), between(0.6, 2.4), s.vz * 0.55 + some(1.2));
      else if (Math.random() < 0.4) this.stone(x, s.y + 0.06, z, s.vx * 0.3 + some(0.8), between(0.4, 1.4), s.vz * 0.3 + some(0.8), between(0.004, 0.012), kind === "gravel" ? GRIT : SOIL, kind === "gravel" ? "stone" : "clod");
      else this.stone(x, s.y + between(0.1, 0.3), z, s.vx * 0.35 + some(1), between(0.6, 2), s.vz * 0.35 + some(1), between(0.008, 0.017), pick([LEAF, TURF, ...PETALS]), "scrap");
    }
  }
  // So many a second, spaced evenly in time and so along the path, whatever the
  // frame rate. `give` gets the moment inside this frame, 0 to 1.
  every(t, what, rate, dt, give) {
    const due = rate * dt,
      had = t[what],
      n = Math.floor(had + due);
    for (let k = 1; k <= n; k++) give((k - had) / due);
    t[what] = had + due - n;
  }
  tyre(s, i, w, t, surface, speed, dt) {
    const m = s.ax,
      // The rubber drags what it touches along with it.
      rx = m[0] * w.slipLat - m[6] * w.slipLong,
      rz = m[2] * w.slipLat - m[8] * w.slipLong;
    const tyre = { s, i, w, t, speed, dt, rx, rz, slip: Math.hypot(rx, rz), side: Math.sign(WHEELS[i].x), drive: i < 2 };
    // One wheel may be on the lawn and the other on the path. The map knows
    // nothing of floors under a roof: those are stone that is not `open`.
    const roofed = surface.kind === "stone" && !surface.open;
    const { kind, wet, bed } = roofed ? surface : surfaceAt(w.px, w.pz, inPool(w.px, w.pz), groundHeight(w.px, w.pz), w.py - 0.03);
    if (kind === "gravel") this.gravel(tyre, wet);
    else if (kind === "grass") this.grass(tyre, wet, bed);
    else if (kind === "water") this.water(tyre, 1, 2.2);
    else {
      if (wet < 0.3) this.paving(tyre, 1 - wet / 0.3, kind);
      if (wet > 0.12) this.water(tyre, wet, 1);
    }
  }
  // A length of trail: matter left along the path the tyre took this frame.
  // It comes in billows about as long as a stride, not in puffs that differ.
  trail(tyre, what, kind, rate, amount, color, o) {
    const { w, t, dt, speed, rx, rz, s, side } = tyre,
      m = s.ax,
      long = speed > 0.1 ? 0.6 / rate : 0;
    this.every(t, what, rate, dt, (f) => {
      t.wave += 0.6 + (1.4 * speed) / rate;
      const a = wave(t.wave),
        b = wave(t.wave * 0.77 + 40),
        drag = mix(o.drag, a),
        out = o.out ? side * mix(o.out, b) : 0;
      this.puffs.add(
        kind,
        t.x + (w.px - t.x) * f + some(0.02),
        (o.top ?? t.y + (w.py - t.y) * f) + (o.high ?? 0.035),
        t.z + (w.pz - t.z) * f + some(0.02),
        rx * drag + s.vx * o.along + m[0] * out + some(o.loose),
        mix(o.up, b),
        rz * drag + s.vz * o.along + m[2] * out + some(o.loose),
        o.r * between(0.85, 1.2),
        amount * (0.5 + a),
        color,
        { ex: s.vx * long, ez: s.vz * long, heat: o.heat, early: (1 - f) * dt }
      );
    });
  }

  gravel(tyre, wet) {
    const { w, t, dt, slip, speed, rx, rz, drive } = tyre,
      dry = clamp(1 - wet * 1.5, 0, 1),
      // Loose ground gives way at once, and then there is only so much of it.
      dig = drive ? 1 - Math.exp(-w.work / 34) : 0,
      faint = drive ? 0.038 * smooth(4, 11, speed) : 0;
    const rate = clamp(speed / 0.2, 14, 60);
    const fine = dry * (3 * dig * (0.4 + 0.6 * smooth(0, 9, speed)) + faint);
    if (dig > 0.03)
      this.trail(tyre, "fine", "dust", rate, fine / rate, FINES, { drag: [0.1, 0.34], along: 0.1, up: [0.15, 0.4 + 0.07 * slip], loose: 0.25 + 0.04 * slip, r: 0.075, heat: 0.35 + 0.045 * slip });
    else if (faint > 0.002)
      this.trail(tyre, "fine", "dust", speed / 0.45, fine / (speed / 0.45), FINES, { drag: [0, 0], along: 0.16, up: [0.05, 0.3], loose: 0.15, r: 0.07, heat: 0.3 });
    // The finest of it stays in the air for seconds, low and wide.
    const linger = dry * dig * smooth(4, 26, w.work);
    if (linger > 0.03)
      this.trail(tyre, "haze", "haze", 11, (2.3 * linger) / 11, FINES, { drag: [0.05, 0.24], along: 0.06, up: [0.1, 0.45], loose: 0.35, r: 0.11, heat: 0.7 });
    if (dig > 0.03)
      this.trail(tyre, "sand", "sand", 46, (1.5 * dig) / 46, SAND, { drag: [0.12, 0.46], along: 0.04, up: [0.02 * slip, 0.06 + 0.17 * slip], loose: 0.03 * slip, r: 0.036, heat: 0.3 });
    this.every(t, "drop", 900 * dig * dry, dt, (f) => this.sand(tyre, f));
    this.every(t, "stone", 34 * dig + (drive ? 0.05 : 0.02) * speed, dt, (f) => {
      const big = Math.random() ** 5,
        k = between(0.15, 0.6) * (1 - 0.5 * big),
        turn = some(0.45),
        c = Math.cos(turn) * k,
        q = Math.sin(turn) * k;
      this.stone(
        t.x + (w.px - t.x) * f + some(0.03),
        w.py + 0.015,
        t.z + (w.pz - t.z) * f + some(0.03),
        rx * c - rz * q + tyre.s.vx * 0.06 + some(0.4),
        Math.min(3.4, between(0.35, 0.8) + slip * between(0.04, 0.22)),
        rx * q + rz * c + tyre.s.vz * 0.06 + some(0.4),
        0.0042 + 0.004 * Math.random() + 0.009 * big
      );
    });
  }

  // The coarse part of the sand, grain by grain, in the same fan as the rest.
  sand({ s, w, t, slip, rx, rz }, f, soil = false) {
    const k = between(0.08, 0.55),
      fan = 0.05 * slip + 0.15;
    this.splash.grain(
      t.x + (w.px - t.x) * f + some(0.03),
      w.py + 0.015,
      t.z + (w.pz - t.z) * f + some(0.03),
      rx * k + s.vx * 0.05 + some(fan),
      0.25 + slip * between(0.03, 0.26),
      rz * k + s.vz * 0.05 + some(fan),
      0.0009 + 0.0024 * Math.random() ** 4,
      soil
    );
  }

  // Slabs and streets hold nothing to raise. A hard slide burns a little rubber.
  paving(tyre, dry, kind) {
    const { w, t, dt, slip, speed, rx, rz, drive } = tyre;
    if (!drive) return;
    const burn = dry * smooth(2.2, 8, slip) * smooth(6, 40, w.work);
    if (burn > 0.02) {
      const rate = clamp(speed / 0.25, 12, 44);
      this.trail(tyre, "fine", "smoke", rate, (0.95 * burn) / rate, RUBBER, { drag: [0.03, 0.2], along: 0.1, up: [0.08, 0.4], loose: 0.22, r: 0.07, heat: 0.55, high: 0.02 });
    }
    // The odd bit of sand and litter that lies on every pavement.
    const loose = Math.min(1, w.work / 50);
    this.every(t, "bit", (kind === "road" ? 9 : 6) * loose + 0.012 * speed, dt, (f) => {
      const leaf = Math.random() < 0.12,
        k = between(0.1, 0.45);
      this.stone(
        t.x + (w.px - t.x) * f + some(0.03),
        w.py + 0.012,
        t.z + (w.pz - t.z) * f + some(0.03),
        rx * k + some(0.4),
        between(0.2, 0.7) + slip * between(0, 0.09),
        rz * k + some(0.4),
        leaf ? between(0.008, 0.018) : between(0.0018, 0.0036),
        leaf ? LEAF : GRIT,
        leaf ? "scrap" : "stone"
      );
    });
  }

  // Turf tears: sods with their roots, blades, wet crumbs, dew. Never dust.
  // `bed`: dug earth with flowers in it, which gives way at once.
  grass(tyre, wet, bed) {
    const { s, w, t, dt, slip, speed, rx, rz, drive } = tyre,
      dig = drive ? 1 - Math.exp(-w.work / (bed ? 12 : 30)) : 0,
      from = (f) => [t.x + (w.px - t.x) * f + some(0.04), t.z + (w.pz - t.z) * f + some(0.04)];
    const fling = (f, k, up, high, size, color, kind) => {
      const [x, z] = from(f);
      this.stone(x, w.py + high, z, rx * k + s.vx * 0.1 + some(0.5 + 0.06 * slip), up, rz * k + s.vz * 0.1 + some(0.5 + 0.06 * slip), size, color, kind);
    };
    // Few and heavy, thrown well up behind the wheel that digs.
    this.every(t, "clod", (bed ? 44 : 30) * dig + (bed && drive ? 1.2 * speed : 0), dt, (f) => {
      const k = between(0.16, 0.5),
        up = Math.min(4.6, 0.8 + slip * between(0.1, 0.36)),
        big = between(0.013, 0.03) + 0.022 * Math.random() ** 3;
      fling(f, k, up, 0.03, big, SOIL, "clod");
      // The turf that held it comes along.
      if (!bed) for (let n = 0; n < 2; n++) fling(f, k * between(0.9, 1.1), up * between(0.9, 1.1), 0.04, between(0.014, 0.026), n ? TURF : ROOT, "blade");
    });
    this.every(t, "stone", (bed ? 60 : 150) * dig + (drive ? 0.35 : 0.04) * speed, dt, (f) => {
      const k = between(0.12, 0.65),
        up = Math.min(3.8, between(0.3, 0.9) + slip * between(0.03, 0.28));
      if (bed && Math.random() < 0.6) fling(f, k, up, 0.1, between(0.007, 0.015), pick(PETALS), "scrap");
      else fling(f, k, up, 0.03, between(0.014, 0.03), Math.random() < 0.3 ? STRAW : TURF, "blade");
    });
    this.every(t, "crumb", (bed ? 520 : 320) * dig, dt, (f) => this.sand(tyre, f, true));
    if (dig < 0.05) return;
    this.trail(tyre, "sand", "sand", 30, ((bed ? 1.6 : 0.6) * dig) / 30, SOIL, { drag: [0.08, 0.36], along: 0.05, up: [0.03 * slip, 0.18 * slip], loose: 0.03 * slip, r: 0.03, heat: 0.2 });
    if (bed) return;
    // Dew comes off as spray, a shimmer against the sun.
    const dew = 0.45 + 0.55 * Math.min(1, wet * 3);
    this.every(t, "drop", 520 * dew * dig, dt, (f) => {
      const [x, z] = from(f);
      this.splash.drop(x, w.py + 0.04, z, rx * between(0.05, 0.5) + some(0.8), 0.5 + slip * between(0.03, 0.3), rz * between(0.05, 0.5) + some(0.8), between(0.0007, 0.0017));
    });
    this.trail(tyre, "mist", "mist", 26, (0.55 * dew * dig) / 26, SPRAY, { drag: [0.05, 0.3], along: 0.1, up: [0.3, 0.4 + 0.14 * slip], loose: 0.35, r: 0.07, heat: 0.5 });
  }

  // Water leaves a tyre two ways: squeezed out flat to the sides, and carried
  // up by the tread, which lets go of it in a fan behind the wheel.
  water(tyre, wet, size) {
    const { s, w, t, dt, speed, slip, rx, rz, side, drive } = tyre,
      m = s.ax,
      wide = drive ? 1 : 0.42,
      full = smooth(0.12, 0.85, wet) * wide * size,
      v = Math.min(speed, 14);
    if (v + slip < 1) return;
    const going = speed > 0.3 ? 1 / speed : 0,
      gx = s.vx * going,
      gz = s.vz * going,
      top = level(w.px, w.pz);
    this.every(t, "drop", full * (size > 1 ? 1 : 1.7) * (8 + 14 * v + 4 * slip), dt, (f) => {
      const x = t.x + (w.px - t.x) * f + some(0.025),
        y = top + 0.02,
        z = t.z + (w.pz - t.z) * f + some(0.025),
        drop = 0.0007 + 0.001 * Math.random() + 0.0026 * Math.random() ** 7;
      if (Math.random() < 0.55) {
        // Off the tread: a point on a rolling tyre, some way round from the ground.
        const a = 0.14 + 0.85 * Math.random() ** 1.7,
          fwd = v * (1 - Math.cos(a)) * 0.9,
          out = some(0.05 * v + 0.12);
        this.splash.drop(x, y + 0.17 * (1 - Math.cos(a)), z, gx * fwd + m[0] * out, Math.min(4.2, v * Math.sin(a) * between(0.55, 0.95)), gz * fwd + m[2] * out, drop);
      } else {
        const out = side * v * between(0.06, 0.42) + some(0.3),
          fwd = v * between(0.1, 0.5);
        this.splash.drop(x, y, z, gx * fwd + m[0] * out + rx * 0.15, between(0.2, 0.5) + v * between(0.02, 0.2), gz * fwd + m[2] * out + rz * 0.15, drop);
      }
    });
    const deep = smooth(0.5, 0.95, wet) * wide * size;
    if (deep > 0.05 && v > 1.5) {
      const rate = clamp(v / 0.2, 10, 50) * (drive ? 1 : 0.6);
      this.trail(tyre, "sheet", "sheet", rate, (deep * (size > 1 ? 0.11 : 0.32) * v) / 7 / rate, SPRAY, { drag: [0.05, 0.2], along: 0.3, up: [0.1 + 0.05 * v, 0.25 + 0.2 * v], out: [0.08 * v, 0.34 * v], loose: 0.15, r: 0.026, heat: 0.4, high: 0.02, top });
    }
    // The finest of it hangs for a moment, and only behind the big wheels.
    const fog = drive ? full * smooth(5, 12, speed + 0.4 * slip) : 0;
    if (fog > 0.03)
      this.trail(tyre, "mist", "mist", speed / 0.6 + 5, (0.2 * fog) / (speed / 0.6 + 5), SPRAY, { drag: [0, 0.12], along: 0.24, up: [0.25, 0.5 + 0.1 * v], loose: 0.3, r: 0.08, heat: 0.55, top });
    if (wet < 0.6) return;
    this.every(t, "ring", 3 + 1.2 * v, dt, () => this.splash.ring(w.px + some(0.28), top + 0.004, w.pz + some(0.28), between(0.05, 0.13)));
    // Air beaten into the water marks where it went.
    if (drive) this.every(t, "froth", (3 * v + 0.8 * slip) * smooth(1, 4, v + slip), dt, (f) => this.splash.froth(t.x + (w.px - t.x) * f + some(0.05), top + 0.003, t.z + (w.pz - t.z) * f + some(0.05), gx, gz, between(0.07, 0.15)));
  }

  // A landing pushes out what lies under the chair, flat and all round.
  land(s, surface, impact) {
    const { kind, wet, bed } = surface,
      hard = Math.min(1, impact / 8);
    if (kind === "gravel") {
      this.crown("dust", s, 0.5 * hard, FINES, impact * 0.5, 0.1);
      this.crown("haze", s, 0.4 * hard, FINES, impact * 0.55, 0.1, 0.42, 9);
      this.crown("sand", s, 0.35 * hard, SAND, impact * 0.32, 0.14 * impact);
    } else if (kind === "water" || wet > 0.4) {
      const size = kind === "water" ? 2 : wet;
      this.crown("sheet", s, 0.1 * hard * size, SPRAY, impact * 0.42, 0.2 * impact);
      this.crown("mist", s, 0.07 * hard * size, SPRAY, impact * 0.4, 0.1 * impact, 0.42, 9);
    } else if (bed) this.crown("sand", s, 0.4 * hard, SOIL, impact * 0.3, 0.16 * impact);
    else if (kind !== "grass") this.crown("dust", s, 0.085 * hard * (1 - wet), CITY, impact * 0.5, 0.05);
    for (let i = 0; i < WHEELS.length; i++) {
      const w = s.wheels[i],
        base = kind === "water" ? level(w.px, w.pz) : w.py,
        n = Math.round(impact * (i < 2 ? 1.3 : 0.7) * (bed ? 1.6 : 1));
      for (let k = 0; k < n; k++) {
        const a = Math.random() * 6.283,
          out = impact * between(0.08, 0.36),
          x = w.px + Math.cos(a) * 0.05,
          z = w.pz + Math.sin(a) * 0.05,
          vx = s.vx * 0.2 + Math.cos(a) * out,
          vz = s.vz * 0.2 + Math.sin(a) * out,
          up = 0.3 + impact * between(0.03, 0.2);
        if (kind === "gravel") this.stone(x, base + 0.015, z, vx, up, vz, between(0.004, 0.011));
        else if (bed && k % 3) this.stone(x, base + 0.02, z, vx, up * 1.4, vz, between(0.006, 0.026), SOIL, "clod");
        else if (bed) this.stone(x, base + 0.1, z, vx, up * 1.6, vz, between(0.008, 0.016), pick(PETALS), "scrap");
        else if (kind === "grass") this.stone(x, base + 0.02, z, vx, up, vz, k % 3 ? between(0.012, 0.03) : between(0.004, 0.012), k % 3 ? TURF : SOIL, k % 3 ? "blade" : "clod");
        else if (wet > 0.25) {
          this.splash.drop(x, base + 0.02, z, vx * 1.5, up * 1.3, vz * 1.5, between(0.0014, 0.004));
          if (wet > 0.6 && !k) this.splash.ring(w.px, base + 0.004, w.pz, between(0.16, 0.3));
        } else if (k % 5 === 0) this.stone(x, base + 0.012, z, vx, up, vz, between(0.0018, 0.0034));
      }
    }
  }
  // A ring of matter that opens as it runs out: no gaps, but no two sides alike.
  crown(kind, s, amount, color, out, up, radius = 0.42, n = 18) {
    const turn = Math.random();
    for (let k = 0; k < n; k++) {
      const a = ((k + turn) / n) * 6.283,
        c = Math.cos(a),
        q = Math.sin(a),
        thick = wave(a * 3 + turn * 40),
        v = out * (0.5 + 0.7 * wave(a * 2 + turn * 90)) * between(0.85, 1.15),
        wide = (3.1416 * radius) / n,
        x = s.x + c * radius,
        z = s.z + q * radius;
      this.puffs.add(kind, x, level(x, z) + 0.04, z, s.vx * 0.25 + c * v, up * between(0.5, 1.2), s.vz * 0.25 + q * v, between(0.05, 0.08), (amount / n) * (0.25 + 1.3 * thick), color, { ex: -q * wide, ez: c * wide, heat: 0.4 + out * 0.15, fan: radius });
    }
  }
  // Something else hit the ground.
  burst(kind, x, y, z, n, power) {
    if (kind === "drop") {
      for (let k = 0, a; k < n; k++) {
        a = Math.random() * 6.283;
        this.splash.drop(x, y + 0.03, z, Math.cos(a) * power * Math.random(), between(0.4, 1) * power, Math.sin(a) * power * Math.random(), between(0.0014, 0.0034));
      }
      return;
    }
    const color = kind === "mist" ? SPRAY : kind === "smoke" ? RUBBER : this.powder(x, y, z);
    this.crown(kind === "mist" ? "mist" : "dust", { x, z, vx: 0, vz: 0 }, 0.012 * n * (color === FINES ? 2 : 1), color, power * 0.7, 0.15, 0.14, 9);
  }

  update(dt, weather) {
    if (weather) {
      // Near the ground, with gusts.
      const gust = 0.3 + 0.12 * Math.sin(weather.clock * 0.9) + 0.08 * Math.sin(weather.clock * 2.3 + 1),
        v = weather.wind * gust;
      this.puffs.wind.x = -Math.sin(weather.angle) * v;
      this.puffs.wind.z = Math.cos(weather.angle) * v;
    }
    if (this.puffs.count) this.puffs.update(dt, this.chair);
    this.grains.update(dt, this.puffs.wind);
    this.splash.update(dt, level, pool);
  }

  // Called by the renderer between the lit scene and the rest of its work.
  draw(renderer, camera, target, depth) {
    this.grains.lens.setFromMatrixPosition(camera.matrixWorld);
    if (!this.ready) this.rehearse(camera);
    if (!this.puffs.count) return;
    // What a white thing gets here in the shade: the open sky and the ground.
    const { hemi, sun } = this.view,
      env = this.scene.environmentIntensity,
      open = hemi.intensity / Math.PI + 0.8 * env;
    for (const k of ["r", "g", "b"]) this.air[k] = hemi.color[k] * open + hemi.groundColor[k] * 0.12 * env;
    // The moon stands high and the eye sees little colour by it: the ground and
    // the dust over it look much the same.
    const { shine, sunColor } = this,
      night = Math.min(1, pavement.nightLight.value),
      grey = 0.3 * sunColor.r + 0.6 * sunColor.g + 0.1 * sunColor.b;
    for (const k of ["r", "g", "b"]) shine[k] = (sunColor[k] + (grey - sunColor[k]) * 0.4 * night) * (1 - 0.5 * night);
    this.veil.draw(renderer, camera, target, depth, this.puffs, {
      sun: this.sunDir,
      sunColor: shine,
      skyColor: this.air,
      matrix: sun.shadow.matrix,
      lights: this.lights(),
    });
  }
  // The first picture is drawn behind the loading screen. A puff too thin to see
  // makes the graphics card build all it needs then, not in the first slide.
  rehearse(camera) {
    this.ready = true;
    const { x, y, z } = new THREE.Vector3(0, 0, -4).applyMatrix4(camera.matrixWorld);
    this.puffs.add("dust", x, y, z, 0, 0, 0, 0.3, 1e-4, FINES);
  }
  lights() {
    if (pavement.nightLight.value < 0.02) return [];
    if (!this.lamps) {
      this.lamps = [];
      this.scene.traverse((o) => (o.isPointLight || o.isSpotLight) && this.lamps.push(o));
      this.lamps.unshift(this.tail);
    }
    if (this.chair) {
      const { x, y, z, yaw } = this.chair;
      this.tail.matrixWorld.setPosition(x - Math.sin(yaw) * 0.68, y + 0.27, z - Math.cos(yaw) * 0.68);
      this.tail.intensity = this.chair.braking ? 0.28 : 0.1;
    }
    return this.lamps;
  }
}

export { fallenLeaves } from "./litter.js";
