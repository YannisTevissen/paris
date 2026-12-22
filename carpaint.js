import * as THREE from "./vendor/three.module.js";
import { pavement } from "./pavement.js";

// Every car on the map is drawn by four materials. What differs from one car
// to the next (dirt, lamps, number plate) sits in a small texture with one
// row per car: [head, tail, brake, saloon light] [left, right, roof sign, -] [dirt, seed, plate, flake].
function stateTexture(cars) {
  const t = new THREE.DataTexture(new Float32Array(4 * 4 * cars), 4, cars, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

export const PLATES = 24;
const ROWS = PLATES + 8;
export const SIGN = { taxi: PLATES, bus: PLATES + 1, line: PLATES + 2, blank: PLATES + 3 };
// Printed matter: number plates, the taxi sign, bus destinations.
function printAtlas() {
  const c = document.createElement("canvas"),
    H = 64;
  c.width = 512;
  c.height = ROWS * H;
  const g = c.getContext("2d");
  let seed = 90210;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const letters = "ABCDEFGHJKLMNPQRSTVWXYZ";
  const pick = (n) => Array.from({ length: n }, () => letters[Math.floor(rand() * letters.length)]).join("");
  g.textAlign = "center";
  g.textBaseline = "middle";
  const words = (text, x, y, font, fill, most, stretch = 1) => {
    g.font = font;
    g.fillStyle = fill;
    const w = g.measureText(text).width;
    g.save();
    g.translate(x, y);
    g.scale(w > most ? most / w : stretch, 1);
    g.fillText(text, 0, 0);
    g.restore();
  };
  for (let i = 0; i < PLATES; i++) {
    const y = i * H;
    g.fillStyle = "#e9e8e2";
    g.fillRect(0, y, 512, H);
    g.fillStyle = "#1d3c97";
    g.fillRect(0, y, 40, H);
    g.fillRect(472, y, 40, H);
    // A ring of stars, the country letter, the département.
    g.fillStyle = "#e8c93c";
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * 6.283;
      g.fillRect(20 + 10 * Math.cos(a) - 1, y + 20 + 10 * Math.sin(a) - 1, 2.4, 2.4);
    }
    words("F", 20, y + 48, "bold 22px Arial", "#f2f2ee", 30);
    words(["75", "92", "78", "94", "75", "93"][i % 6], 492, y + 48, "bold 20px Arial", "#f2f2ee", 34);
    const number = `${pick(2)}-${String(100 + Math.floor(rand() * 899))}-${pick(2)}`;
    words(number, 256, y + 35, '700 58px "DIN Alternate","Arial Narrow",Arial,sans-serif', "#16171a", 400);
    g.strokeStyle = "rgba(20,20,22,.55)";
    g.lineWidth = 3;
    g.strokeRect(1.5, y + 1.5, 509, H - 3);
  }
  const slab = (row, back, draw) => {
    g.fillStyle = back;
    g.fillRect(0, row * H, 512, H);
    draw(row * H + H / 2);
  };
  slab(SIGN.taxi, "#f1efe6", (y) => words("TAXI PARISIEN", 256, y + 3, "700 50px Arial", "#17181a", 470));
  slab(SIGN.bus, "#0b0b0a", (y) => words("63  PORTE DE LA MUETTE", 256, y + 3, "700 46px Arial", "#ffb52e", 490));
  slab(SIGN.line, "#0b0b0a", (y) => words("63", 256, y + 3, "700 58px Arial", "#ffb52e", 490, 3.6));
  slab(SIGN.blank, "#d9dcd9", () => {});
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = 8;
  return t;
}

const VERTEX = `
#include <common>
attribute vec4 tint,mat;
uniform highp sampler2D carState;
varying vec3 vCar,vStreet;flat varying vec4 vSelf;varying vec4 vTint,vMat;`;
const SPREAD = `
#include <begin_vertex>
int batch=int(getIndirectIndex(gl_DrawID));
bool wheel=batch>=CARS&&batch<CARS*5;
int car=batch%CARS;
vCar=position;vSelf=texelFetch(carState,ivec2(2,car),0);
if(wheel)vSelf.w=-1.;`;
const NOISE = `
#include <common>
uniform vec3 weatherFilm;
varying vec3 vCar,vStreet;flat varying vec4 vSelf;varying vec4 vTint,vMat;
float cHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float cNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(cHash(i),cHash(i+vec3(1,0,0)),f.x),mix(cHash(i+vec3(0,1,0)),cHash(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(cHash(i+vec3(0,0,1)),cHash(i+vec3(1,0,1)),f.x),mix(cHash(i+vec3(0,1,1)),cHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
// Road film: thick along the sills and behind the wheels, a veil of dust on top.
float roadDirt(vec3 n){
 float low=1.-smoothstep(.16,.78,vCar.y),patchy=cNoise(vCar*vec3(3.1,7.,3.1)+vSelf.y*37.);
 float spray=cNoise(vCar*vec3(26.,60.,26.)+vSelf.y*11.);
 return clamp(vSelf.x*(low*low*(.35+.9*patchy)*(.55+.6*spray)+.16*max(n.y,0.)*(.4+patchy)+.05),0.,.85);}
// Standing drops: a slope to bend the normal by, and how much of the skin they cover.
vec3 beads(vec3 n,float scale,float amount,float near){
 if(amount*near<.01)return vec3(0.);
 vec3 w=abs(n);vec2 p=w.y>max(w.x,w.z)*.8?vCar.xz:w.x>w.z?vCar.zy:vCar.xy;
 p=p*scale+vSelf.y*17.;vec2 c=floor(p),q=fract(p)-.5;
 float a=cHash(vec3(c,3.)),b=cHash(vec3(c,7.));q-=(vec2(a,b)-.5)*.5;
 float r=.12+.24*cHash(vec3(c,11.)),d=length(q);
 if(b>amount||d>r)return vec3(0.);
 return vec3(q/r*near,near);}`;
const GROUNDED = `
#include <lights_fragment_end>
{
 // The street under the car is dark: dim what faces it, most of all low down.
 vec3 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
 float height=max(vStreet.y,0.);
 float sees=smoothstep(-.75,.35,dot(normal,up)+height*.5);
 reflectedLight.indirectDiffuse*=mix(.3,1.,sees);
 float down=smoothstep(.12,-.5,dot(reflect(-geometryViewDir,normal),up))*exp(-height*1.1);
 reflectedLight.indirectSpecular*=1.-.72*down;
 #ifdef USE_CLEARCOAT
 clearcoatSpecularIndirect*=1.-.72*down;
 #endif
}`;
// Snow lies on what crowns the roof, not on wheels or on the seats inside.
const TOPSIDE = "(vSelf.w < 0. ? 0. : smoothstep(1.2, 1.4, vCar.y))";
function outfit(material, state, cars, name, edit) {
  material.name = "car-" + name;
  material.defines = { ...material.defines, CARS: cars };
  material.customProgramCacheKey = () => "car-" + name + cars;
  material.onBeforeCompile = (s) => {
    s.uniforms.carState = { value: state };
    s.uniforms.weatherFilm = pavement.weatherFilm;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", VERTEX)
      .replace("#include <begin_vertex>", SPREAD + "\nvTint=tint;vMat=mat;")
      // Height above the car's own patch of road.
      .replace("#include <project_vertex>", "#include <project_vertex>\nvStreet=wheel?vec3(0.,.3+.8*(batchingMatrix*vec4(position,0.)).y,0.):vCar;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", NOISE).replace("#include <lights_fragment_end>", GROUNDED);
    edit(s);
  };
  return material;
}
const swap = (s, stage, name, code) => (s[stage] = s[stage].replace("#include <" + name + ">", code));

export function carMaterials(cars) {
  const state = stateTexture(cars);
  const paint = outfit(
    new THREE.MeshPhysicalMaterial({ roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.035 }),
    state,
    cars,
    "paint",
    (s) => {
      // Snow on the roof and the bonnet has a thickness.
      s.vertexShader = s.vertexShader.replace("attribute vec4 tint,mat;", "uniform vec3 weatherFilm;").replace("vTint=tint;vMat=mat;", "vTint=vMat=vec4(0.);transformed.y+=.05*smoothstep(.2,.88,weatherFilm.z)*smoothstep(.72,.97,normal.y)*smoothstep(.6,.75,position.y);");
      swap(s, "fragmentShader", "color_fragment", `#include <color_fragment>
 vec3 skin=normalize(cross(dFdx(vCar),dFdy(vCar)));
 float pixel=length(fwidth(vCar)),dirt=roadDirt(skin.y<0.?-skin:skin);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.1,.092,.08),dirt);`);
      swap(s, "fragmentShader", "roughnessmap_fragment", "float roughnessFactor=mix(roughness+.1*vSelf.w,.85,dirt);");
      swap(s, "fragmentShader", "metalnessmap_fragment", "float metalnessFactor=vSelf.w*.62*(1.-dirt);");
      swap(s, "fragmentShader", "normal_fragment_maps", `
 // Coarse panels seen edge-on: a smoothed normal may point away from the eye,
 // which would paint them black.
 vec3 eye=normalize(vViewPosition);
 normal=normalize(normal+eye*max(0.,.12-dot(normal,eye)));
 // Aluminium flake under the lacquer, a hint of orange peel in it.
 float close=1.-smoothstep(.0004,.0018,pixel);
 vec3 flake=vec3(cHash(floor(vCar*830.)),cHash(floor(vCar*830.)+5.),cHash(floor(vCar*830.)+9.))-.5;
 normal=normalize(normal+flake*.42*vSelf.w*close);`);
      swap(s, "fragmentShader", "clearcoat_normal_fragment_maps", `
 float peel=1.-smoothstep(.0008,.004,pixel);
 vec3 wave=vec3(cNoise(vCar*150.),cNoise(vCar*150.+7.),cNoise(vCar*150.+13.))-.5;
 clearcoatNormal=normalize(clearcoatNormal+wave*.016*peel+eye*max(0.,.12-dot(clearcoatNormal,eye)));
 vec3 drop=beads(skin,78.,weatherFilm.x*.62,1.-smoothstep(.0007,.0028,pixel));
 if(drop.z>0.){vec3 t=normalize(cross(clearcoatNormal,vec3(.31,.9,.3))),b=cross(clearcoatNormal,t);
  clearcoatNormal=normalize(clearcoatNormal+(t*drop.x+b*drop.y)*.75);diffuseColor.rgb*=.86;}`);
      swap(s, "fragmentShader", "lights_physical_fragment", "#include <lights_physical_fragment>\nmaterial.clearcoat*=1.-dirt*.95;material.clearcoatRoughness=mix(material.clearcoatRoughness,.5,dirt);");
    }
  );
  const trim = outfit(new THREE.MeshStandardMaterial(), state, cars, "trim", (s) => {
    s.vertexShader = s.vertexShader.replace("vMat=mat;", "vMat=mat;vec4 lamps=texelFetch(carState,ivec2(0,car),0);vMat.a=lamps.x;vSaloon=lamps.w;")
      .replace("#include <common>", "#include <common>\nflat varying float vSaloon;");
    s.uniforms.print = { value: printAtlas() };
    s.fragmentShader = "#define SNOW_KEEP " + TOPSIDE + "\nuniform sampler2D print;\nflat varying float vSaloon;\n" + s.fragmentShader;
    swap(s, "fragmentShader", "color_fragment", `
 float glow=0.;
 if(vMat.b>.5){
  float row=floor(vTint.b*255.+.5);if(row>254.)row=vSelf.z;
  diffuseColor.rgb=texture2D(print,vec2(vTint.r,(row+clamp(1.-vTint.g,.02,.98))/${ROWS}.)).rgb;
  // Roof signs are lit with the lamps, number plates less so, displays always.
  glow=row>${SIGN.taxi}.5?1.6:vMat.a*(row>${PLATES - 1}.5?.5:.12);
 }else diffuseColor.rgb=vTint.rgb*vTint.rgb;
 float grime=vSelf.w<0.?.05+.16*cNoise(vCar*19.):roadDirt(vec3(0.));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.082,.076,.068),grime*(1.-.6*vMat.b));
 // Lamps along the ceiling light the seats and whoever sits on them.
 if(vSelf.w>=0.&&abs(vCar.z)<1.13&&abs(vCar.x)<5.5)glow+=vSaloon*smoothstep(.3,.9,vCar.y)*(1.-vMat.b);
 vec3 lit=diffuseColor.rgb*glow;
 if(vSelf.w<0.){
  // Tread blocks and the moulded rings of the sidewall.
  float r=length(vCar.xy),turn=atan(vCar.y,vCar.x)*11.14;
  float tread=smoothstep(.309,.312,r)*(1.-smoothstep(.0,.012,fwidth(turn)*.02));
  diffuseColor.rgb*=1.-.75*tread*step(.72,fract(turn+abs(vCar.z)*9.));
  float wall=smoothstep(.222,.226,r)*(1.-smoothstep(.3,.305,r));
  diffuseColor.rgb*=1.+wall*(.45*step(.6,cHash(vec3(floor(turn*1.6),1.,2.)))*step(.262,r)*step(r,.274)+.3*smoothstep(.4,.5,abs(fract(r*62.)-.5)));
 }`);
    swap(s, "fragmentShader", "roughnessmap_fragment", "float roughnessFactor=mix(vMat.r,.9,grime);");
    swap(s, "fragmentShader", "metalnessmap_fragment", "float metalnessFactor=vMat.g*(1.-grime*.8);");
    swap(s, "fragmentShader", "emissivemap_fragment", "totalEmissiveRadiance=lit;");
  });
  const glass = outfit(new THREE.MeshStandardMaterial({ roughness: 0.03, transparent: true, depthWrite: false }), state, cars, "glass", (s) => {
    s.vertexShader = s.vertexShader.replace("attribute vec4 tint,mat;", "attribute vec4 tint;").replace("vMat=mat;", "vMat=vec4(0.);");
    swap(s, "fragmentShader", "color_fragment", `
 float pixel=length(fwidth(vCar)),veil=roadDirt(vec3(0.,.35,0.))*.5;
 diffuseColor.rgb=mix(vTint.rgb*vTint.rgb,vec3(.2,.18,.15),veil);`);
    swap(s, "fragmentShader", "normal_fragment_maps", `
 vec3 drop=beads(normalize(cross(dFdx(vCar),dFdy(vCar))),64.,weatherFilm.x*.5*step(.7,vCar.y),1.-smoothstep(.0007,.0028,pixel));
 if(drop.z>0.){vec3 t=normalize(cross(normal,vec3(.31,.9,.3))),b=cross(normal,t);normal=normalize(normal+(t*drop.x+b*drop.y)*.8);}`);
    // Reflections lie on top of the pane at full strength, whatever the tint.
    swap(s, "fragmentShader", "opaque_fragment", `
 float facing=saturate(dot(normalize(normal),normalize(vViewPosition)));
 float cover=1.-(1.-max(vTint.a,veil))*(1.-(.04+.96*pow(1.-facing,5.)));
 outgoingLight=(totalDiffuse*max(vTint.a,veil)+totalSpecular*1.5)/cover;
 diffuseColor.a=cover;
 #include <opaque_fragment>`);
  });
  const lens = outfit(new THREE.MeshStandardMaterial({ roughness: 0.09 }), state, cars, "lens", (s) => {
    s.vertexShader = s.vertexShader.replace(
      "vTint=tint;vMat=mat;",
      `vTint=tint;vec4 on=texelFetch(carState,ivec2(0,car),0),turn=texelFetch(carState,ivec2(1,car),0);
 vMat=vec4(dot(mat.xyz,on.xyz),mat.w*(position.z>0.?turn.y:turn.x),mat.w,0.);`
    );
    swap(s, "fragmentShader", "color_fragment", `
 vec3 hue=vTint.rgb*vTint.rgb;float flute=.5+.5*sin(vCar.y*620.)*sin((vCar.x+vCar.z)*620.);
 flute=mix(flute,.5,smoothstep(.002,.006,length(fwidth(vCar))));
 diffuseColor.rgb=hue*(.22+.6*flute);`);
    swap(s, "fragmentShader", "emissivemap_fragment", `
 totalEmissiveRadiance=(hue*vMat.r+vec3(1.,.33,.03)*vMat.g)*(.55+.9*flute);`);
  });
  return { state, paint, trim, glass, lens };
}
