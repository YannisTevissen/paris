import {groundHeight} from "./terrain.js";
import * as THREE from "./vendor/three.module.js";
import { pavement } from "./pavement.js";

// Fixed coordinates. No device position or game state is sent to the weather service.
export const endpoint =
  "https://api.open-meteo.com/v1/forecast?latitude=48.8616&longitude=2.2893&current=temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m,wind_direction_10m&timezone=Europe%2FParis";
const cacheKey = "paris-weather-1";
const interval = 900000;
const clamp = THREE.MathUtils.clamp;
const options = {
  after: "After the rain",
  live: "Live from Paris",
  dynamic: "Changing",
  clear: "Clear",
  clouds: "Overcast",
  rain: "Rain",
  fog: "Mist",
  snow: "Snow",
};
const presets = {
  // The shower has just passed: broken cumulus, low sun, puddles.
  after: { cloud: 0.42, fog: 0, rain: 0, snow: 0, wind: 3, angle: 0.4, wet: 0.36 },
  clear: { cloud: 0.16, fog: 0, rain: 0, snow: 0, wind: 2, angle: 0 },
  clouds: { cloud: 0.92, fog: 0.04, rain: 0, snow: 0, wind: 4, angle: 0.8 },
  rain: { cloud: 1, fog: 0.14, rain: 0.88, snow: 0, wind: 5, angle: 1 },
  fog: { cloud: 0.46, fog: 1, rain: 0, snow: 0, wind: 0.7, angle: 0 },
  snow: { cloud: 0.94, fog: 0.32, rain: 0, snow: 0.88, wind: 2, angle: -0.6 },
};
export function parisConditions(data) {
  const {
    weather_code: code,
    temperature_2m: temp,
    wind_speed_10m: kmh,
    wind_direction_10m: degrees,
    precipitation: mm,
    cloud_cover: cover,
  } = data.current;
  if (![code, temp, kmh, degrees, mm, cover].every(Number.isFinite) || code < 0 || code > 99)
    throw Error("Incomplete weather report");
  const snow = (code >= 71 && code <= 77) || code === 85 || code === 86;
  const kind = snow ? "snow" : code >= 51 || mm > 0 ? "rain" : code >= 45 ? "fog" : cover > 55 ? "clouds" : "clear";
  const intensity = clamp(0.24 + Math.sqrt(Math.max(0, mm)) * 0.6 + (code >= 95 ? 0.37 : 0), 0.24, 1);
  return {
    ...presets[kind],
    kind,
    temp: Math.round(temp),
    cloud: clamp(cover / 100, code >= 45 ? 0.72 : 0, 1),
    wind: clamp(kmh / 3.6, 0, 18),
    angle: ((degrees - 133) * Math.PI) / 180,
    rain: kind === "rain" ? intensity : 0,
    snow: snow ? intensity : 0,
  };
}

// Each field recycles in world space, so turning the camera never rotates the rain.
function particles(scene, snow) {
  const n = snow ? 1700 : 2700,
    stride = snow ? 3 : 6,
    buffer = new Float32Array(n * stride);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(buffer, 3).setUsage(THREE.DynamicDrawUsage));
  const common = { transparent: true, depthWrite: false, color: snow ? 0xf3f8ff : 0xb9d2eb };
  const field = snow
    ? new THREE.Points(geo, new THREE.PointsMaterial({ ...common, size: 0.043 }))
    : new THREE.LineSegments(geo, new THREE.LineBasicMaterial(common));
  // Flakes are round and soft, not the squares that points come as.
  if (snow)
    field.material.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace("#include <map_particle_fragment>", "diffuseColor.a *= 1. - smoothstep(.12, .5, length(gl_PointCoord - .5));");
    };
  field.frustumCulled = false;
  field.visible = false;
  field.renderOrder = 5;
  scene.add(field);
  for (let i = 0; i < buffer.length; i += stride) {
    buffer[i] = Math.random() * 32;
    buffer[i + 1] = Math.random() * 15;
    buffer[i + 2] = Math.random() * 32;
  }
  const wrap = (v, base, span) => v - span * Math.floor((v - base) / span);
  return (dt, now, cam, w, shelter) => {
    const density = snow ? w.snow : w.rain;
    field.visible = density > 0.015;
    if (!field.visible) return;
    field.material.opacity = (snow ? 0.69 : 0.18) * Math.min(1, density * 4);
    const count = Math.ceil(n * density);
    geo.setDrawRange(0, (count * stride) / 3);
    const wind = w.wind * (snow ? 0.36 : 0.67);
    const vx = -Math.sin(w.angle) * wind,
      vz = Math.cos(w.angle) * wind;
    for (let i = 0; i < count * stride; i += stride) {
      const rate = (snow ? 1.15 : 12) * (0.8 + (i % 37) * 0.009);
      const x = (buffer[i] = wrap(
        buffer[i] + dt * (vx + (snow ? Math.sin(now * 1.6 + i) * 0.51 : 0)),
        cam.x - 16,
        32
      ));
      const z = (buffer[i + 2] = wrap(buffer[i + 2] + dt * vz, cam.z - 16, 32));
      let y = wrap(buffer[i + 1] - dt * rate, Math.max(groundHeight(x,z)+.06, cam.y - 7), 15);
      if (y < 5.4 && shelter(x, z)) y += 10;
      buffer[i + 1] = y;
      if (!snow) {
        buffer[i + 3] = x - vx * 0.018;
        buffer[i + 4] = y + rate * 0.018;
        buffer[i + 5] = z - vz * 0.018;
      }
    }
    geo.attributes.position.needsUpdate = true;
  };
}

export class Weather {
  constructor(scene) {
    this.state = { ...presets.clear, clock: 0 };
    this.fields = [particles(scene, false), particles(scene, true)];
    this.controls = [...document.querySelectorAll(".weather select")];
    for (const select of this.controls) {
      for (const [value, name] of Object.entries(options)) select.add(new Option(name, value));
      select.onchange = () => {
        this.choose(select.value);
        select.blur();
      };
    }
    this.choose(new URLSearchParams(location.search).get("weather"));
    Object.assign(this.state, this.target);
    this.ground = this.target.rain + (this.target.wet ?? 0);
    this.lying = this.target.snow ? 1 : 0;
  }
  choose(value) {
    this.mode = Object.hasOwn(options, value) ? value : "after";
    this.age = 0;
    this.phase = -1;
    this.target = presets[this.mode] || (this.mode === "live" && this.report) || presets.clear;
    this.label();
    // The first frame asks for the report. Asking here would let the request
    // time out while the city is being built.
    this.next = Math.min(this.next ?? 0, Date.now());
  }
  label() {
    const live = this.mode === "live";
    const text = live
      ? this.offline
        ? "Live, offline"
        : this.report
          ? "Live, " + options[this.report.kind].toLowerCase() + " " + this.report.temp + "°"
          : "Live from Paris"
      : options[this.mode];
    for (const el of this.controls) {
      el.value = this.mode;
      el.parentNode.querySelector("b").textContent = text;
      el.title = live
        ? this.offline
          ? "No weather report. Using the last one, or clear skies."
          : text
        : text;
    }
  }
  async refresh() {
    if (this.busy || Date.now() < this.next) return;
    this.busy = true;
    try {
      let cached;
      try {
        cached = JSON.parse(localStorage.getItem(cacheKey));
      } catch {}
      let data = cached?.data,
        time = cached?.time;
      if (!data || !Number.isFinite(time) || time > Date.now() || Date.now() - time >= interval) {
        const response = await fetch(endpoint, {
          signal: AbortSignal.timeout(6000),
          referrerPolicy: "no-referrer",
        });
        if (!response.ok) throw Error(response.status);
        data = await response.json();
        time = Date.now();
      }
      this.report = parisConditions(data);
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ time, data }));
      } catch {}
      this.next = time + interval;
      this.offline = false;
      if (this.mode === "live") this.target = this.report;
    } catch {
      this.offline = true;
      this.next = Date.now() + 60000;
      try {
        localStorage.removeItem(cacheKey);
      } catch {}
    } finally {
      this.busy = false;
      this.label();
    }
  }
  update(dt) {
    if (this.mode === "live" && !this.busy && Date.now() >= this.next) this.refresh();
    if (this.mode === "dynamic") {
      this.age += dt;
      const front = ["clear", "clouds", "rain", "clouds", "fog", "clear"];
      const phase = Math.floor(this.age / 55) % front.length;
      if (phase !== this.phase) {
        this.phase = phase;
        this.target = presets[front[phase]];
      }
    }
    const w = this.state;
    const k = -Math.expm1(-dt * (this.mode === "dynamic" ? 0.105 : 1.55));
    for (const key of Object.keys(presets.clear)) w[key] += (this.target[key] - w[key]) * k;
    w.clock += dt * (0.3 + w.wind * 0.24);
    const water = w.rain + 0.35 * w.snow + (this.target.wet ?? 0);
    this.ground += (water - this.ground) * -Math.expm1(-dt * (water > this.ground ? 1.1 : 0.15));
    // Snow takes a good minute to lie. Rain washes it off, mild air needs longer.
    this.lying = clamp((this.lying ?? 0) + dt * (w.snow > 0.12 ? 0.0055 + 0.011 * w.snow : -0.022 - 0.05 * w.rain), 0, 1);
    // Hollows fill with the first rain and are the last to dry; the open stone
    // between them is only wet while it pours.
    pavement.weatherFilm.value.set(1 - (1 - Math.min(1, this.ground)) ** 3.1, Math.max(0, this.ground - 0.3) * 0.68, 0.88 * this.lying);
    pavement.rainfall.value = w.rain;
    pavement.breeze.value = Math.min(1, w.wind / 9);
    return w;
  }
  draw(dt, now, cam, shelter) {
    for (const draw of this.fields) draw(dt, now, cam.position, this.state, shelter);
  }
}
