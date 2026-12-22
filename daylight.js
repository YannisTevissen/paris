import { cityProbe } from "./daylight-city.js";
import * as THREE from "./vendor/three.module.js";
import { SkyDome, skyRadiance, sunTransmittance } from "./sky.js";
import { haze, paintHaze, HAZE_BEARINGS } from "./haze.js";
import { layFog } from "./fogbank.js";
import { streetLights } from "./lighting.js";
import { pavement } from "./pavement.js";
import { LAMPS } from "./props.js";
import { TOWER, followDistance } from "./vista.js";
import { sunLevel } from "./materials.js";
// One sun lights everything. Its position comes from the clock in Paris, the
// colour of its light, the sky, the haze and the fill all come from the same
// scattering model, so they agree at any hour. -z faces the Eiffel Tower
// (bearing 133°). T steps the clock forward an hour; ?hour=21.5 pins the time.
const LAT = 48.8616,
  LON = 2.2893,
  RAD = Math.PI / 180,
  TOWER_BEARING = 133 * RAD;
export function sunPosition(date) {
  const d = date.getTime() / 86400000 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028 * d) * RAD,
    q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD,
    e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)),
    dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (((18.697374558 + 24.06570982441908 * d) % 24) + 24) % 24,
    ha = (gmst * 15 + LON) * RAD - ra,
    lat = LAT * RAD;
  const alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(ha));
  return { alt, az: (az + 2 * Math.PI) % (2 * Math.PI) };
}
export function sunVector(alt, az, out = new THREE.Vector3()) {
  const d = az - TOWER_BEARING,
    c = Math.cos(alt);
  return out.set(Math.sin(d) * c, Math.sin(alt), -Math.cos(d) * c);
}
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const average = (list) => [0, 1, 2].map((k) => list.reduce((s, c) => s + c[k], 0) / list.length);

export class Daylight {
  constructor({ scene, renderer, sun, hemi, visuals, fog }) {
    Object.assign(this, { scene, renderer, sun, hemi, visuals, fog });
    // A little bounce so full shadow keeps its texture. The sky map does the rest.
    this.bounce = new THREE.AmbientLight(0xffefd9);
    scene.add(this.bounce);
    const hour = new URLSearchParams(location.search).get("hour");
    this.pinned = hour !== null && Number.isFinite(+hour) ? +hour : null;
    this.offset = 0;
    this.formatter = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });
    this.sky = new SkyDome(renderer);
    scene.add(this.sky.mesh);
    scene.background = null;
    // Separate reflection scene for local image-based lighting.
    this.envScene = new THREE.Scene();
    this.envScene.add(this.sky.probe);
    // The dome fills every direction. Without this, a plain backdrop is painted behind it,
    // and its shader built again at every refresh.
    this.envScene.background = true;
    this.probe = cityProbe(this.envScene);
    this.viewPoint = this.probe.anchor.clone();
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.env = null;
    this.lastEnv = this.lastClouds = -1e9;
    this.lastAlt = 99;
    this.dir = new THREE.Vector3(0, 1, 0);
    this.lightDir = new THREE.Vector3(0, 1, 0);
    this.lightStreets = streetLights(scene, LAMPS);
    this.bulbs = new Set();
    this.lanterns = new Set();
    scene.traverse((o) => {
      const m = o.material;
      if (!m) return;
      if (/bulb/.test(m.name)) this.bulbs.add(m);
      if (/lamp_01_glass/.test(m.name)) {
        m.emissive.setHex(0xffb35d);
        this.lanterns.add(m);
      }
    });
    this.setMode(this.pinned === null ? "Golden hour" : "Custom");
    this.update(0, true);
  }
  date() {
    return new Date((this.fixed ?? Date.now()) + this.offset * 3600000);
  }
  time() {
    return this.formatter.format(this.date());
  }
  setMode(mode) {
    this.mode = mode;
    this.fixed = null;
    this.offset = 0;
    this.jump = true;
    if (mode === "Golden hour") {
      // On a winter morning the sun really does come up beside the tower.
      this.fixed = Date.UTC(2026, 11, 21, 9, 6);
      return;
    }
    const noon = new Date();
    noon.setUTCHours(12, 0, 0, 0);
    const localHour = parseInt(this.formatter.format(noon), 10);
    if (mode === "Live") return;
    const hour = mode === "Custom" ? this.pinned : mode === "Night" ? 22.5 : 12.5;
    this.fixed = +noon + (hour - localHour) * 3600000;
  }
  step(h = 1) {
    this.offset += h;
    this.mode = "Custom";
    this.jump = true;
    return this.time();
  }
  // Everything that follows from the sun's height and the state of the air.
  measure(alt, cloud) {
    const mie = 0.9 + cloud * 0.9,
      d = this.dir,
      side = Math.hypot(d.x, d.z) || 1;
    const look = (toward, up) => {
      const c = Math.sqrt(1 - up * up),
        a = Math.atan2(d.x, d.z) + toward;
      return skyRadiance(new THREE.Vector3(Math.sin(a) * c, up, Math.cos(a) * c), d, mie);
    };
    const high = average([look(0.9, 0.7), look(2.4, 0.7), look(-1.6, 0.6), look(3.1, 0.93)]);
    const rim = average([look(1.5, 0.05), look(-1.5, 0.05), look(2.6, 0.06), look(-2.6, 0.06)]);
    const horizon = HAZE_BEARINGS.map((a) => look(a, 0.03));
    this.light = { mie, high, rim, horizon, sun: sunTransmittance(d.y, mie), cloudSun: sunTransmittance(Math.max(d.y, -0.01), mie * 0.35, 1.8) };
    void side;
  }
  update(now, force = false) {
    const { cloud, fog: mist, rain, snow, wind } = this.weather || { cloud: 0.42, fog: 0, rain: 0, snow: 0, wind: 2 };
    const dt = Math.min(0.1, Math.max(0, now - (this.now ?? now)));
    this.now = now;
    force ||= this.jump;
    this.jump = false;
    const overcast = smooth(0.52, 1, cloud);
    // Real mist lies in a layer with open sky above it. What rain and snow bring fills all the air.
    const layer = smooth(0.4, 1, mist),
      loose = mist * (1 - layer);
    const visibility = (1 - mist * (0.97 - 0.55 * layer)) * (1 - 0.32 * rain - 0.42 * snow);
    const direct = (1 - 0.93 * overcast) * (1 - 0.75 * mist);
    const { alt, az } = sunPosition(this.date());
    sunVector(alt, az, this.dir);
    const deg = alt / RAD;
    const day = smooth(-5, 7, deg),
      low = 1 - smooth(6, 29, deg),
      night = 1 - smooth(-9, 0, deg);
    this.night = night;
    pavement.nightLight.value = night;
    pavement.waterClock.value = now;
    const { sky } = this,
      u = sky.uniforms;
    sky.sun.copy(this.dir);
    const moved = Math.abs(deg - this.lastAlt) > 0.35 || Math.abs(cloud - (this.lastCloud ?? 9)) > 0.05;
    if (force || (moved && !sky.busy)) {
      this.measure(alt, cloud);
      sky.bakeAir(this.light.mie);
      this.stale = true;
      this.lastAlt = deg;
      this.lastCloud = cloud;
    }
    const { high, rim, horizon, sun: through, cloudSun } = this.light;
    if (force || (!sky.busy && (this.stale || now - this.lastClouds > 45))) {
      this.stale = false;
      this.lastClouds = now;
      const strength = 21 * smooth(-3.5, 1.5, deg);
      sky.bakeClouds(
        {
          sunLight: cloudSun.map((c) => (c * strength) / 12),
          skyLight: high.map((c, k) => c * 2.1 + rim[k] * [0.34, 0.27, 0.36][k]),
          groundLight: rim.map((c, k) => c * [1, 0.84, 0.8][k]),
          cover: Math.min(1, cloud * 0.98 + loose * 0.3),
          rain: Math.max(rain, overcast * 0.35),
        },
        force
      );
      this.relight = true;
    }
    sky.update(dt, wind);
    // The eye adapts: keep mid grey steady from noon to blue hour.
    const bright = lum(rim) * 0.6 + lum(high) * 0.7 + 0.02;
    const gain = (this.gain = Math.min(3.4, 0.62 / Math.pow(bright, 0.72)));
    u.gain.value = gain;
    u.night.value = night;
    u.blush.value = low * day;
    u.sunDisk.value.fromArray(through).multiplyScalar(direct * 1.5);

    const peak = Math.max(...through, 1e-4);
    this.sun.color.setRGB(...through.map((c) => c / peak));
    this.sun.color.lerp(new THREE.Color(1, 0.86, 0.68), 0.16);
    this.sun.intensity = 7.6 * Math.pow(peak, 0.42) * smooth(-0.8, 5, deg) * direct * (1 - 0.45 * layer);
    // Moonlight takes over at night: cool, soft, from high in the south-east of the view.
    this.lightDir.copy(this.dir);
    if (night > 0.01) {
      this.sun.color.lerp(new THREE.Color(0.42, 0.58, 1), night);
      this.sun.intensity = Math.max(this.sun.intensity, 0.72 * night * (1 - 0.6 * overcast));
      this.lightDir.lerp(new THREE.Vector3(0.35, 0.85, -0.4).normalize(), night).normalize();
    }
    // The tower's golden floodlighting after dark, and its sparkle for five minutes on the hour.
    if (TOWER.sparkle) {
      TOWER.light(night, visibility);
      const m = this.date().getMinutes(),
        on = night > 0.5 && (m < 5 || TOWER.wink === true) && visibility > 0.55;
      TOWER.sparkle.visible = on;
    }
    const twilight = 1 - Math.max(day, night);
    // Shade is cool, not blue paint: much of the sky is haze, even on a clear day, and
    // all of it in cloud, mist or snow.
    const pale = 0.3 + 0.7 * Math.max(0.5 * overcast, 0.8 * mist, 0.7 * snow),
      dome = lum(high);
    this.bounce.color.setRGB(1, 0.9 - 0.08 * low, 0.8 - 0.16 * low).lerp(new THREE.Color(0.6, 0.72, 1), night);
    this.bounce.intensity = 0.13 + 0.03 * day + 0.3 * overcast * day + 0.16 * twilight + 0.1 * night;
    this.hemi.color.setRGB(...high.map((c, k) => Math.min(1.4, ((c * (1 - pale) + dome * pale) * 0.75 + rim[k] * 0.25) * gain + night * [0.1, 0.13, 0.24][k])));
    this.hemi.groundColor.setRGB(0.34, 0.29, 0.25).multiplyScalar(0.35 + 0.65 * day);
    this.hemi.intensity = 0.55 + 0.85 * overcast * day + 0.55 * night;
    this.scene.environmentIntensity = 0.5 + 0.42 * day + 0.25 * overcast * day;
    this.renderer.toneMappingExposure = 0.96 + 0.3 * night + 0.08 * overcast;

    // Haze is the sky just above the horizon, whichever way you look.
    const veil = Math.max(loose, 0.65 * rain, 0.8 * snow);
    paintHaze(this.fog.color, horizon, { gain, blush: low * day, overcast, direct, night, mist, falling: Math.max(rain, snow), layer });
    layFog(layer, now, night);
    this.fog.density = 0.00046 + 0.0003 * low + 0.0004 * night + 0.0009 * overcast + (0.021 * mist * mist + 0.0022 * mist) * (1 - layer) + 0.0016 * rain + 0.002 * snow;
    haze.shape[0] = 1 / (95 + 260 * loose + 160 * overcast);
    this.dir.toArray(haze.sun);
    u.veil.value = veil;
    u.dull.value = overcast;
    u.veilColor.value.copy(this.fog.color);
    this.visuals.bloom.strength = 0.2 + 0.12 * night + 0.05 * low * day;
    this.visuals.bloom.threshold = 1.3 - 0.48 * night;
    this.visuals.sunDirection.copy(this.dir);
    // Lit air: thickest in the low sun of morning, and in mist.
    this.visuals.shafts = (0.00018 + 0.0016 * mist) * direct * smooth(0, 4, deg) * (1 - 0.75 * smooth(14, 32, deg));
    this.visuals.eye.key = -1.6 - 1.6 * night;
    for (const m of this.bulbs) m.emissiveIntensity = 0.05 + 10 * night;
    for (const m of this.lanterns) m.emissiveIntensity = 1.7 * night;
    sunLevel.value = smooth(-2, 10, deg);
    // Refresh reflections when the light or our surroundings have changed.
    const away = this.viewPoint.distanceTo(this.probe.anchor) > 32 && now - this.lastEnv > 3;
    if (force || away || (this.relight && !sky.busy)) {
      this.relight = false;
      this.probe.set(this.viewPoint, day, night);
      this.lastEnv = now;
      this.env?.dispose();
      this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 1000);
      this.scene.environment = this.env.texture;
    }
    return night;
  }
  follow(camera, now) {
    this.viewPoint.copy(camera.position);
    this.sky.mesh.position.copy(camera.position);
    followDistance(camera, this);
    this.lightStreets(camera, now, this.night);
  }
}
