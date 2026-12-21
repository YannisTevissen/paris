import { cityProbe } from "./daylight-city.js";
import * as THREE from "./vendor/three.module.js";
import { Sky } from "./vendor/jsm/objects/Sky.js";
import { streetLights } from "./lighting.js";
import { pavement } from "./pavement.js";
import { LAMPS } from "./props.js";
import { TOWER } from "./city.js";
import { sunLevel } from "./materials.js";
// Light follows the real time of day in Paris. The sun's altitude and azimuth come from the clock
// (a compact solar-position formula for the Trocadéro), turned into the game's frame where -z faces
// the Eiffel Tower (bearing 133°). A physically based sky (three.js Sky) plus a drifting cloud layer
// replaces the fixed sunset photo, the image-based lighting is regenerated from that sky, and the
// sun's colour, the fill, haze, exposure and god rays follow. At night the lamps light up and warm
// pools of light follow the chair. T steps the clock forward an hour; ?hour=21.5 pins the time.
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

function cloudMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uSun: { value: new THREE.Vector3() },
      uLit: { value: new THREE.Color() },
      uShade: { value: new THREE.Color() },
      uCover: { value: 0.48 },
    },
    vertexShader:
      "varying vec3 vDir;void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 vDir;uniform float uTime;uniform vec3 uSun;uniform vec3 uLit;uniform vec3 uShade;uniform float uCover;
 float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
 float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
 void main(){if(vDir.y<0.)discard;vec2 uv=vDir.xz/(vDir.y+.18)*1.6+vec2(uTime*.004,uTime*.0016);
  float c=fbm(uv),d=fbm(uv*2.3+3.1);float a=smoothstep(uCover,uCover+.28,c)*smoothstep(0.,.14,vDir.y);
  float lit=pow(max(0.,dot(normalize(vDir),uSun))*.5+.5,3.);vec3 col=mix(uShade,uLit,clamp(.35+.65*lit-(d-.5)*.6,0.,1.));
  gl_FragColor=vec4(col,a*.92);}`,
  });
}

export class Daylight {
  constructor({ scene, renderer, sun, hemi, visuals, matte, fog }) {
    Object.assign(this, { scene, renderer, sun, hemi, visuals, matte, fog });
    // Diffuse bounce remains visible in full shadow. The hemisphere carries
    // the cooler sky and warmer paving, independent of direct sun visibility.
    this.bounce = new THREE.AmbientLight(0xffefd9);
    scene.add(this.bounce);
    const q = new URLSearchParams(location.search);
    this.pinned = q.has("hour") && Number.isFinite(+q.get("hour")) ? +q.get("hour") : null;
    this.offset = 0;
    this.mode = this.pinned === null ? "Live" : "Custom";
    this.formatter = new Intl.DateTimeFormat("fr-FR", {
      timeZone: "Europe/Paris",
      hour: "2-digit",
      minute: "2-digit",
    });
    this.clock = document.getElementById("clock");
    this.label = document.getElementById("period");
    this.sunset = null;
    this.sky = new Sky();
    this.sky.scale.setScalar(2800);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    scene.add(this.sky);
    // The physical sky is calibrated for a darker pipeline: scale it so the image-based light stays sane.
    for (const m of [this.sky.material]) {
      m.fragmentShader = m.fragmentShader
        .replace(
          "gl_FragColor = vec4( retColor, 1.0 );",
          "vec3 duskSky=mix(vec3(.068,.091,.156),vec3(.006,.014,.047),smoothstep(0.,.42,direction.y)); gl_FragColor=vec4(mix(mix(retColor*skyScale,duskSky,nightSky),hazeColor,veil),1.);"
        )
        .replace("void main() {", "uniform float skyScale,nightSky,veil; uniform vec3 hazeColor;\nvoid main() {");
    }
    const u = this.sky.material.uniforms;
    u.skyScale = { value: 0.55 };
    u.veil = { value: 0 };
    u.hazeColor = { value: fog.color };
    u.nightSky = { value: 0 };
    u.turbidity.value = 3.1;
    u.rayleigh.value = 1.7;
    u.mieCoefficient.value = 0.006;
    u.mieDirectionalG.value = 0.86;
    this.clouds = new THREE.Mesh(
      new THREE.SphereGeometry(2500, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2),
      cloudMaterial()
    );
    this.clouds.renderOrder = -9;
    this.clouds.frustumCulled = false;
    scene.add(this.clouds);
    // Separate reflection scene for local image-based lighting.
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(100);
    this.envSky.material.uniforms = u;
    this.envSky.material.fragmentShader = this.sky.material.fragmentShader;
    this.envScene.add(this.envSky);
    this.envClouds = new THREE.Mesh(this.clouds.geometry.clone().scale(0.035, 0.035, 0.035), this.clouds.material);
    this.envScene.add(this.envClouds);
    this.probe = cityProbe(this.envScene);
    this.viewPoint = this.probe.anchor.clone();
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.env = null;
    this.lastEnv = -1e9;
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
    scene.background = null;
    this.setMode(this.mode);
    this.update(0, true);
  }
  date() {
    return new Date((this.fixed ?? Date.now()) + this.offset * 3600000);
  }
  // Resolve presets in Paris, including the seasonal shift in sunset. A clock
  // override never changes the default live session on a later visit.
  setMode(mode) {
    this.mode = mode;
    this.fixed = null;
    this.offset = 0;
    this.lastEnv = -1e9;
    const noon = new Date();
    noon.setUTCHours(12, 0, 0, 0);
    const localHour = parseInt(this.formatter.format(noon), 10);
    if (mode === "Night" || mode === "Day" || mode === "Custom") {
      const hour = mode === "Custom" ? this.pinned : mode === "Night" ? 22.5 : 13;
      this.fixed = +noon + (hour - localHour) * 3600000;
    } else if (mode === "Sunset") {
      let a = +noon,
        b = a + 11 * 3600000;
      for (let i = 0; i < 16; i++) {
        const t = (a + b) / 2;
        if (sunPosition(new Date(t)).alt > 5 * RAD) a = t;
        else b = t;
      }
      this.fixed = a;
    }
  }
  step(h = 1) {
    this.offset += h;
    this.mode = "Custom";
    this.lastEnv = -1e9;
    return this.formatter.format(this.date());
  }
  update(now, force = false) {
    const {
      cloud,
      fog: mist,
      rain,
      snow,
      clock,
    } = this.weather || { cloud: 0.36, fog: 0, rain: 0, snow: 0, clock: now };
    const overcast = smooth(0.22, 1, cloud);
    const visibility = (1 - mist * 0.97) * (1 - 0.32 * rain - 0.42 * snow);
    const direct = (1 - 0.87 * overcast) * (1 - 0.65 * mist);
    const { alt, az } = sunPosition(this.date());
    sunVector(alt, az, this.dir);
    const deg = alt / RAD;
    const day = smooth(-5, 7, deg),
      low = 1 - smooth(6, 29, deg),
      night = 1 - smooth(-7, 1, deg);
    this.night = night;
    pavement.nightLight.value = night;
    pavement.waterClock.value = now;
    const minute = Math.floor(+this.date() / 60000);
    if (this.clock && (minute !== this.minute || this.mode !== this.lastMode)) {
      this.minute = minute;
      this.lastMode = this.mode;
      this.clock.textContent = this.formatter.format(this.date());
      this.label.textContent = this.mode;
    }
    this.sky.material.uniforms.nightSky.value = 1 - smooth(-8, 0, deg);
    this.sky.material.uniforms.sunPosition.value.copy(this.dir);
    // Sun: warm and weak near the horizon, white and strong high up; gone below the horizon.
    this.sun.color.setRGB(1, 0.96 - 0.34 * low, 0.9 - 0.55 * low);
    this.sun.intensity = 4.85 * smooth(-1, 7, deg) * (0.75 + 0.25 * smooth(10, 40, deg));
    // Moonlight takes over at night: cool, soft, from high in the south-east of the view.
    this.lightDir.copy(this.dir);
    if (night > 0.01) {
      const k = night;
      this.sun.color.lerp(new THREE.Color(0.4, 0.58, 1), k);
      this.sun.intensity = Math.max(this.sun.intensity, 0.78 * k);
      this.lightDir.lerp(new THREE.Vector3(0.35, 0.85, -0.4).normalize(), k).normalize();
    }
    // The tower's golden floodlighting after dark, and its sparkle for five minutes on the hour.
    if (TOWER.sparkle) {
      TOWER.light(0.055 + 0.945 * day, low * (1 - overcast), night, visibility);
      const m = this.date().getMinutes(),
        on = night > 0.5 && m < 5 && visibility > 0.55;
      TOWER.sparkle.visible = on;
      if (on) TOWER.sparkle.material.opacity = 0.55 + 0.45 * Math.sin(now * 23.7);
    }
    this.sun.intensity *= direct;
    const twilight = 1 - Math.max(day, night);
    this.bounce.intensity = 0.37 + 0.32 * day + 0.19 * twilight;
    this.bounce.color.setRGB(0.86 + 0.14 * day, 0.84 + 0.11 * day, 0.93 - 0.08 * day);
    this.hemi.intensity = 0.89 + 0.91 * day + overcast * (0.14 + 0.59 * day) + 0.21 * twilight;
    this.hemi.color.setRGB(0.43 + 0.41 * day, 0.59 + 0.34 * day, 1);
    this.hemi.groundColor.setRGB(0.39 + 0.27 * day, 0.33 + 0.25 * day, 0.34 + 0.16 * day);
    this.scene.environmentIntensity = 0.35 + 0.45 * day;
    this.scene.backgroundIntensity = 1;
    this.renderer.toneMappingExposure = 0.95 + 0.26 * night + 0.1 * low * day + 0.06 * overcast;
    // Haze picks up the horizon colour: blue-grey by day, amber at dusk, deep blue at night.
    this.fog.color.setRGB(
      0.063 + 0.48 * day + 0.24 * low * day,
      0.09 + 0.49 * day,
      0.155 + 0.52 * day - 0.21 * low * day
    );
    this.fog.color.lerp(this.hemi.color, overcast * (0.045 + 0.125 * day));
    this.fog.density = 0.00105 + 0.0005 * low + 0.00045 * night + 0.0013 * cloud + 0.015 * mist + 0.001 * rain;
    this.visuals.bloom.strength = 0.16 + 0.18 * night;
    this.visuals.bloom.threshold = 1.24 - 0.43 * night;
    const cu = this.clouds.material.uniforms;
    cu.uTime.value = clock;
    cu.uSun.value.copy(this.dir);
    cu.uLit.value.setRGB(1, 0.94 - 0.33 * low, 0.9 - 0.48 * low).multiplyScalar(0.1 + 1.1 * day);
    cu.uShade.value.setRGB(0.34, 0.44, 0.61).multiplyScalar(0.09 + 0.79 * day);
    cu.uCover.value = 0.715 - cloud * 0.56;
    cu.uLit.value.lerp(cu.uShade.value, overcast * 0.56);
    this.sky.material.uniforms.turbidity.value = 2.75 + cloud * 4;
    this.sky.material.uniforms.veil.value = Math.max(0.86 * overcast, mist);
    if (this.matte) this.matte.ring.material.opacity = visibility * visibility;
    if (this.matte) this.matte.setLight(0.035 + 0.965 * day, low);
    this.visuals.sunDirection.copy(this.dir);
    this.visuals.raysScale = 0.52 * direct * smooth(0, 5, deg) * (1 - smooth(10, 25, deg));
    this.sky.material.uniforms.skyScale.value = 0.5 + 0.15 * low;
    for (const m of this.bulbs) m.emissiveIntensity = 0.05 + 10 * night;
    for (const m of this.lanterns) m.emissiveIntensity = 1.7 * night;
    sunLevel.value = smooth(-2, 10, deg);
    // Regenerate image-based lighting when the sun has moved enough.
    const moved = this.viewPoint.distanceTo(this.probe.anchor) > 32 && now - this.lastEnv > 3;
    if (
      force ||
      moved ||
      (Math.abs(cloud - this.lastCloud) > 0.3 && now - this.lastEnv > 2) ||
      Math.abs(deg - this.lastAlt) > 0.6 ||
      now - this.lastEnv > 120
    ) {
      this.probe.set(this.viewPoint, day, night);
      this.lastCloud = cloud;
      this.lastAlt = deg;
      this.lastEnv = now;
      if (this.env) this.env.dispose();
      this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 1000);
      this.scene.environment = this.env.texture;
    }
    return night;
  }
  follow(camera, now) {
    this.viewPoint.copy(camera.position);
    this.sky.position.copy(camera.position);
    if (TOWER.face) TOWER.face(camera);
    this.clouds.position.copy(camera.position);
    this.lightStreets(camera, now, this.night);
  }
}
