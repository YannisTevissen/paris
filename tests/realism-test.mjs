import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three.module.js";
import { createVehicle, stepVehicle } from "../physics.js";
import { rotateWheels } from "../effects.js";
import { wetness, surfaceAt, bakeLights, pavement } from "../pavement.js";
import { streetLights, ridingLights } from "../lighting.js";
import { groundHeight } from "../terrain.js";
import { applyClouds, cloudUniform } from "../atmosphere.js";

const dt = 1 / 120,
  flat = () => 0;
test("stopped chair reacts to oncoming traffic but not a receding car", () => {
  const hit = (vx) => {
    const v = createVehicle();
    stepVehicle(v, {}, dt, flat, [{ x: -1.3, z: 26, w: 2, d: 1.75, h: 1.6, vx }]);
    return v;
  };
  const toward = hit(11),
    away = hit(-11);
  assert(toward.vx > 10 && toward.health < 100);
  assert.equal(away.vx, 0);
  assert.equal(away.health, 100);
});
test("a narrow opening fits the chair along its length, not sideways", () => {
  const v = createVehicle(),
    wall = { x: 0.53, z: 26, w: 0.2, d: 4, h: 1 };
  stepVehicle(v, {}, dt, flat, [wall]);
  assert.equal(v.x, 0);
  v.yaw = Math.PI / 2;
  stepVehicle(v, {}, dt, flat, [wall]);
  assert(v.x < -0.14);
});
test("grip, spray and reflected pavement use the same wetness samples", () => {
  let wet, dry;
  for (let z = 28; z >= -20; z -= 0.25) {
    const surface = surfaceAt(0, z, false, 0.08, 0);
    assert.equal(surface.wet, wetness(0, z));
    if (surface.wet === 1) wet = surface;
    if (surface.wet === 0) dry = surface;
  }
  assert(wet && dry);
  assert(wet.grip < dry.grip);
  const stop = (surface) => {
    const v = createVehicle();
    v.vz = -14;
    for (let i = 0; i < 300 && v.vz < 0; i++) stepVehicle(v, { throttle: -1, surface }, dt, flat);
    assert(v.vz >= 0);
    return 26 - v.z;
  };
  assert(stop(wet) > stop(dry) + 0.7);
  assert.equal(surfaceAt(0, 26, false, 0.08, 1.5).wet, 0);
  const w = wetness(0, 26);
  bakeLights([{ x: 0, z: 26 }]);
  assert.equal(wetness(0, 26), w);
});
test("banked terrain rolls the chassis and a downhill landing reduces impact", () => {
  const v = createVehicle();
  for (let i = 0; i < 90; i++) stepVehicle(v, {}, dt, (x) => x * 0.08);
  assert(Math.abs(v.roll) > 0.06);
  const impact = (grade) => {
    const s = Object.assign(createVehicle(), { y: 0.005, grounded: false, vz: -10, vy: -5 });
    const result = stepVehicle(s, {}, dt, (x, z) => (z - 26) * grade);
    return result.impact;
  };
  assert(impact(0.2) < impact(0));
  assert(impact(0) < impact(-0.2));
  assert(groundHeight(0, 96) < 0);
});
test("kerbs do not inject launch speed, ramp exits conserve energy", () => {
  const s = Object.assign(createVehicle(), { z: 1, vz: -7 });
  for (let i = 0; i < 60; i++) {
    stepVehicle(s, {}, dt, (_, z) => (z < 0 ? 0.14 : 0));
    assert(Math.abs(s.vy) < 0.1);
  }
  const ramp = (_, z) => (z < 0 || z >= 3 ? 0 : z * 0.5);
  ramp.smooth = () => true;
  Object.assign(s, { z: 0.01, y: 0.005, vz: 12, vy: 6, yaw: 0 });
  for (let i = 0; i < 120 && s.grounded; i++) stepVehicle(s, {}, dt, ramp);
  assert(!s.grounded && s.vy > 3);
  assert(Math.hypot(s.vz, s.vy) < Math.hypot(12, 6));
});
test("propulsion wheels counter-rotate when turning on the spot and reverse together", () => {
  const wheels = [-0.275, 0.275].map((x) => ({ position: { x }, rotation: { x: 0 }, userData: { r: 0.175 } }));
  const v = createVehicle();
  v.yawRate = 1.6;
  rotateWheels(wheels, [], v, dt);
  assert(wheels[0].rotation.x > 0 && wheels[1].rotation.x < 0);
  v.yawRate = 0;
  v.vz = 2;
  rotateWheels(wheels, [], v, dt);
  assert(wheels.every((w) => w.rotation.x < 0));
});
test("lamp slots follow the camera, headlight and brake react independently", () => {
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera();
  const follow = streetLights(scene, [
    { x: 1, z: 0 },
    { x: 120, z: 0 },
  ]);
  const lights = scene.children.filter((o) => o.isPointLight);
  for (let i = 0; i < 20; i++) follow(camera, i * 0.1, 1);
  assert(lights.some((l) => l.intensity > 35));
  assert(lights.filter((l) => l.intensity > 0).length < lights.length);
  follow(camera, 2, 0);
  assert(lights.every((l) => l.intensity === 0));
  const rig = new THREE.Group(),
    material = new THREE.MeshStandardMaterial();
  material.name = "tail";
  rig.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  const update = ridingLights(rig),
    s = createVehicle();
  update(s);
  const base = material.emissiveIntensity;
  pavement.nightLight.value = 1;
  s.braking = true;
  update(s);
  assert(material.emissiveIntensity > base && rig.children.find((l) => l.isSpotLight).intensity > 0);
});

test("wet and dry material patches preserve GLSL directive boundaries", async () => {
  const { enhance } = await import("../materials.js");
  for (const reflect of [true, false]) {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    enhance(new THREE.MeshStandardMaterial(), { reflect, wet: 0.2 }).onBeforeCompile(shader);
    assert.doesNotMatch(shader.fragmentShader, /#(?:endif|else)\S/);
    assert.equal(!!shader.uniforms.streetMap, reflect);
  }
});

test("cloud shadows preserve separate programs for daytime haze, night lighting and the chair", () => {
  const scene = new THREE.Scene();
  const day = new THREE.MeshBasicMaterial(),
    night = new THREE.MeshBasicMaterial();
  day.onBeforeCompile = (s) => {
    s.uniforms.haze = { value: 0.2 };
  };
  night.onBeforeCompile = (s) => {
    s.uniforms.beacon = { value: 1 };
  };
  const frame = new THREE.MeshStandardMaterial(),
    seat = new THREE.MeshStandardMaterial();
  seat.name = "leather";
  for (const m of [day, night, frame, seat]) scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), m));
  ridingLights(scene);
  applyClouds(scene);
  assert.notEqual(day.customProgramCacheKey(), night.customProgramCacheKey());
  assert.notEqual(frame.customProgramCacheKey(), seat.customProgramCacheKey());
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  seat.onBeforeCompile(shader);
  assert.equal(shader.uniforms.cloudTime, cloudUniform);
  assert.equal(shader.uniforms.skyFill, pavement.nightLight);
  assert.match(shader.fragmentShader, /edgeLight/);
});
