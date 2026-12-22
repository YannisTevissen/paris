import "./haze.js";
import { bakeOcclusion } from "./daylight-city.js";
import * as THREE from "./vendor/three.module.js";
import { cloudUniform, applyClouds } from "./atmosphere.js";
import { settling } from "./snowcover.js";
import { sortIntoCells } from "./cells.js";
import { shadeMap, surface, preparePBR, worldUV, batchStatic, sunUniform } from "./materials.js";
import { shelter, activity } from "./district.js";
import { buildCity } from "./city.js";
import { groundHeight as terrain, inPool } from "./terrain.js";
import { gildedFigures } from "./statues.js";
import { waterLight } from "./water.js";
import { lampField, updateLamps } from "./lamps.js";
import { nearbyObstacles, contactAt } from "./contacts.js";
import { plantTrees, updateTrees, crowns } from "./trees.js";
import { furnish, LAMP_SPOTS } from "./props.js";
import { updateAds, hangPosters } from "./ads.js";
import { buildAvatar } from "./avatar.js";
import { parkCars, createTraffic } from "./cars.js";
import { createLife } from "./life.js";
import { loadModels, loadGLB } from "./models.js";

import { createVehicle, footing, placeVehicle, jumpVehicle, flipVehicle, stepVehicle } from "./physics.js";
import { RidePose } from "./ride.js";
import { Controls } from "./input.js";
import { Particles, fallenLeaves } from "./particles.js";
import { phone } from "./quality.js";
import { FallView } from "./fallview.js";
import { RideCamera } from "./camera.js";
import { Sightlines } from "./sightlines.js";
import { Framing } from "./framing.js";
import { seeThrough } from "./seethrough.js";
import { Visuals } from "./rendering.js";
import { Weather } from "./weather.js";
import { Daylight } from "./daylight.js";
import { buildDynamicProps } from "./dynprops.js";
import { buildPlay } from "./play.js";
import { CrashRider } from "./ragdoll.js";
import { updateGardens } from "./park.js";
const $ = (id) => document.getElementById(id);
import { surfaceAt, pavement } from "./pavement.js";
import { crowdShadows, contactShadow, tyreMarks } from "./effects.js";
import { ridingLights } from "./lighting.js";
import { Sound } from "./sound.js";
import { Eggs } from "./eggs.js";

// Fetch independent asset groups together. Keep the rider assets ahead of
// the optional pedestrian clips so they never wait behind the entire city.
const loading = $("load-status");
const riderModel = loadGLB("./assets/models/people/rider.glb").catch((e) => {
  console.warn("Using the simple rider", e);
  return null;
});
const furniture = loadModels(["street_lamp_01"]);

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
  depth: false,
  powerPreference: "high-performance",
});
renderer.setSize(Math.max(1, innerWidth), Math.max(1, innerHeight));
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.86;
$("world").appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(40, Math.max(1, innerWidth) / Math.max(1, innerHeight), 0.24, 3200);
const hemi = new THREE.HemisphereLight("#dfe9ff", "#6b5f4a", 0.18);
scene.add(hemi);
const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(1, 0.74, 0.5), 5.6);
sun.castShadow = true;
scene.add(sun);
scene.add(sun.target);
const visuals = new Visuals(renderer, scene, camera, sun);
const sunDir = visuals.sunDirection.clone();
function placeSun(p) {
  sun.target.position.copy(p);
  sun.position.copy(p).addScaledVector(visuals.lightDirection.copy(sunDir), 260);
}
// Paris square, street walls, valley view, plane trees and street furniture.
const weather = new Weather(scene);
const city = buildCity(scene);
const obstacles = city.obstacles;
const treeSpots = city.trees;
plantTrees(scene, [...treeSpots, ...city.valleyTrees], obstacles, renderer);
const fittings = await furniture;
furnish(scene, obstacles, fittings);
lampField(scene, fittings.street_lamp_01, LAMP_SPOTS);

bakeOcclusion(shadeMap, obstacles);
parkCars(scene, obstacles);
const traffic = createTraffic(scene, obstacles);
loading.textContent = "Bringing the square to life…";
const walkers = (await people).filter(Boolean);
await clipsReady;
gildedFigures(scene, walkers, clips);
const kidModels = (await children).filter(Boolean);
const life = createLife(scene, obstacles, treeSpots, walkers, clips, kidModels);
const playUpdate = buildPlay(scene, life.crew, obstacles);
const eggs = new Eggs(scene, obstacles, life.birds);
const footShadows = crowdShadows(scene, obstacles);
const daylight = new Daylight({ scene, renderer, sun, hemi, visuals, fog: scene.fog });
loading.textContent = "Lighting the streets…";
const dynProps = buildDynamicProps(scene, obstacles);
const nearby = nearbyObstacles(obstacles);
batchStatic(scene, new Set());
sortIntoCells(scene);
// Six-wheel mid-drive power chair and seated rider (see avatar.js).
const avatar = buildAvatar(scene, await riderModel);
const { rig, rider } = avatar;
const fallView = new FallView(nearby);
const crashRider = new CrashRider(scene, avatar.riderMaterials, avatar.skinModel);
const shadow = contactShadow(scene),
  marks = tyreMarks(scene),
  beam = ridingLights(rig);
const pose = new RidePose(avatar);
const particles = new Particles(scene, sunDir, { sun, hemi, shade: visuals.shade, coarse: phone ? 3 : 2 });
visuals.air = (target, depth) => particles.draw(renderer, camera, target, depth);
const leaves = fallenLeaves(scene, treeSpots, obstacles);
const settle = settling(renderer, scene, [...treeSpots, ...city.valleyTrees], [avatar.player, crashRider.group, eggs.cousin.model.root, eggs.balloon.body, eggs.balloon.string]);
applyClouds(scene);
const sound = new Sound({
  cars: traffic.cars,
  people: life.crew?.people,
  trees: treeSpots,
  // The two rows of water cannons.
  fountain: { ax: -8, az: -128, bx: 8, bz: -128, y: terrain(0, -112) },
  shelter,
  get flocks() {
    return life.birds.flocks;
  },
});
// What the chair has just run into, for the noise it makes.
function struck() {
  let label, best = 1;
  for (const o of nearby(vehicle.x, vehicle.z)) {
    if (o.soft || o.h < vehicle.y + 0.1) continue;
    const c = contactAt(vehicle.x, vehicle.z, best, o);
    if (!c) continue;
    label = o.label;
    best = Math.max(0.05, best - (c.depth ?? 0));
  }
  return label;
}

let vehicle = createVehicle();
const pos = new THREE.Vector3(),
  prior = Object.assign(new THREE.Vector3(), { q: vehicle.q }),
  spawn = { x: 0, z: 26, yaw: Math.PI };
let started = false,
  paused = false,
  photoMode = false,
  photoBusy = false,
  speed = 0,
  accumulator = 0,
  heading = Math.PI,
  shake = 0,
  rush = 0,
  cameraMode = 0,
  seenBump = 0,
  seenStrike = 0,
  seenCrash = 0;
let ground = { grip: 1, rolling: 0, wet: 0, rough: 0, loose: 0 };
// The camera learns the city by heart, and whatever is slender or alive makes
// way when it comes between the lens and the rider.
const sightlines = new Sightlines();
for (const material of sightlines.survey(scene, obstacles, crowns, avatar.player)) seeThrough(material);
const follow = new RideCamera(camera, new Framing(sightlines));

const blocked = () => paused || photoMode || photoBusy;
const controls = new Controls(renderer.domElement, {
  blocked,
  start,
  jump,
  reset: () => started && recover(),
  camera: cycleCamera,
  interact,
  pause: () => (paused ? closeMenu() : openMenu()),
});

function start() {
  sound.wake();
  if (started) return false;
  started = true;
  document.body.classList.add("riding", "hinting");
  setTimeout(() => document.body.classList.remove("hinting"), 9000);
  $("start").blur();
  document.querySelector(".session").inert = true;
  return true;
}
// One key: hop from the ground, press again in the air for a flip or a spin.
// After a fall the same key gets the rider going again.
function jump() {
  if (!started || blocked()) return;
  if (vehicle.state !== "riding") return void (vehicle.crashTimer > 0.6 && recover());
  if (jumpVehicle(vehicle)) controls.rumble(0.3, 70);
  else flipVehicle(vehicle, terrain, controls.throttle, controls.steer);
}
function put(x, z, yaw) {
  const y = footing(terrain, obstacles, x, z);
  placeVehicle(vehicle, x, y, z, yaw);
  vehicle.state = "riding";
  vehicle.grounded = true;
  vehicle.crashTimer = vehicle.down = vehicle.airTime = 0;
  vehicle.crashId = seenCrash;
  crashRider.stop();
  rider.visible = true;
  accumulator = shake = rush = 0;
  prior.set(x, y, z);
  prior.q = vehicle.q;
  pos.copy(prior);
  heading = follow.yaw = yaw;
  follow.elevation = y;
  trail.length = 0;
  pose.reset();
  visuals.resetHistory();
}
// Tumbles end where they should: back on the wheels a moment before the
// mistake, behind a short dip to black.
const trail = [];
let trailTimer = 0,
  dip = 0;
function remember(dt) {
  trailTimer += dt;
  if (trailTimer < 0.4) return;
  trailTimer = 0;
  if (vehicle.contacts < 4 || vehicle.ax[4] < 0.94 || nearby(vehicle.x, vehicle.z).some(tooClose)) return;
  trail.push([vehicle.x, vehicle.z, vehicle.yaw]);
  if (trail.length > 6) trail.shift();
}
const tooClose = (o) =>
  !o.soft &&
  o.h > vehicle.y + 0.2 &&
  Math.abs(o.x - vehicle.x) < o.w / 2 + 1.6 &&
  Math.abs(o.z - vehicle.z) < o.d / 2 + 1.6;
function recover() {
  if (dip) return;
  const spot = trail[Math.max(0, trail.length - 3)] ?? [spawn.x, spawn.z, spawn.yaw];
  dip = 1;
  document.body.classList.add("dip");
  setTimeout(() => {
    put(...spot);
    document.body.classList.remove("dip");
    dip = 0;
  }, 330);
}
function visit([x, z, yaw]) {
  Object.assign(spawn, { x, z, yaw });
  put(x, z, yaw);
  start();
}

function cycleTime() {
  visuals.resetHistory();
  const modes = ["Golden hour", "Day", "Night", "Live"];
  daylight.setMode(modes[(modes.indexOf(daylight.mode) + 1) % modes.length]);
  daylight.update(performance.now() * 0.001);
  labels();
}
function cycleCamera() {
  cameraMode = (cameraMode + 1) % 3;
  labels();
}
function toggleSound() {
  sound.toggle();
  labels();
}
function labels() {
  const set = (id, text) => ($(id).querySelector("b").textContent = text);
  set("change-time", daylight.mode + ", " + daylight.time());
  set("sound", sound.on ? "On" : "Off");
  set("view", ["Chase", "Wide", "Close"][cameraMode]);
}
function openMenu() {
  if (blocked()) return;
  labels();
  paused = true;
  controls.clear();
  $("dialog").showModal();
}
function closeMenu() {
  paused = false;
  $("dialog").close();
  $("pause").blur();
}
$("start").onclick = start;
$("pause").onclick = openMenu;
$("resume").onclick = closeMenu;
$("view").onclick = cycleCamera;
$("sound").onclick = toggleSound;
$("change-time").onclick = cycleTime;
$("photo-button").onclick = () => togglePhoto();
$("dialog").addEventListener("cancel", (e) => {
  e.preventDefault();
  closeMenu();
});
$("dialog").addEventListener("click", (e) => e.target === $("dialog") && closeMenu());

const actions = {
  Space: jump,
  KeyR: () => started && recover(),
  KeyC: cycleCamera,
  KeyM: toggleSound,
  KeyX: () => use("X"),
  KeyV: () => use("V"),
  KeyT() {
    daylight.step(1);
    visuals.resetHistory();
  },
};
const driving = /^(Key[WASDZQ]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/;
addEventListener("keydown", (e) => {
  if ($("posters").open) {
    if (e.code === "KeyV" && !e.repeat) $("posters").close();
    return;
  }
  const typing = e.target.closest?.("input,textarea,select") || (e.code === "Space" && e.target.closest?.("button"));
  if (typing || e.metaKey || e.ctrlKey) return;
  if (e.code === "Escape") {
    e.preventDefault();
    if (photoMode) togglePhoto();
    else paused ? closeMenu() : openMenu();
    return;
  }
  if (e.code === "KeyP" && !e.repeat) return togglePhoto();
  if (blocked()) return;
  const action = actions[e.code];
  if (!action && !driving.test(e.code)) return;
  e.preventDefault();
  if (e.repeat) return;
  if (!started) start();
  if (action) action();
  else controls.keys.add(e.code);
});
addEventListener("blur", () => {
  controls.clear();
  if (started && !blocked()) openMenu();
});

// Beside a column X opens the website and V the posters; at a métro X takes the train.
function use(key) {
  if ($("context").dataset.key === key) interact();
  else if (key === "X" && $("site").classList.contains("on")) $("site").click();
}
function interact() {
  if (!started || blocked() || vehicle.state !== "riding" || !vehicle.grounded) return;
  const a = activity(pos.x, pos.z);
  if (a?.posters) {
    paused = true;
    controls.clear();
    hangPosters(document.querySelector("#posters .wall"), pos.x, pos.z);
    $("posters").showModal();
  } else if (a?.to) visit(a.to.exit);
}
$("posters").addEventListener("close", () => {
  paused = false;
  $("context").blur();
});
$("context").onclick = interact;
function offer() {
  const a = vehicle.state === "riding" && vehicle.grounded && speed < 6 && activity(pos.x, pos.z);
  $("context").classList.toggle("on", !!a);
  $("site").classList.toggle("on", !!a?.posters);
  if (a && $("context").dataset.label !== a.text) {
    $("site").hidden = !a.posters;
    $("context").dataset.label = a.text;
    $("context").innerHTML = `<kbd>${a.key}</kbd>` + a.text;
  }
  $("context").dataset.key = a ? a.key : "";
}

function surfaceUnder(v) {
  if (shelter(v.x, v.z)) return { kind: "stone", grip: 1, rolling: 0, wet: 0, rough: 0.05, loose: 0 };
  const y = terrain(v.x, v.z);
  return surfaceAt(v.x, v.z, inPool(v.x, v.z), y, Math.max(y, v.y > y + 0.2 ? v.y : y));
}

const underTyre = (x, y, z) => surfaceUnder({ x, y, z });

function ride(dt) {
  const input = controls.read(dt);
  input.under = underTyre;
  if (!started || paused) {
    if (!paused) traffic(dt, pos);
    return;
  }
  accumulator += dt;
  while (accumulator >= 1 / 120) {
    prior.set(vehicle.x, vehicle.y, vehicle.z);
    prior.q = vehicle.q;
    ground = input.surface = surfaceUnder(vehicle);
    traffic(1 / 120, vehicle);
    const landing = stepVehicle(vehicle, input, 1 / 120, terrain, nearby(vehicle.x, vehicle.z));
    for (const e of dynProps(1 / 120, vehicle)) {
      if (e.vrel > 5) shake = Math.max(shake, 0.05);
      if (e.vrel > 0.6) sound.knock(e.vrel, e.kind, vehicle.x, vehicle.y + 0.3, vehicle.z);
    }
    if (landing && landing.impact > 2.4) {
      shake = Math.max(shake, Math.min(landing.impact * 0.014, 0.16));
      controls.rumble(landing.impact * 0.11, 130);
      particles.land(vehicle, ground, landing.impact);
      sound.land(landing.impact, ground.kind);
    }
    if (crashRider.group.visible) crashRider.step(1 / 120, terrain, nearby(vehicle.x, vehicle.z));
    accumulator -= 1 / 120;
  }
  speed = Math.hypot(vehicle.vx, vehicle.vz);
  if (vehicle.strikeId !== seenStrike) {
    seenStrike = vehicle.strikeId;
    shake = Math.max(shake, Math.min(0.1, 0.012 + vehicle.strike * 0.011));
    controls.rumble(0.12 + vehicle.strike * 0.05, 70);
  }
  if (vehicle.bumpId !== seenBump) {
    seenBump = vehicle.bumpId;
    shake = Math.max(shake, Math.min(0.2, vehicle.bump * 0.018));
    controls.rumble(vehicle.bump * 0.08, 110);
    sound.knock(vehicle.bump, struck());
  }
  if (vehicle.stuck > 0.8) recover();
  if (vehicle.state === "riding") remember(dt);
  else {
    if (vehicle.crashId !== seenCrash) {
      seenCrash = vehicle.crashId;
      rider.visible = false;
      const [vx, vy, vz] = vehicle.thrown,
        aside = fallView.begin(pos, heading) * 1.3;
      crashRider.start(pos, heading, new THREE.Vector3(vx * 0.85 + aside * Math.cos(heading), Math.max(vy, 0) * 0.5 + 2.6, vz * 0.85 - aside * Math.sin(heading)));
    }
    if (vehicle.crashTimer > (input.throttle ? 0.95 : 1.7)) recover();
  }
  particles.ride(vehicle, ground, dt);
  marks(vehicle, terrain, dt, ground);
  rush += ((vehicle.boost && vehicle.grounded ? 1 : 0) - rush) * (1 - Math.exp(-dt * (vehicle.boost ? 3.2 : 1.8)));
}
async function togglePhoto() {
  if (photoBusy) return;
  if (photoMode) {
    photoMode = false;
    visuals.exitPhoto();
    $("photo-panel").hidden = true;
    document.body.classList.remove("photograph");
    return;
  }
  if (paused) closeMenu();
  photoBusy = true;
  controls.clear();
  $("photo-panel").hidden = false;
  document.body.classList.add("photograph");
  $("photo-status").textContent = "Opening the lens…";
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
$("exit-photo").onclick = togglePhoto;
// The system can take the graphics card away. Half the world lives only there, so once
// it is given back, start afresh rather than leave a dead picture.
renderer.domElement.addEventListener("webglcontextlost", () => photoMode && togglePhoto());
renderer.domElement.addEventListener("webglcontextrestored", () => location.reload());
$("save-photo").onclick = () => {
  // The canvas is only readable straight after a frame has been drawn into it.
  visuals.render(() => {}, 0);
  const a = document.createElement("a");
  a.download = "paris-roue-libre.png";
  a.href = renderer.domElement.toDataURL("image/png");
  a.click();
};
// Time is counted from one screen refresh to the next, not from when the script happens to
// run, or the ride trembles. A 120 Hz screen that gets some pictures in time and some a beat
// late stutters too: there, every second refresh is drawn, always.
let drawnAt = 0,
  tickAt = 0,
  quick = 0;
function animate(now) {
  requestAnimationFrame(animate);
  quick += ((now - tickAt < 10.5 ? 1 : 0) - quick) * 0.03;
  tickAt = now;
  if (quick > 0.3 && now - drawnAt < 12.5) return;
  const dt = (now - drawnAt) / 1000;
  drawnAt = now;
  frame(Math.min(Math.max(dt, 0), 0.1));
}
// A flip with plenty of air below opens up for a moment, upside down.
let flow = 1;
function savour(dt) {
  const slow = vehicle.trick?.room > 1.15 && Math.abs(vehicle.trick.left - 3.9) < 1.1;
  flow += ((slow ? 0.42 : 1) - flow) * (1 - Math.exp(-dt * (slow ? 10 : 6)));
  return dt * flow;
}
function frame(dt) {
  if (photoMode || photoBusy) {
    visuals.render((text) => {
      $("photo-status").textContent = text;
    });
    return;
  }
  const now = performance.now() * 0.001;
  dt = savour(dt);
  cloudUniform.value = weather.state.clock;
  ride(dt);
  pose.place(vehicle, prior, started ? accumulator * 120 : 1, pos);
  const turn = vehicle.yaw - heading;
  heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 40));
  if (!paused) {
    if (started) eggs.update(dt, { vehicle, speed, now, night: pavement.nightLight.value, weather: weather.state, satchel: avatar.satchel, camera, sound, shelter });
    life(dt, pos, started ? speed : 0);
    playUpdate(dt, pos);
    city.update(weather.state.clock);
    leaves(dt, vehicle, weather.state.wind, now);
    updateGardens(dt, now, vehicle, weather.state.wind, camera.position);
    particles.update(dt, weather.state);
    dynProps.draw(dt, started ? accumulator * 120 : 1, camera, vehicle, particles, weather.state.wind);
    pose.update(vehicle, dt, now, speed, controls, ground, nearby(vehicle.x, vehicle.z));
  }
  updateTrees(weather.state.clock, weather.state.wind);
  updateLamps(pos);
  updateAds(pos, now);
  daylight.weather = weather.update(dt);
  settle(weather.lying, dt, pos);
  daylight.update(now);
  sunDir.copy(daylight.lightDir);
  if (sunDir.y < 0.1) {
    sunDir.y = 0.1;
    sunDir.normalize();
  }
  sunUniform.value.copy(sunDir);
  particles.sunColor.copy(sun.color).multiplyScalar(sun.intensity * 0.32);
  particles.skyColor.copy(scene.fog.color);
  waterLight.sun.copy(particles.sunColor);
  waterLight.sky.copy(particles.skyColor);

  footShadows(pos);
  shadow(vehicle, terrain(pos.x, pos.z));
  beam(vehicle);
  if (!paused && rider.visible) {
    const [side, front] = pose.loads(vehicle);
    avatar.drape(dt, now, speed + weather.state.wind, pose.act.breath, side, front);
    avatar.animate(pose.act, dt, speed);
  }
  shake *= Math.exp(-dt * 9);
  follow.look = controls.look;
  const watched = fallView.update(vehicle, pos, heading, crashRider.p[2].pos, terrain);
  follow.update(dt, watched, heading + fallView.turn, vehicle, started, cameraMode, rush, shake, now);
  visuals.lens.copy(follow.lens);
  visuals.boost = rush;
  visuals.speedBlur = vehicle.state === "riding" ? THREE.MathUtils.smoothstep(speed, 8, 24) * 0.16 + rush * 0.05 : 0;
  daylight.follow(camera, now);
  weather.draw(dt, now, camera, shelter);
  if (started && !paused) offer();
  sound.update(dt, { vehicle, ground, speed, throttle: controls.throttle, rolling: vehicle.state === "riding" && !paused, camera, weather: weather.state, night: pavement.nightLight.value, paused: paused || !started });
  placeSun(pos);
  visuals.adapt(dt);
  visuals.render(() => {}, dt);
}
addEventListener("resize", () => {
  if (!innerWidth || !innerHeight) return;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  visuals.resize();
});
const spots = {
  parvis: [0, 4, 0],
  chaillot: [1.5, 31, Math.PI / 2],
  place: [0, 72, 0],
  jardins: [0, -71, Math.PI],
  marches: [46, -16, Math.PI],
  kleber: [-91, 147, 1.9],
  concerts: [22.1, 65.9, 1.56],
  metro: [-69.3, 68.3, -Math.PI / 2],
  cafe: [30, 35, Math.PI / 2],
  gallery: [-30, 35, -Math.PI / 2],
  foch: [13, 106, -0.85],
  eylau: [1, 207, 0],
};
for (const button of document.querySelectorAll("[data-spot]"))
  button.onclick = () => {
    closeMenu();
    visit(spots[button.dataset.spot]);
  };
put(spawn.x, spawn.z, spawn.yaw);
const spot = new URLSearchParams(location.search).get("spot");
if (Object.hasOwn(spots, spot)) visit(spots[spot]);
window.__game = {
  obstacles,
  get vehicle() {
    return vehicle;
  },
  get state() {
    return { started, paused, speed, position: pos.toArray(), vehicle };
  },
  controls,
  visit,
  scene,
  renderer,
  visuals,
  camera,
  follow,
  daylight,
  weather,
  sound,
  eggs,
  // Advance the game by hand, for tests in a hidden tab.
  frame,
  jump,
};
labels();
loading.textContent = "Letting the light in…";
daylight.follow(camera, performance.now() * 0.001);
await visuals.warm();
$("loading").classList.add("done");
setTimeout(() => ($("loading").hidden = true), 900);
animate(performance.now());
