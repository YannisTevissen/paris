import * as THREE from "./vendor/three.module.js";
import { FullScreenQuad } from "./vendor/jsm/postprocessing/Pass.js";
import { quality } from "./quality.js";

// Sunlight and its shadows.
// Three maps look along the sun: one round the chair, one over the block, one
// over the whole district. The sun is low, so each is a wide, flat strip that
// spends its texels where the ground needs them. What stands still is drawn
// once and kept; what moves is drawn on top. Soft edges come from the distance
// to whatever throws the shadow: crisp under a wheel, wide under a tree crown.
const TOP = 560, // metres towards the sun and away from it
  SPAN = 1120,
  STEADY = 1 - 1.6e-6; // a tenth of a degree, which the sun takes half a minute to cross
export const sunUniforms = {
  sunNear: { value: null },
  sunMid: { value: null },
  sunFar: { value: null },
  sunBlock: { value: null },
  // Per map: middle of the strip, one over its size. Then the texel in metres.
  sunStrip: { value: new Float32Array(12) },
  sunGrain: { value: new Float32Array(3) },
  // The way up, seen along the light.
  sunUp: { value: new Float32Array([0, 1, 0]) },
};

const DISC = Array.from({ length: 12 }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / 12),
    a = i * 2.39996;
  return `vec2(${(r * Math.cos(a)).toFixed(4)},${(r * Math.sin(a)).toFixed(4)})`;
});
const MAPS = `uniform highp sampler2DShadow sunNear,sunMid,sunFar;uniform highp sampler2D sunBlock;
 uniform vec4 sunStrip[3];uniform float sunGrain[3];uniform vec3 sunUp;`;
// One look at the maps, for air and dust rather than surfaces.
export const SUN_LOOKUP = `${MAPS}
 float sunOpen(vec3 p){
  float z=(${TOP.toFixed(1)}-p.z)/${SPAN.toFixed(1)};vec2 b=(p.xy-sunStrip[1].xy)*sunStrip[1].zw,c=(p.xy-sunStrip[2].xy)*sunStrip[2].zw;
  if(max(abs(b.x),abs(b.y))<.49)return texture(sunMid,vec3(b+.5,z));
  return max(abs(c.x),abs(c.y))<.49?texture(sunFar,vec3(c+.5,z)):1.;
 }`;
const SHADE = `
 varying vec3 vSunPlace,vSunFacing;
 ${SUN_LOOKUP}
 const vec2 sunDisc[12]=vec2[12](${DISC.join()});
 float sunDisk(highp sampler2DShadow map,vec4 strip,vec3 p,vec2 slope,float radius,float grain){
  // Every tap follows the plane of the surface, so a wide disc on grazing ground does not shade itself.
  vec2 uv=(p.xy-strip.xy)*strip.zw+.5;float z=(${TOP.toFixed(1)}-p.z-.006-grain*(.35+.8*length(slope)))/${SPAN.toFixed(1)},s=0.;
  for(int i=0;i<12;i++){vec2 o=sunDisc[i]*radius;s+=texture(map,vec3(uv+o*strip.zw,z-dot(slope,o)/${SPAN.toFixed(1)}));}
  return s/12.;
 }
 // Radius of the half shadow, from the mean distance to what stands in the way.
 // The sun is half a degree across; a little more reads better.
 float sunBlur(vec4 strip,vec3 p,vec2 slope,float reach,float grain,float row){
  vec2 uv=(p.xy-strip.xy)*strip.zw+.5;float sum=0.,n=.0001,skip=.12+grain*4.*length(slope);
  for(int i=0;i<8;i++){vec2 o=sunDisc[i+2]*reach;vec2 at=clamp(uv+o*strip.zw,.004,.996);
   float gap=textureLod(sunBlock,vec2(at.x,at.y*.5+row),0.).r-p.z-dot(slope,o);
   float w=smoothstep(skip,skip*2.,gap);sum+=gap*w;n+=w;}
  return sum/n*.0078;
 }
 float sunlight(){
  vec3 n=normalize(vSunFacing);n*=n.z<0.?-1.:1.;
  vec2 slope=-n.xy/max(n.z,.08);
  vec3 p=vSunPlace;
  vec2 a=abs(p.xy-sunStrip[0].xy)*sunStrip[0].zw,b=abs(p.xy-sunStrip[1].xy)*sunStrip[1].zw;
  float near=1.-smoothstep(.455,.49,max(a.x,a.y)),mid=1.-smoothstep(.46,.49,max(b.x,b.y)),lit=0.;
  if(near>0.){
   vec3 q=p+n*sunGrain[0];
   ${
     quality.soft
       ? `float blur=sunBlur(sunStrip[0],q,slope,.42,sunGrain[0],0.);
   // A wide edge is cheaper and smoother from the coarser map.
   float wide=smoothstep(.055,.11,blur),v=0.;
   if(wide<1.)v+=(1.-wide)*sunDisk(sunNear,sunStrip[0],q,slope,clamp(blur,sunGrain[0]*1.5,.11),sunGrain[0]);
   if(wide>0.)v+=wide*sunDisk(sunMid,sunStrip[1],p+n*sunGrain[1],slope,min(blur,.6),sunGrain[1]);
   lit+=near*v;`
       : "lit+=near*sunDisk(sunNear,sunStrip[0],q,slope,sunGrain[0]*2.,sunGrain[0]);"
   }
  }
  if(near<1.&&mid>0.){
   vec3 q=p+n*sunGrain[1];
   float blur=${quality.soft ? "sunBlur(sunStrip[1],q,slope,.7,sunGrain[1],.5)" : "0."};
   lit+=(1.-near)*mid*sunDisk(sunMid,sunStrip[1],q,slope,clamp(blur,sunGrain[1]*1.5,.6),sunGrain[1]);
  }
  float rest=(1.-near)*(1.-mid);
  if(rest>0.){
   vec2 c=abs(p.xy-sunStrip[2].xy)*sunStrip[2].zw;
   lit+=rest*(max(c.x,c.y)>.498?1.:sunDisk(sunFar,sunStrip[2],p+n*sunGrain[2],slope,.4,sunGrain[2]));
  }
  return lit;
 }
 // Sunny ground lights what hangs over it, sunny walls the shaded side of what
 // stands before them. Warm, and only where there is sun a few steps away.
 vec3 sunBounce(){
  vec3 n=normalize(vSunFacing),back=normalize(sunUp*sunUp.z-vec3(0.,0.,1.)),side=cross(sunUp,back),p=vSunPlace+sunUp*1.2+n*.6;
  float open=(sunOpen(p+back*2.)+sunOpen(p-back*7.)+sunOpen(p+side*5.)+sunOpen(p-side*5.))*.25;
  float rise=sunUp.z,ground=rise*(.5-.5*dot(n,sunUp)),wall=sqrt(max(0.,1.-rise*rise))*(.5+.5*dot(n,back))*.2;
  return vec3(1.,.9,.76)*(.42*open*(ground+wall));
 }`;

const C = THREE.ShaderChunk;
C.shadowmap_pars_vertex = C.shadowmap_pars_vertex.replace(
  "varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];",
  "varying vec3 vSunPlace,vSunFacing;"
);
C.shadowmap_vertex = C.shadowmap_vertex.replace(
  /(#if NUM_DIR_LIGHT_SHADOWS > 0\s)[\s\S]*?(#endif)/,
  `$1
   vSunPlace=(directionalShadowMatrix[0]*worldPosition).xyz;
   vSunFacing=mat3(directionalShadowMatrix[0])*shadowWorldNormal;
  $2`
);
C.shadowmap_pars_fragment = C.shadowmap_pars_fragment
  .replace("uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];", "")
  .replace("varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];", SHADE);
C.lights_fragment_begin = C.lights_fragment_begin.replace(/getShadow\( directionalShadowMap[^;]*vDirectionalShadowCoord\[ i \] \)/, "sunlight()");
for (const lib of Object.values(THREE.ShaderLib)) if (lib.uniforms.directionalShadowMap) Object.assign(lib.uniforms, sunUniforms);

function depthTarget(w, h) {
  const target = new THREE.WebGLRenderTarget(w, h, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const depth = (target.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType));
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  // Every material copies its uniforms. They must all read this one map.
  depth.clone = () => depth;
  return target;
}

// One strip of light: its camera, the kept drawing and the live one.
class Strip {
  constructor(slot, w, h, { radius, margin, low, high, smallest, live, every }) {
    Object.assign(this, { slot, w, h, radius, margin, low, high, smallest, every });
    this.kept = depthTarget(w, h);
    this.map = live ? depthTarget(w, h) : this.kept;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, SPAN);
    this.camera.matrixAutoUpdate = this.camera.matrixWorldAutoUpdate = false;
    this.camera.layers.enableAll();
    this.stale = true;
    this.u = this.v = 1e9;
    this.last = -1e9;
  }
  // Where the strip should lie for a point of interest. Moves in whole texels, so edges never crawl.
  aim(axes, focus) {
    const { right, up, dir } = axes,
      sin = dir.y,
      cos = Math.sqrt(1 - sin * sin),
      r = this.radius + this.margin,
      top = r * sin + this.high * cos,
      bottom = -r * sin + this.low * cos,
      u = focus.dot(right),
      v = focus.dot(up) + (top + bottom) / 2;
    if (!this.stale && Math.abs(u - this.u) < this.margin && Math.abs(v - this.v) < this.margin * Math.max(0.2, sin)) return;
    this.stale = true;
    const c = this.camera,
      tu = (2 * r) / this.w,
      tv = (top - bottom) / this.h;
    this.u = Math.round(u / tu) * tu;
    this.v = Math.round(v / tv) * tv;
    c.right = r;
    c.left = -r;
    c.top = (top - bottom) / 2;
    c.bottom = -c.top;
    c.updateProjectionMatrix();
    c.position.copy(right).multiplyScalar(this.u).addScaledVector(up, this.v).addScaledVector(dir, TOP);
    c.matrix.makeBasis(right, up, dir).setPosition(c.position);
    c.matrixWorld.copy(c.matrix);
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    this.grain = Math.max(tu, tv);
    sunUniforms.sunStrip.value.set([this.u, this.v, 1 / (2 * r), 1 / (top - bottom)], this.slot * 4);
    sunUniforms.sunGrain.value[this.slot] = this.grain;
  }
  reaches([x, y, z, r], axes) {
    // Far away nobody misses a shadow, nor sees one outstay its owner.
    if (r === Infinity) return this.slot < 2;
    const c = this.camera,
      u = x * axes.right.x + y * axes.right.y + z * axes.right.z - this.u,
      v = x * axes.up.x + y * axes.up.y + z * axes.up.z - this.v;
    return r > this.smallest && Math.abs(u) < c.right + r && Math.abs(v) < c.top + r;
  }
}

export class SunShadows {
  constructor(renderer, stage, sun) {
    Object.assign(this, { renderer, stage, sun });
    this.axes = { right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0), dir: new THREE.Vector3(0, 0, 0) };
    this.focus = new THREE.Vector3();
    this.look = new THREE.Vector3();
    const { nearMap: n, midMap: m, farMap: f } = quality;
    this.strips = [
      new Strip(0, n, n / 2, { radius: 15, margin: 4.5, low: -2.5, high: 6.5, smallest: 0.02, live: true, every: 1 }),
      new Strip(1, m, m / 2, { radius: 66, margin: 14, low: -7, high: 20, smallest: 0.12, live: true, every: 2 }),
      new Strip(2, f, f / 2, { radius: 300, margin: 10, low: -28, high: 34, smallest: 0.5, live: false, every: 1 }),
    ];
    sunUniforms.sunNear.value = this.strips[0].map.depthTexture;
    sunUniforms.sunMid.value = this.strips[1].map.depthTexture;
    sunUniforms.sunFar.value = this.strips[2].map.depthTexture;
    // Height of the nearest caster over each patch, near map below, block map above.
    this.block = new THREE.WebGLRenderTarget(n / 4, n / 4, {
      format: THREE.RedFormat,
      type: THREE.FloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
    });
    this.block.texture.isRenderTargetTexture = false;
    this.block.texture.clone = () => this.block.texture;
    sunUniforms.sunBlock.value = this.block.texture;
    this.gather = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { depths: { value: null } },
        depthTest: false,
        depthWrite: false,
        vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}",
        fragmentShader: `uniform highp sampler2D depths;uniform ivec2 from;
 void main(){ivec2 p=(ivec2(gl_FragCoord.xy)-from)*ivec2(4,4);float d=1.;
  for(int y=0;y<4;y++)for(int x=0;x<4;x++)d=min(d,texelFetch(depths,p+ivec2(x,y),0).r);
  gl_FragColor=vec4(d>=1.?-9999.:${TOP.toFixed(1)}-d*${SPAN.toFixed(1)});}`,
      })
    );
    this.gather.material.uniforms.from = { value: new THREE.Vector2() };
    sun.shadow.autoUpdate = false;
    sun.shadow.matrix.identity();
    this.frustum = new THREE.Frustum();
    // Three calls this while it draws a scene, when its materials are ready to use.
    // Ours runs only inside update(), drawing an empty scene.
    const map = renderer.shadowMap,
      draw = map.render;
    map.render = () => this.task?.((light, list) => {
      map.autoUpdate = true;
      draw.call(map, [light], list, stage.camera);
    });
    this.empty = new THREE.Scene();
    this.speck = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.list = { visible: true, layers: new THREE.Layers(), children: [] };
    this.lamp = {
      shadow: {
        autoUpdate: true,
        mapSize: new THREE.Vector2(),
        getFrameExtents: () => new THREE.Vector2(1, 1),
        getViewportCount: () => 1,
        getViewport: () => new THREE.Vector4(0, 0, 1, 1),
        updateMatrices() {},
        getFrustum: () => this.frustum,
      },
    };
    this.count = 0;
  }

  // New light direction: every kept map is out of date.
  turn(dir) {
    const { axes } = this;
    if (axes.dir.dot(dir) > STEADY) return;
    axes.dir.copy(dir);
    axes.right.set(0, 1, 0).cross(dir).normalize();
    axes.up.copy(dir).cross(axes.right).normalize();
    this.sun.shadow.matrix.makeBasis(axes.right, axes.up, axes.dir).transpose();
    sunUniforms.sunUp.value.set([axes.right.y, axes.up.y, axes.dir.y]);
    for (const s of this.strips) s.stale = true;
    const flat = Math.hypot(dir.x, dir.z) || 1;
    Object.assign(this.stage.shade, { x: -dir.x / flat, z: -dir.z / flat, length: Math.min(14, (1.8 * flat) / dir.y) });
  }

  update(dir) {
    const { stage, axes, strips } = this;
    this.turn(dir);
    const { camera } = stage;
    camera.getWorldDirection(this.look).setY(0).normalize();
    this.focus.setFromMatrixPosition(camera.matrixWorld);
    this.focus.y -= 1.2;
    strips[2].aim(axes, this.focus.clone().set(0, 0, 40));
    // Aimed only a little ahead: the further ahead, the more a turn of the head redraws.
    // And never two in one picture, unless the light has moved.
    const ahead = this.look.clone();
    strips[0].aim(axes, ahead.multiplyScalar(5).add(this.focus));
    if (!strips[0].stale || strips[1].stale) strips[1].aim(axes, this.look.multiplyScalar(22).add(this.focus));
    const soon = this.count++ < 90;
    for (const s of strips) {
      if (!s.stale && stage.disturbed.some((at) => s.reaches(at, axes))) s.wait = true;
      // Do not redraw the district each time something small is set down.
      if (s.wait && (soon ? this.count % 30 === 5 : this.count - s.last > (s.slot === 2 ? 150 : 6))) s.stale = true;
    }
    stage.disturbed.length = 0;
    const due = strips.filter((s) => s.stale || (s.map !== s.kept && (this.count + s.slot) % s.every === 0));
    if (!due.length) return;
    this.task = (draw) => due.forEach((s) => this.draw(s, draw));
    const old = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.speck);
    this.renderer.render(this.empty, camera);
    this.task = null;
    if (quality.soft) for (const s of due) if (s.slot < 2) this.measure(s);
    this.renderer.setRenderTarget(old);
  }

  draw(s, draw) {
    const { renderer, stage, lamp } = this,
      color = renderer.state.buffers.color,
      clear = renderer.clear,
      { shadow } = lamp;
    shadow.mapSize.set(s.w, s.h);
    shadow.camera = s.camera;
    this.frustum.setFromProjectionMatrix(s.camera.projectionMatrix.clone().multiply(s.camera.matrixWorldInverse));
    color.setMask(false);
    color.setLocked(true);
    if (s.stale) {
      s.stale = s.wait = false;
      s.last = this.count;
      this.list.children = stage.casters(s.camera, s.smallest, false);
      // A building is a shell of single faces: let both sides stop the light.
      for (const o of this.list.children) if (o.material?.shadowSide === null) o.material.shadowSide = THREE.DoubleSide;
      shadow.map = s.kept;
      renderer.clear = () => clear.call(renderer, false, true, false);
      draw(lamp, this.list);
    }
    if (s.map !== s.kept) {
      this.list.children = stage.casters(s.camera, s.smallest, true);
      shadow.map = s.map;
      renderer.clear = () => this.copy(s);
      draw(lamp, this.list);
    }
    renderer.clear = clear;
    color.setLocked(false);
    color.setMask(true);
  }

  // Start the live map from the kept one.
  copy(s) {
    const { renderer } = this,
      gl = renderer.getContext(),
      from = renderer.properties.get(s.kept).__webglFramebuffer;
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    gl.blitFramebuffer(0, 0, s.w, s.h, 0, 0, s.w, s.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }

  // The lit test compares; this pass needs the plain depth of the same texture.
  measure(s) {
    const { renderer, gather, block } = this,
      gl = renderer.getContext(),
      half = block.height / 2,
      depth = s.map.depthTexture;
    const read = (mode, filter) => {
      renderer.state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(depth).__webglTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, mode);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    };
    read(gl.NONE, gl.NEAREST);
    gather.material.uniforms.depths.value = depth;
    gather.material.uniforms.from.value.set(0, s.slot * half);
    block.viewport.set(0, s.slot * half, block.width, half);
    renderer.setRenderTarget(block);
    const { autoClear } = renderer;
    renderer.autoClear = false;
    gather.render(renderer);
    renderer.autoClear = autoClear;
    read(gl.COMPARE_REF_TO_TEXTURE, gl.LINEAR);
  }
}
