import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three.module.js";
import { RideCamera } from "../camera.js";
import { LensHistory } from "../lens.js";
import { glassMaterial } from "../glass.js";
import { createVehicle } from "../physics.js";

function shot(aspect = 16 / 9, clearance = () => 1) {
  const camera = new THREE.PerspectiveCamera(54, aspect, 0.24, 3200);
  const rig = new RideCamera(camera, clearance);
  const pose = new THREE.Vector3(0, 0, 26);
  const vehicle = createVehicle();
  function frame(mode = 0, dt = 1 / 60) {
    rig.update(dt, pose, vehicle.yaw, vehicle, mode >= 0, mode, 0, 0, 0);
    camera.updateMatrixWorld();
  }
  return { camera, rig, pose, vehicle, frame };
}

test("all views hold the rider inside the frame and focus past the front wheels", () => {
  for (const aspect of [16 / 9, 390 / 844]) {
    const { camera, rig, pose, frame } = shot(aspect);
    frame(-1);
    const menu = camera.position.clone();
    frame(-1);
    assert(camera.position.equals(menu));
    for (const mode of [0, 1, 2, 0]) {
      for (let i = 0; i < 160; i++) {
        frame(mode);
        for (const [x, y, z] of [
          [-0.405, 0, 0.54],
          [0.405, 0, 0.54],
          [0, 1.7, -0.04],
        ]) {
          const point = new THREE.Vector3(x, y, z).add(pose);
          const depth = -point.clone().applyMatrix4(camera.matrixWorldInverse).z;
          assert(depth > rig.lens.x * 0.48 && depth < rig.lens.y);
          const ndc = point.project(camera);
          assert(Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1, `mode ${mode}, aspect ${aspect}: ${ndc.toArray()}`);
        }
      }
    }
  }
});

test("orbit is stable in reverse, wraps through pi and extends sharp road with speed", () => {
  const { rig, vehicle, frame } = shot();
  vehicle.vz = 12;
  for (let i = 0; i < 60; i++) frame();
  assert(Math.abs(rig.yaw - Math.PI) < 1e-6);
  vehicle.yaw = -Math.PI + 0.035;
  frame();
  assert(Math.abs(rig.yaw - Math.PI) < 0.035);
  vehicle.vz = -25;
  for (let i = 0; i < 180; i++) frame();
  assert(rig.lens.y > 20 && rig.lens.y > rig.lens.x);
});

test("wall compression is immediate, recovery damped, and tracking agrees at 30 and 120 fps", () => {
  const end = (fps) => {
    let fraction = 0.4;
    const { rig, vehicle, frame, camera } = shot(16 / 9, () => fraction);
    frame();
    assert.equal(rig.boom, 0.4);
    fraction = 1;
    vehicle.vz = -15;
    for (let i = 0; i < fps / 2; i++) frame(2, 1 / fps);
    assert(rig.boom > 0.9 && rig.boom < 1);
    return camera.position;
  };
  assert(end(30).distanceTo(end(120)) < 0.001);
});

test("temporal history never samples the target being written and resets on cuts and resizing", () => {
  const history = new LensHistory();
  const pass = {
    uniforms: { tPrevious: {}, persistence: {} },
    render(_, out) {
      assert.notEqual(out.texture, this.uniforms.tPrevious.value);
    },
  };
  const frame = (dt = 1 / 60) => history.resolve(null, pass, { texture: {} }, dt);
  const a = frame();
  assert.equal(pass.uniforms.persistence.value, 0);
  assert.notEqual(a, frame());
  assert.equal(a.texture, pass.uniforms.tPrevious.value);
  assert(pass.uniforms.persistence.value > 0.5);
  frame(0.1);
  assert.equal(pass.uniforms.persistence.value, 0);
  for (const reset of [() => history.invalidate(), () => history.resize(640, 360)]) {
    reset();
    frame();
    assert.equal(pass.uniforms.persistence.value, 0);
  }
  assert(history.buffers.every((b) => b.width === 640 && b.height === 360));
});

test("room seeds remain constant across each pane in both shader stages", () => {
  const sh = { ...THREE.ShaderLib.standard, uniforms: {} };
  glassMaterial().onBeforeCompile(sh);
  assert.match(sh.vertexShader, /flat out vec4 vRoom/);
  assert.match(sh.fragmentShader, /flat in vec4 vRoom/);
});

test("the garden descent keeps both the road and wheels in frame", async () => {
  const { groundHeight } = await import("../terrain.js");
  const { pose, frame, camera, rig } = shot();
  for (let z = -57; z >= -98; z -= 0.25) {
    pose.set(0, groundHeight(0, z), z);
    rig.elevation = pose.y;
    frame();
    const tyre = new THREE.Vector3(0.405, 0, 0.54).add(pose).project(camera);
    assert(Math.abs(tyre.y) < 0.96);
    assert(camera.position.y > groundHeight(camera.position.x, camera.position.z) + 0.48);
  }
});
