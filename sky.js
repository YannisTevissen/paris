import * as THREE from "./vendor/three.module.js";
import { HAZE, hazeUniforms } from "./haze.js";
// A scattering atmosphere and raymarched clouds. Both are baked into maps of
// the upper hemisphere: the air in one go, the clouds a strip per frame, so a
// volumetric sky costs two texture reads while riding.
// Distances are in kilometres. v is the square root of elevation, which gives
// the horizon, where we actually look, most of the resolution.
const R = 6371,
  TOP = 6431;
const RAY = [5.8e-3, 13.5e-3, 33.1e-3],
  OZONE = [0.65e-3, 1.88e-3, 0.085e-3],
  SUN = 21;

// CPU twin of the scattering shader, for the light that falls on the scene.
function shell(y, dy, radius) {
  const b = y * dy,
    c = y * y - radius * radius,
    d = b * b - c;
  return d < 0 ? -1 : -b + Math.sqrt(d);
}
const density = (h, mie) => [Math.exp(-h / 8), mie * Math.exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)];
function depth(y, dy, mie, n = 24) {
  const end = shell(y, dy, TOP),
    sum = [0, 0, 0];
  if (dy < 0 && y * y * (1 - dy * dy) < (R - 0.5) * (R - 0.5)) return [1e3, 1e3, 1e3];
  let last = 0;
  for (let i = 1; i <= n; i++) {
    const t = end * (i / n) ** 2,
      m = (t + last) / 2,
      h = Math.max(0, Math.sqrt(y * y + m * m + 2 * y * dy * m) - R),
      d = density(h, mie);
    for (let k = 0; k < 3; k++) sum[k] += d[k] * (t - last);
    last = t;
  }
  return sum;
}
const transmit = (o) => [0, 1, 2].map((k) => Math.exp(-(RAY[k] * o[0] + 4.4e-3 * o[1] + OZONE[k] * o[2])));
export function sunTransmittance(sinAlt, mie = 1, height = 0) {
  return transmit(depth(R + 0.06 + height, sinAlt, mie));
}
export function skyRadiance(dir, sun, mie = 1) {
  const y0 = R + 0.06,
    end = shell(y0, Math.max(0.004, dir.y), TOP),
    mu = dir.dot(sun),
    out = [0, 0, 0],
    acc = [0, 0, 0];
  const pr = (3 / (16 * Math.PI)) * (1 + mu * mu),
    g = 0.78,
    pm = ((3 / (8 * Math.PI)) * (1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5));
  let last = 0;
  const n = 18;
  for (let i = 1; i <= n; i++) {
    const t = end * (i / n) ** 2,
      ds = t - last,
      m = (t + last) / 2;
    last = t;
    const y = y0 + Math.max(0.004, dir.y) * m,
      x = Math.sqrt(1 - dir.y * dir.y) * m,
      r = Math.hypot(x, y),
      d = density(Math.max(0, r - R), mie);
    for (let k = 0; k < 3; k++) acc[k] += d[k] * ds;
    const up = (y * sun.y + (x * (dir.x * sun.x + dir.z * sun.z)) / Math.max(0.001, Math.hypot(dir.x, dir.z))) / r;
    const s = transmit(depth(r, up, mie, 10)),
      v = transmit(acc),
      day = Math.min(1, Math.max(0, sun.y * 5 + 0.62));
    for (let k = 0; k < 3; k++) {
      const single = s[k] * (RAY[k] * d[0] * pr + 4e-3 * d[1] * pm);
      const multi = (0.022 * day * day + 0.03 * s[k]) * (RAY[k] * d[0] + 4e-3 * d[1]);
      out[k] += SUN * v[k] * (single + multi) * ds;
    }
  }
  return out;
}

const DIRECTION = `
 vec3 domeDir(vec2 uv){float e=uv.y*uv.y*1.5707963,a=(uv.x-.5)*6.2831853;return vec3(sin(a)*cos(e),sin(e),cos(a)*cos(e));}
 vec2 domeUv(vec3 d){return vec2(atan(d.x,d.z)/6.2831853+.5,sqrt(asin(clamp(d.y,0.,1.))/1.5707963));}`;
const PLAIN = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
const AIR = `varying vec2 vUv;uniform vec3 sun;uniform float mie;${DIRECTION}
 const float R=6371.,TOP=6431.;const vec3 RAY=vec3(5.8e-3,13.5e-3,33.1e-3),OZONE=vec3(.65e-3,1.88e-3,.085e-3);
 float shell(vec3 p,vec3 d,float r){float b=dot(p,d),c=dot(p,p)-r*r;return -b+sqrt(max(0.,b*b-c));}
 vec3 density(float h){return vec3(exp(-h/8.),mie*exp(-h/1.2),max(0.,1.-abs(h-25.)/15.));}
 vec3 transmit(vec3 o){return exp(-(RAY*o.x+4.4e-3*o.y+OZONE*o.z));}
 vec3 toSun(vec3 p){float b=dot(p,sun);if(b<0.&&dot(p,p)-b*b<(R-.5)*(R-.5))return vec3(0.);
  float end=shell(p,sun,TOP),last=0.;vec3 o=vec3(0.);for(int i=1;i<=12;i++){float t=end*pow(float(i)/12.,2.);o+=density(max(0.,length(p+sun*(t+last)*.5)-R))*(t-last);last=t;}return transmit(o);}
 void main(){vec3 d=domeDir(vUv);d.y=max(d.y,.004);d=normalize(d);vec3 p=vec3(0.,R+.06,0.);float end=shell(p,d,TOP),last=0.,mu=dot(d,sun),g=.78;
  float pr=3./(16.*3.14159)*(1.+mu*mu),pm=3./(8.*3.14159)*(1.-g*g)*(1.+mu*mu)/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  float day=clamp(sun.y*5.+.62,0.,1.);vec3 acc=vec3(0.),sum=vec3(0.);
  for(int i=1;i<=28;i++){float t=end*pow(float(i)/28.,2.),ds=t-last;vec3 q=p+d*(t+last)*.5;last=t;vec3 n=density(max(0.,length(q)-R));acc+=n*ds;vec3 s=toSun(q);
   vec3 scatter=RAY*n.x+4e-3*n.y;sum+=transmit(acc)*(s*(RAY*n.x*pr+4e-3*n.y*pm)+(.022*day*day+.03*s)*scatter)*ds;}
  gl_FragColor=vec4(sum*${SUN.toFixed(1)},1.);}`;

const CLOUDS = `varying vec2 vUv;uniform highp sampler3D noise;uniform sampler2D air;uniform vec3 sun,sunLight,skyLight,groundLight;uniform float cover,rain;uniform vec2 drift;${DIRECTION}
 const float R=6371.;const float LOW=1.05,HIGH=3.5;
 float shell(float y,float dy,float r){float b=y*dy;return -b+sqrt(max(0.,b*b-y*y+r*r));}
 float remap(float v,float a,float b){return clamp((v-a)/(b-a),0.,1.);}
 float cloud(vec3 p,float h,bool fine){
  vec2 q=p.xz+drift;
  float field=texture(noise,vec3(q*.021,.13)).b*.68+texture(noise,vec3(q*.057,.61)).b*.32;
  // Broad gaps and towers instead of an even spread of puffs.
  float local=clamp(cover*1.35-.1+(field-.5)*mix(2.9,.5,smoothstep(.4,1.,cover)),0.,1.);
  if(local<=.01)return 0.;
  float tall=mix(.22,1.,smoothstep(.25,.95,local));
  float foot=.09*texture(noise,vec3(q*.23,.37)).g;float shape=remap(h,foot,foot+.035)*pow(1.-clamp(h/tall,0.,1.),.42)*step(h,tall);
  vec4 n=texture(noise,vec3(q.x,p.y*1.1,q.y)*.148);
  float d=remap(n.r*shape,1.-local*.86,1.);
  if(d<=0.||!fine)return d*1.4;
  vec3 w=vec3(q.x+p.y*.18,p.y,q.y);
  float e=texture(noise,w*.47).g*.44+texture(noise,w*1.31+.3).g*.31+texture(noise,w*3.7+.7).g*.17+texture(noise,w*8.3+.2).g*.08;
  // Billows bulge outwards on top and fray into wisps underneath.
  e=mix(e,1.-e,clamp(h*6.,0.,1.));
  float lo=e*.7*(1.-smoothstep(.15,.95,d)*.7)-.05;return smoothstep(0.,.055,d-lo)*(.6+.4*d);}
 float hg(float c,float g){return (1.-g*g)/(12.566*pow(1.+g*g-2.*g*c,1.5));}
 void main(){
  vec3 dir=domeDir(vUv);float dy=max(dir.y,.0025);float y0=R+.06;
  float a=shell(y0,dy,R+LOW),b=min(shell(y0,dy,R+HIGH),a+17.);
  vec3 sum=vec3(0.);float through=1.,mean=0.,weight=0.;
  const int N=230;float ds=(b-a)/70.,fineStep=min(ds,.02+a*.0011),t=a,seg=ds;bool inside=false;int empty=0;
  float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float mu=dot(dir,sun);
  t+=jitter*fineStep;
  if(a<75.)for(int i=0;i<N;i++){
   t+=seg;if(t>b)break;
   vec3 p=vec3(dir.x*t,y0+dy*t,dir.z*t);float alt=length(p)-R,h=(alt-LOW)/(HIGH-LOW);p.y=alt;
   // Stride through clear air, then step back and walk through the cloud.
   if(!inside){if(cloud(p,h,false)>0.){t-=ds;seg=fineStep;inside=true;empty=0;}continue;}
   float d=cloud(p,h,true);
   if(d<.004){if(++empty>10&&cloud(p,h,false)<=0.){inside=false;seg=ds;}continue;}empty=0;
   float shade=0.,step=.04;vec3 l=p;
   for(int k=0;k<6;k++){l+=sun*step;shade+=cloud(l,(l.y-LOW)/(HIGH-LOW),k<3)*step;step*=1.75;}
   float sigma=26.*(1.+rain);
   vec3 light=vec3(0.);float ext=1.,amp=1.,ecc=1.;
   // Three orders of scattering: hard rims, lit flesh, soft hearts.
   for(int k=0;k<3;k++){float phase=mix(hg(mu,-.22*ecc),hg(mu,.83*ecc),.62);light+=sunLight*amp*phase*exp(-shade*sigma*ext);ext*=.3;amp*=.62;ecc*=.52;}
   light*=1.-.62*exp(-d*7.)*(1.-smoothstep(.2,.95,mu));
   float open=clamp(h*1.25+.12,0.,1.);
   light+=skyLight*(.3+.7*open)*.16+groundLight*(1.-open)*.08;
   float tr=exp(-d*sigma*seg);vec3 s=light*12.566*.36;
   sum+=through*s*(1.-tr);mean+=t*through*(1.-tr);weight+=through*(1.-tr);through*=tr;if(through<.01)break;}
  float alpha=1.-through;
  float far=weight>0.?mean/weight:a;float clear=exp(-pow(far/34.,1.35));
  sum*=clear;alpha*=clear;
  // Ice cloud, high above: combed threads that catch the first and last light.
  float high=shell(y0,dy,R+8.2);vec2 c=dir.xz*high+drift*.4;c=mat2(.82,.57,-.57,.82)*c;
  float wisp=texture(noise,vec3(c.x*.011,c.y*.043,.4)).r*.6+texture(noise,vec3(c.x*.034,c.y*.15,.8)).g*.4;
  float mask=texture(noise,vec3(c*.009,.7)).b;
  float ice=smoothstep(.5,.92,wisp)*smoothstep(.38,.72,mask)*.42*exp(-pow(high/95.,2.))*(1.-smoothstep(.75,1.,cover));
  vec3 iceLight=(sunLight*(.055+.6*hg(mu,.7))+skyLight*.09)*1.2;
  sum+=iceLight*ice*(1.-alpha);alpha+=ice*(1.-alpha);
  gl_FragColor=vec4(sum,alpha);}`;

const DOME = `varying vec3 vDir;uniform sampler2D air,past,next;uniform float mixing,gain,veil,dull,night,disk,blush;uniform vec2 pastShift,nextShift;uniform vec3 sun,sunDisk,veilColor;${DIRECTION}
 ${HAZE}
 // Carry each bake along with the wind until the next one takes over.
 vec4 clouds(sampler2D map,vec3 d,vec2 shift){vec3 p=normalize(vec3(d.x+shift.x*d.y,d.y,d.z+shift.y*d.y));vec2 uv=domeUv(p),e=.5/vec2(textureSize(map,0));return .25*(textureLod(map,uv+e,0.)+textureLod(map,uv-e,0.)+textureLod(map,uv+vec2(e.x,-e.y),0.)+textureLod(map,uv+vec2(-e.x,e.y),0.));}
 float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
 void main(){vec3 d=normalize(vDir);vec3 up=vec3(d.x,max(d.y,.0008),d.z);up=normalize(up);
  vec3 c=textureLod(air,domeUv(up),0.).rgb*gain;
  // Roll the glare off before the tone curve does, so it keeps its colour.
  c/=1.+max(0.,dot(c,vec3(.21,.72,.07))-.62)*.62;
  c*=mix(vec3(1.),mix(vec3(1.07,.945,1.),vec3(1.),smoothstep(.02,.42,d.y)),blush);
  vec3 dark=mix(vec3(.062,.074,.122),vec3(.005,.011,.036),smoothstep(-.02,.44,d.y));
  vec3 cell=floor(d*210.);float star=step(.9983,hash(cell))*smoothstep(.62,.1,length(fract(d*210.)-.5));
  c+=night*(dark+star*vec3(.75,.85,1.)*smoothstep(.05,.4,d.y)*(.4+hash(cell+3.)));
  vec4 k=mix(clouds(past,up,pastShift),clouds(next,up,nextShift),mixing);
  float m=dot(d,sun);
  c+=sunDisk*disk*(smoothstep(.99988,.99997,m)*60.+pow(max(0.,m),2600.)*1.6);
  c=c*(1.-k.a)+k.rgb*gain+k.a*night*vec3(.028,.03,.043);
  // A closed sky reaches down to the horizon, though the baked clouds stop short of it.
  float low=1.-smoothstep(.01,.11,d.y);
  c=mix(c,veilColor,max(veil,low*dull));
  // Low fog thins towards the zenith, exactly as it does in front of the tower.
  float bank=1.-exp(-bankBeyond(d));if(bank>0.)c=mix(c,hazeLight(d,bank),bank);
  gl_FragColor=vec4(c,1.);}`;

function noiseVolume(n = 64) {
  let seed = 7;
  const rnd = () => (((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
  const table = Float32Array.from({ length: 32768 }, rnd);
  const at = (x, y, z, s) => table[(x * 1619 + y * 31337 + z * 6971 + s * 1013) & 32767];
  const wrap = (a, f) => ((a % f) + f) % f;
  const value = (x, y, z, f, s) => {
    const X = x * f,
      Y = y * f,
      Z = z * f,
      i = Math.floor(X),
      j = Math.floor(Y),
      k = Math.floor(Z);
    let a = X - i,
      b = Y - j,
      c = Z - k;
    a = a * a * a * (a * (a * 6 - 15) + 10);
    b = b * b * b * (b * (b * 6 - 15) + 10);
    c = c * c * c * (c * (c * 6 - 15) + 10);
    const g = (u, v, w) => at((i + u) % f, (j + v) % f, (k + w) % f, s);
    const m = (p, q, t) => p + (q - p) * t;
    return m(
      m(m(g(0, 0, 0), g(1, 0, 0), a), m(g(0, 1, 0), g(1, 1, 0), a), b),
      m(m(g(0, 0, 1), g(1, 0, 1), a), m(g(0, 1, 1), g(1, 1, 1), a), b),
      c
    );
  };
  const worley = (x, y, z, f, s) => {
    const X = x * f,
      Y = y * f,
      Z = z * f,
      i = Math.floor(X),
      j = Math.floor(Y),
      k = Math.floor(Z);
    let best = 9;
    for (let u = -1; u < 2; u++)
      for (let v = -1; v < 2; v++)
        for (let w = -1; w < 2; w++) {
          const a = wrap(i + u, f),
            b = wrap(j + v, f),
            c = wrap(k + w, f);
          const dx = i + u + at(a, b, c, s) - X,
            dy = j + v + at(a, b, c, s + 1) - Y,
            dz = k + w + at(a, b, c, s + 2) - Z,
            d = dx * dx + dy * dy + dz * dz;
          if (d < best) best = d;
        }
    return 1 - Math.min(1, Math.sqrt(best));
  };
  const out = new Uint8Array(n ** 3 * 4);
  for (let k = 0, o = 0; k < n; k++)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++, o += 4) {
        const x = i / n,
          y = j / n,
          z = k / n;
        const w1 = worley(x, y, z, 4, 11),
          w2 = worley(x, y, z, 8, 23),
          w3 = worley(x, y, z, 16, 41);
        const billow = w1 * 0.62 + w2 * 0.27 + w3 * 0.11;
        const soft = value(x, y, z, 4, 5) * 0.55 + value(x, y, z, 8, 6) * 0.29 + value(x, y, z, 16, 7) * 0.16;
        out[o] = 255 * Math.min(1, Math.max(0, soft * 0.42 + billow * 0.72));
        out[o + 1] = 255 * (w2 * 0.6 + w3 * 0.4);
        out[o + 2] = 255 * Math.min(1, Math.max(0, (value(x, y, z, 2, 8) * 0.6 + value(x, y, z, 5, 9) * 0.4 - 0.5) * 1.5 + 0.5));
        out[o + 3] = 255;
      }
  const t = new THREE.Data3DTexture(out, n, n, n);
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class SkyDome {
  constructor(renderer) {
    this.renderer = renderer;
    const small = Math.min(innerWidth, innerHeight) < 620;
    this.width = small ? 2048 : 4096;
    this.height = small ? 512 : 1024;
    this.strips = 64;
    const target = (w, h) => {
      const t = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        depthBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping,
        generateMipmaps: false,
      });
      t.scissorTest = true;
      return t;
    };
    this.airMap = target(384, 256);
    this.maps = [target(this.width, this.height), target(this.width, this.height)];
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.stage = new THREE.Scene();
    this.stage.add(this.quad);
    this.lens = new THREE.Camera();
    const plain = { vertexShader: PLAIN, depthTest: false, depthWrite: false };
    this.sun = new THREE.Vector3(0, 1, 0);
    this.air = new THREE.ShaderMaterial({
      ...plain,
      fragmentShader: AIR,
      uniforms: { sun: { value: this.sun }, mie: { value: 1 } },
    });
    this.cloud = new THREE.ShaderMaterial({
      ...plain,
      fragmentShader: CLOUDS,
      uniforms: {
        noise: { value: noiseVolume() },
        air: { value: this.airMap.texture },
        sun: { value: new THREE.Vector3() },
        sunLight: { value: new THREE.Vector3() },
        skyLight: { value: new THREE.Vector3() },
        groundLight: { value: new THREE.Vector3() },
        cover: { value: 0.4 },
        rain: { value: 0 },
        drift: { value: new THREE.Vector2() },
      },
    });
    const shared = (this.uniforms = {
      air: { value: this.airMap.texture },
      past: { value: this.maps[0].texture },
      next: { value: this.maps[1].texture },
      mixing: { value: 1 },
      gain: { value: 1 },
      blush: { value: 0 },
      veil: { value: 0 },
      dull: { value: 0 },
      night: { value: 0 },
      pastShift: { value: new THREE.Vector2() },
      nextShift: { value: new THREE.Vector2() },
      sun: { value: this.sun },
      sunDisk: { value: new THREE.Color() },
      veilColor: { value: new THREE.Color() },
      fogDensity: { value: 0 },
      ...hazeUniforms,
    });
    shared.fogColor = shared.veilColor;
    const dome = (radius, disk) => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 48, 32),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: false,
          fog: false,
          uniforms: { ...shared, disk: { value: disk } },
          vertexShader:
            "varying vec3 vDir;void main(){vDir=mat3(modelMatrix)*position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}",
          fragmentShader: DOME,
        })
      );
      mesh.frustumCulled = false;
      mesh.renderOrder = -10;
      mesh.userData.static = true;
      return mesh;
    };
    this.mesh = dome(2800, 1);
    this.probe = dome(100, 0);
    this.front = 1;
    this.strip = -1;
    this.time = [0, 0];
    this.wind = new THREE.Vector2(0.012, 0.005);
    this.clock = 0;
    this.origin = new THREE.Vector2(95.9, 205.1);
  }
  draw(material, target, x, w) {
    const r = this.renderer,
      old = r.getRenderTarget(),
      auto = r.autoClear;
    r.autoClear = false;
    this.quad.material = material;
    target.scissor.set(x, 0, w, target.height);
    r.setRenderTarget(target);
    r.render(this.stage, this.lens);
    r.setRenderTarget(old);
    r.autoClear = auto;
  }
  bakeAir(mie) {
    this.air.uniforms.mie.value = mie;
    this.draw(this.air, this.airMap, 0, this.airMap.width);
  }
  // Start painting the hidden map. `now` paints all of it at once.
  bakeClouds({ sunLight, skyLight, groundLight, cover, rain }, now = false) {
    const u = this.cloud.uniforms;
    u.sun.value.copy(this.sun);
    if (u.sun.value.y < 0.035) u.sun.value.setY(0.035).normalize();
    u.sunLight.value.fromArray(sunLight);
    u.skyLight.value.fromArray(skyLight);
    u.groundLight.value.fromArray(groundLight);
    u.cover.value = cover;
    u.rain.value = rain;
    u.drift.value.copy(this.wind).multiplyScalar(this.clock).add(this.origin);
    this.pending = this.clock;
    this.strip = 0;
    if (now) while (this.strip >= 0) this.paint();
    if (now) this.uniforms.mixing.value = 1;
  }
  get busy() {
    return this.strip >= 0 || this.uniforms.mixing.value < 1;
  }
  paint() {
    const back = 1 - this.front,
      w = this.width / this.strips;
    this.draw(this.cloud, this.maps[back], this.strip * w, w);
    if (++this.strip < this.strips) return;
    this.strip = -1;
    this.front = back;
    this.time[back] = this.pending;
    this.uniforms.past.value = this.maps[1 - back].texture;
    this.uniforms.next.value = this.maps[back].texture;
    this.uniforms.mixing.value = 0;
  }
  update(dt, wind) {
    this.clock += dt * (0.6 + wind * 0.22);
    if (this.strip >= 0) this.paint();
    else if (this.uniforms.mixing.value < 1) this.uniforms.mixing.value = Math.min(1, this.uniforms.mixing.value + dt / 2.5);
    const u = this.uniforms,
      cloudBase = 1.4;
    u.nextShift.value.copy(this.wind).multiplyScalar((this.clock - this.time[this.front]) / cloudBase);
    u.pastShift.value.copy(this.wind).multiplyScalar((this.clock - this.time[1 - this.front]) / cloudBase);
  }
}
