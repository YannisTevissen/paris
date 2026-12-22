// Small soft tyres on the fine sandy gravel of the gardens. Not a loop: each
// little crunch is laid down where a wheel has rolled far enough to make it, so
// speed changes how many there are and never how high they sound.
const { ceil, cos, exp, floor, log, min, max, hypot, random, sin, sqrt, PI } = Math;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v)),
  between = (a, b) => a + (b - a) * random();

// Crunches for each metre rolled, and for each metre the rubber slides, under a wheel
// that carries an even share of the chair.
const ROLLED = 1.9, SLID = 1.5;
// Crunches are written on pages of sound, one for every thirtieth of a second. A
// page is long enough for the stones that fly up to come down again.
const EVERY = 0.03, PAGE = 0.42, PAGES = 14;

// One grain giving way: a breath of noise round one pitch, dry, with no note in it.
function grain(rate, hz, last) {
  const d = new Float32Array(ceil(last * 6 * rate)), f = 2 * sin((PI * hz) / rate), dull = 1 - exp((-2 * PI * hz * 2) / rate);
  let low = 0, band = 0, soft = 0, power = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / rate, push = (random() * 2 - 1) * min(1, t / 0.0006) * exp(-t / last);
    low += f * band;
    band += f * (push - low - 1.1 * band);
    soft += (band - soft) * dull;
    d[i] = soft * min(1, (8 * (d.length - i)) / d.length);
    power += d[i] ** 2;
  }
  // All equally strong, as if each filled a hundredth of a second.
  const level = sqrt((0.01 * rate) / power);
  return d.map((v) => v * level);
}
// The path is trodden hard here and loose there, half a metre to two metres apart.
const loose = (x, z) => 0.5 + 0.5 * sin(x * 2.9 + 1.3 * sin(z * 1.7)) * sin(z * 3.1 + x * 0.8);

export class Gravel {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    const { sampleRate: rate } = ctx;
    // From the deep ones to the small bright ones, then the ticks of stone on stone.
    this.grains = Array.from({ length: 48 }, (_, i) => grain(rate, 340 * 5.2 ** (i / 47), between(0.0035, 0.008) * (1 - i / 110)));
    this.ticks = Array.from({ length: 12 }, () => grain(rate, between(2300, 3900), between(0.0009, 0.002)));
    this.pages = Array.from({ length: PAGES }, () => ctx.createBuffer(2, ceil(PAGE * rate), rate));
    this.wheels = Array.from({ length: 6 }, () => ({ due: random(), owed: 0 }));
    this.since = this.turn = 0;
  }
  // Every frame: how far each wheel got on gravel. `heard` sinks when nothing changes.
  roll(dt, { wheels, x, z }, ears, v, heard) {
    let load = 0, any = false;
    for (const w of wheels) load += w.contact ? w.load : 0;
    this.since += dt;
    wheels.forEach((w, i) => {
      const mine = this.wheels[i];
      if (!w.contact || !load || w.ground?.kind !== "gravel") return;
      const share = sqrt((6 * w.load) / load), slip = hypot(w.slipLong, w.slipLat), px = w.px ?? x, pz = w.pz ?? z, patch = loose(px, pz);
      mine.owed += dt * share * (0.45 + 1.1 * patch) * (ROLLED * v + (v || slip > 0.5 ? SLID * slip : 0));
      // At a crawl the stones settle more than they break; at speed the tyre skims them.
      mine.power = 0.0272 * share * (0.75 + 0.5 * patch) * min(1, sqrt(v / 3) + 0.2 * slip) * (9 / max(9, v)) ** 0.25 * (heard + (1 - heard) * clamp(slip / 4)) * (1 + 0.06 * min(slip, 5));
      mine.side = clamp(((px - x) * ears.rx + (pz - z) * ears.rz) * 1.5, -0.6, 0.6);
      mine.slip = slip;
    });
    if (this.since < EVERY) return;
    const page = this.pages[this.turn], ear = [page.getChannelData(0), page.getChannelData(1)], time = min(this.since, 0.09);
    for (const w of this.wheels) {
      if (!w.owed) continue;
      for (w.due -= w.owed; w.due < 0; w.due -= log(1 - random())) {
        if (!any) for (const d of ear) d.fill(0);
        any = true;
        this.crunch(ear, time * clamp(1 + w.due / w.owed), w);
      }
      w.owed = 0;
    }
    this.since = 0;
    if (!any) return;
    this.turn = (this.turn + 1) % PAGES;
    const s = this.ctx.createBufferSource();
    s.buffer = page;
    s.connect(this.out);
    s.start(this.ctx.currentTime + 0.012);
  }
  // One stone gives and its neighbours shuffle after it. Most are small; the few big ones are deep.
  crunch(ear, at, { power, side, slip }) {
    const big = random() ** 3, n = 1 + floor(random() * 2 + 4 * big);
    for (let k = 0, t = at; k < n; k++, t -= log(1 - random()) * 0.007) {
      const which = this.grains[floor(random() ** (0.8 + big) * this.grains.length)];
      this.lay(ear, which, t, power * (0.4 + 0.75 * big) * between(0.5, 1) * 0.86 ** k, side + between(-0.15, 0.15));
    }
    if (random() < 0.09) this.lay(ear, this.ticks[floor(random() * 12)], at, power * between(0.12, 0.35), side);
    // A tyre that slides or spins flicks stones up, and they patter down beside it.
    if (random() < 0.45 * clamp((slip - 0.8) / 4)) this.lay(ear, this.ticks[floor(random() * 12)], at + between(0.06, 0.28), power * between(0.15, 0.65), side * 1.4 + between(-0.4, 0.4));
  }
  lay(ear, d, at, level, side) {
    const turn = ((clamp(side, -0.9, 0.9) + 1) * PI) / 4, left = level * cos(turn), right = level * sin(turn), [L, R] = ear,
      from = floor(at * this.ctx.sampleRate), n = min(d.length, L.length - from);
    for (let i = 0; i < n; i++) {
      L[from + i] += d[i] * left;
      R[from + i] += d[i] * right;
    }
  }
}
