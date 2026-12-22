import * as THREE from "./vendor/three.module.js";
import { Faces } from "./faces.js";
import * as street from "./pavement.js";
import { groundHeight } from "./terrain.js";
import { WALL } from "./grime.js";

// One material for everything opaque on a building, so a whole block is one
// draw call. The kind of each quad picks its stone, zinc, slate, brick or paint;
// weathering follows from where the quad sits: under a ledge, below a sill, at
// the foot of the wall.
export const KIND = {
  wall: 0,
  trim: 1,
  bossage: 2,
  zinc: 3,
  slate: 4,
  render: 5,
  paint: 6,
  brick: 7,
  clay: 8,
  iron: 9,
  brass: 10,
  panel: 11,
  dark: 12,
  plinth: 13, // trim under a bronze, which weeps on it
  bronze: 14,
};
const N = 512;
// Tileable value noise: soft clouds, finer clouds, grain and pits, one per channel.
export function grainMap() {
  const table = new Float32Array(65536);
  let seed = 90017;
  for (let i = 0; i < table.length; i++) table[i] = (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const noise = (x, y, period, salt) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      f = x - i,
      g = y - j,
      u = f * f * (3 - 2 * f),
      v = g * g * (3 - 2 * g);
    const at = (a, b) => table[((a % period) + (b % period) * 257 + salt * 7919) & 65535];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const fbm = (x, y, period, octaves, salt) => {
    let sum = 0,
      amp = 0.5;
    for (let k = 0; k < octaves; k++, period *= 2, amp *= 0.5) sum += amp * noise((x * period) / N, (y * period) / N, period, salt + k);
    return sum / (1 - amp * 2);
  };
  const out = new Uint8Array(N * N * 4);
  for (let y = 0, i = 0; y < N; y++)
    for (let x = 0; x < N; x++, i += 4) {
      const pit = noise((x * 64) / N, (y * 64) / N, 64, 31) * noise((x * 40) / N, (y * 40) / N, 40, 37);
      out[i] = 255 * Math.min(1, Math.max(0, (fbm(x, y, 4, 4, 1) - 0.5) * 1.7 + 0.5));
      out[i + 1] = 255 * Math.min(1, Math.max(0, (fbm(x, y, 24, 4, 11) - 0.5) * 1.7 + 0.5));
      out[i + 2] = 255 * (0.6 * noise((x * 256) / N, (y * 256) / N, 256, 23) + 0.4 * table[(x * 131 + y * 517) & 65535]);
      out[i + 3] = 255 * Math.min(1, pit * 1.25);
    }
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
export const grain = { value: null };
// The lanterns' light comes from the ground field, which says itself what it covers.
const { pavement, FIELD = { x: -336, z: -336, w: 1, h: 1, cell: 672 } } = street;
const lampField = { value: new THREE.Vector4(FIELD.x, FIELD.z, FIELD.w * FIELD.cell, FIELD.h * FIELD.cell) };

const GLSL = `
uniform sampler2D grainMap,streetMap;uniform float nightLight;uniform vec3 weatherFilm;uniform vec4 lampField;
varying vec3 vMasonAt,vMasonFace;varying vec2 vMason;varying vec4 vBay;varying float vShade,vFloor;flat varying float vKind;
vec2 mTilt=vec2(0.);float mRough=.9,mMetal=0.,mShade=1.,mFar=0.;vec3 mSlope=vec3(0.,1.,0.);
float mHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// Uneven blocks in staggered courses. Returns the distances to the block's four edges.
vec4 mBlock(vec2 p,vec2 size,float uneven,float seed,out vec2 cell){
 float row=floor(p.y/size.y);float x=p.x/size.x+mHash(vec2(row,seed*37.))*7.;
 float c=floor(x),a=c+uneven*(mHash(vec2(c,row))-.5);
 if(x<a)c-=1.;
 float b=c+1.+uneven*(mHash(vec2(c+1.,row))-.5);
 if(x>=b){c+=1.;b=c+1.+uneven*(mHash(vec2(c+1.,row))-.5);}
 a=c+uneven*(mHash(vec2(c,row))-.5);
 float y=p.y/size.y-row;cell=vec2(c,row);
 return vec4((x-a)*size.x,(b-x)*size.x,y*size.y,(1.-y)*size.y);
}
// A line of half-width w at distance d, fading evenly once it is thinner than a pixel.
float mLine(float d,float w,float px){return clamp((w-d)/px+.5,0.,1.)*min(1.,2.*w/px);}
vec2 mEdge(vec4 e,float w){return vec2(smoothstep(w,0.,e.y)-smoothstep(w,0.,e.x),smoothstep(w,0.,e.w)-smoothstep(w,0.,e.z));}
${WALL}
// Steps of the great flights, one stone for tread, nosing and riser. p.y counts from the
// nosing, down the riser or back along the tread; vBay.y is the way to the corner where the
// tread meets the next riser, vBay.x the way to the nearer cheek wall. All of them look towards -z.
void mStep(inout vec3 c,vec2 p,float seed){
 vec4 broad=texture2D(grainMap,vMasonAt.xz*.017),wide=texture2D(grainMap,vMasonAt.xz*.071+.4),mid=texture2D(grainMap,p*vec2(.31,.9)+seed*5.3),fine=texture2D(grainMap,p*1.9+seed);
 vec3 eye=cameraPosition-vMasonAt,look=normalize(eye);
 // True size of a pixel here, however the face leans.
 float px=max(length(cross(look,dFdx(vMasonAt))),length(cross(look,dFdy(vMasonAt)))),near=1.-smoothstep(.003,.016,px);
 mFar=smoothstep(.013,.034,px);
 float corner=max(0.,vBay.y),side=abs(vBay.x),rim=exp(-side*1.1);
 // Whole flights fade between washed and grubby stone, whatever step they are on.
 c*=(1.+.26*(broad.g-.5)+.2*(wide.r-.5))*(1.-.16*rim*wide.g);
 float dust=(.12+.5*smoothstep(.35,.75,wide.g*.6+mid.r*.5)+.35*rim)*exp(-corner/(.022+.05*mid.r));
 float moss=smoothstep(.57,.76,wide.b*.25+mid.g*.42+broad.r*.2+.36*rim)*exp(-corner/(.012+.034*mid.g));
 float run=abs(fract(p.x/1.62+seed*7.)-.5)*1.62,joint=mLine(.81-run,.0028,max(px,fwidth(p.x)))*.75;
 vec3 one=c*(.93+.14*fract(seed*43.))*(1.+.1*(mid.g-.5)+.1*(fine.b-.5)*near+.09*(fract(floor(p.x/1.62+seed*7.)*.618+seed*3.)-.5));
 one*=1.-.13*smoothstep(.6,.84,texture2D(grainMap,p*3.7+.3).a)*near;
 // Soles and tyres have rubbed the edge pale.
 one*=1.+.13*smoothstep(.09,.0,abs(p.y-2.42))*(.4+.6*mid.r);
 one=mix(one,vec3(.13,.112,.085)*(.8+.5*fine.r),min(.75,dust));
 one=mix(one,vec3(.052,.056,.031)*(.6+.9*fine.r),.85*moss);
 one*=1.-.45*joint;
 // Finer than the pixels, treads and risers would crawl as one rides: let them all run
 // into the one tone and the one slope the eye would make of them.
 c=mix(one,c*.86,mFar);mShade=mix((1.-.45*exp(-corner/.07))*(1.-.2*joint),.88,mFar);
 mTilt=(vec2(fine.r,fine.g)-.5)*.1*near;mRough=.88+.06*mid.r;
 vec3 slope=vec3(0.,.39*max(look.y,0.),-.15*max(-look.z,0.));float all=slope.y-slope.z;
 mSlope=slope/max(length(slope),1e-4);c*=mix(1.,length(slope)/max(all,1e-4),mFar*step(1e-4,all));
}
void mason(inout vec3 c,float seed){
 vec2 p=vMason;int k=int(vKind+.5);
 float bronze=k==13?1.:0.,high=vMasonAt.y-vFloor;if(k==13)k=1;
 vec2 fw=fwidth(p);float px=max(.0006,max(fw.x,fw.y));float near=1.-smoothstep(.004,.022,px);
 vec4 soft=texture2D(grainMap,p*.043+seed*vec2(7.1,3.7)),mid=texture2D(grainMap,p*.23+seed*5.3),fine=texture2D(grainMap,p*1.9);
 float up=vMasonFace.y,upright=1.-smoothstep(.5,.8,abs(up));
 mShade=vShade;
 if(vBay.w<-.95)mStep(c,p,seed);
 else if(k<=2||k==11){
  // Lutetian limestone: warm, slightly shelly, each block from its own bed.
  vec3 stone=c;vec2 cell=vec2(0.);float joint=0.;
  if(k==0||k==11){
   vec2 size=k==0?vec2(.86+.24*seed,.36+.05*seed):vec2(2.02,1.35);
   vec4 e=mBlock(p+vec2(0.,.004*(soft.g-.5)),size,k==0?.42:.0,seed,cell);
   float h=mHash(cell+seed*71.),d=min(min(e.x,e.y),min(e.z,e.w));
   joint=min(1.6,mLine(d,k==0?.0042:mix(.008,.0035,upright),px)*(.55+.7*mid.r)*(2.-upright));
   stone*=1.+(k==0?.15:.085)*(h-.5);
   stone=mix(stone,stone*vec3(1.05,.985,.88),.55*step(.8,fract(h*7.3)));
   stone=mix(stone,vec3(dot(stone,vec3(.36,.5,.14)))*vec3(1.05,1.02,.97),k==0?.75*step(.955,fract(h*13.1)):.0);
   // Arrises softened by two centuries, with a few chipped corners.
   float chip=smoothstep(.62,.8,mid.a+fine.g*.25)*smoothstep(.05,.0,min(min(e.x,e.y),1.)+min(e.z,e.w));
   mTilt+=mEdge(e,.014)*.34*near+(vec2(fract(h*3.1),fract(h*5.7))-.5)*(k==0?.05:.016);
   joint=max(joint,chip*.75*near);
  }else if(k==2){
   // Ground floor bossage: deep level grooves, shallower risers.
   vec4 e=mBlock(p,vec2(1.18,.52),.0,.0,cell);
   float h=mHash(cell+seed*17.);
   float g=max(mLine(min(e.z,e.w),.017,px),.8*mLine(min(e.x,e.y),.011,px));
   stone*=(1.+.11*(h-.5));
   mTilt+=vec2(smoothstep(.034,.012,e.y)-smoothstep(.034,.012,e.x),(smoothstep(.046,.016,e.w)-smoothstep(.046,.016,e.z)))*.62*(1.-smoothstep(.006,.05,px));
   mShade*=1.-.62*g;stone*=1.-.3*g;
  }else{
   float run=abs(fract(p.x/1.27+seed*3.)-.5)*1.27;
   joint=mLine(.635-run,.0026,px)*.7*upright;
  }
  stone*=1.-.42*joint;mShade*=1.-.2*joint;
  // Pores, shells and slow drifts of tone across the front.
  stone*=1.+.2*(soft.r-.5)+.15*(mid.g-.5)+.12*(fine.b-.5)*near;
  stone*=1.-.17*smoothstep(.6,.84,texture2D(grainMap,p*3.7+.3).a)*near-.1*smoothstep(.5,.9,mid.a)*fine.r*near;
  mTilt+=(vec2(fine.r,fine.g)-.5)*.1*near;
  // Higher up, rain and sun keep it pale.
  stone*=mix(vec3(.955,.94,.915),vec3(1.05,1.045,1.03),smoothstep(3.,22.,p.y));
  float under=max(0.,vBay.y),depth=min(vBay.z,1.);
  float dirt=.75+.7*fract(seed*9.7);
  // Rain never washes the lee of a ledge: soot settles there as a black crust.
  float lee=exp(-under/(.1+.34*depth))*upright;
  float crust=lee*smoothstep(.30,.66,mid.r*.65+soft.g*.5)*(.35+.65*depth);
  // Water runs off sills and ledges in thin dark tears.
  float tear=smoothstep(.47,.8,texture2D(grainMap,vec2(p.x*.37+seed*3.+.004*mid.r,p.y*.013)).g*.75+.25*mid.r);
  float drip=tear*smoothstep(2.6,.15,under)*step(.02,vBay.z);
  float ends=smoothstep(.17,.0,abs(abs(vBay.x)-vBay.w-.1+.05*(mid.r-.5)))*smoothstep(1.9,.1,under)*(.4+.8*tear);
  float foot=smoothstep(1.15,.0,p.y+.55*(mid.r-.5)-.1);
  float ledge=smoothstep(.45,.85,up)*(.45+.5*mid.r);
  float belly=smoothstep(-.4,-.9,up);
  stone=mix(stone,vec3(.075,.067,.058),clamp(crust*.62*dirt+belly*.3*mid.r,0.,.8));
  stone=mix(stone,vec3(.16,.137,.108),clamp(dirt*upright*(drip*.30+ends*.36)+ledge*.42,0.,.7));
  stone=mix(stone,vec3(.13,.115,.09)*(.8+.5*mid.g),foot*.52*upright);
  // A negative half width marks stone that stays damp: moss at its foot and in the lee.
  float moss=max(0.,-vBay.w)*smoothstep(.36,.86,soft.g*.5+mid.g*.55)*(.9*smoothstep(.95,.0,p.y+.7*(mid.r-.5))+.35*smoothstep(.6,.0,under))*upright;
  stone=mix(stone,vec3(.098,.103,.056)*(.7+.7*mid.r),min(.72,moss));
  // New blocks let in where the old ones had failed: closer grained, not yet weathered.
  float mend=k==0?step(.94,mHash(cell*1.7+seed*41.))*upright:0.;
  stone=mix(stone,vec3(.50,.45,.37)*(.95+.1*mid.r),mend*.5);
  mShade*=1.-smoothstep(.08,.55,depth)*.5*exp(-under/(.25+.55*depth))*upright;
  c=stone;mRough=.9-.1*mend+.05*mid.r;
  gmWall(c,mRough,p,vMasonAt,vMasonFace,high,under,depth,upright,soft,mid,fine,px,seed,bronze);
 }else if(k==3){
  // Natural zinc: standing seams, each tray weathered its own blue-grey.
  float x=p.x/.52+seed*5.,i=floor(x),f=abs(fract(x)-.5);
  float side=sign(fract(x)-.5);
  float h=mHash(vec2(i,floor(p.y/2.1+mHash(vec2(i,3.)))));
  c*=(.93+.14*h)*(1.+.3*(mid.r-.5));
  float bloom=smoothstep(.52,.8,texture2D(grainMap,vec2(p.x*.31,p.y*.09)+seed).g*.7+.3*soft.r);
  c=mix(c,vec3(.56,.58,.58),bloom*.24);c=mix(c,vec3(.17,.155,.135),smoothstep(.55,.8,soft.g)*.25);
  float vis=1.-smoothstep(.02,.2,px);
  mTilt.x+=side*smoothstep(.44,.47,f)*(1.-smoothstep(.485,.5,f))*.9*vis;
  mShade*=1.-.35*smoothstep(.425,.455,f)*(1.-smoothstep(.47,.49,f))*vis;
  mTilt+=(vec2(mid.r,mid.g)-.5)*.07;
  mRough=.46+.24*bloom+.14*mid.r;mMetal=.42*(1.-bloom*.6);gmZinc(c,mMetal,p,soft,mid,seed);
 }else if(k==4){
  // Angers slate, small and thin, the odd one replaced or slipped.
  vec2 cell;vec4 e=mBlock(p,vec2(.21,.125),.12,seed,cell);float h=mHash(cell+seed*7.);
  float vis=1.-smoothstep(.012,.06,px),gap=mLine(min(min(e.x,e.y),e.z),.0032,px);
  c*=mix(1.,.72+.56*h,mix(.5,1.,vis))*(1.+.25*(mid.r-.5));c=mix(c,c*vec3(.92,1.02,1.1),step(.7,fract(h*5.)));
  c=mix(c,vec3(.2,.21,.15),smoothstep(.6,.85,soft.g)*.3);
  c*=1.-.6*gap;mShade*=1.-.35*smoothstep(.02,.0,e.w)*vis;
  mTilt+=((vec2(fract(h*3.7),fract(h*9.1))-.5)*.14+vec2(0.,-.05))*vis;
  mRough=.5+.3*fract(h*11.);
 }else if(k==5){
  // Rendered party wall: patched, washed by rain from the coping, ghosted by old flues.
  float flue=smoothstep(.56,.62,texture2D(grainMap,vec2(p.x*.09+seed,.3)).g)*smoothstep(.3,.7,soft.g+.2);
  c=mix(c,vec3(dot(c,vec3(.33))),.45);c*=1.+.5*(soft.r-.5)+.24*(mid.g-.5)-.16*flue;
  float run=smoothstep(.45,.85,texture2D(grainMap,vec2(p.x*.21+seed+.02*mid.r,p.y*.021)).g*.7+.3*mid.r);
  c=mix(c,vec3(.16,.15,.135),run*(.08+.36*exp(-max(0.,vBay.y)*.28))+.4*smoothstep(1.5,0.,p.y)*mid.r);
  vec2 cell;vec4 e=mBlock(p,vec2(3.4,2.3),.7,seed,cell);float h=mHash(cell+seed*19.);
  c*=1.+.16*(h-.5)*step(.45,fract(h*7.7));c=mix(c,vec3(.44,.42,.38),step(.9,fract(h*3.7))*.5);
  mTilt+=(vec2(fine.r,fine.g)-.5)*.16*near+(vec2(mid.r,mid.g)-.5)*.06;mRough=.94;
  gmWall(c,mRough,p,vMasonAt,vMasonFace,high,max(0.,vBay.y),min(vBay.z,1.),upright,soft,mid,fine,px,seed,0.);
 }else if(k==6||k==14){
  // Oil paint on joinery: brush drag, knocks and dust near the ground. Bronze does not chip.
  float drag=texture2D(grainMap,vec2(p.x*6.,p.y*.35)).b;
  c*=1.+.1*(drag-.5)*near+.16*(soft.g-.5);
  c=mix(c,c*.45+vec3(.10,.09,.075),smoothstep(.75,.0,p.y)*(.35+.4*mid.r));
  if(k==6)c=mix(c,vec3(.33,.27,.2),smoothstep(.76,.8,texture2D(grainMap,p*1.3).a)*.5*near*smoothstep(1.3,.1,p.y));
  mTilt+=vec2(drag-.5,mid.g-.5)*.035;mRough=.36+.22*mid.r+.12*soft.r;if(k==6)gmPaint(c,mRough,vMasonAt,high,soft,mid,seed);
 }else if(k==7){
  vec2 cell;vec4 e=mBlock(p,vec2(.226,.067),.0,seed,cell);cell.x+=.5*mod(cell.y,2.);float h=mHash(cell+seed*7.);
  float vis=1.-smoothstep(.008,.045,px),gap=mLine(min(min(e.x,e.y),min(e.z,e.w)),.0055,px);
  c*=1.+mix(.18,.62,vis)*(h-.5)+.3*(mid.r-.5);
  c=mix(c,vec3(.43,.38,.31)*(.8+.4*mid.g),gap*.8);
  float lee=exp(-max(0.,vBay.y)/(.12+.5*min(vBay.z,1.)));
  c=mix(c,vec3(.06,.05,.045),.45*lee*mid.r+.25*smoothstep(.6,.85,soft.g));
  mTilt+=(mEdge(e,.007)*.3+(vec2(fine.r,fine.g)-.5)*.2)*vis;mShade*=1.-.2*gap;mRough=.9;
  mShade*=1.-smoothstep(.08,.55,min(vBay.z,1.))*.5*exp(-max(0.,vBay.y)/.6);
  gmWall(c,mRough,p,vMasonAt,vMasonFace,high,max(0.,vBay.y),min(vBay.z,1.),upright,soft,mid,fine,px,seed,0.);
 }else if(k==8){
  c*=1.+.5*(mid.r-.5)+.25*(soft.g-.5);c=mix(c,vec3(.04,.036,.033),smoothstep(.45,.0,vBay.y)*.75);mRough=.9;
 }else if(k==9){
  c*=1.+.35*(mid.r-.5);c=mix(c,vec3(.16,.075,.035),smoothstep(.64,.78,mid.g)*.5);mRough=.5+.25*mid.r;mMetal=.35;
 }else if(k==10){
  c*=1.+.3*(mid.r-.5);mRough=.28+.3*mid.g;mMetal=1.;
 }else{mRough=1.;}
 // Rain darkens whatever no ledge shelters, and puts a shine on it.
 float open=smoothstep(.0,1.2,vBay.y/max(.15,vBay.z));
 if(vBay.w<-.95){open=1.;up=mix(up,mSlope.y,mFar);}
 float wet=weatherFilm.y*(.4+.6*smoothstep(-.1,.7,up))*open;
 c*=1.-.3*wet;mRough=mix(mRough,min(mRough,.34),wet*.7);
}`;

let shared = null;
export function masonry() {
  if (shared) return shared;
  grain.value ??= grainMap();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.name = "masonry";
  m.userData.attributes = ["color", "bay", "kind"];
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, pavement, { grainMap: grain, lampField });
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec4 bay;attribute vec4 kind;
varying vec3 vMasonAt,vMasonFace;varying vec2 vMason;varying vec4 vBay;varying float vShade,vFloor;flat varying float vKind;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
vMason=uv;vBay=bay*10.;vFloor=dot(kind.zw,vec2(65280.,255.))/1000.-32.;vKind=kind.x*255.;vShade=kind.y;vMasonAt=(modelMatrix*vec4(transformed,1.)).xyz;vMasonFace=mat3(modelMatrix)*objectNormal;`
      )
      // The great steps take their shadow on the plane that touches every nosing: the shadow
      // map is coarser than one step, and would lay rings over a whole flight. The corners
      // below that plane are the ones with no way left to the corner.
      .replace("#include <shadowmap_vertex>", "#ifdef USE_SHADOWMAP\nif(bay.w<-.095)worldPosition.y+=.05+.149*step(bay.y,.0005);\n#endif\n#include <shadowmap_vertex>\n#ifdef USE_SHADOWMAP\nif(bay.w<-.095)vSunFacing=mat3(directionalShadowMatrix[0])*vec3(0.,.93,-.36);\n#endif");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + GLSL)
      .replace("#include <color_fragment>", "diffuseColor.rgb=vColor.rgb*vColor.rgb;mason(diffuseColor.rgb,vColor.a);")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mRough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=mMetal;")
      .replace(
        "#include <normal_fragment_maps>",
        `{vec3 N=normalize(mix(normalize(vMasonFace),mSlope,mFar));vec3 T=abs(N.y)>.98?vec3(1.,0.,0.):normalize(vec3(N.z,0.,-N.x));
normal=normalize((viewMatrix*vec4(N+T*mTilt.x+cross(N,T)*mTilt.y,0.)).xyz);}`
      )
      .replace(
        "#include <aomap_fragment>",
        `reflectedLight.indirectDiffuse*=mShade;reflectedLight.indirectSpecular*=mShade*mShade;reflectedLight.directDiffuse*=mix(1.,mShade,.35);`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
{vec3 N=normalize(mix(vMasonFace,mSlope,mFar));float lamp=texture2D(streetMap,(vMasonAt.xz+N.xz*1.4-lampField.xy)/lampField.zw).g*nightLight;
float lift=(vMason.y-2.4)/3.4;totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.55,.23)*lamp*.75*exp(-lift*lift)*(.45+.55*mShade);}`
      );
  };
  m.customProgramCacheKey = () => "masonry-1";
  return (shared = m);
}

const linear = new THREE.Color();
// Metres to a sixteen-bit share of ten.
const tenths = (v) => Math.round(Math.max(-1, Math.min(1, v / 10)) * 32767);
// The brush for that material: keeps the current stone, tint and shelter, and
// offers the few shapes a façade is made of.
export class Mason extends Faces {
  constructor() {
    super({ color: [4, Uint8Array, true], bay: [4, Int16Array, true], kind: [4, Uint8Array, true] });
    this.origin = 0;
    this.open();
  }
  at(...frame) {
    this.floors = [];
    return super.at(...frame);
  }
  // The pavement before this stretch of wall, in millimetres above -32 m.
  floor(x) {
    const k = Math.round(x * 2),
      [X, , Z, tx, tz] = this.frame;
    return (this.floors[k] ??= Math.round(1000 * Math.max(0, Math.min(65, 32 + groundHeight(X + (k / 2) * tx - 0.7 * tz, Z + (k / 2) * tz + 0.7 * tx)))));
  }
  // Colours are stored as square roots: eight bits then keep the dark paints smooth.
  use(kind, color, seed = 0) {
    linear.set(color);
    const s = this.state;
    s.kind[0] = kind;
    s.color = [linear.r, linear.g, linear.b].map((c) => Math.round(255 * Math.sqrt(Math.min(1, c))));
    s.color.push(Math.floor((seed % 1) * 255));
    return this;
  }
  tint(k) {
    for (let i = 0; i < 3; i++) this.state.color[i] = Math.min(255, Math.round(this.state.color[i] * Math.sqrt(k)));
    return this;
  }
  // Shelter: x of the bay, height of the ledge overhead, how far it projects, half the window.
  under(cx, ledge, depth, half) {
    this.shelter = [cx, ledge, depth, half];
    return this;
  }
  open() {
    this.shelter = null;
    return this;
  }
  shade(...ao) {
    this.ao = ao.length ? ao : null;
    return this;
  }
  // One normal for the quad, or one for each corner where it is part of a curve.
  put(points, normal, uvs) {
    const { bay, kind } = this.state,
      smooth = Array.isArray(normal[0]),
      s = this.shelter,
      ao = this.ao;
    for (let i = 0; i < 4; i++) {
      const [x, y, z] = points[i];
      bay[0] = s ? tenths(x - s[0]) : tenths(9);
      bay[1] = s ? tenths(s[1] - y) : tenths(9);
      bay[2] = s ? tenths(s[2]) : 0;
      bay[3] = s ? tenths(s[3]) : 0;
      kind[1] = ao ? Math.round(255 * ao[i % ao.length]) : 255;
      const floor = this.floor(x);
      kind[2] = floor >> 8;
      kind[3] = floor & 255;
      const [nx, ny, nz] = smooth ? normal[i] : normal;
      this.vertex(x, y, z, nx, ny, nz, uvs[i][0] + this.origin, uvs[i][1]);
    }
  }
  front(x0, x1, y0, y1, z) {
    if (x1 - x0 < 0.002 || y1 - y0 < 0.002) return this;
    this.put([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, 1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    return this;
  }
  // A cheek across the wall: dir 1 faces right. First corner nearest the viewer's left.
  side(x, y0, y1, z0, z1, dir) {
    const [a, b] = dir > 0 ? [z1, z0] : [z0, z1];
    this.put([[x, y0, a], [x, y0, b], [x, y1, b], [x, y1, a]], [dir, 0, 0], [[x - a * dir, y0], [x - b * dir, y0], [x - b * dir, y1], [x - a * dir, y1]]);
  }
  level(x0, x1, z0, z1, y, dir, k0 = 0, k1 = 0) {
    const p = [[x0 - k0 * z1, y, z1], [x1 + k1 * z1, y, z1], [x1 + k1 * z0, y, z0], [x0 - k0 * z0, y, z0]];
    if (dir < 0) p.reverse();
    this.put(p, [0, dir, 0], p.map(([x, , z]) => [x, y + z]));
  }
  box(x0, x1, y0, y1, z0, z1, skip = "") {
    this.front(x0, x1, y0, y1, z1);
    this.side(x0, y0, y1, z0, z1, -1);
    this.side(x1, y0, y1, z0, z1, 1);
    if (!skip.includes("t")) this.level(x0, x1, z0, z1, y1, 1);
    if (!skip.includes("b")) this.level(x0, x1, z0, z1, y0, -1);
    return this;
  }
  // Runs a moulding along the wall. The profile is [out, up] from the bottom; k is
  // the mitre at each end, or null for a return against the wall.
  moulding(profile, y, x0, x1, k0 = null, k1 = null) {
    let v = 0;
    for (let i = 0; i < profile.length - 1; i++) {
      const [z0, a] = profile[i],
        [z1, b] = profile[i + 1],
        len = Math.hypot(z1 - z0, b - a);
      if (len < 1e-4) continue;
      const l0 = x0 - (k0 ?? 0) * z0,
        l1 = x0 - (k0 ?? 0) * z1,
        r0 = x1 + (k1 ?? 0) * z0,
        r1 = x1 + (k1 ?? 0) * z1;
      this.put(
        [[l0, y + a, z0], [r0, y + a, z0], [r1, y + b, z1], [l1, y + b, z1]],
        [0, -(z1 - z0) / len, (b - a) / len],
        [[l0, y + v], [r0, y + v], [r1, y + v + len], [l1, y + v + len]]
      );
      v += len;
      if (b - a > 1e-4)
        for (const [k, x, dir] of [[k0, x0, -1], [k1, x1, 1]]) {
          if (k !== null) continue;
          const c = [[x, y + a, z0], [x, y + a, 0], [x, y + b, 0], [x, y + b, z1]];
          if (dir < 0) c.reverse();
          this.put(c, [dir, 0, 0], c.map(([, h, z]) => [x + z, h]));
        }
    }
  }
  // A turned or square shaft; rings are [radius, height].
  shaft(cx, cz, y, rings, sides = 6, turn = 0) {
    for (let j = 0; j < rings.length - 1; j++) {
      const [r0, a] = rings[j],
        [r1, b] = rings[j + 1],
        slope = (r0 - r1) / Math.max(0.001, Math.hypot(b - a, r0 - r1));
      for (let i = 0; i < sides; i++) {
        const s = turn + (i / sides) * Math.PI * 2,
          e = turn + ((i + 1) / sides) * Math.PI * 2,
          m = (s + e) / 2;
        const at = (t, r, h) => [cx + Math.sin(t) * r, y + h, cz + Math.cos(t) * r];
        this.put(
          [at(s, r0, a), at(e, r0, a), at(e, r1, b), at(s, r1, b)],
          [Math.sin(m) * Math.sqrt(1 - slope * slope), slope, Math.cos(m) * Math.sqrt(1 - slope * slope)],
          [[cx + s * r0, y + a], [cx + e * r0, y + a], [cx + e * r1, y + b], [cx + s * r1, y + b]]
        );
      }
    }
    return this;
  }
}
