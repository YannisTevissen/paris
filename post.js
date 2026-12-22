import * as THREE from "./vendor/three.module.js";
import { FullScreenQuad } from "./vendor/jsm/postprocessing/Pass.js";
import { sunUniforms, SUN_LOOKUP } from "./shadows.js";

// Everything between the rendered street and the picture: contact shade and
// shafts of light at half size, glow, the eye getting used to the light, and
// one pass that puts them together and develops the result like film.
const VERTEX = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
const buffer = (type = THREE.HalfFloatType, filter = THREE.LinearFilter) =>
  new THREE.WebGLRenderTarget(1, 1, { type, minFilter: filter, magFilter: filter, depthBuffer: false });
export const quad = (uniforms, fragmentShader, defines = {}, vertexShader = VERTEX) =>
  new FullScreenQuad(
    new THREE.ShaderMaterial({ uniforms, defines, vertexShader, fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending })
  );
function draw(renderer, pass, target) {
  renderer.setRenderTarget(target);
  pass.render(renderer);
}
const DISTANCE = `uniform vec4 lensShape;
 float away(float d){return lensShape.w/(d*2.-1.+lensShape.z);}
 vec3 place(vec2 uv,float z){return vec3((uv*2.-1.)*lensShape.xy*z,-z);}`;

// Half-size light: r how much sky a point sees, g whether something small keeps
// the sun off it, b distance, a sunlit air in front of it.
export class Occlusion {
  constructor(scale) {
    this.scale = scale;
    this.raw = buffer(THREE.HalfFloatType, THREE.NearestFilter);
    this.target = buffer(THREE.HalfFloatType, THREE.NearestFilter);
    this.uniforms = {
      depths: { value: null },
      lensShape: { value: new THREE.Vector4() },
      step: { value: 2 },
      sunView: { value: new THREE.Vector3() },
      contact: { value: 1 },
      shafts: { value: 0 },
      eye: { value: new THREE.Vector3() },
      toWorld: { value: new THREE.Matrix3() },
      toSun: { value: new THREE.Matrix4() },
      ...sunUniforms,
    };
    this.gather = quad(
      this.uniforms,
      `uniform highp sampler2D depths;uniform float step,contact,shafts;uniform vec3 sunView,eye;uniform mat3 toWorld;uniform mat4 toSun;varying vec2 vUv;
 ${DISTANCE}
 ${SUN_LOOKUP}
 #define PI 3.14159265
 float far(vec2 uv){return away(textureLod(depths,uv,0.).r);}
 void main(){
  vec2 size=vec2(textureSize(depths,0)),px=1./size;
  ivec2 cell=ivec2(gl_FragCoord.xy);
  vec2 uv=(vec2(cell)+.5)*step*px;
  float raw=textureLod(depths,uv,0.).r,z=away(raw);
  // Sixteen patterns, one per pixel of a 4x4 tile. The blur below averages the tile.
  int k=(cell.x&3)+(cell.y&3)*4;
  float n1=fract(float(k)*.4375+.03125),n2=fract(float(k)*.6180339+.17);
  float shaft=0.;
  if(shafts>0.){
   vec3 ray=toWorld*place(uv,1.),from=(toSun*vec4(eye,1.)).xyz,to=mat3(toSun)*ray;
   float end=min(z,110.),t0=0.;
   for(int i=0;i<12;i++){
    float t1=(float(i)+1.)/12.;t1=end*t1*t1;
    vec3 p=from+to*mix(t0,t1,n2);
    shaft+=sunOpen(p)*(t1-t0);t0=t1;
   }
   shaft*=length(ray);
  }
  if(raw>=1.){gl_FragColor=vec4(1.,1.,6e4,shaft);return;}
  vec3 P=place(uv,z);
  vec2 dx=vec2(px.x*step,0.),dy=vec2(0.,px.y*step);
  vec3 r=place(uv+dx,far(uv+dx))-P,l=P-place(uv-dx,far(uv-dx)),u=place(uv+dy,far(uv+dy))-P,d=P-place(uv-dy,far(uv-dy));
  vec3 N=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(d.z)?u:d)),V=normalize(-P);
  // Lift the point a little: distant depths are coarse.
  P+=N*z*.0012;
  float reach=min(1.1,.25+z*.12),span=clamp(reach/(z*lensShape.y*2.),6.*px.y,.16),sum=0.;
  for(int s=0;s<2;s++){
   float a=(float(s)+n1)*PI*.5;vec2 way=vec2(cos(a),sin(a));
   vec3 D=vec3(way,0.),O=D-dot(D,V)*V,A=normalize(cross(D,V)),Q=N-A*dot(N,A);
   float len=length(Q),c=clamp(dot(Q,V)/max(len,1e-4),0.,1.),n=sign(dot(O,Q))*acos(c);
   for(int e=-1;e<2;e+=2){
    float side=float(e),low=cos(n+side*PI*.5),h=low;
    for(int i=0;i<4;i++){
     float q=(float(i)+.25+n2*.75)*.25;vec2 at=uv+way*side*span*q*q*vec2(size.y*px.x,1.);
     vec3 S=place(at,far(at))-P;float m=length(S);
     h=max(h,mix(low,dot(S,V)/max(m,1e-4),clamp(1.25-m*m/(reach*reach)*1.25,0.,1.)));
    }
    float g=n+clamp(side*acos(clamp(h,-1.,1.))-n,-PI*.5,PI*.5);
    sum+=len*.25*(c+2.*g*sin(n)-cos(2.*g-n));
   }
  }
  float open=clamp(sum*.5,0.,1.);
  // Gravel, wheels, feet and kerbs shade the ground finer than any shadow map.
  float shade=0.;
  if(contact>0.&&dot(N,sunView)>.02&&z<90.){
   float run=.16+z*.022;
   for(int i=0;i<9;i++){
    float t=(float(i)+n2)/9.;vec3 p=P+sunView*run*t*t+N*z*.0008;
    vec2 at=p.xy/(-p.z*lensShape.xy)*.5+.5;
    if(at.x<0.||at.y<0.||at.x>1.||at.y>1.)break;
    float gap=-p.z-far(at);
    if(gap>.004+z*.0009&&gap<.12+z*.012)shade=max(shade,1.-t*t*.7);
   }
   shade*=1.-smoothstep(45.,90.,z);
  }
  gl_FragColor=vec4(open,1.-shade*contact,z,shaft);
 }`
    );
    this.soften = quad(
      { rough: { value: null } },
      `uniform highp sampler2D rough;void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),top=textureSize(rough,0)-1;vec4 c=texelFetch(rough,p,0);vec3 sum=vec3(0.);float n=0.;
  for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){
   vec4 s=texelFetch(rough,clamp(p+ivec2(x,y),ivec2(0),top),0);
   float w=max(.0001,1.-abs(s.b-c.b)/(c.b*.035+.03));sum+=s.rga*w;n+=w;}
  sum/=n;gl_FragColor=vec4(sum.xy,c.b,sum.z);}`
    );
  }
  setSize(w, h) {
    const a = Math.max(1, Math.round(w * this.scale)),
      b = Math.max(1, Math.round(h * this.scale));
    this.raw.setSize(a, b);
    this.target.setSize(a, b);
    this.uniforms.step.value = w / a;
  }
  render(renderer) {
    draw(renderer, this.gather, this.raw);
    this.soften.material.uniforms.rough.value = this.raw.texture;
    draw(renderer, this.soften, this.target);
  }
}

// Glow, as a chain of ever smaller copies. The alpha channel carries the
// brightness of the picture before any threshold, which is what the eye meters.
const LEVELS = 6;
export class Glow {
  constructor() {
    this.strength = 0.25;
    this.threshold = 1.2;
    this.down = Array.from({ length: LEVELS }, () => buffer());
    this.up = Array.from({ length: LEVELS - 1 }, () => buffer());
    this.first = quad(
      { source: { value: null }, threshold: { value: 1 } },
      `uniform sampler2D source;uniform float threshold;varying vec2 vUv;void main(){
  vec2 px=1./vec2(textureSize(source,0));vec4 sum=vec4(0.);float n=0.;
  // The ceiling keeps the sun's path on wet stone from veiling whoever stands in it.
  // Edge samples can fall just below zero, and one such pixel would darken a whole patch of sky.
  for(int i=0;i<4;i++){vec3 c=clamp(texture2D(source,vUv+vec2(i&1,i>>1)*px*2.-px).rgb,0.,12.);
   float l=dot(c,vec3(.2126,.7152,.0722)),w=1./(1.+l);
   float knee=clamp(l-threshold*.6,0.,threshold*.8),over=max(l-threshold,knee*knee/(1.6*threshold));
   sum.rgb+=c*over/max(l,1e-4)*w;sum.a+=log2(l+.004);n+=w;}
  gl_FragColor=vec4(sum.rgb/n,sum.a*.25);}`
    );
    this.shrink = quad(
      { source: { value: null } },
      `uniform sampler2D source;varying vec2 vUv;void main(){vec2 px=1./vec2(textureSize(source,0));
  gl_FragColor=(texture2D(source,vUv)*4.+texture2D(source,vUv+px)+texture2D(source,vUv-px)+texture2D(source,vUv+vec2(px.x,-px.y))+texture2D(source,vUv+vec2(-px.x,px.y)))/8.;}`
    );
    this.grow = quad(
      { source: { value: null }, wide: { value: null } },
      `uniform sampler2D source,wide;varying vec2 vUv;void main(){vec2 px=.75/vec2(textureSize(wide,0));vec4 s=vec4(0.);
  s+=texture2D(wide,vUv+vec2(px.x*2.,0.))+texture2D(wide,vUv-vec2(px.x*2.,0.))+texture2D(wide,vUv+vec2(0.,px.y*2.))+texture2D(wide,vUv-vec2(0.,px.y*2.));
  s+=2.*(texture2D(wide,vUv+px)+texture2D(wide,vUv-px)+texture2D(wide,vUv+vec2(px.x,-px.y))+texture2D(wide,vUv+vec2(-px.x,px.y)));
  s/=12.;vec4 c=texture2D(source,vUv);gl_FragColor=vec4(c.rgb+s.rgb*.86,mix(c.a,s.a,.72));}`
    );
  }
  setSize(w, h) {
    this.down.forEach((t, i) => t.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    this.up.forEach((t, i) => t.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
  }
  render(renderer, source) {
    const { first, shrink, grow, down, up } = this;
    first.material.uniforms.source.value = source.texture;
    first.material.uniforms.threshold.value = this.threshold;
    draw(renderer, first, down[0]);
    for (let i = 1; i < LEVELS; i++) {
      shrink.material.uniforms.source.value = down[i - 1].texture;
      draw(renderer, shrink, down[i]);
    }
    for (let i = LEVELS - 2; i >= 0; i--) {
      grow.material.uniforms.source.value = down[i].texture;
      grow.material.uniforms.wide.value = (i === LEVELS - 2 ? down[LEVELS - 1] : up[i + 1]).texture;
      draw(renderer, grow, up[i]);
    }
  }
}

// The eye. One pixel holds how far it has opened, in stops. It meters the
// middle of the view, opens slowly in the shade and closes faster in the sun.
export class Eye {
  constructor() {
    this.key = -1.6; // what counts as a normal view, log2 of luminance
    this.cells = [0, 1].map(() => buffer(THREE.HalfFloatType, THREE.NearestFilter));
    this.index = 0;
    this.settled = false;
    this.meter = quad(
      { light: { value: null }, before: { value: null }, key: { value: 0 }, dt: { value: 0 } },
      `uniform sampler2D light,before;uniform float key,dt;void main(){float sum=0.,n=0.;
  for(int y=0;y<8;y++)for(int x=0;x<11;x++){vec2 p=(vec2(x,y)+.5)/vec2(11.,8.);vec2 d=(p-vec2(.5,.42))*vec2(1.5,2.1);
   float w=exp(-dot(d,d)*2.2);sum+=textureLod(light,p,0.).a*w;n+=w;}
  float seen=sum/n,want=clamp((key-seen)*.42,-.55,.6),old=texelFetch(before,ivec2(0),0).r;
  float rate=want>old?1.1:2.6;
  gl_FragColor=vec4(dt<0.?want:mix(old,want,1.-exp(-dt*rate)),seen,0.,1.);}`
    );
  }
  render(renderer, light, dt) {
    const u = this.meter.material.uniforms,
      next = this.cells[this.index];
    u.light.value = light.texture;
    u.before.value = this.cells[1 - this.index].texture;
    u.key.value = this.key;
    u.dt.value = this.settled ? dt : -1;
    draw(renderer, this.meter, next);
    this.index = 1 - this.index;
    this.settled = true;
    return next.texture;
  }
}

// Puts the light together, applies the shutter, exposes and prints.
export class Develop {
  constructor() {
    this.target = buffer(THREE.UnsignedInt2101010Type);
    this.uniforms = {
      scene: { value: null },
      depths: { value: null },
      light: { value: null },
      glow: { value: null },
      local: { value: null },
      eye: { value: null },
      lensShape: { value: new THREE.Vector4() },
      exposure: { value: 1 },
      glowStrength: { value: 0.2 },
      shaftColor: { value: new THREE.Vector3() },
      murk: { value: 0 },
      sunView: { value: new THREE.Vector3() },
      reprojection: { value: new THREE.Matrix4() },
      shutter: { value: 0 },
      subject: { value: 4 },
    };
    this.pass = quad(
      this.uniforms,
      `uniform sampler2D scene,light,glow,local;uniform highp sampler2D depths;uniform vec3 shaftColor,sunView;uniform float murk;uniform mat4 reprojection;
 uniform float exposure,glowStrength,shutter,subject;varying vec2 vUv;varying float vEye;
 ${DISTANCE}
 // Bring half-size light up to full size without letting it leak across edges.
 vec3 fine(vec2 uv,float z){
  vec2 size=vec2(textureSize(light,0)),at=uv*size-.5,f=fract(at);ivec2 p=ivec2(floor(at)),top=ivec2(size)-1;
  vec3 sum=vec3(0.);float n=0.;
  for(int i=0;i<4;i++){ivec2 o=ivec2(i&1,i>>1);vec4 s=texelFetch(light,clamp(p+o,ivec2(0),top),0);
   float w=(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y)/(.01+abs(s.b-z)/z*8.)+1e-5;sum+=s.rga*w;n+=w;}
  return sum/n;
 }
 vec4 shot(vec2 uv,float raw,float z){
  vec4 base=texture2D(scene,uv);
  if(shutter<.002)return base;
  vec4 old=reprojection*vec4(uv*2.-1.,raw*2.-1.,1.);
  vec2 move=(uv-(old.xy/max(old.w,.0001)*.5+.5))*shutter*smoothstep(subject+1.,subject+9.,z),size=vec2(textureSize(scene,0));
  // Limit shutter travel to a few pixels, near the frame only, and reject depth breaks.
  move*=smoothstep(.20,.49,abs(uv.x-.5))*min(1.,min(4.,.004*size.y)/max(.0001,length(move*size)));
  if(length(move*size)<.35)return base;
  float n=1.;
  for(int i=-2;i<=2;i++){if(i==0)continue;vec2 at=uv+move*float(i)*.25;
   float gate=1.-smoothstep(.018,.09,abs(away(texture2D(depths,at).r)/z-1.));base+=texture2D(scene,at)*gate;n+=gate;}
  return base/n;
 }
 // Middle greys print as they are. Highlights roll off late and keep their hue.
 vec3 film(vec3 c){
  float low=min(c.r,min(c.g,c.b));c-=low<.08?low-6.25*low*low:.04;
  float peak=max(c.r,max(c.g,c.b));const float start=.6;
  if(peak<start)return c;
  const float room=1.-start;float held=1.-room*room/(peak+room-start);
  return mix(c*held/peak,vec3(held),1.-1./(.055*(peak-held)+1.));
 }
 void main(){
  float raw=texture2D(depths,vUv).r,z=away(raw);
  vec4 c=max(shot(vUv,raw,z),0.);
  vec3 l=fine(vUv,raw>=1.?6e4:z);
  if(raw<1.){
   // Alpha holds the part of this light that is not the sun. Occlusion takes from
   // that, contact shadows from the sun; light bounced in a corner takes its colour.
   float ambient=clamp(c.a,0.,1.),fade=(1.-smoothstep(60.,240.,z))*exp(-murk*z);
   vec3 hue=clamp(c.rgb/max(1e-4,max(c.r,max(c.g,c.b))),0.,1.)*.62;
   float open=mix(1.,l.x*l.x*.35+l.x*.65,fade);
   vec3 sky=max(vec3(open),((open*(2.0404*hue-.3324)+(-4.7951*hue+.6417))*open+(2.7552*hue+.6903))*open);
   c.rgb*=sky*ambient+(1.-ambient)*l.y;
  }
  vec3 glare=texture2D(glow,vUv).rgb;
  // Air scatters sunlight mostly onwards, so shafts show when looking towards it.
  float mu=dot(normalize(place(vUv,1.)),sunView);
  c.rgb+=glare*glowStrength+shaftColor*l.z*.034/pow(1.578-1.52*mu,1.5);
  // A lens gathers a little more light from the dark parts of the frame than from the bright.
  float around=texture2D(local,vUv).a;
  c.rgb*=exposure*exp2(vEye*.92+clamp((-1.7-vEye-around)*.085,-.16,.2));
  vec3 p=clamp(film(c.rgb),0.,1.);
  p=mix(p*12.92,1.055*pow(max(p,1e-5),vec3(1./2.4))-.055,step(.0031308,p));
  float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  gl_FragColor=vec4(p+(grain-.5)/255.,1.);
 }`,
      {},
      `uniform sampler2D eye;varying vec2 vUv;varying float vEye;void main(){vUv=uv;vEye=texelFetch(eye,ivec2(0),0).r;gl_Position=vec4(position.xy,0.,1.);}`
    );
  }
  setSize(w, h) {
    this.target.setSize(w, h);
  }
  render(renderer) {
    draw(renderer, this.pass, this.target);
  }
}

// Greasy fingerprints and dust, seen only when the sun strikes the glass.
function smudges(size = 256) {
  const data = new Float32Array(size * size);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 230; i++) {
    const big = random() < 0.16,
      r = big ? 9 + random() * 20 : 0.8 + random() * 3.2,
      cx = random() * size,
      cy = random() * size,
      a = (big ? 0.12 : 0.5) * (0.3 + random()),
      reach = Math.ceil(r * 1.5);
    for (let y = -reach; y <= reach; y++)
      for (let x = -reach; x <= reach; x++) {
        const d = Math.hypot(x, y) / r,
          // Out of focus, a speck is a flat disc with a slightly brighter rim.
          v = a * (1 - THREE.MathUtils.smoothstep(d, 0.75, 1.15)) * (0.6 + 0.4 * d * d);
        data[(((cy + y) | 0) & (size - 1)) * size + (((cx + x) | 0) & (size - 1))] += v;
      }
  }
  const map = new THREE.DataTexture(Uint8Array.from(data, (v) => Math.min(255, v * 255)), size, size, THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// The print: a restrained grade, a little sharpening, grain in the shadows, and
// the marks the sun leaves on a lens when it shines straight into it.
export class Print {
  constructor() {
    this.uniforms = {
      picture: { value: null },
      depths: { value: null },
      glow: { value: null },
      dirt: { value: smudges() },
      boost: { value: 0 },
      sunUv: { value: new THREE.Vector2() },
      flare: { value: 0 },
      sunTint: { value: new THREE.Vector3(1, 1, 1) },
      time: { value: 0 },
    };
    this.pass = quad(
      this.uniforms,
      `uniform sampler2D picture,glow,dirt;uniform float boost,time;uniform vec2 sunUv;uniform vec3 sunTint;varying vec2 vUv;varying float vSun;
 float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 float ghost(vec2 p,vec2 at,float r){float d=length(p-at)/r;return smoothstep(1.,.82,d)*(.35+.65*d*d);}
 void main(){
  vec2 d=vUv-.5;float r=dot(d,d);vec2 size=vec2(textureSize(picture,0)),px=1./size;
  vec4 here=texture2D(picture,vUv);vec3 c=here.rgb;
  vec3 a=texture2D(picture,vUv+vec2(px.x,0.)).rgb,b=texture2D(picture,vUv-vec2(px.x,0.)).rgb,
   e=texture2D(picture,vUv+vec2(0.,px.y)).rgb,f=texture2D(picture,vUv-vec2(0.,px.y)).rgb;
  // Sharpen what the antialiasing softened, never past the values next to it.
  // Depth is log encoded by the lens: leave the skyline alone.
  vec3 low=min(c,min(min(a,b),min(e,f))),high=max(c,max(max(a,b),max(e,f)));
  c+=(1.-smoothstep(.3,.5,here.a))*clamp((c-(a+b+e+f)*.25)*.34,-.03,.03);
  c=clamp(c,low-.006,high+.006);
  float l=dot(c,vec3(.2126,.7152,.0722));
  // Soft toe for the very dark upholstery and ironwork. Keep black
  // black while preserving differences between neighbouring dark tones.
  c=mix(vec3(l),c,.985);
  c+=.04*(1.-smoothstep(.15,.55,l))*smoothstep(0.,.16,l);
  c*=mix(vec3(.978,1.,1.029),vec3(1.028,1.,.968),smoothstep(.15,.83,l));
  if(vSun>.001){
   float wide=size.x*px.y;vec2 p=d*vec2(wide,1.),s=(sunUv-.5)*vec2(wide,1.);
   float veil=max(0.,dot(texture2D(glow,vUv).rgb,vec3(.333)));
   vec3 marks=sunTint*texture2D(dirt,vUv*vec2(wide,1.)*1.1).r*min(veil,1.6)*.075;
   marks+=vec3(1.,.62,.3)*ghost(p,-s*.42,.05)*.028+vec3(.45,.8,1.)*ghost(p,-s*.78,.09)*.016+vec3(.7,1.,.55)*ghost(p,s*.38,.022)*.03+vec3(1.,.5,.6)*ghost(p,-s*1.25,.16)*.011;
   c+=marks*vSun*(1.-c);
  }
  c*=1.-r*(.24+boost*.3);
  float speck=hash(gl_FragCoord.xy+fract(time*vec2(7.13,3.71))*vec2(619.,431.))-.5;
  c+=speck*.013*(1.-smoothstep(.04,.62,l));
  gl_FragColor=vec4(clamp(c,0.,1.),1.);
 }`,
      {},
      `uniform highp sampler2D depths;uniform vec2 sunUv;uniform float flare;varying vec2 vUv;varying float vSun;
 void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);
  // How much of the sun is showing: the tower and the trees cut it off by degrees.
  float seen=0.;vec2 shape=vec2(float(textureSize(depths,0).y)/float(textureSize(depths,0).x),1.);
  for(int i=0;i<12;i++){float a=float(i)*2.39996,q=.011*sqrt((float(i)+.5)/12.);vec2 at=sunUv+vec2(cos(a),sin(a))*q*shape;
   if(at.x>0.&&at.y>0.&&at.x<1.&&at.y<1.)seen+=step(.99999,textureLod(depths,at,0.).r)/12.;}
  vSun=flare*seen;}`
    );
  }
  render(renderer, target = null) {
    draw(renderer, this.pass, target);
  }
}
