import * as THREE from "./vendor/three.module.js";
import { FullScreenQuad } from "./vendor/jsm/postprocessing/Pass.js";
import { MOST, LIFE } from "./puffs.js";
import { CLOUD, cloudUniform } from "./atmosphere.js";

// Draws dust, mist and haze as one lit volume.
// Every puff is integrated along the line of sight up to whatever stands behind
// it, so nothing cuts hard into the ground, a wheel or the lens. The puffs are
// summed at half size or less, where order does not matter, then laid over the
// picture along its depth edges. Two draws while there is dust, none otherwise.

// Per kind of matter, in the order of puffs.js.
// form:  size of its folds (1/m), how deep they bite, how far they are drawn out
//        along its flight, how finely it is broken up
// light: how far light carries on through it, how white it turns the sun, how
//        much of the sun it sends out again
const LOOKS = [
  { form: [0.95, 0.85, 0, 0], light: [0.6, 0, 0.4] }, // dust
  { form: [0.55, 0.8, 0, 0], light: [0.68, 0, 0.36] }, // haze
  { form: [1.9, 0.8, 0.3, 0.25], light: [0.4, 0, 0.36] }, // sand
  { form: [1.7, 0.75, 0, 0], light: [0.78, 0.5, 0.3] }, // mist
  { form: [2.4, 0.9, 0.9, 0.75], light: [0.8, 0.5, 0.26] }, // sheet of water
  { form: [1.3, 0.8, 0, 0], light: [0.62, 0.2, 0.3] }, // rubber and stone dust
];
const GRID = [72, 36];
const LAMPS = 8;

// The sun's own shadow map as three keeps it. A renderer with maps of its own
// passes its uniforms and its `float sunOpen(vec3)` instead.
export const plainSun = (sun) => ({
  uniforms: {
    sunMap: {
      get value() {
        return sun.shadow.map?.texture ?? null;
      },
    },
  },
  glsl: `#include <packing>
 uniform sampler2D sunMap;
 float sunLit(ivec2 t,float z){return step(z,unpackRGBAToDepth(texelFetch(sunMap,t,0)));}
 float sunOpen(vec3 p){
  if(max(abs(p.x-.5),abs(p.y-.5))>.499)return 1.;
  vec2 at=p.xy*vec2(textureSize(sunMap,0))-.5,f=fract(at);ivec2 t=ivec2(floor(at));float z=p.z-.0003;
  return mix(mix(sunLit(t,z),sunLit(t+ivec2(1,0),z),f.x),mix(sunLit(t+ivec2(0,1),z),sunLit(t+ivec2(1,1),z),f.x),f.y);
 }`,
});

// Folds for the matter to be made of: soft swirls (r), round billows (g) and
// two more fields that bend them (b, a). Wraps round in every direction.
function folds(size = 32) {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lattice = (n) => Float32Array.from({ length: n * n * n }, random);
  const smooth = (values, n) => (x, y, z) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z);
    const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const u = ease(x - i),
      v = ease(y - j),
      w = ease(z - k);
    let sum = 0;
    for (let c = 0; c < 8; c++) {
      const a = c & 1,
        b = (c >> 1) & 1,
        d = c >> 2;
      sum += values[(((k + d) % n) * n + ((j + b) % n)) * n + ((i + a) % n)] * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
    }
    return sum;
  };
  // Distance to the nearest of a scatter of points: the rounded heads of a cloud.
  const billow = (n) => {
    const p = lattice(n * 2).slice(0, n * n * n * 3);
    return (x, y, z) => {
      let near = 9;
      const i = Math.floor(x),
        j = Math.floor(y),
        k = Math.floor(z);
      for (let c = 0; c < 27; c++) {
        const a = i + (c % 3) - 1,
          b = j + (((c / 3) | 0) % 3) - 1,
          d = k + ((c / 9) | 0) - 1,
          at = (((((d + n) % n) * n + ((b + n) % n)) * n + ((a + n) % n)) * 3) | 0;
        near = Math.min(near, (a + p[at] - x) ** 2 + (b + p[at + 1] - y) ** 2 + (d + p[at + 2] - z) ** 2);
      }
      return Math.max(0, 1 - Math.sqrt(near));
    };
  };
  const a4 = smooth(lattice(4), 4),
    a8 = smooth(lattice(8), 8),
    w4 = billow(4),
    w8 = billow(8),
    b4 = smooth(lattice(4), 4),
    c4 = smooth(lattice(4), 4);
  const data = new Uint8Array(size ** 3 * 4);
  for (let z = 0, o = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++, o += 4) {
        const u = x / size,
          v = y / size,
          w = z / size;
        data[o] = 255 * (0.65 * a4(u * 4, v * 4, w * 4) + 0.35 * a8(u * 8, v * 8, w * 8));
        data[o + 1] = 255 * (0.62 * w4(u * 4, v * 4, w * 4) + 0.38 * w8(u * 8, v * 8, w * 8));
        data[o + 2] = 255 * b4(u * 4, v * 4, w * 4);
        data[o + 3] = 255 * c4(u * 4, v * 4, w * 4);
      }
  const map = new THREE.Data3DTexture(data, size, size, size);
  map.wrapS = map.wrapT = map.wrapR = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// The dust as the sun sees it: how much of it lies along each ray, and where.
// It shades the ground, the chair and itself.
class SunGrid {
  constructor() {
    const [w, h] = GRID;
    this.sums = new Float32Array(w * h * 3);
    this.texels = new Uint16Array(w * h * 4);
    this.map = new THREE.DataTexture(this.texels, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
    this.right = new THREE.Vector3();
    this.up = new THREE.Vector3();
    this.frame = new THREE.Vector4(); // corner, one over size
    this.middle = 0;
    this.column = new Float32Array(GRID[0]);
  }
  fill(puffs, sun) {
    const { right, up, sums } = this,
      [w, h] = GRID,
      n = puffs.count;
    right.set(sun.z, 0, -sun.x).normalize();
    up.crossVectors(sun, right);
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9,
      deep = 0;
    for (let i = 0; i < n; i++) {
      const x = puffs.x[i],
        y = puffs.y[i],
        z = puffs.z[i],
        reach = 2.4 * puffs.r[i],
        u = x * right.x + z * right.z,
        v = x * up.x + y * up.y + z * up.z;
      u0 = Math.min(u0, u - reach);
      u1 = Math.max(u1, u + reach);
      v0 = Math.min(v0, v - reach);
      v1 = Math.max(v1, v + reach);
      deep += x * sun.x + y * sun.y + z * sun.z;
    }
    this.middle = deep / n;
    // Whole cells of a few fixed sizes, or the shade would crawl.
    const cell = (span, count) => 0.03 * 1.25 ** Math.ceil(Math.log(span / (count - 3) / 0.03) / Math.log(1.25));
    const cu = cell(u1 - u0, w),
      cv = cell(v1 - v0, h);
    u0 = Math.floor(u0 / cu - 1) * cu;
    v0 = Math.floor(v0 / cv - 1) * cv;
    this.frame.set(u0, v0, 1 / (cu * w), 1 / (cv * h));
    sums.fill(0);
    for (let i = 0; i < n; i++) this.splat(puffs, i, sun, u0, v0, cu, cv);
    const half = THREE.DataUtils.toHalfFloat,
      { texels } = this;
    for (let i = 0, a = 0, b = 0; i < w * h; i++, a += 3, b += 4) {
      texels[b] = half(sums[a]);
      texels[b + 1] = half(sums[a + 1]);
      texels[b + 2] = half(sums[a + 2]);
    }
    this.map.needsUpdate = true;
  }
  splat(p, i, sun, u0, v0, cu, cv) {
    const { right, up, sums, column } = this,
      [w, h] = GRID,
      x = p.x[i],
      y = p.y[i],
      z = p.z[i],
      r2 = p.r[i] * p.r[i];
    const eu = p.ex[i] * right.x + p.ez[i] * right.z,
      ev = p.ex[i] * up.x + p.ey[i] * up.y + p.ez[i] * up.z,
      su = Math.sqrt(r2 + eu * eu + 0.3 * cu * cu) / cu,
      sv = Math.sqrt(r2 + ev * ev + 0.3 * cv * cv) / cv;
    const u = (x * right.x + z * right.z - u0) / cu - 0.5,
      v = (x * up.x + y * up.y + z * up.z - v0) / cv - 0.5,
      d = x * sun.x + y * sun.y + z * sun.z - this.middle,
      amount = (p.mass[i] * p.kind[i].cast) / (6.283 * su * sv * cu * cv);
    const a = Math.max(0, Math.ceil(u - 2.2 * su)),
      b = Math.min(w - 1, Math.floor(u + 2.2 * su)),
      top = Math.min(h - 1, Math.floor(v + 2.2 * sv));
    // The bell ends at nothing, not at a step: under a low sun each step would
    // draw a straight line across the ground.
    for (let k = a; k <= b; k++) column[k] = Math.max(0, 1.1 * Math.exp((-0.5 * (k - u) ** 2) / (su * su)) - 0.1);
    for (let j = Math.max(0, Math.ceil(v - 2.2 * sv)); j <= top; j++) {
      const row = amount * Math.max(0, 1.1 * Math.exp((-0.5 * (j - v) ** 2) / (sv * sv)) - 0.1);
      for (let k = a, o = (j * w + a) * 3; k <= b; k++, o += 3) {
        const t = row * column[k];
        sums[o] += t;
        sums[o + 1] += t * d;
        sums[o + 2] += t * d * d;
      }
    }
  }
}

const SHARED = `
 precision highp float;precision highp int;
 uniform highp sampler2D depths,sunGrid;
 uniform vec2 clip;uniform vec3 eye,ahead,toSun,gridRight,gridUp;uniform vec4 gridFrame;uniform float gridMiddle;uniform mat4 toLight;
 float away(float d){return clip.x*clip.y/(clip.y-d*(clip.y-clip.x));}
 // Ground under a low sun shades itself in stripes unless it is asked a hand's
 // breadth higher.
 vec3 inSun(vec3 p){return (toLight*vec4(p.x,p.y+.12,p.z,1.)).xyz;}
 // Dust between a point and the sun.
 float dustAbove(vec3 p){
  vec2 at=(vec2(dot(p,gridRight),dot(p,gridUp))-gridFrame.xy)*gridFrame.zw;
  if(at.x<0.||at.y<0.||at.x>1.||at.y>1.)return 0.;
  vec3 g=textureLod(sunGrid,at,0.).rgb;
  if(g.r<.0005)return 0.;
  float mean=g.g/g.r,wide=sqrt(max(.01,g.b/g.r-mean*mean)),t=(mean-dot(p,toSun)+gridMiddle)/wide;
  return g.r*(.5+.5*t/sqrt(1.+t*t));
 }`;

const vertex = (shade) => `
 attribute vec4 place,axis,tint,matter;
 uniform vec3 eye;uniform vec4 lampPlace[${LAMPS}],lampBeam[${LAMPS}];uniform vec3 lampGlow[${LAMPS}];uniform int lamps;
 uniform mat4 toLight;
 ${shade.glsl}
 ${CLOUD}
 varying vec3 vAt;
 flat varying vec4 vPlace,vAxis,vTint,vMatter;flat varying vec3 vGlow;flat varying float vCloud,vSky;
 float sunAt(vec2 o){return sunOpen((toLight*vec4(place.x+o.x,place.y+.4,place.z+o.y,1.)).xyz);}
 void main(){
  vPlace=place;vAxis=axis;vTint=tint;vMatter=matter;vCloud=cloudShade((viewMatrix*vec4(place.xyz,1.)).xyz);
  // Where there is no sun for metres around, trees or walls hide much of the sky too.
  vSky=.8+.2*max(max(sunAt(vec2(1.8,0.)),sunAt(vec2(-1.8,0.))),max(sunAt(vec2(0.,1.8)),sunAt(vec2(0.,-1.8))));
  vec3 c=place.xyz-eye;float far=length(c),r=place.w;vec3 dir=c/max(far,.001);
  // A real lens would be wiped. Matter this close only veils the picture.
  vAxis.w*=smoothstep(.35,1.5,far-r*.4);
  // The ellipsoid seen from here: long along the axis, round across it.
  vec3 side=axis.xyz-dir*dot(axis.xyz,dir);float len=length(side);
  vec3 a=len>.001?side/len:normalize(cross(dir,vec3(.3,1.,.1))),b=cross(dir,a);
  // Close by, a ball looks wider than its radius.
  float near=min(2.4,far/sqrt(max(.0001,far*far-6.8*r*r)));
  if(far<2.7*r)near=2.4;
  vec2 size=2.6*near*vec2(sqrt(r*r+len*len),r)*step(.00001,vAxis.w);
  vAt=c+a*position.x*size.x+b*position.y*size.y;
  vGlow=vec3(0.);
  for(int i=0;i<lamps;i++){
   vec3 l=lampPlace[i].xyz-place.xyz;float d=max(.3,length(l)),q=d/lampPlace[i].w;
   float fall=pow(max(0.,1.-q*q*q*q),2.)/(d*d);
   if(lampBeam[i].w>0.)fall*=smoothstep(lampBeam[i].w,lampBeam[i].w+.12,dot(-l/d,lampBeam[i].xyz));
   vGlow+=lampGlow[i]*fall;
  }
  gl_Position=projectionMatrix*viewMatrix*vec4(eye+vAt,1.);
 }`;

const fragment = (shade) => `${SHARED}
 ${shade.glsl}
 uniform highp sampler3D folds;uniform vec3 sunColor,skyColor;uniform vec2 scale;uniform vec4 forms[${LOOKS.length}];uniform vec3 lights[${LOOKS.length}];
 varying vec3 vAt;
 flat varying vec4 vPlace,vAxis,vTint,vMatter;flat varying vec3 vGlow;flat varying float vCloud,vSky;
 float bell(float x){float a=abs(x),q=1.+a*(.278393+a*(.230389+a*(.000972+a*.078108)));q*=q;return sign(x)*(1.-1./(q*q));}
 float carry(float mu,float g){return (1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);}
 void main(){
  float z=away(texelFetch(depths,ivec2(gl_FragCoord.xy*scale),0).r);
  vec3 d=normalize(vAt),p=eye-vPlace.xyz,e=vAxis.xyz;
  float end=z/dot(d,ahead),r2=vPlace.w*vPlace.w,k=1./(r2+dot(e,e));
  // Matter along the ray, a bell curve in every direction, cut off by the scene.
  float ed=dot(e,d),ep=dot(e,p);
  float a=(1.-ed*ed*k)/r2,b=(dot(d,p)-ed*ep*k)/r2,q=(dot(p,p)-ep*ep*k)/r2,mid=-b/a;
  float peak=exp(-.5*(q-b*b/a))-.034;
  if(peak<=0.)discard;
  float s=sqrt(.5*a),share=.5*(bell(s*(end-mid))-bell(s*(.2-mid)));
  float tau=vAxis.w*peak*share*sqrt(k/a)/(6.07*r2);
  if(tau<.0004)discard;
  vec3 at=eye+d*clamp(mid,.2,max(.2,end));
  // Folds travel with the matter and are shared with its neighbours, so the
  // sum still reads as one cloud.
  vec4 form=forms[int(vTint.w)];vec3 look=lights[int(vTint.w)];
  float age=vMatter.w,size=form.x/(1.+age*.22);
  vec3 m=(at-vMatter.xyz)*size;
  // Drops and grains in flight draw streaks.
  vec3 way=normalize(vMatter.xyz+vec3(0.,1e-4,0.));m-=way*dot(m,way)*form.z;
  vec4 bend=texture(folds,m*.37+vec3(0.,-age*.05,0.));
  m+=(bend.rba-.5)*.42;
  vec4 f=texture(folds,m),g=texture(folds,m*2.63+vec3(.3,.1-age*.09,.7));
  float n=f.g*.42+f.r*.3+g.g*.2+g.r*.18;
  // Thin edges are torn away first, the thick of it stays whole.
  float core=clamp(peak*1.1,0.,1.);
  float bite=smoothstep(.34,.62+.16*form.w,n+.13*core);
  tau*=mix(1.,bite*1.75,form.y);
  if(form.w>0.)tau*=mix(1.,smoothstep(.3,.74,texture(folds,m*6.1+.5).r)*2.1,form.w);
  if(tau<.0004)discard;
  // Lit from the sun through the trees, the chair and the rest of the cloud.
  float open=sunOpen(inSun(at)),above=dustAbove(at)*1.15;
  vec4 toward=texture(folds,m+toSun*.09);
  float relief=clamp(1.+(f.g*.6+f.r*.4-toward.g*.6-toward.r*.4)*3.2*form.y,.45,1.7);
  float mu=dot(d,toSun),through=exp(-above);
  float phase=mix(carry(mu,-.18),carry(mu,look.x),.62);
  vec3 sun=mix(sunColor,vec3(dot(sunColor,vec3(.3,.6,.1))),look.y)*open*vCloud;
  // The last part is what sunny ground sends up.
  vec3 light=sun*(look.z*(phase*through+.85*exp(-above*.33))*relief+.08);
  light+=skyColor*vSky*(.5+.16*relief)*(.55+.45*exp(-above*.5))+vGlow;
  gl_FragColor=vec4(light*vTint.rgb*tau,tau);
 }`;

const overlay = (shade) => `${SHARED}
 ${shade.glsl}
 uniform sampler2D cloud;uniform vec2 scale;uniform vec3 lensRight,lensUp;uniform float sunShare;varying vec2 vNdc;
 void main(){
  float raw=texelFetch(depths,ivec2(gl_FragCoord.xy),0).r,z=away(raw);
  vec2 h=gl_FragCoord.xy/scale-.5,f=fract(h);ivec2 p=ivec2(floor(h)),top=textureSize(cloud,0)-1;
  vec4 sum=vec4(0.);float n=0.;
  for(int i=0;i<4;i++){
   ivec2 o=ivec2(i&1,i>>1),c=clamp(p+o,ivec2(0),top);
   float there=away(texelFetch(depths,ivec2((vec2(c)+.5)*scale),0).r);
   float w=(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y)/(.02+abs(there-z)/min(z,there)*6.)+1e-5;
   sum+=texelFetch(cloud,c,0)*w;n+=w;
  }
  sum/=n;
  float a=1.-exp(-sum.a),keep=1.;
  vec3 c=sum.a>1e-5?sum.rgb/sum.a:vec3(0.);
  if(raw<1.&&sunShare>.01){
   vec3 at=eye+(ahead+vNdc.x*lensRight+vNdc.y*lensUp)*z;
   float above=dustAbove(at);
   if(above>.004)keep=1.-sunShare*(1.-exp(-above*1.15))*sunOpen(inSun(at));
  }
  if(a+1.-keep<.002)discard;
  gl_FragColor=vec4(c*a,1.-(1.-a)*keep);
 }`;

export class Veil {
  // `coarse`: pixels of the picture to one of the cloud.
  constructor(shade, coarse = 2) {
    this.coarse = coarse;
    this.grid = new SunGrid();
    const shared = (this.shared = {
      depths: { value: null },
      sunGrid: { value: this.grid.map },
      cloudTime: cloudUniform,
      clip: { value: new THREE.Vector2() },
      eye: { value: new THREE.Vector3() },
      ahead: { value: new THREE.Vector3() },
      toSun: { value: new THREE.Vector3(0, 1, 0) },
      gridRight: { value: this.grid.right },
      gridUp: { value: this.grid.up },
      gridFrame: { value: this.grid.frame },
      gridMiddle: { value: 0 },
      toLight: { value: new THREE.Matrix4() },
      scale: { value: new THREE.Vector2(2, 2) },
      ...shade.uniforms,
    });
    this.lamps = {
      lampPlace: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },
      lampBeam: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },
      lampGlow: { value: Array.from({ length: LAMPS }, () => new THREE.Color()) },
      lamps: { value: 0 },
    };
    this.half = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    const g = (this.geometry = new THREE.InstancedBufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    this.rows = {};
    for (const k of ["place", "axis", "tint", "matter"])
      g.setAttribute(k, (this.rows[k] = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage)));
    const cloud = new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        ...this.lamps,
        folds: { value: folds() },
        sunColor: { value: new THREE.Color() },
        skyColor: { value: new THREE.Color() },
        forms: { value: LOOKS.map((l) => new THREE.Vector4(...l.form)) },
        lights: { value: LOOKS.map((l) => new THREE.Vector3(...l.light)) },
      },
      vertexShader: vertex(shade),
      fragmentShader: fragment(shade),
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
    });
    this.light = cloud.uniforms;
    this.mesh = new THREE.Mesh(g, cloud);
    this.mesh.frustumCulled = false;
    this.over = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: {
          ...shared,
          cloud: { value: this.half.texture },
          lensRight: { value: new THREE.Vector3() },
          lensUp: { value: new THREE.Vector3() },
          sunShare: { value: 0 },
          frame: { value: new THREE.Vector4() },
        },
        vertexShader: `uniform vec4 frame;varying vec2 vNdc;void main(){vNdc=mix(frame.xy,frame.zw,position.xy*.5+.5);gl_Position=vec4(vNdc,0.,1.);}`,
        fragmentShader: overlay(shade),
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        // Alpha may hold how much of a pixel the corners can darken: not dust.
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      })
    );
    this.clear = new THREE.Color();
    this.v = new THREE.Vector4();
    this.m = new THREE.Matrix4();
  }

  // Street lamps and the chair's own beam, once it is dark enough to matter.
  lit(lights) {
    const { lampPlace, lampBeam, lampGlow, lamps } = this.lamps;
    let n = 0;
    for (const l of lights) {
      if (n === LAMPS || !(l.intensity > 0.05) || !l.visible) continue;
      const e = l.matrixWorld.elements;
      lampPlace.value[n].set(e[12], e[13], e[14], l.distance || 40);
      lampBeam.value[n].set(0, 0, 0, 0);
      if (l.isSpotLight) {
        const t = l.target.matrixWorld.elements,
          x = t[12] - e[12],
          y = t[13] - e[13],
          z = t[14] - e[14],
          k = 1 / Math.hypot(x, y, z);
        lampBeam.value[n].set(x * k, y * k, z * k, Math.cos(l.angle));
      }
      // As much as a white sphere of matter sends each way.
      lampGlow.value[n++].copy(l.color).multiplyScalar(l.intensity * 0.09);
    }
    lamps.value = n;
  }

  // The part of the picture that dust or its shadow can touch, in -1 to 1.
  reach(puffs, camera, sun, low) {
    const { v, m } = this,
      out = this.over.material.uniforms.frame.value.set(1, 1, -1, -1);
    m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const px = camera.projectionMatrix.elements[0],
      py = camera.projectionMatrix.elements[5];
    const add = (x, y, z, r) => {
      v.set(x, y, z, 1).applyMatrix4(m);
      if (v.w < r + 0.3) return out.set(-1, -1, 1, 1);
      const w = 1 / v.w;
      out.x = Math.min(out.x, (v.x - r * px) * w);
      out.y = Math.min(out.y, (v.y - r * py) * w);
      out.z = Math.max(out.z, (v.x + r * px) * w);
      out.w = Math.max(out.w, (v.y + r * py) * w);
    };
    for (let i = 0; i < puffs.count; i++) {
      const x = puffs.x[i],
        y = puffs.y[i],
        z = puffs.z[i],
        r = 2.6 * Math.hypot(puffs.r[i], puffs.ex[i], puffs.ey[i], puffs.ez[i]);
      add(x, y, z, r);
      if (!low) continue;
      const long = Math.min(9, (y - puffs.floor[i] + r) / sun.y);
      add(x - sun.x * long, y - sun.y * long, z - sun.z * long, r);
    }
    out.set(Math.max(-1, out.x), Math.max(-1, out.y), Math.min(1, out.z), Math.min(1, out.w));
    return out.z > out.x && out.w > out.y;
  }

  upload(puffs) {
    const { place, axis, tint, matter } = this.rows,
      p = puffs;
    for (let i = 0, o = 0; i < p.count; i++, o += 4) {
      place.array[o] = p.x[i];
      place.array[o + 1] = p.y[i];
      place.array[o + 2] = p.z[i];
      place.array[o + 3] = p.r[i];
      axis.array[o] = p.ex[i];
      axis.array[o + 1] = p.ey[i];
      axis.array[o + 2] = p.ez[i];
      // Ease out of nothing and into nothing.
      const thick = p.thickness(i);
      axis.array[o + 3] = p.mass[i] * Math.min(1, (thick - 0.002) * 140) * Math.min(1, 0.35 + p.age[i] * 14, LIFE - p.age[i]);
      tint.array[o] = p.cr[i];
      tint.array[o + 1] = p.cg[i];
      tint.array[o + 2] = p.cb[i];
      tint.array[o + 3] = p.kind[i].look;
      matter.array[o] = p.x[i] - p.bx[i];
      matter.array[o + 1] = p.y[i] - p.by[i];
      matter.array[o + 2] = p.z[i] - p.bz[i];
      matter.array[o + 3] = p.age[i];
    }
    for (const row of [place, axis, tint, matter]) {
      row.clearUpdateRanges();
      row.addUpdateRange(0, p.count * 4);
      row.needsUpdate = true;
    }
    this.geometry.instanceCount = p.count;
  }

  // `target` holds the lit scene in linear light, `depth` its depth.
  draw(renderer, camera, target, depth, puffs, { sun, sunColor, skyColor, matrix, lights }) {
    if (!puffs.count) return;
    const { shared, light, over, half, grid } = this,
      e = camera.matrixWorld.elements,
      P = camera.projectionMatrix.elements,
      u = over.material.uniforms;
    const shine = Math.max(sunColor.r, sunColor.g, sunColor.b);
    if (!this.reach(puffs, camera, sun, shine > 0.05)) return;
    half.setSize(Math.max(1, (target.width / this.coarse) | 0), Math.max(1, (target.height / this.coarse) | 0));
    shared.scale.value.set(target.width / half.width, target.height / half.height);
    grid.fill(puffs, sun);
    this.upload(puffs);
    this.lit(lights);
    shared.depths.value = depth;
    shared.clip.value.set(camera.near, camera.far);
    shared.eye.value.set(e[12], e[13], e[14]);
    shared.ahead.value.set(-e[8], -e[9], -e[10]);
    shared.toSun.value.copy(sun);
    shared.gridMiddle.value = grid.middle;
    shared.toLight.value.copy(matrix);
    light.sunColor.value.copy(sunColor);
    light.skyColor.value.copy(skyColor);
    u.lensRight.value.set(e[0], e[1], e[2]).multiplyScalar(1 / P[0]);
    u.lensUp.value.set(e[4], e[5], e[6]).multiplyScalar(1 / P[5]);
    // What level ground would lose if the sun went out.
    const direct = shine * Math.max(0.05, sun.y),
      sky = Math.max(skyColor.r, skyColor.g, skyColor.b);
    u.sunShare.value = direct / (direct + sky * 0.62);

    const auto = renderer.autoClear,
      alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clear);
    renderer.autoClear = false;
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(half);
    renderer.clear(true, false, false);
    renderer.render(this.mesh, camera);
    renderer.setClearColor(this.clear, alpha);
    renderer.setRenderTarget(this.surface(renderer, target));
    over.render(renderer);
    renderer.autoClear = auto;
  }
  // A target with several samples per pixel cannot be drawn on again while its
  // depth is being read. A second frame round the same picture can.
  surface(renderer, target) {
    if (!target.samples) return target;
    const gl = renderer.getContext(),
      { properties } = renderer,
      picture = properties.get(target.texture).__webglTexture;
    this.frame ??= new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.frame.viewport.set(0, 0, target.width, target.height);
    this.frame.scissor.copy(this.frame.viewport);
    if (this.picture !== picture) {
      const own = properties.get(this.frame);
      own.__webglFramebuffer ??= gl.createFramebuffer();
      renderer.state.bindFramebuffer(gl.FRAMEBUFFER, own.__webglFramebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
      this.picture = picture;
    }
    return this.frame;
  }
}
