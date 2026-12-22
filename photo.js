import * as THREE from "./vendor/three.module.js";
import { quad } from "./post.js";
import { phone } from "./quality.js";

// Photo mode is a long exposure of the same picture. The world stands still while
// many frames are taken, each through another point of the lens and another corner
// of the pixel, and averaged. Edges come out clean, what is out of focus melts as
// it does behind real glass, and no frame costs much more than one of the ride.
const FRAMES = phone ? 48 : 128,
  PIXELS = phone ? 2.4e6 : 5.5e6,
  LENS = 0.006; // radius of the opening, in metres

// Evenly spread numbers, however many are taken.
function spread(i, base) {
  let f = 1,
    r = 0;
  for (; i > 0; i = Math.floor(i / base)) r += (f /= base) * (i % base);
  return r;
}
export class Exposure {
  constructor(renderer, camera, focus) {
    Object.assign(this, { renderer, camera, focus });
    this.home = camera.position.clone();
    this.right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    this.up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const type = renderer.extensions.has("EXT_color_buffer_float") ? THREE.FloatType : THREE.HalfFloatType,
      plate = () => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.frame = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.plates = [plate(), plate()];
    // Light adds up as light: squares are close enough to linear.
    this.mix = quad(
      { sum: { value: null }, now: { value: this.frame.texture }, share: { value: 1 } },
      `uniform sampler2D sum,now;uniform float share;varying vec2 vUv;
      void main(){vec3 c=texture2D(now,vUv).rgb;gl_FragColor=vec4(mix(texture2D(sum,vUv).rgb,c*c,share),1.);}`
    );
    // A breath of noise, or smooth skies show the steps of eight bits.
    this.develop = quad(
      { sum: { value: null } },
      `uniform sampler2D sum;varying vec2 vUv;
      void main(){float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;gl_FragColor=vec4(sqrt(texture2D(sum,vUv).rgb)+n/255.,1.);}`
    );
    this.taken = 0;
  }
  // How finely to draw, for a window of this size that is ridden at this scale.
  static ratio(w, h, live) {
    return Math.max(live, Math.min(live * 2, Math.sqrt(PIXELS / (w * h))));
  }
  get done() {
    return this.taken >= FRAMES;
  }
  get progress() {
    return this.done ? "Photo ready · P to return" : `Exposing · ${Math.round((100 * this.taken) / FRAMES)} %`;
  }
  // A new size starts the photo again.
  setSize(w, h) {
    this.taken = 0;
    for (const target of [this.frame, ...this.plates]) target.setSize(w, h);
  }
  // Move to this frame's point of the lens, and lean so that the subject stays put.
  aim() {
    const { camera, focus } = this,
      i = this.taken + 1,
      turn = spread(i, 5) * Math.PI * 2,
      open = Math.sqrt(spread(i, 7)) * LENS,
      x = Math.cos(turn) * open,
      y = Math.sin(turn) * open;
    camera.position.copy(this.home).addScaledVector(this.right, x).addScaledVector(this.up, y);
    camera.updateProjectionMatrix();
    const P = camera.projectionMatrix.elements;
    P[8] -= (P[0] * x) / focus + ((spread(i, 2) - 0.5) * 2.4) / this.frame.width;
    P[9] -= (P[5] * y) / focus + ((spread(i, 3) - 0.5) * 2.4) / this.frame.height;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  add() {
    const [sum, next] = this.plates;
    this.mix.material.uniforms.sum.value = sum.texture;
    this.mix.material.uniforms.share.value = 1 / ++this.taken;
    this.renderer.setRenderTarget(next);
    this.mix.render(this.renderer);
    this.plates.reverse();
  }
  show() {
    this.develop.material.uniforms.sum.value = this.plates[0].texture;
    this.renderer.setRenderTarget(null);
    this.develop.render(this.renderer);
  }
  close() {
    this.camera.position.copy(this.home);
    this.camera.updateProjectionMatrix();
    for (const part of [this.frame, ...this.plates, this.mix.material, this.mix, this.develop.material, this.develop]) part.dispose();
  }
}
