import * as THREE from "./vendor/three.module.js";
import { cloudUniform, applyClouds } from "./atmosphere.js";
import { surface, preparePBR, worldUV, batchStatic, sunUniform } from "./materials.js";
import { buildDistrict, shelter, stations, activity, timeTrial } from "./district.js";
import { buildCity, buildVista } from "./city.js";
import { groundHeight } from "./street.js";
import { plantTrees, updateTrees } from "./trees.js";
import { furnish } from "./props.js";
import { buildAvatar, CHAIR } from "./avatar.js";
import { parkCars, createTraffic, loadCarModels } from "./cars.js";
import { createLife } from "./life.js";
import { loadModels, loadGLB } from "./models.js";

import { createVehicle, jumpVehicle, stepVehicle, hurtVehicle, flipVehicle } from "./physics.js";

import { RideCamera } from "./camera.js";
import { Visuals } from "./rendering.js";
import { buildSkatepark } from "./skatepark.js";
import { buildPlaza } from "./plaza.js";
import { buildMatte } from "./matte.js";
import { buildSquareProps } from "./square_props.js";
import { Weather } from "./weather.js";
import { Daylight } from "./daylight.js";
import { buildDynamicProps } from "./dynprops.js";
import { buildPlay } from "./play.js";
import { STANCE_NAMES } from "./stunts.js";
import { CrashRider } from "./ragdoll.js";
const $ = (id) => document.getElementById(id);
import { surfaceAt } from "./pavement.js";
import { contactShadow, rotateWheels, tyreMarks } from "./effects.js";
import { ridingLights } from "./lighting.js";

// Fetch independent asset groups together. Keep the rider assets ahead of
// the optional pedestrian clips so they never wait behind the entire city.
const loading = $("load-status");
const playerModels = Promise.all(
  ["power_chair/power_chair", "people/rider"].map((name) =>
    loadGLB("./assets/models/" + name + ".glb").catch((e) => {
      console.warn("Avatar fallback", name, e);
      return null;
    })
  )
);
const furniture = loadModels(["street_lamp_01", "outdoor_table_chair_set_01", "potted_plant_02", "planter_box_01"]);
const carsReady = loadCarModels();
const surfaces = preparePBR();
const people = Promise.all(
  [
    "Male_Adult_01",
    "Female_Adult_02",
    "Male_Adult_08",
    "Female_Adult_05",
    "Male_Adult_03",
    "Female_Adult_11",
    "Male_Adult_14",
    "Female_Adult_14",
  ].map(async (name) => {
    const g = await loadGLB("./assets/models/people/" + name + ".glb").catch(() => null);
    if (g) {
      g.userData.pace = name.startsWith("Male") ? 1.01 : 1.21;
      g.userData.sex = name.startsWith("Male") ? "m" : "f";
    }
    return g;
  })
);
const clips = { m: {}, f: {} };
const clipsReady = Promise.all(
  Object.entries({
    look: "idle_look_around_01",
    talk: "gestic_talk_neutral_01",
    phone: "cell_phone_textmessage",
    sit: "sit_chair_idle_neutral_01",
  }).flatMap(([k, f]) =>
    ["m", "f"].map((sx) =>
      loadGLB(`./assets/models/people/anims/${sx}_${f}.glb`)
        .then((g) => {
          if (g.animations[0]) clips[sx][k] = g.animations[0];
        })
        .catch(() => {})
    )
  )
);
const children = Promise.all(
  ["Male_Child_01", "Female_Child_01"].map((n) => loadGLB(`./assets/models/people/${n}.glb`).catch(() => null))
);
await surfaces;
loading.textContent = "Building the Trocadéro…";
const scene = new THREE.Scene();
scene.background = new THREE.Color("#d0cfbf"); // Aerial perspective: Paris haze greys and lifts the far city like a real view from the Trocadéro.
scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(0.5, 0.46, 0.47), 0.00095);
const renderer = new THREE.WebGLRenderer({
  antialias: false,
  preserveDrawingBuffer: true,
  powerPreference: "high-performance",
});
renderer.setSize(Math.max(1, innerWidth), Math.max(1, innerHeight));
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.86;
$("world").appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(40, Math.max(1, innerWidth) / Math.max(1, innerHeight), 0.24, 3200);
const hemi = new THREE.HemisphereLight("#dfe9ff", "#6b5f4a", 0.18);
scene.add(hemi); // Sun carries most of the light; the sky only fills, so shadows and drifting cloud shade read.
const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(1, 0.74, 0.5), 5.6);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 520 });
sun.shadow.bias = -0.00012;
sun.shadow.normalBias = 0.04;
scene.add(sun);
scene.add(sun.target);
const visuals = new Visuals(renderer, scene, camera);
const sunDir = visuals.sunDirection.clone();
const lightRight = new THREE.Vector3(),
  lightUp = new THREE.Vector3(),
  sunTexel = 124 / 4096;
function placeSun(p) {
  lightRight.set(0, 1, 0).cross(sunDir).normalize();
  lightUp.copy(sunDir).cross(lightRight).normalize();
  const a = Math.round(p.dot(lightRight) / sunTexel) * sunTexel,
    b = Math.round(p.dot(lightUp) / sunTexel) * sunTexel,
    c = p.dot(sunDir);
  sun.target.position.copy(lightRight).multiplyScalar(a).addScaledVector(lightUp, b).addScaledVector(sunDir, c);
  sun.position.copy(sun.target.position).addScaledVector(sunDir, 260);
  sun.target.updateMatrixWorld();
}
// Paris square, street walls, valley view, plane trees and street furniture.
const weather = new Weather(scene);
const city = buildCity(scene);
const obstacles = city.obstacles;
const treeSpots = [];
for (const s of [-1, 1]) {
  for (let z = -58; z <= 58; z += 9.5) {
    treeSpots.push({ x: s * 66, z });
    treeSpots.push({ x: s * 76.5, z: z + 4.75 });
  }
  for (let x = 24; x <= 56; x += 9.5) {
    treeSpots.push({ x: s * x, z: 57.5, grate: true });
    treeSpots.push({ x: s * x, z: -57.5, grate: true });
  }
}
buildDistrict(scene, obstacles, treeSpots);
const trial = timeTrial(scene);
plantTrees(scene, [...treeSpots, ...city.valleyTrees], obstacles);
furnish(scene, obstacles, await furniture);
await carsReady;
parkCars(scene, obstacles);
const traffic = createTraffic(scene, obstacles);
loading.textContent = "Bringing the square to life…";
const walkers = (await people).filter(Boolean);
await clipsReady;
const life = createLife(scene, obstacles, treeSpots, city.water, walkers, clips);
// Concrete skate plaza (see skatepark.js): kickers, funbox, bank-to-quarter, ledge, manual pad, stair set, flat bars.
const park = buildSkatepark(scene, obstacles);
const rails = park.rails,
  ramps = park.footprints;
// Fountain, planted islands, bench-ledges and paving bands in the middle of the square (see plaza.js).
const plaza = buildPlaza(scene, obstacles, rails);
const matte = buildMatte(scene, scene.fog.color);
const squareProps = buildSquareProps(scene, obstacles);

const kidModels = (await children).filter(Boolean);
const playUpdate = buildPlay(scene, kidModels);
const daylight = new Daylight({ scene, renderer, sun, hemi, visuals, matte, fog: scene.fog });
ramps.push(...plaza.footprints);
plantTrees(scene, plaza.treeSpots, obstacles);

loading.textContent = "Lighting the streets…";
// Visible perimeter walls match the collision boundary.
for (const x of [-126, 126]) obstacles.push({ x, z: 0, w: 0.8, d: 252, h: 1.3, label: "Boundary wall" });
for (const z of [-126, 126]) obstacles.push({ x: 0, z, w: 252, d: 0.8, h: 1.3, label: "Boundary wall" });
const dynProps = buildDynamicProps(scene, obstacles);
batchStatic(scene, new Set());
// Six-wheel mid-drive power chair and seated rider (see avatar.js).
const avatar = buildAvatar(scene, ...(await playerModels));
const { player, rig, wheels, jets, rider, casters, joints } = avatar;
const crashRider = new CrashRider(scene, avatar.riderMaterials, avatar.skinModel);
const shadow = contactShadow(scene),
  marks = tyreMarks(scene),
  beam = ridingLights(rig);
let started = false,
  paused = false,
  speed = 0,
  heading = Math.PI,
  pos = new THREE.Vector3(0, 0, 26),
  vy = 0,
  grounded = true,
  nitro = 100,
  score = 0,
  best = 0,
  airTime = 0,
  spin = 0,
  flip = 0,
  trickTimeout = 0,
  cameraMode = 0,
  jumps = 0,
  spins = 0,
  collected = 0;
try {
  best = Number(localStorage.getItem("paris-overdrive-best")) || 0;
} catch {}
$("best").textContent = best;
const keys = new Set();
let vehicle = createVehicle(),
  accumulator = 0,
  landingShake = 0;
let seenHit = 0,
  seenCrash = 0,
  deathCount = 0,
  photoMode = false,
  photoBusy = false,
  damageFlash = 0;
function start() {
  if (started) return;
  started = true;
  document.body.classList.add("riding");
  $("start").blur();
  document.querySelector(".session").inert = true;
}
function cycleTime() {
  visuals.resetHistory();
  const modes = ["Live", "Sunset", "Night", "Day"];
  daylight.setMode(modes[(modes.indexOf(daylight.mode) + 1) % modes.length]);
  daylight.update(performance.now() * 0.001);
}
$("time").onclick = cycleTime;
$("pause").onclick = openHelp;
function cycleCamera() {
  cameraMode = (cameraMode + 1) % 3;
  $("view").textContent = ["Chase", "Wide", "Close"][cameraMode];
}
$("view").onclick = cycleCamera;
$("toggle-map").onclick = () =>
  ($("toggle-map").textContent = document.body.classList.toggle("show-map") ? "Hide map" : "Show map");
$("change-time").onclick = () => {
  cycleTime();
  $("change-time").textContent = "Time · " + daylight.mode;
};
function popup(s) {
  $("trick").textContent = s;
  trickTimeout = 2.5;
}
function reset() {
  trial.cancel();
  $("trial").hidden = true;
  $("context").hidden = true;
  crashRider.stop();
  rider.visible = true;
  $("crash").hidden = true;
  keys.clear();
  seenHit = seenCrash = 0;
  vehicle = createVehicle();
  accumulator = 0;
  pos.set(0, terrain(0, 26), 26);
  vehicle.y = pos.y;
  prior.set(vehicle.x, vehicle.y, vehicle.z);
  priorYaw = vehicle.yaw;
  follow.reset();
  visuals.resetHistory();
  landingShake = boostGlow = 0;
  stick.id = null;
  stick.x = stick.y = stick.boost = 0;
  showStick(false);
  for (const a of [chassis.lean, chassis.side, chassis.pitch, chassis.roll]) a.v = a.x = 0;
  chassis.accel = chassis.lat = chassis.air = 0;
  speed = 0;
  vy = 0;
  heading = Math.PI;
  grounded = true;
  airTime = 0;
  spin = 0;
  flip = 0;
  rig.rotation.set(0, 0, 0);
}
function openHelp() {
  if (photoMode || photoBusy || paused) return;
  $("change-time").textContent = "Time · " + daylight.mode;
  $("challenge").disabled = vehicle.state !== "riding";
  paused = true;
  keys.clear();
  if (typeof stick !== "undefined") {
    stick.id = null;
    stick.x = stick.y = 0;
    stick.lean = false;
    stickEl.classList.remove("on");
  }
  $("dialog").showModal();
}
function closeHelp() {
  paused = false;
  $("dialog").close();
  $("pause").blur();
  clock.getDelta();
}
$("start").onclick = start;
$("help").onclick = openHelp;
$("close").onclick = closeHelp;
$("resume").onclick = closeHelp;
$("dialog").addEventListener("cancel", (e) => {
  e.preventDefault();
  closeHelp();
});
const hud = { speed: 0, score: 0, health: 0, lastScore: 0, lastHealth: 100 };
const gameKeys = [
  "KeyX",
  "KeyT",
  "KeyF",
  "KeyG",
  "KeyM",
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyE",
  "ShiftLeft",
  "ShiftRight",
  "KeyC",
  "KeyR",
  "KeyP",
  "Escape",
];
addEventListener("keydown", (e) => {
  if (
    !gameKeys.includes(e.code) ||
    e.target.closest?.("input,textarea,select") ||
    (e.code === "Space" && e.target.closest?.("button"))
  )
    return;
  e.preventDefault();
  if (e.repeat) return;
  if (e.code === "KeyP") {
    togglePhoto();
    return;
  }
  if (photoMode || photoBusy) {
    if (e.code === "Escape") togglePhoto();
    return;
  }
  if (e.code === "Escape") {
    paused ? closeHelp() : openHelp();
    return;
  }
  if (paused) return;
  if (e.code === "KeyX") {
    interact();
    return;
  }
  if (e.code === "KeyR") reset();
  if (e.code === "KeyC") cycleCamera();
  if (e.code === "KeyM") document.body.classList.toggle("show-map");
  if (e.code === "KeyT") {
    const stamp = daylight.step(1);
    visuals.resetHistory();
    if (started) popup(stamp);
    return;
  }
  if ((e.code === "KeyF" || e.code === "KeyG") && started && !paused)
    flipVehicle(vehicle, e.code === "KeyF" ? 1 : -1);
  keys.add(e.code);
  if (!started) start();
  if (e.code === "Space") jump();
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => {
  keys.clear();
  if (started && !paused && !photoMode && !photoBusy) openHelp();
});
for (let b of document.querySelectorAll("[data-key]")) {
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    if (paused) return;
    start();
    keys.add(b.dataset.key);
    if (b.dataset.key === "Space") jump();
    if (b.dataset.key === "KeyF") flipVehicle(vehicle, 1);
  });
  for (let ev of ["pointerup", "pointercancel", "lostpointercapture"])
    b.addEventListener(ev, () => keys.delete(b.dataset.key));
}
function jump() {
  if (started && !paused && !photoMode && !photoBusy && jumpVehicle(vehicle)) {
    jumps++;
  }
}
// Power-chair joystick: press anywhere on the view (mouse or finger) and drag. Forward drives, back
// reverses, sideways turns (on the spot when the stick is only sideways); letting go centres it and the
// chair stops. Dragging with the right mouse button leans instead; a right click or wheel click jumps;
// scrolling up fires nitro. A gamepad's left stick drives too (A jump, RT nitro, LB lean, Y camera).
const STICK_R = 70,
  stick = { id: null, lean: false, ox: 0, oy: 0, x: 0, y: 0, boost: 0, downAt: 0, moved: 0 };
const view = renderer.domElement,
  stickEl = $("stick");
const showStick = (on, x = 0, y = 0) => {
  stickEl.classList.toggle("on", on);
  if (on) {
    stickEl.style.left = x + "px";
    stickEl.style.top = y + "px";
  }
};
view.addEventListener("contextmenu", (e) => e.preventDefault());
view.addEventListener("pointerdown", (e) => {
  if (paused || photoMode || photoBusy) return;
  e.preventDefault();
  if (e.button === 1) {
    jump();
    return;
  }
  if (stick.id !== null) return;
  if (!started) start();
  stick.id = e.pointerId;
  stick.lean = e.button === 2;
  stick.ox = e.clientX;
  stick.oy = e.clientY;
  stick.x = stick.y = 0;
  stick.downAt = performance.now();
  stick.moved = 0;
  try {
    view.setPointerCapture(e.pointerId);
  } catch {}
  showStick(true, e.clientX, e.clientY);
  stickEl.classList.toggle("lean", stick.lean);
});
view.addEventListener("pointermove", (e) => {
  if (e.pointerId !== stick.id) return;
  let dx = (e.clientX - stick.ox) / STICK_R,
    dy = (e.clientY - stick.oy) / STICK_R;
  stick.moved = Math.max(stick.moved, Math.hypot(e.clientX - stick.ox, e.clientY - stick.oy));
  const l = Math.hypot(dx, dy);
  if (l > 1) {
    dx /= l;
    dy /= l;
  }
  stick.x = dx;
  stick.y = dy;
});
const releaseStick = (e) => {
  if (e.pointerId !== stick.id) return;
  if (e.type === "pointerup" && stick.lean && stick.moved < 6 && performance.now() - stick.downAt < 300) jump();
  stick.id = null;
  stick.x = stick.y = 0;
  stick.lean = false;
  showStick(false);
};
for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) view.addEventListener(ev, releaseStick);
view.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (started && !paused && e.deltaY < 0) stick.boost = Math.min(2.5, stick.boost + 0.5);
  },
  { passive: false }
);
// Gamepad: polled every frame; buttons act on press.
const padPrev = [];
function readPad() {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  let gp = null;
  for (const p of list)
    if (p && p.connected) {
      gp = p;
      break;
    }
  if (!gp || photoMode || photoBusy) return null;
  const b = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.3)),
    edge = (i) => {
      const now = b(i),
        was = padPrev[i];
      padPrev[i] = now;
      return now && !was;
    };
  if (edge(9)) {
    paused ? closeHelp() : openHelp();
  }
  if (paused) return null;
  if (!started && (Math.hypot(gp.axes[0] || 0, gp.axes[1] || 0) > 0.3 || b(0))) start();
  if (edge(0)) jump();
  if (edge(2)) flipVehicle(vehicle, 1);
  if (edge(3)) cycleCamera();
  if (edge(1)) reset();
  if (edge(12)) interact();
  return { x: gp.axes[0] || 0, y: gp.axes[1] || 0, boost: b(7) || b(5), lean: b(4) || b(6) };
}
function terrain(x, z) {
  const ground = groundHeight(x, z);
  // The park and fountain height functions return zero outside their footprints.
  // Do not fill the recessed streets with that zero.
  return ground < 0 ? ground : Math.max(ground, park.height(x, z), plaza.height(x, z));
}
function surfaceUnder(v) {
  if (shelter(v.x, v.z)) return { grip: 1, rolling: 0, wet: 0, rough: 0.05 };
  return surfaceAt(
    v.x,
    v.z,
    plaza.wet(v.x, v.z),
    groundHeight(v.x, v.z),
    Math.max(park.height(v.x, v.z), plaza.height(v.x, v.z))
  );
}
pos.y = vehicle.y = terrain(pos.x, pos.z);
// Ramp transitions may rise steeply without counting as a ledge.
terrain.smooth = (x, z) => park.smooth(x, z);
function awardStunt(result) {
  score += result.points;
  $("score").textContent = String(score).padStart(6, "0");
  popup(result.name + " +" + result.points);
  if (score > best) {
    best = score;
    $("best").textContent = best;
    try {
      localStorage.setItem("paris-overdrive-best", best);
    } catch {}
  }
}
function bank() {
  const rotations = Math.floor((Math.abs(spin) + 0.1) / (Math.PI * 2));
  const flips = Math.floor((Math.abs(flip) + 0.1) / (Math.PI * 2));
  let badFlip = Math.abs(Math.atan2(Math.sin(flip), Math.cos(flip))) > 0.65;
  if (badFlip) {
    popup("BAIL · TRY AGAIN");
    vehicle.vx *= 0.25;
    vehicle.vz *= 0.25;
    return;
  }
  const points = Math.round(airTime * 120 + rotations * 600 + flips * 1000);
  score += points;
  if (rotations) spins++;
  if (points > 50)
    popup((flips ? "FRONT FLIP" : rotations ? rotations * 360 + "° SPIN" : "CLEAN AIR") + " +" + points);
  $("score").textContent = String(score).padStart(6, "0");
  if (score > best) {
    best = score;
    $("best").textContent = best;
    try {
      localStorage.setItem("paris-overdrive-best", best);
    } catch {}
  }
}
applyClouds(scene);
// The daylight system already supplies a filtered environment map. Keep
// polished surfaces tied to that live sky when the clock changes.
const clock = new THREE.Clock();
const follow = new RideCamera(camera, cameraClearance);
const prior = pos.clone();
let priorYaw = heading,
  boostGlow = 0;
const chassis = {
  accel: 0,
  lat: 0,
  air: 0,
  pitch: { x: 0, v: 0 },
  roll: { x: 0, v: 0 },
  lean: { x: 0, v: 0 },
  side: { x: 0, v: 0 },
};
// Wind streaks ride with the camera and rush past at speed or under nitro.
scene.add(camera);
const STREAKS = 110,
  streakPos = new Float32Array(STREAKS * 6),
  streakSeed = Array.from({ length: STREAKS }, () => ({ x: 0, y: 0, z: -200 }));
const streakGeo = new THREE.BufferGeometry();
streakGeo.setAttribute("position", new THREE.BufferAttribute(streakPos, 3));
const streakMat = new THREE.LineBasicMaterial({
  color: "#e8f4ff",
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
streakMat.userData.ground = true;
const streaks = new THREE.LineSegments(streakGeo, streakMat);
streaks.frustumCulled = false;
camera.add(streaks);
function updateStreaks(dt) {
  const amount = Math.min(1, Math.max(0, (speed - 15) / 11)) * 0.045 + boostGlow * 0.11;
  streakMat.opacity = amount;
  streaks.visible = amount > 0.01 && started;
  if (!streaks.visible) return;
  const len = 0.4 + speed * 0.07 + boostGlow * 1.6;
  for (let i = 0; i < STREAKS; i++) {
    const p = streakSeed[i];
    p.z += speed * (1.4 + boostGlow) * dt;
    if (p.z > -1.5) {
      const a = Math.random() * Math.PI * 2,
        r = 1.6 + Math.random() * 7;
      p.x = Math.cos(a) * r;
      p.y = Math.sin(a) * r * 0.6;
      p.z = -25 - Math.random() * 35;
    }
    streakPos.set([p.x, p.y, p.z, p.x, p.y, p.z - len], i * 6);
  }
  streakGeo.attributes.position.needsUpdate = true;
}
// Tyre smoke while the chair slides.
const smokeTex = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  r.addColorStop(0, "rgba(235,232,225,.55)");
  r.addColorStop(1, "rgba(235,232,225,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const smoke = Array.from({ length: 48 }, () => {
  const m = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 });
  m.userData.ground = true;
  const sp = new THREE.Sprite(m);
  sp.visible = false;
  sp.userData.life = 0;
  scene.add(sp);
  return sp;
});
let smokeIndex = 0,
  smokeTimer = 0;
function emitSmoke(dt) {
  smokeTimer += dt;
  if (smokeTimer < 0.035) return;
  smokeTimer = 0;
  for (const side of [-1, 1]) {
    const sp = smoke[smokeIndex++ % smoke.length];
    sp.position.set(
      pos.x + Math.cos(heading) * side * CHAIR.driveX,
      pos.y + 0.14,
      pos.z - Math.sin(heading) * side * CHAIR.driveX
    );
    sp.scale.setScalar(0.6);
    sp.userData.life = 1;
    sp.userData.vy = 0.4 + Math.random() * 0.4;
    sp.visible = true;
  }
}
// Road spray: the wet paving throws a fine mist back from the drive wheels at speed.
const sprayTex = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(32, 32, 1, 32, 32, 32);
  r.addColorStop(0, "rgba(225,235,240,.7)");
  r.addColorStop(0.5, "rgba(215,228,235,.25)");
  r.addColorStop(1, "rgba(215,228,235,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = "rgba(255,255,255,.55)";
    g.fillRect(16 + Math.random() * 32, 16 + Math.random() * 32, 1.5, 1.5);
  }
  return new THREE.CanvasTexture(c);
})();
const spray = Array.from({ length: 64 }, () => {
  const m = new THREE.SpriteMaterial({ map: sprayTex, transparent: true, depthWrite: false, opacity: 0 });
  m.userData.ground = true;
  const sp = new THREE.Sprite(m);
  sp.visible = false;
  sp.userData = { life: 0, v: new THREE.Vector3() };
  scene.add(sp);
  return sp;
});
let sprayIndex = 0,
  sprayTimer = 0;
function emitSpray(dt) {
  sprayTimer += dt;
  const every = 0.06 - Math.min(0.04, speed * 0.0015);
  if (sprayTimer < every) return;
  sprayTimer = 0;
  const fx = Math.sin(heading),
    fz = Math.cos(heading),
    rx = Math.cos(heading),
    rz = -Math.sin(heading);
  for (const side of [-1, 1]) {
    const sp = spray[sprayIndex++ % spray.length];
    sp.position.set(
      pos.x + rx * side * CHAIR.driveX + fx * 0.1,
      pos.y + 0.12,
      pos.z + rz * side * CHAIR.driveX + fz * 0.1
    );
    sp.userData.v.set(
      -fx * speed * 0.35 + rx * side * 0.8,
      0.9 + Math.random() * 0.6,
      -fz * speed * 0.35 + rz * side * 0.8
    );
    sp.userData.life = 1;
    sp.userData.max = 0.35 + speed * 0.012;
    sp.scale.setScalar(0.25);
    sp.visible = true;
  }
}
function updateSpray(dt) {
  for (const sp of spray) {
    if (!sp.visible) continue;
    const u = sp.userData;
    u.life -= dt * 2.2;
    if (u.life <= 0) {
      sp.visible = false;
      continue;
    }
    u.v.y -= 4 * dt;
    u.v.multiplyScalar(Math.exp(-dt * 2));
    sp.position.addScaledVector(u.v, dt);
    sp.scale.setScalar(0.25 + (1 - u.life) * u.max * 3);
    sp.material.opacity = u.life * 0.5;
  }
}
function updateSmoke(dt) {
  for (const sp of smoke) {
    if (!sp.visible) continue;
    sp.userData.life -= dt * 0.9;
    if (sp.userData.life <= 0) {
      sp.visible = false;
      continue;
    }
    sp.position.y += sp.userData.vy * dt;
    sp.scale.setScalar(0.6 + (1 - sp.userData.life) * 2.6);
    sp.material.opacity = sp.userData.life * 0.24;
  }
}
const mc = $("map").getContext("2d");
function update(dt) {
  if (photoMode || photoBusy) return;
  const pad = readPad();
  if (!started || paused) {
    if (!paused) traffic(dt, pos);
    return;
  }
  let forward =
      (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0),
    side =
      (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) - (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0);
  // Joystick (on-screen or gamepad, whichever is pushed further), with a small dead zone at the centre.
  let sx = stick.x,
    sy = stick.y,
    stickLean = stick.id !== null && stick.lean;
  if (pad && Math.hypot(pad.x, pad.y) > Math.hypot(sx, sy)) {
    sx = pad.x;
    sy = pad.y;
    stickLean = stickLean || pad.lean;
  }
  const dz = (v) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88),
    balance = keys.has("KeyE") || stickLean || !!pad?.lean;
  // Push distance sets the speed and the angle mixes in turning: a full diagonal is full speed plus a hard
  // turn (a drift at pace), straight sideways spins on the spot, and pulling back reverses.
  const mag = Math.min(1, Math.hypot(sx, sy));
  if (!forward && mag > 0.12) forward = dz(mag) * THREE.MathUtils.clamp((-sy / mag) * 1.6, -1, 1);
  if (!side) side = -dz(sx);
  stick.boost = Math.max(0, stick.boost - dt);
  $("stick-knob").style.transform = `translate(${stick.x * STICK_R}px,${stick.y * STICK_R}px)`;
  const input = {
    throttle: balance ? 0 : forward,
    steer: balance ? 0 : side,
    boost: keys.has("ShiftLeft") || keys.has("ShiftRight") || stick.boost > 0 || !!(pad && pad.boost),
    balance,
    leanForward: balance ? forward : 0,
    leanSide: balance ? side : 0,
    surface: surfaceUnder(vehicle),
  };
  const prevLong = vehicle.vx * Math.sin(vehicle.yaw) + vehicle.vz * Math.cos(vehicle.yaw);
  accumulator += dt;
  while (accumulator >= 1 / 120) {
    prior.set(vehicle.x, vehicle.y, vehicle.z);
    priorYaw = vehicle.yaw;
    const wasGrounded = vehicle.grounded;
    input.surface = surfaceUnder(vehicle);
    traffic(1 / 120, vehicle);
    const landing = stepVehicle(vehicle, input, 1 / 120, terrain, obstacles, rails);
    if (wasGrounded && !vehicle.grounded) jumps++;
    for (const e of dynProps(1 / 120, vehicle)) if (e.vrel > 6) landingShake = Math.max(landingShake, 0.04);
    if (landing) {
      airTime = landing.duration;
      spin = landing.spin;
      flip = landing.flip;
      if (landing.clean) bank();
      landingShake = Math.min(landing.impact * 0.008, 0.1);
    }
    for (const field of ["stanceFinished", "railFinished"]) {
      const result = vehicle[field];
      if (result) {
        if (result.clean && result.points > 0) {
          awardStunt(result);
          spins++;
        } else if (!result.clean) popup("BAIL · COMBO LOST");
        vehicle[field] = null;
      }
    }
    if (crashRider.group.visible) crashRider.step(1 / 120, terrain, obstacles);
    accumulator -= 1 / 120;
  }
  // Present a continuous pose between the two latest 120 Hz physics ticks.
  const blend = accumulator * 120;
  pos.set(vehicle.x, vehicle.y, vehicle.z).lerp(prior, 1 - blend);
  const delta = vehicle.yaw - priorYaw;
  heading = priorYaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * blend;
  grounded = vehicle.grounded;
  speed = Math.hypot(vehicle.vx, vehicle.vz);
  nitro = vehicle.nitro;
  if (vehicle.hitId !== seenHit) {
    seenHit = vehicle.hitId;
    damageFlash = 0.65;
    landingShake = 0.15 + Math.min(vehicle.lastDamage / 120, 0.35);
  }
  if (vehicle.crashId !== seenCrash) {
    seenCrash = vehicle.crashId;
    rider.visible = false;
    crashRider.start(
      pos,
      heading,
      new THREE.Vector3(vehicle.vx + Math.sin(heading) * 3, 3, vehicle.vz + Math.cos(heading) * 3)
    );
    if (vehicle.state === "dead") deathCount++;
    keys.clear();
  }
  if (vehicle.state === "riding") {
    // Weight transfer: squat under drive, dive under braking, roll out of corners; nose follows the arc in the air.
    const longNow = vehicle.vx * Math.sin(vehicle.yaw) + vehicle.vz * Math.cos(vehicle.yaw),
      longAcc = dt > 0 ? (longNow - prevLong) / dt : 0,
      latAcc = vehicle.grounded ? vehicle.sideForce : 0;
    chassis.accel += (longAcc - chassis.accel) * (1 - Math.exp(-dt * 8));
    chassis.lat += (latAcc - chassis.lat) * (1 - Math.exp(-dt * 8));
    // Semi-implicit springs in fixed sub-steps: stable at any frame rate (a slow or throttled frame
    // used to make them diverge and spin the chair model).
    const spr = (st, target, k, c) => {
      const n = Math.min(12, Math.ceil(dt / 0.012)),
        h = dt / n;
      for (let i = 0; i < n; i++) {
        st.v += ((target - st.x) * k - st.v * c) * h;
        st.x += st.v * h;
      }
      if (!Number.isFinite(st.x)) {
        st.x = 0;
        st.v = 0;
      }
      return st.x;
    };
    const visPitch = spr(chassis.pitch, THREE.MathUtils.clamp(-chassis.accel * 0.0055, -0.06, 0.07), 180, 16),
      visRoll = spr(chassis.roll, THREE.MathUtils.clamp(chassis.lat * 0.0055, -0.06, 0.06), 160, 14);
    chassis.air +=
      ((vehicle.grounded
        ? 0
        : THREE.MathUtils.clamp(-Math.atan2(vehicle.vy, Math.max(speed, 2)) * 0.45, -0.38, 0.38)) -
        chassis.air) *
      (1 - Math.exp(-dt * (vehicle.grounded ? 10 : 2.5)));
    rig.rotation.set(
      vehicle.pitch + vehicle.tiltPitch + visPitch + chassis.air,
      vehicle.spin,
      vehicle.roll + vehicle.tiltRoll + visRoll
    );
    // Rider inertia: torso leans against the acceleration, the head stays level and looks into turns.
    joints.spine.rotation.x = spr(
      chassis.lean,
      THREE.MathUtils.clamp(-chassis.accel * 0.014 + vehicle.springVelocity * 0.02, -0.035, 0.22),
      70,
      9
    );
    joints.spine.rotation.z = spr(chassis.side, THREE.MathUtils.clamp(chassis.lat * 0.016, -0.2, 0.2), 60, 8);
    joints.neck.rotation.x = -joints.spine.rotation.x * 0.55;
    joints.neck.rotation.z = -joints.spine.rotation.z * 0.7;
    joints.head.rotation.y +=
      (THREE.MathUtils.clamp(vehicle.yawRate * 0.22, -0.4, 0.4) - joints.head.rotation.y) * (1 - Math.exp(-dt * 5));

    // Rotate around the wheel edge that still supports the chair, rather than its centre.
    const E = CHAIR.edge,
      pivot = new THREE.Vector3(
        vehicle.tiltRoll > 0 ? -E.side : vehicle.tiltRoll < 0 ? E.side : 0,
        0,
        vehicle.tiltPitch > 0 ? E.front : vehicle.tiltPitch < 0 ? E.rear : 0
      );
    if (!grounded) pivot.set(0, E.air, 0);
    const offset = pivot.clone().sub(pivot.clone().applyEuler(rig.rotation));
    rig.position.copy(offset);
    rig.position.y += vehicle.suspension;
    // Spring travel compresses the chassis while the wheels keep their contact.
    for (const w of wheels)
      if (w.parent === rig) {
        w.userData.rideY ??= w.position.y;
        w.position.y = w.userData.rideY - vehicle.suspension;
      }
    for (const c of casters) {
      c.pivot.userData.rideY ??= c.pivot.position.y;
      c.pivot.position.y = c.pivot.userData.rideY - vehicle.suspension;
    }
  } else {
    rig.rotation.set(vehicle.crashPitch, 0, vehicle.crashRoll);
    const pivot = new THREE.Vector3(0, 0.55, 0).applyEuler(rig.rotation);
    rig.position.set(-pivot.x, 0.58 - pivot.y, -pivot.z);
  }
  $("stunt-live").hidden = !(vehicle.rail || vehicle.stance);
  document.body.classList.toggle("balancing", !!(vehicle.rail || vehicle.stance));
  $("stunt-name").textContent = vehicle.rail ? "RAIL GRIND" : STANCE_NAMES[vehicle.stance] || "";
  $("stunt-readout").textContent = vehicle.rail
    ? vehicle.railDistance.toFixed(1) +
      " m · " +
      Math.floor(vehicle.railTime * 160 + vehicle.railDistance * 28) +
      " PTS"
    : vehicle.stanceTime.toFixed(1) + " s · " + Math.floor(vehicle.stancePoints) + " PTS";
  $("health-fill").style.width = vehicle.health + "%";
  $("health-value").textContent = Math.ceil(vehicle.health);
  $("health-fill").style.background = vehicle.health < 30 ? "#f36b57" : "#dbfc55";
  damageFlash = Math.max(0, damageFlash - dt);
  $("damage-flash").style.opacity = damageFlash;
  const crashed = vehicle.state !== "riding";
  $("crash").hidden = !crashed;
  if (crashed) {
    $("crash-title").textContent = vehicle.state === "dead" ? "FATAL IMPACT" : "WIPED OUT";
    $("crash-detail").textContent = vehicle.cause + " · " + Math.ceil(vehicle.health) + " health remaining";
    $("respawn").disabled = vehicle.crashTimer < 1.5;
    $("respawn").textContent = vehicle.crashTimer < 1.5 ? "…" : "RESPAWN ↗";
  }
  marks(vehicle, terrain, dt, input.surface.wet);
  for (let j of jets) {
    j.visible = vehicle.boost;
    j.scale.set(0.85 + Math.random() * 0.3, 0.7 + Math.random() * 0.9, 0.85 + Math.random() * 0.3);
  }
  rotateWheels(wheels, casters, vehicle, dt);
  if (grounded && vehicle.state === "riding") {
    const texture = Math.sin(pos.x * 19 + pos.z * 28) + 0.6 * Math.sin(pos.x * 47 - pos.z * 31);
    rig.position.y += texture * 0.005 * input.surface.rough * Math.min(speed / 10, 1);
  }
  boostGlow += ((vehicle.boost ? 1 : 0) - boostGlow) * (1 - Math.exp(-dt * (vehicle.boost ? 6 : 2.5)));
  visuals.boost = boostGlow;
  visuals.speedBlur =
    vehicle.state === "riding" ? Math.min(1, Math.max(0, (speed - 8) / 18)) * 0.13 + boostGlow * 0.045 : 0;
  if (grounded && speed > 8 && vehicle.slip > 2.2 && input.surface.wet < 0.28 && vehicle.state === "riding")
    emitSmoke(dt);
  if (grounded && speed > 4 && input.surface.wet > 0.28 && vehicle.state === "riding") emitSpray(dt);
  $("speed").textContent = Math.round(Math.abs(speed) * 3.6);
  $("nitro").style.width = nitro + "%";
  // Contextual HUD: speed while moving, score when it changes, health after damage.
  hud.speed = Math.abs(speed) > 1.5 || vehicle.boost ? 2 : Math.max(0, hud.speed - dt);
  if (score !== hud.lastScore) {
    hud.lastScore = score;
    hud.score = 3;
  } else hud.score = Math.max(0, hud.score - dt);
  if (vehicle.health < hud.lastHealth - 0.5) hud.health = 4;
  hud.lastHealth = vehicle.health;
  hud.health = Math.max(0, hud.health - dt);
  document.body.classList.toggle("show-speed", hud.speed > 0);
  document.body.classList.toggle("show-score", hud.score > 0);
  document.body.classList.toggle("show-health", hud.health > 0 || vehicle.health < 35);
}
async function togglePhoto() {
  if (photoBusy) return;
  if (photoMode) {
    photoMode = false;
    visuals.exitPhoto();
    $("photo-panel").hidden = true;
    document.body.classList.remove("photograph");
    clock.getDelta();
    return;
  }
  if (paused) closeHelp();
  photoBusy = true;
  keys.clear();
  $("photo-panel").hidden = false;
  document.body.classList.add("photograph");
  $("photo-status").textContent = "Preparing ray-traced scene…";
  await new Promise((resolve) => setTimeout(resolve, 80));
  const ok = await visuals.enterPhoto((text) => {
    $("photo-status").textContent = text;
  });
  photoBusy = false;
  photoMode = ok;
  if (!ok) {
    document.body.classList.remove("photograph");
    setTimeout(() => {
      $("photo-panel").hidden = true;
    }, 6000);
  }
}
$("photo-button").onclick = togglePhoto;
$("exit-photo").onclick = togglePhoto;
$("respawn").onclick = () => {
  reset();
};
$("save-photo").onclick = () => {
  const a = document.createElement("a");
  a.download = "paris-roue-libre.png";
  a.href = renderer.domElement.toDataURL("image/png");
  a.click();
};
function cameraClearance(target, eye) {
  const start = target.toArray(),
    delta = eye.clone().sub(target).toArray();
  let nearest = 1;
  for (const o of obstacles) {
    if ((o.h ?? 35) < 2) continue;
    const mins = [o.x - o.w / 2 - 0.2, o.minY ?? 0, o.z - o.d / 2 - 0.2],
      maxs = [o.x + o.w / 2 + 0.2, o.h ?? 35, o.z + o.d / 2 + 0.2];
    let low = 0,
      high = 1;
    for (let axis = 0; axis < 3; axis++) {
      if (Math.abs(delta[axis]) < 1e-6) {
        if (start[axis] < mins[axis] || start[axis] > maxs[axis]) {
          low = 2;
          break;
        }
      } else {
        let a = (mins[axis] - start[axis]) / delta[axis],
          b = (maxs[axis] - start[axis]) / delta[axis];
        if (a > b) [a, b] = [b, a];
        low = Math.max(low, a);
        high = Math.min(high, b);
        if (low > high) break;
      }
    }
    if (low <= high && low > 0 && low < nearest) nearest = low;
  }
  return nearest < 1 ? Math.max(0.1, nearest - 0.04) : 1;
}
function arrive([x, z, yaw]) {
  const { health, nitro: charge } = vehicle;
  reset();
  vehicle.health = health;
  vehicle.nitro = charge;
  const y = terrain(x, z);
  pos.set(x, y, z);
  prior.copy(pos);
  Object.assign(vehicle, { x, y, z, yaw });
  follow.yaw = priorYaw = heading = yaw;
  follow.elevation = y;
  start();
}
function launchTrial() {
  if (paused) closeHelp();
  if (vehicle.state !== "riding") return;
  arrive([-81, 27, -Math.PI / 2]);
  trial.start();
  document.body.classList.add("show-map");
  popup("Passage des Arts · départ");
}
function interact() {
  if (!started || paused || vehicle.state !== "riding" || !vehicle.grounded || trial.current) return;
  const a = activity(pos.x, pos.z);
  if (a?.to) {
    arrive(a.to.exit);
    popup("Métro · " + a.to.name);
  } else if (a?.cafe) {
    vehicle.health = vehicle.nitro = 100;
    hud.health = 3;
    popup("Café · santé et nitro à 100 %");
  } else if (a?.tour) launchTrial();
}
$("context").onclick = interact;
$("challenge").onclick = launchTrial;
function updateDistrict(dt) {
  const action = $("context"),
    timer = $("trial");
  const riding = vehicle.state === "riding";
  const a = riding && vehicle.grounded && !trial.current && activity(pos.x, pos.z);
  action.hidden = !a;
  if (a && action.dataset.label !== a.text) {
    action.dataset.label = a.text;
    action.textContent = "X  ·  " + a.text;
  }
  if (!riding) trial.cancel();
  const run = trial.step(dt, pos);
  timer.hidden = !run?.gate;
  if (run?.gate) {
    timer.textContent =
      run.gate + " / " + run.total + "   ·   " + run.distance + " m   ·   " + run.time.toFixed(1) + " s";
  } else if (run?.points) {
    let bestTime = Infinity;
    try {
      bestTime = Number(localStorage.getItem("roue-libre-tour")) || Infinity;
      if (run.time < bestTime) localStorage.setItem("roue-libre-tour", run.time);
    } catch {}
    awardStunt({
      name: (run.time < bestTime ? "Record · " : "Arrivée · ") + run.time.toFixed(2) + " s",
      points: run.points,
    });
  }
}
function drawMap() {
  mc.clearRect(0, 0, 160, 160);
  mc.strokeStyle = "#d9ecec33";
  mc.lineWidth = 1;
  for (let i = 25; i < 160; i += 27) {
    mc.beginPath();
    mc.moveTo(i, 10);
    mc.lineTo(i, 150);
    mc.stroke();
    mc.beginPath();
    mc.moveTo(10, i);
    mc.lineTo(150, i);
    mc.stroke();
  }
  mc.fillStyle = "#a5bcc24d";
  for (const s of [-1, 1])
    for (const [a, b] of [
      [-64, -35],
      [-21, 20],
      [34, 64],
    ])
      mc.fillRect(80 + (s > 0 ? 84 : -103) * 0.52, 80 + a * 0.52, 19 * 0.52, (b - a) * 0.52);
  mc.font = "bold 10px sans-serif";
  mc.textAlign = "center";
  mc.fillStyle = "#fbdb72";
  for (const { x, z } of stations) mc.fillText("M", 80 + x * 0.52, 84 + z * 0.52);
  mc.fillStyle = "#faf9ef";
  mc.fillText("G", 18, 97);
  mc.fillText("C", 142, 97);
  if (trial.current) {
    const [x, z] = trial.current;
    mc.strokeStyle = "#dcff4b";
    mc.lineWidth = 1.6;
    mc.beginPath();
    mc.moveTo(80 + pos.x * 0.52, 80 + pos.z * 0.52);
    mc.lineTo(80 + x * 0.52, 80 + z * 0.52);
    mc.stroke();
    mc.beginPath();
    mc.arc(80 + x * 0.52, 80 + z * 0.52, 4, 0, Math.PI * 2);
    mc.stroke();
  }
  mc.strokeStyle = "#dbfc5599";
  mc.lineWidth = 2;
  for (const r of rails) {
    mc.beginPath();
    mc.moveTo(80 + r.ax * 0.52, 80 + r.az * 0.52);
    mc.lineTo(80 + r.bx * 0.52, 80 + r.bz * 0.52);
    mc.stroke();
  }
  mc.fillStyle = "#dce4d580";
  for (let r of ramps)
    mc.fillRect(80 + r.x * 0.52 - r.w * 0.26, 80 + r.z * 0.52 - r.d * 0.26, r.w * 0.52, r.d * 0.52);
  mc.save();
  mc.translate(80 + pos.x * 0.52, 80 + pos.z * 0.52);
  mc.rotate(-heading);
  mc.fillStyle = "#e6ff70";
  mc.beginPath();
  mc.moveTo(0, 7);
  mc.lineTo(-4, -4);
  mc.lineTo(4, -4);
  mc.closePath();
  mc.fill();
  mc.restore();
}
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  if (photoMode || photoBusy) {
    visuals.render((text) => {
      $("photo-status").textContent = text;
    });
    return;
  }
  cloudUniform.value = weather.state.clock;
  update(dt);
  if (!paused) {
    for (const e of life(dt, pos, started ? speed : 0))
      if (e.type === "knock" && vehicle.state === "riding") {
        // Hitting someone costs momentum and, above a fast walk, hurts the rider too.
        popup(e.speed > 7 ? "PEDESTRIAN DOWN · HARD HIT" : "PEDESTRIAN DOWN");
        vehicle.vx *= 0.55;
        vehicle.vz *= 0.55;
        vehicle.springVelocity -= 1.2;
        landingShake = Math.max(landingShake, 0.06);
        if (e.speed > 4) hurtVehicle(vehicle, Math.min(70, (e.speed - 4) * 3.4), "Hit a pedestrian", e.speed > 17);
      }
    playUpdate(dt, pos);
  }
  plaza.update(dt, performance.now() * 0.001);
  updateTrees(weather.state.clock);

  {
    const now = performance.now() * 0.001;
    daylight.weather = weather.update(dt);
    daylight.update(now);

    sunDir.copy(daylight.lightDir);
    if (sunDir.y < 0.12) {
      sunDir.y = 0.12;
      sunDir.normalize();
    }
    sunUniform.value.copy(sunDir);
  }
  squareProps(dt, performance.now() * 0.001);
  player.position.copy(pos);
  player.rotation.y = heading;
  shadow(vehicle, terrain(pos.x, pos.z));
  beam(vehicle);
  const now = performance.now() * 0.001;
  if (!paused && rider.visible) {
    const breath = Math.sin(now * 1.95 + 0.3 * Math.sin(now * 0.55));
    const look = Math.sin(now * 0.83) * Math.pow(0.5 + 0.5 * Math.sin(now * 1.23), 3);
    const rest = 1 - THREE.MathUtils.smoothstep(speed, 1, 7);
    joints.spine.rotation.x = Math.max(-0.044, chassis.lean.x) + breath * 0.009 + 0.012;
    joints.spine.rotation.y = look * 0.047 * rest - vehicle.yawRate * 0.023;
    joints.neck.rotation.x = -joints.spine.rotation.x * 0.51 + Math.sin(now * 2.07) * 0.013;
    joints.neck.rotation.y = rest * look * 0.19;
    joints.head.rotation.x = 0.023 * Math.sin(now * 1.33) + 0.012 * breath + chassis.air * 0.18;
    avatar.drape(
      dt,
      now,
      speed + weather.state.wind,
      chassis.lat * 0.18,
      chassis.accel * 0.16 + vehicle.springVelocity * 2
    );
    avatar.applyJoints();
  }
  if (!started) jets.forEach((j) => (j.visible = false));
  landingShake *= Math.exp(-dt * 10);
  follow.update(dt, pos, heading, vehicle, started, cameraMode, boostGlow, landingShake, now);
  visuals.lens.copy(follow.lens);
  matte.update(camera);
  daylight.follow(camera, now);
  weather.draw(dt, now, camera, shelter);
  updateStreaks(dt);
  updateSmoke(dt);
  updateSpray(dt);
  if (!paused) {
    trickTimeout -= dt;
    if (trickTimeout < 0) $("trick").textContent = "";
  }
  if (started && !paused) updateDistrict(dt);
  if (document.body.classList.contains("show-map")) drawMap();
  placeSun(pos);
  visuals.adapt(dt);
  visuals.render(() => {}, dt);
}
addEventListener("resize", () => {
  if (!innerWidth || !innerHeight) return;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  visuals.resize();
});
window.__game = {
  get vehicle() {
    return vehicle;
  },
  get state() {
    return {
      started,
      paused,
      speed,
      nitro,
      score,
      jumps,
      spins,
      collected,
      grounded,
      position: pos.toArray(),
      vehicle: { ...vehicle },
    };
  },
  scene,
  renderer,
  visuals,
};
const spot = new URLSearchParams(location.search).get("spot");
if (spot === "cafe") arrive([106, 27, Math.PI / 2]);
if (spot === "gallery") arrive([-106, 27, -Math.PI / 2]);
if (spot === "metro") arrive([-111, -28, -Math.PI / 2]);
if (spot === "chrono") launchTrial();
$("loading").hidden = true;
animate();
