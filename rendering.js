import { fogAt } from "./fogbank.js";
import * as THREE from "./vendor/three.module.js";

import { RenderPass } from "./vendor/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "./vendor/jsm/postprocessing/ShaderPass.js";
import { SMAAPass } from "./vendor/jsm/postprocessing/SMAAPass.js";
import { lensShader, LensHistory } from "./lens.js";
import { GroundReflection } from "./reflections.js";
import { Stage } from "./stage.js";
import { SunShadows, SUN_LOOKUP, sunUniforms } from "./shadows.js";
import { drawInRuns } from "./cells.js";
import { Occlusion, Glow, Eye, Develop, Print } from "./post.js";
import { dustMotes } from "./motes.js";
import { Exposure } from "./photo.js";
import { quality } from "./quality.js";

// Solid things first, nearest first, so that what they hide is never shaded.
// Ground, leaves and railings gain most from coming late, and the sky last.
const turn = ({ renderOrder, material: m }) => (renderOrder <= -10 ? 2 : m.alphaTest > 0 || m.userData.ground ? 1 : 0);
function frontToBack(a, b) {
  return a.groupOrder - b.groupOrder || turn(a) - turn(b) || a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id;
}

// Holds the frame rate by trading resolution, in a few fixed steps. Late frames decide, not
// the average: a ride that is late one time in twelve already stutters. A bigger picture is
// only tried after a good while of clean riding, since standing still proves nothing, and the
// size that held is remembered, so the next visit does not start by finding out again.
const STEPS = [0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5];
const WINDOW = 60;
class Pace {
  constructor(most) {
    this.steps = STEPS.filter((s) => s >= quality.minRatio && s < most - 0.04).concat(most);
    this.key = `pace ${innerWidth}x${innerHeight}@${devicePixelRatio}`;
    const kept = this.recall(),
      from = kept ?? Math.min(1, most);
    this.at = Math.max(0, this.steps.findLastIndex((s) => s <= from + 0.001));
    this.ratio = this.steps[this.at];
    this.failed = this.steps.map((s) => (kept && s > kept ? performance.now() : -1e9));
    this.calm = this.bad = 0;
    this.raised = -1e9;
    this.clear();
  }
  clear() {
    this.count = this.late = this.sum = 0;
    this.busy = false;
  }
  // dt: since the last picture. busy: the view has moved, which is when drawing costs most.
  next(dt, busy) {
    // Loading, a hidden tab or a stall says nothing about the drawing.
    if (!dt || dt > 0.12) return false;
    const { budget } = quality,
      ms = dt * 1000,
      now = performance.now();
    this.sum += ms;
    this.late += ms > budget * 1.4;
    this.busy ||= busy;
    if (++this.count < WINDOW) return false;
    const mean = this.sum / WINDOW,
      { late, busy: ridden } = this;
    this.clear();
    if (late > WINDOW / 12 || mean > budget * 1.12) {
      this.calm = 0;
      // One bad second can be anything. Two in a row, or a very bad one, is the drawing.
      // A size taken up a moment ago gets no such benefit of the doubt.
      this.bad += late > WINDOW / 4 || mean > budget * 1.3 || now - this.raised < 9e4 ? 2 : 1;
      if (this.bad < 2 || !this.at) return false;
      this.failed[this.at] = now;
      return this.go(this.at - (mean > budget * 1.6 && this.at > 1 ? 2 : 1));
    }
    this.bad = 0;
    if (late > 1) this.calm = 0;
    else if (ridden) this.calm++;
    const up = this.at + 1;
    if (this.calm < 12 || up >= this.steps.length || now - this.failed[up] < 6e5) return false;
    this.raised = now;
    return this.go(up);
  }
  go(at) {
    this.at = at;
    this.ratio = this.steps[at];
    this.calm = this.bad = 0;
    this.clear();
    try {
      localStorage.setItem(this.key, JSON.stringify([this.ratio, Date.now()]));
    } catch {}
    return true;
  }
  // Forgotten after a day: the machine may have been busy with something else.
  recall() {
    try {
      const [ratio, when] = JSON.parse(localStorage.getItem(this.key));
      return Date.now() - when < 864e5 ? ratio : null;
    } catch {
      return null;
    }
  }
}

export class Visuals {
  constructor(renderer, scene, camera, sun) {
    this.shade = { uniforms: sunUniforms, glsl: SUN_LOOKUP };
    Object.assign(this, { renderer, scene, camera, sun });
    this.photo = null;
    this.pace = new Pace(Math.min(devicePixelRatio, quality.maxRatio));
    drawInRuns(renderer);
    this.stage = new Stage(scene, camera);
    this.shadows = new SunShadows(renderer, this.stage, sun);
    this.reflection = new GroundReflection(renderer, this.stage.flat, camera, quality.mirror);
    // Coverage samples on the geometry only. Everything after works on single pixels.
    this.sceneColor = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(1, 1),
      samples: innerWidth * innerHeight < 3200000 ? Math.min(devicePixelRatio > 1.25 ? 2 : quality.samples, renderer.capabilities.maxSamples || 0) : 0,
    });
    this.mainPass = new RenderPass(this.stage.flat, camera);
    this.dust = dustMotes(scene);
    renderer.setOpaqueSort(frontToBack);
    this.ao = new Occlusion(quality.occlusion);
    this.bloom = new Glow();
    this.eye = new Eye();
    this.develop = new Develop();
    this.smooth = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedInt2101010Type, depthBuffer: false });
    this.smaa = new SMAAPass(1, 1);
    this.smaa.edgesRT.texture.type = this.smaa.weightsRT.texture.type = THREE.UnsignedByteType;
    this.history = new LensHistory();
    this.optics = new ShaderPass(lensShader);
    this.lens = this.optics.uniforms.lens.value;
    this.lens.set(6, 11, 1.08);
    this.print = new Print();
    const depth = this.sceneColor.depthTexture;
    this.ao.uniforms.depths.value = this.develop.uniforms.depths.value = this.print.uniforms.depths.value = depth;
    this.optics.uniforms.tDepth.value = depth;
    // From the lit street to a finished frame, waiting for the lens.
    this.composer = { readBuffer: this.smooth, render: (dt) => this.compose(dt) };
    this.view = new THREE.Matrix4();
    this.viewProj = new THREE.Matrix4();
    this.prevViewProj = new THREE.Matrix4();
    this.inverse = new THREE.Matrix4();
    this.sunWorld = new THREE.Vector3();
    this.camForward = new THREE.Vector3();
    // Where the sun stands in the sky, and where its light (or the moon's) comes from.
    this.sunDirection = new THREE.Vector3(0.79, 0.034, 0.61).normalize();
    this.lightDirection = new THREE.Vector3(0, 1, 0);
    this.shafts = 0;
    this.speedBlur = 0;
    this.boost = 0;
    this.clock = 0;
    this.resize();
  }
  get ratio() {
    return this.pace.ratio;
  }
  set ratio(value) {
    this.pace.ratio = value;
  }
  // Build every shader, and draw everything once out of sight, while the loading
  // screen is up. Otherwise the first look round each corner stalls the ride.
  async warm() {
    const { renderer, scene, camera, stage, shadows, sceneColor } = this;
    camera.updateMatrixWorld();
    renderer.setRenderTarget(sceneColor);
    const ready = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await ready;
    const veil = stage.unveil();
    shadows.update(this.lightDirection);
    this.mainPass.render(renderer, null, sceneColor);
    // The mirror has no multisampling, which to the graphics card is another set of shaders.
    const small = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    renderer.setRenderTarget(small);
    renderer.render(stage.flat, camera);
    renderer.setRenderTarget(null);
    small.dispose();
    veil();
    for (const strip of shadows.strips) strip.stale = true;
    this.render(() => {}, 0);
    this.resetHistory();
  }
  resetHistory() {
    this.history.invalidate();
    this.eye.settled = false;
  }
  resize() {
    const w = Math.max(1, innerWidth),
      h = Math.max(1, innerHeight);
    // In one go: every change of the canvas's size costs a frame.
    this.renderer.setDrawingBufferSize(w, h, this.ratio);
    Object.assign(this.renderer.domElement.style, { width: `${w}px`, height: `${h}px` });
    const { x, y } = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    for (const part of [this.sceneColor, this.ao, this.bloom, this.develop, this.smooth, this.smaa]) part.setSize(x, y);
    this.history.resize(x, y);
    this.reflection.setSize(w, h, this.ratio);
    // An emptied mirror cannot wait for its turn, or the puddles blink black.
    this.reflection.sinceDraw = Infinity;
    this.photo?.setSize(x, y);
  }
  adapt(dt) {
    const { matrixWorld } = this.camera,
      e = matrixWorld.elements,
      v = this.view.elements,
      busy = Math.abs(e[8] - v[8]) + Math.abs(e[10] - v[10]) > 0.003 || Math.hypot(e[12] - v[12], e[14] - v[14]) > 0.03;
    this.view.copy(matrixWorld);
    if (this.pace.next(dt, busy)) this.resize();
  }
  // The still is taken by render(), a frame at a time. See photo.js.
  async enterPhoto(status) {
    this.photo = new Exposure(this.renderer, this.camera, Math.max(1, this.lens.x));
    this.rideRatio = this.ratio;
    this.ratio = Exposure.ratio(innerWidth, innerHeight, this.ratio);
    this.speedBlur = 0;
    this.resize();
    status(this.photo.progress);
    return true;
  }
  exitPhoto() {
    if (!this.photo) return;
    this.photo.close();
    this.photo = null;
    this.ratio = this.rideRatio;
    this.resize();
    this.resetHistory();
  }
  // What the passes need to know about this view.
  prepare(dt) {
    const { camera: cam, ao, develop, optics, print, sun } = this,
      P = cam.projectionMatrix.elements;
    this.viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.inverse.copy(this.viewProj).invert();
    this.clock = (this.clock + dt) % 97;

    const o = ao.uniforms;
    o.lensShape.value.set(1 / P[0], 1 / P[5], P[10], P[14]);
    o.sunView.value.copy(this.lightDirection).transformDirection(cam.matrixWorldInverse);
    o.toWorld.value.setFromMatrix4(cam.matrixWorld);
    o.eye.value.setFromMatrixPosition(cam.matrixWorld);
    o.toSun.value.copy(sun.shadow.matrix);
    o.shafts.value = this.shafts;
    o.contact.value = THREE.MathUtils.clamp(sun.intensity * 0.6, 0, 0.9);

    const d = develop.uniforms;
    d.lensShape.value.copy(o.lensShape.value);
    d.sunView.value.copy(o.sunView.value);
    d.shaftColor.value.set(sun.color.r, sun.color.g, sun.color.b).multiplyScalar(sun.intensity * this.shafts);
    d.exposure.value = this.renderer.toneMappingExposure;
    // Haze hides contact shade before distance does.
    d.murk.value = this.scene.fog.density + fogAt(cam.position.y);
    d.glowStrength.value = this.bloom.strength;
    d.subject.value = this.lens.x;
    d.reprojection.value.multiplyMatrices(this.prevViewProj, this.inverse);
    // Blur length is a fixed shutter, so it does not grow when the frame rate drops.
    const open = this.history.valid && dt < 0.055 && this.speedBlur > 0.025;
    d.shutter.value = open ? this.speedBlur * Math.min(1.6, 1 / 60 / Math.max(dt, 1 / 240)) : 0;

    optics.uniforms.clipRange.value.set(cam.near, cam.far);
    optics.uniforms.reprojection.value.copy(d.reprojection.value);

    const p = print.uniforms,
      facing = cam.getWorldDirection(this.camForward).dot(this.sunDirection);
    this.sunWorld.setFromMatrixPosition(cam.matrixWorld).addScaledVector(this.sunDirection, 1000).project(cam);
    p.sunUv.value.set(this.sunWorld.x * 0.5 + 0.5, this.sunWorld.y * 0.5 + 0.5);
    p.flare.value = THREE.MathUtils.smoothstep(facing, 0.72, 0.93) * Math.min(1, sun.intensity * 0.3);
    p.sunTint.value.set(sun.color.r, sun.color.g, sun.color.b);
    p.boost.value = this.boost;
    p.time.value = this.clock;
  }
  compose(dt) {
    const { renderer, sceneColor, bloom, eye, develop, smaa, smooth } = this,
      u = develop.uniforms;
    bloom.render(renderer, sceneColor);
    u.scene.value = sceneColor.texture;
    u.light.value = this.ao.target.texture;
    u.glow.value = bloom.up[0].texture;
    u.local.value = bloom.up[2].texture;
    u.eye.value = eye.render(renderer, bloom.down[4], dt);
    develop.render(renderer);
    smaa.render(renderer, smooth, develop.target);
  }
  render(status, dt = 0) {
    const { renderer, camera, print, bloom, photo } = this;
    if (photo) {
      status(photo.progress);
      if (photo.done) return photo.show();
      photo.aim();
      // The lens itself blurs here, so the drawn blur stays out of it.
      this.lens.z = 0;
    }
    camera.updateMatrixWorld();
    this.dust(this.sun, this.lightDirection, this.clock, this.sceneColor.height);
    this.stage.walk();
    this.shadows.update(this.lightDirection);
    // The mirror and the middle strip of shadow take turns, so that no picture pays for both.
    this.reflection.update(this.shadows.count % 2 === 0);
    this.mainPass.render(renderer, null, this.sceneColor);
    this.prepare(dt);
    this.ao.render(renderer);
    this.air?.(this.sceneColor, this.sceneColor.depthTexture);
    this.composer.render(dt);
    const frame = this.history.resolve(renderer, this.optics, this.smooth, dt);
    print.uniforms.picture.value = frame.texture;
    print.uniforms.glow.value = bloom.up[1].texture;
    print.render(renderer, photo?.frame);
    this.prevViewProj.copy(this.viewProj);
    if (!photo) return;
    photo.add();
    photo.show();
  }
}
