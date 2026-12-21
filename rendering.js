import * as THREE from "./vendor/three.module.js";

import { EffectComposer } from "./vendor/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "./vendor/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "./vendor/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "./vendor/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "./vendor/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "./vendor/jsm/postprocessing/ShaderPass.js";
import { SMAAPass } from "./vendor/jsm/postprocessing/SMAAPass.js";
import { lensShader, LensHistory } from "./lens.js";
import { GroundReflection } from "./reflections.js";
// A restrained display-space grade. Sharpen the midtones after antialiasing,
// limiting overshoot at bright specular edges.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, boost: { value: 0 } },
  vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `uniform sampler2D tDiffuse;uniform float boost;varying vec2 vUv;
 void main(){
  vec2 d=vUv-.5;float r=dot(d,d);
  vec2 px=1./vec2(textureSize(tDiffuse,0));
  vec4 sampleColor=texture2D(tDiffuse,vUv);
  vec3 c=sampleColor.rgb;
  vec3 avg=(texture2D(tDiffuse,vUv+vec2(px.x,0.)).rgb+texture2D(tDiffuse,vUv-vec2(px.x,0.)).rgb
          +texture2D(tDiffuse,vUv+vec2(0.,px.y)).rgb+texture2D(tDiffuse,vUv-vec2(0.,px.y)).rgb)*.25;
  // Depth is log encoded by the lens. Avoid re-sharpening the skyline.
  float detail=1.-smoothstep(.24,.38,sampleColor.a);
  c+=detail*clamp((c-avg)*.19,-.018,.018);
  float l=dot(c,vec3(.2126,.7152,.0722));
  // Soft toe for the very dark upholstery and ironwork. Keep black
  // black while preserving differences between neighbouring dark tones.
  c=mix(vec3(l),c,.974);
  c+=.053*(1.-smoothstep(.15,.55,l))*smoothstep(0.,.16,l);
  c*=mix(vec3(.978,1.,1.029),vec3(1.035,1.,.959),smoothstep(.15,.83,l));
  c+=.015*(1.-smoothstep(0.,.23,l));
  c*=1.-r*(.26+boost*.3);
  gl_FragColor=vec4(clamp(c,0.,1.),1.);
 }`,
};
// Camera motion blur from the depth buffer and last frame's view-projection; the chair and
// anything within a few metres of the lens stay sharp.
const MotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    invViewProj: { value: new THREE.Matrix4() },
    prevViewProj: { value: new THREE.Matrix4() },
    strength: { value: 0 },
    subject: { value: 4 },
    near: { value: 0.15 },
    far: { value: 3200 },
  },
  vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `#include <packing>
 uniform sampler2D tDiffuse,tDepth;uniform mat4 invViewProj,prevViewProj;uniform float strength,subject,near,far;varying vec2 vUv;
 void main(){vec4 base=texture2D(tDiffuse,vUv);if(strength<.002){gl_FragColor=base;return;}
  float d=texture2D(tDepth,vUv).x;vec4 w=invViewProj*vec4(vUv*2.-1.,d*2.-1.,1.);w/=w.w;vec4 p=prevViewProj*w;vec2 prev=p.xy/max(.0001,p.w)*.5+.5;
  vec2 vel=(vUv-prev)*strength*smoothstep(subject+1.,subject+9.,-perspectiveDepthToViewZ(d,near,far));
  vec2 resolution=vec2(textureSize(tDiffuse,0));
  float len=length(vel*resolution);
  // Limit shutter travel to a few pixels and reject depth breaks.
  vel*=smoothstep(.20,.49,abs(vUv.x-.5))*min(1.,min(4.,.004*resolution.y)/max(.0001,len));
  if(length(vel*resolution)<.35){gl_FragColor=base;return;}
  vec3 c=base.rgb;float weight=1.;
  float z=perspectiveDepthToViewZ(d,near,far);
  for(int i=-2;i<=2;i++){
    if(i==0)continue;
    vec2 uv=vUv+vel*float(i)*.25;
    float dz=perspectiveDepthToViewZ(texture2D(tDepth,uv).r,near,far);
    float gate=1.-smoothstep(.018,.09,abs(dz/z-1.));
    c+=texture2D(tDiffuse,uv).rgb*gate;weight+=gate;
  }
  gl_FragColor=vec4(c/weight,base.a);}`,
};
// Crepuscular rays: bright, unoccluded sky is smeared towards the sun's screen position, so
// light shafts pour between facades, trees and the tower at golden hour.
const GodRayShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    sunUv: { value: new THREE.Vector2(0.5, 0.5) },
    strength: { value: 0 },
    tint: { value: new THREE.Color(1, 0.74, 0.48) },
  },
  vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `uniform sampler2D tDiffuse,tDepth;uniform vec2 sunUv;uniform float strength;uniform vec3 tint;varying vec2 vUv;
 float sky(vec2 uv){if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)return 0.;float d=texture2D(tDepth,uv).x;float l=dot(texture2D(tDiffuse,uv).rgb,vec3(.2126,.7152,.0722));return step(.99995,d)*smoothstep(.7,3.2,l);}
 void main(){vec4 base=texture2D(tDiffuse,vUv);if(strength<.001){gl_FragColor=base;return;}vec2 step=(vUv-sunUv)*(.9/34.);vec2 uv=vUv;float light=0.,decay=1.;
  for(int i=0;i<34;i++){uv-=step;light+=sky(uv)*decay;decay*=.962;}gl_FragColor=vec4(base.rgb+tint*light/34.*strength,base.a);}`,
};
export class Visuals {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.photo = false;
    this.tracer = null;
    this.loading = false;
    this.maxRatio = Math.min(devicePixelRatio, 1.5);
    this.ratio = Math.min(this.maxRatio, 1.25);
    this.frameMs = 16;
    this.lastAdjust = performance.now();
    // Preserve the full-resolution beauty depth through the post stack. The
    // half-resolution AO prepass omits cutouts and cannot focus their edges.
    this.sceneColor = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(1, 1),
      // Coverage samples on the geometry pass only. Keep the post stack single-sampled.
      samples: innerWidth >= 900 && innerWidth*innerHeight < 3200000
        ? Math.min(4, renderer.capabilities.maxSamples || 0) : 0,
    });
    this.mainPass = new RenderPass(scene, camera);
    this.composer = new EffectComposer(
      renderer,
      new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
    );
    this.composer.setPixelRatio(1);
    this.composer.renderToScreen = false;
    this.history = new LensHistory();
    this.optics = new ShaderPass(lensShader);
    this.lens = this.optics.uniforms.lens.value;
    this.optics.uniforms.tDepth.value = this.sceneColor.depthTexture;
    this.lens.set(6, 11, 1.08);
    this.ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
    this.ao.blendIntensity = 0.60;
    this.ao.updateGtaoMaterial({
      radius: 0.85,
      distanceExponent: 1.4,
      thickness: .67,
      scale: 1.15,
      samples: 12,
      distanceFallOff: 1,
      screenSpaceRadius: false,
    });
    this.ao.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 5,
      radiusExponent: 1,
      rings: 2,
      samples: 12,
    });
    // Cut-out foliage, railings and decals would print solid quads into the AO buffer.
    const base = this.ao.overrideVisibility.bind(this.ao);
    this.ao.overrideVisibility = () => {
      base();
      scene.traverse((o) => {
        if (
          o.name === "real-paris" ||
          ((o.isMesh || o.isSprite) && (o.material.alphaTest > 0 || o.material.transparent || o.material.alphaMap))
        )
          o.visible = false;
      });
    };
    this.blur = new ShaderPass(MotionBlurShader);
    this.blur.uniforms.tDepth.value = this.sceneColor.depthTexture;
    this.composer.addPass(this.blur);
    this.prevViewProj = new THREE.Matrix4();
    this.viewProj = new THREE.Matrix4();
    this.speedBlur = 0;
    this.boost = 0;
    this.reflection = new GroundReflection(renderer, scene, camera, 0.5);
    renderer.shadowMap.autoUpdate = false;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.28, 0.6, 1.15);
    this.composer.addPass(this.bloom);
    this.rays = new ShaderPass(GodRayShader);
    this.rays.uniforms.tDepth.value = this.sceneColor.depthTexture;
    this.composer.addPass(this.rays);
    this.sunWorld = new THREE.Vector3();
    this.camForward = new THREE.Vector3();
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.smaa = new SMAAPass(innerWidth, innerHeight);
    this.composer.addPass(this.smaa);
    this.grade.renderToScreen = true;
    this.sunDirection = new THREE.Vector3(0.79, 0.034, 0.61).normalize();
    this.resize();
  }
  resetHistory() {
    this.history.invalidate();
  }
  resize() {
    const w = Math.max(1, innerWidth),
      h = Math.max(1, innerHeight);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.composer.setSize(size.x, size.y);
    this.sceneColor.setSize(size.x, size.y);
    this.history.resize(size.x, size.y);
    this.ao.setSize(Math.max(1, Math.round(size.x * 0.5)), Math.max(1, Math.round(size.y * 0.5)));
    this.reflection.setSize(w, h, this.ratio);
    if (this.tracer) {
      this.tracer.updateCamera();
      this.tracer.reset();
    }
  }
  // Hold frame rate by trading resolution, within [0.82, device ratio].
  adapt(dt) {
    if (!dt || dt > 0.15) return;
    this.frameMs = this.frameMs * 0.94 + dt * 1000 * 0.06;
    const now = performance.now();
    if (now - this.lastAdjust < 1500) return;
    this.lastAdjust = now;
    let next = this.ratio;
    // Vsync pins frame time at the refresh interval, so "holding 60" counts as headroom; a level that
    // failed right after a raise becomes the ceiling, which stops the resolution from oscillating.
    if (this.frameMs > 20.5) {
      next = Math.max(0.82, this.ratio - 0.08);
      if (now - (this.raisedAt || 0) < 6000) this.ceiling = this.ratio - 0.05;
      this.good = 0;
    } else if (this.frameMs < 17.4) {
      this.good = (this.good || 0) + 1;
      if (this.good >= 3) {
        next = Math.min(this.maxRatio, this.ceiling ?? this.maxRatio, this.ratio + 0.1);
        this.good = 0;
        if (next > this.ratio) this.raisedAt = now;
      }
    } else this.good = 0;
    if (Math.abs(next - this.ratio) > 0.01) {
      this.ratio = next;
      this.resize();
    }
  }
  async enterPhoto(status) {
    this.loading = true;
    status("Preparing ray-traced scene…");
    try {
      if (!this.renderer.extensions.has("EXT_color_buffer_float"))
        throw new Error("This graphics device does not support the required floating-point render targets.");
      const { WebGLPathTracer } = await import("./vendor/pathtracer.js");
      if (!this.tracer) {
        this.tracer = new WebGLPathTracer(this.renderer);
        this.tracer.bounces = 3;
        this.tracer.tiles.set(3, 3);
        this.tracer.textureSize.set(512, 512);
        this.tracer.renderScale = 0.8;
        this.tracer.filteredGlossyFactor = 0.5;
        this.tracer.minSamples = 1;
        this.tracer.renderDelay = 0;
        this.tracer.fadeDuration = 100;
      }
      const snapshot = this.scene.clone(true);
      const remove = [];
      snapshot.traverse((o) => {
        if (
          !o.visible ||
          (o.isMesh && !o.material.isMeshStandardMaterial && !o.material.isMeshPhysicalMaterial) ||
          (o.isMesh && o.userData.far)
        )
          remove.push(o);
      });
      remove.forEach((o) => o.removeFromParent());
      snapshot.fog = null;
      snapshot.updateMatrixWorld(true);
      this.tracer.setScene(snapshot, this.camera);
      this.photo = true;
      this.loading = false;
      status("Ray tracing · refining light and reflections");
      return true;
    } catch (e) {
      this.loading = false;
      this.photo = false;
      status("Ray tracing unavailable: " + e.message);
      return false;
    }
  }
  exitPhoto() {
    this.resetHistory();
    this.photo = false;
    this.loading = false;
    this.renderer.setRenderTarget(null);
    this.renderer.autoClear = true;
    this.renderer.shadowMap.needsUpdate = true;
  }
  render(status, dt = 0) {
    if (this.photo) {
      this.renderer.shadowMap.needsUpdate = true;
      this.tracer.renderSample();
      status(Math.floor(this.tracer.samples) + " samples · path traced · P to return");
      return;
    }
    this.grade.uniforms.boost.value = this.boost;
    const cam = this.camera;
    cam.updateMatrixWorld();
    this.viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const u = this.blur.uniforms;
    u.invViewProj.value.copy(this.viewProj).invert();
    u.prevViewProj.value.copy(this.prevViewProj);
    u.near.value = cam.near;
    u.far.value = cam.far;
    u.subject.value = this.lens.x;
    const lensUniforms = this.optics.uniforms;
    lensUniforms.clipRange.value.set(cam.near, cam.far);
    lensUniforms.reprojection.value.multiplyMatrices(this.prevViewProj, u.invViewProj.value);
    // Blur length is a fixed shutter, so it does not grow when the frame rate drops.
    u.strength.value = this.speedBlur * Math.min(1.6, 1 / 60 / Math.max(dt, 1 / 240));
    this.blur.enabled = this.history.valid && dt < .055 && this.speedBlur > 0.025;
    // Rays come from the HDRI's own sun (low on the horizon), where the sky glow actually is.
    cam.getWorldDirection(this.camForward);
    const facing = this.camForward.dot(this.sunDirection);
    this.sunWorld.copy(cam.position).addScaledVector(this.sunDirection, 1000).project(cam);
    this.rays.uniforms.sunUv.value.set(this.sunWorld.x * 0.5 + 0.5, this.sunWorld.y * 0.5 + 0.5);
    this.rays.uniforms.strength.value =
      (facing > 0 ? THREE.MathUtils.smoothstep(facing, 0.15, 0.8) * 0.95 : 0) * (this.raysScale ?? 1);
    this.rays.enabled = this.rays.uniforms.strength.value > 0.01;
    this.reflection.update();
    this.renderer.shadowMap.needsUpdate = true;
    this.mainPass.render(this.renderer, null, this.sceneColor);
    this.ao.render(this.renderer, this.composer.readBuffer, this.sceneColor);
    this.composer.render(dt);
    const frame = this.history.resolve(this.renderer, this.optics, this.composer.readBuffer, dt);
    this.grade.render(this.renderer, null, frame);
    this.prevViewProj.copy(this.viewProj);
  }
}
