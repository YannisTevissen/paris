import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";
import * as THREE from "../vendor/three.module.js";
import { Weather, parisConditions } from "../weather.js";
import { surfaceAt, pavement } from "../pavement.js";
import { contactAt, projectBody, chairContact, halfTrack } from "../contacts.js";
import { garment, impactRig } from "../articulation.js";
import { createVehicle } from "../physics.js";
import { roomAttributes } from "../glass.js";
import { RideCamera } from "../camera.js";

// Node equivalent of the game's browser import map.
const vendor = new URL("../vendor/three.module.js", import.meta.url).href;
register(
  "data:text/javascript," +
    encodeURIComponent(`
 export function resolve(specifier,ctx,next) {
   return next(specifier==='three'?'${vendor}':specifier,ctx);
 }
`)
);
const { timeTrial, stations, activity, gates, shelter } = await import("../district.js");
const { CrashRider } = await import("../ragdoll.js");
const { GLTFLoader } = await import("../vendor/jsm/loaders/GLTFLoader.js");
const { buildDynamicProps } = await import("../dynprops.js");

test("fixed Paris weather codes distinguish cloud, fog, rain, snow and showers", () => {
  const data = {
    temperature_2m: 9.2,
    wind_speed_10m: 18,
    wind_direction_10m: 133,
    cloud_cover: 94,
    precipitation: 0,
  };
  for (const [code, kind] of [
    [3, "clouds"],
    [45, "fog"],
    [61, "rain"],
    [71, "snow"],
    [81, "rain"],
    [86, "snow"],
    [95, "rain"],
  ]) {
    const sample = parisConditions({ current: { ...data, weather_code: code } });
    assert.equal(sample.kind, kind);
    assert.equal(sample.wind, 5);
    assert.equal(sample.angle, 0);
    assert(!(sample.rain && sample.snow));
  }
  assert.throws(() => parisConditions({ current: { ...data, weather_code: null } }));
});
test("manual sky wins over late Paris fetch and rain leaves a drying, slippery street", async (t) => {
  const sky = Object.create(Weather.prototype);
  Object.assign(sky, { controls: [], ground: 0, mode: "live" });
  let resolve;
  t.mock.method(
    globalThis,
    "fetch",
    () =>
      new Promise((done) => {
        resolve = done;
      })
  );
  const pending = sky.refresh();
  sky.choose("clear");
  sky.state = { ...sky.target, clock: 0 };
  resolve({
    ok: true,
    json: async () => ({
      current: {
        weather_code: 61,
        wind_speed_10m: 18,
        wind_direction_10m: 1,
        precipitation: 2,
        temperature_2m: 6,
        cloud_cover: 90,
      },
    }),
  });
  await pending;
  assert.equal(sky.mode, "clear");
  assert.equal(sky.target.rain, 0);
  sky.update(1);
  const road = () => surfaceAt(0, 26, false, 0.08, 0);
  const dry = road();
  sky.choose("rain");
  for (let i = 0; i < 80; i++) sky.update(0.1);
  assert(road().grip < dry.grip && road().wet > 0.36);
  sky.choose("clear");
  for (let i = 0; i < 30; i++) sky.update(0.1);
  assert(sky.state.rain < 0.01 && road().wet > 0.15);
  sky.choose("dynamic");
  sky.update(111);
  assert(sky.state.rain > 0.7);
  pavement.weatherFilm.value.set(1, 0, 0);
});
test("window illumination does not vary across triangles or depend on camera position", () => {
  const pane = () =>
    roomAttributes(new THREE.PlaneGeometry(1, 2), [73.5, 2, 2, 0], [0, 0, 1, 1]).attributes.aApartment;
  const a = pane();
  assert.deepEqual(a.array, pane().array);
  for (let i = 1; i < a.count; i++) {
    assert.equal(a.getX(i), a.getX(0));
    assert.equal(a.getY(i), a.getY(0));
  }
});
test("the entire tower and wheels fit in chase view and full boost stays below 43°", () => {
  const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.24, 3200),
    rig = new RideCamera(cam, () => 1),
    v = createVehicle();
  function frame(boost = 0) {
    rig.update(1 / 60, new THREE.Vector3(0, 0, 26), Math.PI, v, true, 0, boost, 0, 0);
    cam.updateMatrixWorld();
  }
  frame();
  assert(new THREE.Vector3(0, 299, -760).project(cam).y < 1);
  assert(new THREE.Vector3(0, 0, 26.58).project(cam).y > -1);
  v.vz = -26;
  for (let i = 0; i < 90; i++) frame(1);
  assert(cam.fov < 43 && cam.fov > 40);
});
test("widened wheel track, centre penetration, rounded planters and end of falling body", () => {
  const v = createVehicle(),
    wall = { x: 0.49, z: 26, w: 0.2, d: 4, h: 5 };
  assert(halfTrack > 0.39 && chairContact(v, wall, 0, -1).depth > 0.01);
  const o = { x: 0, z: 0, w: 8, d: 6, h: 4 },
    p = { x: 0, z: 0 };
  assert(projectBody(p, 0.2, 0, 0, [o]));
  assert(!contactAt(p.x, p.z, 0.2, o));
  assert(!contactAt(0.94, 0.94, 0.18, { x: 0, z: 0, radius: 1 }));
  const bike = { x: 0, z: 0, vx: 4, vz: 0 };
  projectBody(bike, 0.28, 1.4, 0, [{ x: 1.75, z: 0, w: 0.34, d: 3, h: 2 }]);
  assert(bike.x < 0 && bike.vx < 0);
});
test("loose objects react along their full length and stay finite after tipping", () => {
  const obs = [],
    scene = new THREE.Scene(),
    run = buildDynamicProps(scene, obs);
  const v = createVehicle();
  Object.assign(v, { x: 58, z: -19, y: 0, vz: -11 });
  let hits = 0;
  for (let i = 0; i < 190; i++) {
    v.z += v.vz / 120;
    hits += run(1 / 120, v).length;
  }
  assert(hits > 0 && v.vz > -11);
  for (const ob of obs) assert(Number.isFinite(ob.x + ob.z + ob.h));
});
test("metro line forms a loop with reachable exits, cafe and gallery are sheltered", () => {
  const visited = new Set();
  let station = stations[0];
  for (let i = 0; i < stations.length; i++) {
    visited.add(station.name);
    station = activity(station.x, station.z).to;
    const [x, z] = station.exit;
    assert(!shelter(x, z));
    assert(!activity(x, z)?.to);
  }
  assert.equal(visited.size, 3);
  assert.equal(station, stations[0]);
  assert(activity(120, 27).cafe && activity(-120, 27).tour && shelter(120, 27));
});
test("only ordered gates finish the timed circuit and award points once", () => {
  const tour = timeTrial(new THREE.Scene());
  tour.start();
  const update = ([x, z]) => tour.step(1, { x, z });
  assert.equal(update(gates[4]).gate, 1);
  let result;
  for (const point of gates) result = update(point);
  assert(result.points > 0);
  assert.equal(result.time, gates.length + 1);
  assert.equal(tour.current, null);
  assert.equal(update(gates.at(-1)), undefined);
  tour.start();
  tour.cancel();
  assert.equal(tour.current, null);
});

// Load the actual bind pose without requesting the browser image decoder.
async function rider() {
  const raw = readFileSync(new URL("../assets/models/people/rider.glb", import.meta.url));
  const end = 20 + raw.readUInt32LE(12),
    g = JSON.parse(raw.subarray(20, end));
  g.materials = g.materials.map(({ name }) => ({ name }));
  const copy = Buffer.from(raw);
  copy.fill(32, 20, end);
  copy.write(JSON.stringify(g), 20, end - 20);
  return (
    await new GLTFLoader().parseAsync(copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength), "")
  ).scene;
}
test("rider cloth deforms and settles, crash animation preserves the skin and finite joint transforms", async () => {
  const body = await rider();
  body.position.set(0, -0.295, -0.04);
  const cloth = garment(body);
  let vertices;
  body.traverse((o) => {
    if (o.material?.name === "m014_body") vertices = o.geometry.attributes.position.array;
  });
  const base = vertices.slice();
  for (let i = 0; i < 15; i++) cloth(1 / 60, i * 0.016, 18, 1, 3);
  const strain = () => Math.max(...vertices.map((x, i) => Math.abs(x - base[i])));
  assert(strain() > 0.0001 && strain() < 0.02);
  for (let i = 0; i < 140; i++) cloth(1 / 60, 0, 0, 0, 0);
  assert(strain() < 0.0001);
  const flex = impactRig(body);
  flex.kick(10);
  flex.step(0.05, new THREE.Vector3(1, 0, 0), 0.3, 1);
  flex.restore();
  const mat = new THREE.MeshBasicMaterial();
  const crash = new CrashRider(new THREE.Scene(), { skin: mat, cloth: mat, pants: mat }, body);
  assert(crash.skin && crash.links.every((l) => !l.mesh.visible));
  crash.start(new THREE.Vector3(), Math.PI, new THREE.Vector3(1, 2, -4));
  for (let i = 0; i < 190; i++) crash.step(1 / 120, () => 0, [{ x: 0, z: -3, w: 20, d: 0.1, h: 4 }]);
  crash.skin.updateMatrixWorld(true);
  crash.skin.traverse((o) => assert(o.matrixWorld.elements.every(Number.isFinite)));
  assert(crash.p.every((p) => p.pos.y >= 0.08 && p.pos.z > -3));
});
