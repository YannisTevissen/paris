import * as THREE from "./vendor/three.module.js";

// Single drops, the rings and the froth they leave on water, grains of sand and
// sparks: whatever is too small and too fast to be more than a fleck.
// A drop is a bead of glass: clear in the middle, dark or bright at the rim, and
// it flashes when it happens to throw the sun your way. One draw of small quads,
// smeared along their path the way a camera sees them.
const DROP = 0,
  RING = 1,
  SPARK = 2,
  SAND = 3,
  SOIL = 4,
  FROTH = 5;
const MOST = 1000;

const VERTEX = (glsl) => `
 attribute vec4 place,move;
 uniform vec3 toSun,sunColor,skyColor;uniform mat4 toLight;uniform float viewport;
 ${glsl}
 varying vec2 vAt;varying vec3 vLight,vGlint;varying float vKind,vFade,vBig,vSeed,vAge;
 void main(){
  float kind=floor(move.w),t=fract(move.w)*1.0001,size=place.w;vKind=kind;vAt=position.xy;vAge=t;
  float seed=fract(size*91357.);vSeed=seed;vGlint=vec3(0.);vBig=0.;
  vec3 c=place.xyz,away=c-cameraPosition;float far=length(away);
  float open=sunOpen((toLight*vec4(c+vec3(0.,.12,0.),1.)).xyz),mu=dot(away/far,toSun);
  // Low sun is gold, but water scatters all of it: what comes off a splash is nearly white.
  vec3 white=mix(sunColor,vec3(dot(sunColor,vec3(.3,.6,.1))),.45);
  if(kind==1.||kind==5.){
   // Both lie on the water and open as they fade. Froth is drawn out along the way it was pushed.
   float r=kind==1.?size*(.25+1.6*sqrt(t)):size*(.7+.8*t);
   vec2 way=move.xz,o=position.xy*r;float l=length(way);
   if(l>.001){way/=l;o=way*position.y*r*(1.+l)+vec2(way.y,-way.x)*position.x*r;}
   vFade=(1.-t)*(1.-t);vLight=skyColor*.9+white*open*(kind==1.?.5:.2+.5*pow(max(0.,mu),4.));
   gl_Position=projectionMatrix*viewMatrix*vec4(c+vec3(o.x,.004,o.y),1.);return;
  }
  vec4 mv=viewMatrix*vec4(c,1.);
  // The shutter is short: long smears look like straw.
  vec3 smear=mat3(viewMatrix)*move.xyz*(kind==0.?.0065:kind==2.?.008:.0032);
  float px=.5*viewport*projectionMatrix[1][1]/max(.1,-mv.z),len=length(smear.xy)*.5;
  // Never thinner than a pixel: fade instead. And the same matter spread along
  // a streak hides less at each point of it.
  float wide=max(size,.6/px);vFade=min(1.,size/wide*1.3)*smoothstep(.3,1.1,-mv.z);
  vFade*=kind==2.?1.-t:pow(wide/(wide+len),.6);
  vBig=smoothstep(1.3,4.,wide*px);
  vec2 dir=len>.0005?smear.xy/(2.*len):vec2(0.,1.);
  vec2 off=dir*position.y*(wide+len)+vec2(dir.y,-dir.x)*position.x*wide;
  gl_Position=projectionMatrix*(mv+vec4(off,0.,0.));
  if(kind==2.)vLight=mix(vec3(9.,3.4,.8),vec3(16.,10.,5.),1.-t);
  else if(kind>2.)vLight=(kind==3.?vec3(.4,.34,.25):vec3(.06,.044,.03))*(skyColor*.8+sunColor*open*(.42-.2*mu));
  else{
   vLight=skyColor+white*open*(.12+.5*max(0.,mu)*mu+3.*pow(max(0.,mu),9.));
   // It wobbles as it flies, so it flashes now and then.
   vGlint=white*open*step(.8,fract(seed*7.+t*(5.+9.*seed)))*(.5+2.*max(0.,mu));
  }
 }`;
const FRAGMENT = `
 varying vec2 vAt;varying vec3 vLight,vGlint;varying float vKind,vFade,vBig,vSeed,vAge;uniform vec3 toSun;
 float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
 float froth(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
 void main(){
  float a,d=dot(vAt,vAt);vec3 c=vLight;
  if(d>1.)discard;
  if(vKind==1.){
   // Three wavelets run out together. One slope of each shows bright sky, the
   // other dark water.
   float r=sqrt(d),band=(r-.72)/.2;
   float slope=cos(r*30.)*exp(-band*band),face=dot(normalize(vAt+1e-4),normalize(toSun.xz+1e-4));
   float shine=slope*(.45+.55*face);
   a=abs(shine)*vFade*.34;c*=shine>0.?1.1:.12;
  }else if(vKind==5.){
   // Strings of small bubbles, which come apart and go out one by one.
   vec2 p=vAt*vec2(3.4,2.2)+vSeed*70.;
   float n=froth(p)*.45+froth(p*3.1+3.)*.3+froth(p*8.7+9.)*.25;
   a=smoothstep(.34+.3*vAge,.86,n)*(1.-d)*(1.-d)*vFade*.6;
  }else if(vKind==0.){
   float edge=(1.-d)*(1.-d);
   float rim=smoothstep(.15,.8,d)*(1.-smoothstep(.85,1.,d));
   // Sky below, ground above, as through any bead of water.
   c*=mix(.8,mix(.45,1.15,smoothstep(.4,-.6,vAt.y+vAt.x*.4)),vBig);
   a=vFade*mix(.62*edge,.12+.4*rim,vBig);
   float flash=mix(edge,smoothstep(.16,.0,dot(vAt-vec2(.3,.35),vAt-vec2(.3,.35))),vBig)*vFade;
   c=(c*a+vGlint*flash)/max(a+flash*.6,.001);a=min(1.,a+flash*.6);
  }else a=vFade*(1.-d)*(1.-d)*1.5;
  if(a<.004)discard;
  gl_FragColor=vec4(c,min(a,1.));
 }`;

export class Splash {
  constructor(scene, shade, light) {
    this.at = new Float32Array(MOST * 4);
    this.go = new Float32Array(MOST * 4);
    this.life = new Float32Array(MOST);
    this.age = new Float32Array(MOST);
    this.floor = new Float32Array(MOST);
    this.kind = new Uint8Array(MOST);
    this.count = 0;
    const g = (this.geometry = new THREE.InstancedBufferGeometry()),
      row = () => new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute("place", (this.place = row()));
    g.setAttribute("move", (this.move = row()));
    g.instanceCount = 1; // Nothing yet, but enough to be built with the rest.
    const m = new THREE.ShaderMaterial({
      uniforms: { ...light, ...shade.uniforms, viewport: { value: 720 } },
      vertexShader: VERTEX(shade.glsl),
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    m.userData.ground = true;
    const mesh = (this.mesh = new THREE.Mesh(g, m));
    mesh.frustumCulled = mesh.visible = false;
    mesh.userData.static = true;
    mesh.renderOrder = 4;
    mesh.onBeforeRender = (renderer) => {
      m.uniforms.viewport.value = renderer.getRenderTarget()?.height || renderer.domElement.height;
    };
    scene.add(mesh);
  }
  put(kind, x, y, z, vx, vy, vz, size, life) {
    // Full: the oldest quarter is mostly over, take one of those.
    const i = this.count < MOST ? this.count++ : (Math.random() * MOST) | 0;
    this.at.set([x, y, z, size], i * 4);
    this.go.set([vx, vy, vz, 0], i * 4);
    this.kind[i] = kind;
    this.floor[i] = y;
    this.life[i] = life;
    this.age[i] = 0;
  }
  drop(x, y, z, vx, vy, vz, size) {
    this.put(DROP, x, y, z, vx, vy, vz, size, 1.4);
  }
  ring(x, y, z, size) {
    this.put(RING, x, y, z, 0, 0, 0, size, 0.35 + size * 2.2);
  }
  // `vx, vz`: which way it is drawn out, and how many times longer than wide.
  froth(x, y, z, vx, vz, size) {
    this.put(FROTH, x, y, z, vx, 0, vz, size, 0.7 + size * 2.5);
  }
  grain(x, y, z, vx, vy, vz, size, soil) {
    this.put(soil ? SOIL : SAND, x, y, z, vx, vy, vz, size, 1);
  }
  spark(x, y, z, vx, vy, vz) {
    this.put(SPARK, x, y, z, vx, vy, vz, 0.0035, 0.25 + Math.random() * 0.35);
  }
  // `level(x, z)` is where a drop lands; `pool(x, z)` how much water waits there.
  update(dt, level, pool) {
    const { at, go, kind, age, life } = this;
    for (let i = this.count - 1; i >= 0; i--) {
      const k = i * 4;
      age[i] += dt;
      let over = age[i] >= life[i];
      if (!over && kind[i] !== RING && kind[i] !== FROTH) {
        const keep = Math.exp(-dt * 0.45);
        go[k] *= keep;
        go[k + 2] *= keep;
        go[k + 1] = go[k + 1] * keep - 9.81 * dt;
        at[k] += go[k] * dt;
        at[k + 1] += go[k + 1] * dt;
        at[k + 2] += go[k + 2] * dt;
        // The ground is looked up only by those about to reach it.
        if (go[k + 1] < 0 && at[k + 1] < this.floor[i] + 0.12) {
          const floor = (this.floor[i] = level(at[k], at[k + 2]));
          if (at[k + 1] < floor) {
            if (kind[i] === SPARK) {
              at[k + 1] = floor;
              go[k + 1] *= -0.45;
            } else {
              over = true;
              if (kind[i] === DROP) this.land(at[k], floor, at[k + 2], at[k + 3], -go[k + 1], pool);
            }
          }
        }
      }
      if (over) this.remove(i);
    }
    this.mesh.visible = this.count > 0;
    if (this.count) this.upload();
  }
  // On water a drop leaves a ring, and a fat one throws up a small crown.
  land(x, y, z, size, speed, pool) {
    if (size < 0.0022 || pool(x, z) < 0.6) return;
    if (Math.random() < 0.6) this.ring(x, y, z, 0.03 + size * 9);
    if (size < 0.0034 || speed < 1.6 || this.count > MOST - 40) return;
    for (let n = 3, a = Math.random() * 6.28; n--; a += 2.1)
      this.drop(x, y + 0.01, z, Math.cos(a) * 0.35, speed * (0.2 + Math.random() * 0.2), Math.sin(a) * 0.35, size * 0.42);
  }
  remove(i) {
    const last = --this.count;
    this.at.copyWithin(i * 4, last * 4, last * 4 + 4);
    this.go.copyWithin(i * 4, last * 4, last * 4 + 4);
    this.kind[i] = this.kind[last];
    this.floor[i] = this.floor[last];
    this.life[i] = this.life[last];
    this.age[i] = this.age[last];
  }
  upload() {
    const n = this.count * 4,
      { place, move } = this;
    place.array.set(this.at.subarray(0, n));
    move.array.set(this.go.subarray(0, n));
    for (let i = 0; i < this.count; i++) move.array[i * 4 + 3] = this.kind[i] + Math.min(0.999, this.age[i] / this.life[i]);
    for (const row of [place, move]) {
      row.clearUpdateRanges();
      row.addUpdateRange(0, n);
      row.needsUpdate = true;
    }
    this.geometry.instanceCount = this.count;
  }
}
