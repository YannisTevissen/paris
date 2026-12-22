import * as THREE from "./vendor/three.module.js";
import { AREA, LIFT, planGrid, turfAt } from "./park-plan.js";
import { gardenY, grade } from "./terrain.js";
import { pavement } from "./pavement.js";

// The lawns. One ground sheet with a trimmed, rounded edge, and real blades on
// it wherever the camera is: curved ones near, small cards of blades further
// out, then only the sheet, which is coloured and lit by the same functions.
// Every blade belongs to a cell of the world, so nothing slides or pops.
const { W, H, CELL } = planGrid;
let seed = 51;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));

// ---- Maps ------------------------------------------------------------------
const plan = new Uint8Array(W * H * 4);
for (let k = 0; k < W * H; k++) {
  plan[k * 4] = byte((planGrid.turf[k] / 4 + 0.5) * 255);
  plan[k * 4 + 1] = byte(planGrid.wear[k] * 255);
  plan[k * 4 + 2] = byte(planGrid.length[k] * 127);
  plan[k * 4 + 3] = 255;
}
const planMap = new THREE.DataTexture(plan, W, H);
planMap.minFilter = planMap.magFilter = THREE.LinearFilter;
planMap.needsUpdate = true;
// Darken the ground at the foot of anything that stands on it.
export function shadeFoot(x, z, radius, amount = 0.6) {
  const reach = radius + 0.9;
  for (let j = Math.ceil((z - reach - AREA.z0) / CELL); j <= (z + reach - AREA.z0) / CELL; j++)
    for (let i = Math.ceil((x - reach - AREA.x0) / CELL); i <= (x + reach - AREA.x0) / CELL; i++) {
      if (i < 0 || j < 0 || i >= W || j >= H) continue;
      const d = Math.hypot(AREA.x0 + i * CELL - x, AREA.z0 + j * CELL - z),
        k = (j * W + i) * 4 + 3;
      plan[k] = Math.min(plan[k], byte(255 * (1 - amount * (1 - THREE.MathUtils.smoothstep(d, radius * 0.7, reach)))));
    }
  planMap.needsUpdate = true;
}
const GX = 257,
  GZ = 97;
const levels = new Float32Array(GX * GZ);
for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) levels[j * GX + i] = gardenY + LIFT + grade(i * 2 - 256, j * 2 - 240);
const levelMap = new THREE.DataTexture(levels, GX, GZ, THREE.RedFormat, THREE.FloatType);
levelMap.needsUpdate = true;

// Turf seen from above, drawn blade by blade over dark thatch. The colour is a
// ratio round one, so the lawn's own colour can vary over the map.
const T = 1024;
function turfMaps() {
  const top = new Float32Array(T * T),
    tone = new Float32Array(T * T).fill(0.4),
    warm = new Float32Array(T * T);
  for (let n = 0; n < 46000; n++) {
    let x = rnd() * T,
      y = rnd() * T,
      a = rnd() * 6.283;
    const length = 16 + rnd() * 34,
      bend = (rnd() - 0.5) * 0.06,
      width = 1.1 + rnd() * 1.5,
      light = 0.62 + rnd() * 0.75,
      hue = rnd() < 0.09 ? 1 : (rnd() - 0.5) * 0.7,
      height = 0.25 + (n / 46000) * 0.45 + rnd() * 0.3;
    for (let s = 0; s < length; s++) {
      const t = s / length,
        half = width * (1 - t * t),
        c = Math.cos(a),
        q = Math.sin(a);
      for (let w = -half; w <= half; w += 0.7) {
        const i = (((y + c * w) | 0) & (T - 1)) * T + (((x - q * w) | 0) & (T - 1)),
          h = height * (0.35 + 0.65 * Math.sin(Math.min(1, t * 1.25) * 1.57));
        if (h < top[i]) continue;
        top[i] = h;
        tone[i] = light * (0.45 + 0.75 * t) * (w > half * 0.25 ? 0.86 : 1.05);
        warm[i] = hue;
      }
      x += c;
      y += q;
      a += bend;
    }
  }
  let mean = 0;
  for (const v of tone) mean += v;
  mean /= T * T;
  const colour = new Uint8Array(T * T * 4),
    normal = new Uint8Array(T * T * 4),
    at = (x, y) => top[(y & (T - 1)) * T + (x & (T - 1))];
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const i = y * T + x,
        v = (tone[i] / mean) * 112,
        w = warm[i];
      colour.set([byte(v * (1 + Math.max(0, w) * 0.5)), byte(v * (1 + 0.08 * w)), byte(v * (1 - 0.2 * w)), byte(top[i] * 255)], i * 4);
      const dx = (at(x - 1, y) - at(x + 1, y)) * 1.6,
        dy = (at(x, y - 1) - at(x, y + 1)) * 1.6,
        l = 127 / Math.hypot(dx, dy, 1);
      normal.set([128 + dx * l, 128 + dy * l, 128 + l, 255], i * 4);
    }
  return [colour, normal].map((data) => {
    const t = new THREE.DataTexture(data, T, T);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  });
}
// Four cards of standing blades side by side, and a strip of small things that
// grow or lie in a lawn: clover, daisies, plane leaves, twigs.
function drawn(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function bladeCards() {
  return drawn(1024, 128, (g) => {
    for (let card = 0; card < 4; card++)
      for (let n = 0; n < 40; n++) {
        const x = card * 256 + 26 + rnd() * 204,
          tall = 44 + rnd() * 74 * (1 - Math.abs(x - card * 256 - 128) / 190),
          lean = (rnd() - 0.5) * 60,
          w = 4 + rnd() * 5,
          v = 130 + rnd() * 90,
          shade = g.createLinearGradient(0, 128, 0, 128 - tall);
        shade.addColorStop(0, `rgb(${v * 0.74},${v * 0.74},${v * 0.7})`);
        shade.addColorStop(1, `rgb(${v},${v},${v * 0.92})`);
        g.fillStyle = shade;
        g.beginPath();
        g.moveTo(x - w / 2, 128);
        g.quadraticCurveTo(x - w / 2 + lean * 0.1, 128 - tall * 0.6, x + lean, 128 - tall);
        g.quadraticCurveTo(x + w / 2 + lean * 0.25, 128 - tall * 0.55, x + w / 2, 128);
        g.fill();
      }
  });
}
function sundries() {
  return drawn(1024, 256, (g) => {
    const cell = (i, draw) => {
      g.save();
      g.translate(i * 256 + 128, 128);
      draw();
      g.restore();
    };
    // Clover: a dozen trefoils with a pale chevron.
    cell(0, () => {
      for (let n = 0; n < 15; n++) {
        g.save();
        const r = 88 * Math.sqrt(rnd());
        g.rotate(rnd() * 6.28);
        g.translate(r, 0);
        g.rotate(rnd() * 6.28);
        const s = 0.7 + rnd() * 0.5,
          l = 24 + rnd() * 12;
        g.scale(s, s);
        for (let k = 0; k < 3; k++) {
          g.rotate(2.094);
          g.fillStyle = `hsl(${98 + rnd() * 14},42%,${l}%)`;
          g.beginPath();
          g.moveTo(0, 0);
          g.bezierCurveTo(-24, 6, -22, 36, 0, 30);
          g.bezierCurveTo(22, 36, 24, 6, 0, 0);
          g.fill();
          g.strokeStyle = "rgba(190,215,165,.6)";
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(-13, 16);
          g.lineTo(0, 22);
          g.lineTo(13, 16);
          g.stroke();
        }
        g.restore();
      }
    });
    // Daisy from above.
    cell(1, () => {
      for (let k = 0; k < 26; k++) {
        g.rotate(0.2417 + (rnd() - 0.5) * 0.05);
        g.fillStyle = k % 2 ? "#f3f1ea" : "#ddd9d6";
        g.beginPath();
        g.ellipse(74 + rnd() * 8, 0, 42, 10, 0, 0, 7);
        g.fill();
      }
      g.fillStyle = "#d9a11c";
      g.beginPath();
      g.arc(0, 0, 36, 0, 7);
      g.fill();
      g.fillStyle = "#f0c63a";
      for (let k = 0; k < 60; k++) g.fillRect(-26 + rnd() * 48, -26 + rnd() * 48, 5, 5);
    });
    // Two fallen plane leaves, one still yellow and one brown and curled.
    for (const [i, hue, light] of [
      [2, 36, 36],
      [3, 24, 22],
    ])
      cell(i, () => {
        g.rotate(0.4 + i);
        const edge = [];
        for (let k = 0; k < 40; k++) {
          const a = (k / 40) * 6.283,
            lobe = 0.5 + 0.5 * Math.cos(a * 5),
            r = (74 + 38 * lobe ** 0.7) * (1 + 0.07 * Math.sin(a * 23) + 0.04 * Math.sin(a * 41)) * (Math.cos(a) < -0.9 ? 0.6 : 1);
          edge.push([Math.cos(a) * r, Math.sin(a) * r * 0.94]);
        }
        g.fillStyle = `hsl(${hue},44%,${light}%)`;
        g.beginPath();
        edge.forEach((p) => g.lineTo(...p));
        g.fill();
        g.save();
        g.clip();
        for (let k = 0; k < 90; k++) {
          g.fillStyle = `hsla(${hue - 12 + rnd() * 22},50%,${light - 16 + rnd() * 26}%,.25)`;
          g.beginPath();
          g.arc((rnd() - 0.5) * 220, (rnd() - 0.5) * 220, 6 + rnd() * 26, 0, 7);
          g.fill();
        }
        g.restore();
        g.strokeStyle = `hsla(${hue + 6},45%,${light + 16}%,.8)`;
        g.lineWidth = 4;
        for (const a of [0, 1.256, -1.256, 2.4, -2.4]) {
          g.beginPath();
          g.moveTo(-40, 0);
          g.lineTo(Math.cos(a) * 88, Math.sin(a) * 84);
          g.stroke();
        }
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(-40, 0);
        g.lineTo(-122, 12);
        g.stroke();
      });
  });
}

// ---- Wheel tracks ------------------------------------------------------------
// A patch of grass that follows the chair remembers where it was pressed and
// which way, and stands up again within a minute.
const N = 256,
  FINE = 0.1;
const pressed = new Uint8Array(N * N * 4);
const pressMap = new THREE.DataTexture(pressed, N, N);
pressMap.wrapS = pressMap.wrapT = THREE.RepeatWrapping;
pressMap.minFilter = pressMap.magFilter = THREE.LinearFilter;
const track = { x: 0, z: 0, row: 0, dirty: false, last: null };
const wrap = (i) => ((i % N) + N) % N;
const texel = (i, j) => (wrap(j) * N + wrap(i)) * 4;
function stamp(x, z, dx, dz, radius, amount) {
  const u = x / FINE - 0.5,
    v = z / FINE - 0.5,
    r = radius / FINE;
  for (let j = Math.ceil(v - r); j <= v + r; j++)
    for (let i = Math.ceil(u - r); i <= u + r; i++) {
      const a = amount * Math.min(1, 1.6 * (1 - Math.hypot(i - u, j - v) / r)),
        k = texel(i, j);
      if (a * 255 <= pressed[k]) continue;
      pressed[k] = byte(a * 255);
      pressed[k + 1] = byte(128 + dx * 127);
      pressed[k + 2] = byte(128 + dz * 127);
      track.dirty = true;
    }
}
function follow(x, z) {
  const i = Math.round(x / FINE),
    j = Math.round(z / FINE),
    half = N / 2;
  if (Math.abs(i - track.x) > half || Math.abs(j - track.z) > half) {
    pressed.fill(0);
    track.last = null;
    track.dirty = true;
  } else {
    // Rows and columns coming into the patch still hold the opposite side.
    for (; track.x !== i; track.x += Math.sign(i - track.x))
      for (let k = 0, c = i > track.x ? track.x + half : track.x - half - 1; k < N; k++) pressed[texel(c, k)] = 0;
    for (; track.z !== j; track.z += Math.sign(j - track.z))
      for (let k = 0, c = j > track.z ? track.z + half : track.z - half - 1; k < N; k++) pressed[texel(k, c)] = 0;
  }
  track.x = i;
  track.z = j;
}
function recover(dt) {
  track.due = (track.due ?? 0) + dt * 60;
  for (; track.due > 1; track.due--)
    for (let n = 0; n < 5; n++) {
      const row = track.row * N * 4;
      for (let k = row; k < row + N * 4; k += 4)
        if (pressed[k]) {
          pressed[k] = Math.max(0, pressed[k] - (pressed[k] > 90 ? 4 : 2));
          track.dirty = true;
        }
      track.row = (track.row + 1) % N;
    }
}

// ---- Shading shared by blades and ground ---------------------------------------
export const uniforms = {
  planMap: { value: planMap },
  levelMap: { value: levelMap },
  pressMap: { value: pressMap },
  pressAt: { value: new THREE.Vector2(1e5, 1e5) },
  gust: { value: new THREE.Vector4(0, 0.35, 0.8, 0.6) }, // time, strength, direction
  weatherFilm: pavement.weatherFilm,
};
const LAWN = `
uniform sampler2D planMap,pressMap;uniform vec2 pressAt;uniform vec3 weatherFilm;
float gHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 gHash2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float gNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gHash(i),gHash(i+vec2(1,0)),f.x),mix(gHash(i+vec2(0,1)),gHash(i+vec2(1,1)),f.x),f.y);}
// Signed distance to the edge, bare earth, length, shade.
vec4 planAt(vec2 p){vec4 v=texture2D(planMap,((p-vec2(${AREA.x0}.,${AREA.z0}.))/${CELL}+.5)/vec2(${W}.,${H}.));v.r=v.r*4.-2.;v.b*=2.;
 // Nothing grows past the edge of the drawing.
 if(p.y<${AREA.z0}.||p.y>${AREA.z1}.||abs(p.x)>${AREA.x1}.)v.r=-2.;return v;}
vec3 pressAtPoint(vec2 p){vec2 d=abs(p-pressAt);if(max(d.x,d.y)>12.)return vec3(0.);vec4 v=texture2D(pressMap,p/${(N * FINE).toFixed(1)});return vec3(v.gb*2.-1.,v.r);}
// Flattened grass is bruised, and shows its pale side when it lies away from you.
float crushed(vec3 press,vec2 p){return mix(1.,.6+.2*dot(press.xy,normalize(p-cameraPosition.xz+1e-4)),smoothstep(.3,.9,press.z));}
float mown(vec2 p){
 float formal=1.-smoothstep(49.,52.,abs(p.x));
 float s=p.y>-99.?p.y:p.x;
 float w=sin(s*2.0944+.35*gNoise(p*.23));
 return formal*clamp(w*5.,-1.,1.);
}
vec3 turfColour(vec2 p,vec4 lay){
 float a=gNoise(p*.047),b=gNoise(p*.21+7.3),c=gNoise(p*.93+3.1),e=gNoise(p*3.7);
 vec3 col=mix(vec3(.044,.088,.018),vec3(.084,.142,.026),smoothstep(.2,.85,a*.45+b*.4+c*.15));
 col=mix(col,vec3(.034,.07,.022),smoothstep(.62,.8,b*.6+c*.4)*.55);
 col=mix(col,vec3(.15,.155,.05),smoothstep(.62,.9,a*.3+c*.4+e*.3)*.4);
 col*=1.+.11*mown(p);
 col=mix(col,vec3(.17,.14,.06),clamp(lay.g*1.15*(.6+.8*c),0.,1.)*.75);
 return mix(col,vec3(.62,.68,.75),weatherFilm.z*smoothstep(.2,.7,e*.5+c*.5)*.85);
}`;
// A blade is a rough, thin thing: far less mirror than the default surface.
const MATT = `#include <lights_physical_fragment>
material.specularColor*=.35;material.specularF90=.25;`;
// Low sun lights upright blades that a flat sheet would miss, and shines
// through them when they stand between it and the eye.
export const throughLight = (body, glow) => `#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
{
 float facing=dot(geometryNormal,directLight.direction),upright=sqrt(max(0.,1.-facing*facing));
 float into=max(0.,dot(-geometryViewDir,directLight.direction));
 vec3 thin=diffuseColor.rgb*vec3(1.02,1.1,.32);
 reflectedLight.directDiffuse+=directLight.color*RECIPROCAL_PI*(diffuseColor.rgb*upright*${body}*(1.-.55*into)+thin*(${glow})*(.16+1.05*into*into*into));
 // Sheen keeps the colour of the leaf: no white sparks against a low sun.
 reflectedLight.directSpecular=min(reflectedLight.directSpecular,directLight.color*diffuseColor.rgb*.14);
}
#endif`;
function dress(material, vertex, fragment, key) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, material.userData.uniforms);
    vertex(shader);
    fragment(shader);
  };
  material.customProgramCacheKey = () => key;
  material.userData.ground = true; // Left out of the puddle and basin mirror.
  material.userData.castShadow = false;
  return material;
}
const swap = (shader, stage, from, to) => (shader[stage] = shader[stage].replace(from, to));

function sheetMaterial([map, normalMap]) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86, vertexColors: true });
  m.userData.uniforms = { turfMap: { value: map }, turfNormal: { value: normalMap } };
  return dress(
    m,
    (s) => {
      swap(s, "vertexShader", "#include <common>", "#include <common>\nvarying vec3 vLawn;");
      swap(s, "vertexShader", "#include <begin_vertex>", "#include <begin_vertex>\nvLawn=position;");
    },
    (s) => {
      swap(s, "fragmentShader", "#include <common>", `#include <common>\nvarying vec3 vLawn;uniform sampler2D turfMap,turfNormal;${LAWN}\nvec3 turfTilt;`);
      swap(
        s,
        "fragmentShader",
        "#include <color_fragment>",
        `
 vec2 p=vLawn.xz;vec4 lay=planAt(p);vec3 flat_=pressAtPoint(p);
 float away=length(vLawn-cameraPosition),k=smoothstep(.35,.65,gNoise(p*.7+11.));
 vec2 u=p/1.35,v=mat2(.8,.6,-.6,.8)*p/1.71+.37;
 vec4 a=texture2D(turfMap,u),b=texture2D(turfMap,v);
 vec4 blade=mix(a,b,k);vec3 grain=blade.rgb*2.277;
 turfTilt=mix(texture2D(turfNormal,u).xyz,texture2D(turfNormal,v).xyz,k)*2.-1.;
 vec3 turf=turfColour(p,lay);
 float near=1.-smoothstep(5.,24.,away);
 // Real blades stand here: what shows between them is thatch in shade.
 turf*=mix(vec3(1.),grain,mix(.55,.95,near))*mix(1.,.6,(1.-smoothstep(4.,8.,away))*smoothstep(.0,.25,lay.r));
 float soil=smoothstep(.42,.8,lay.g+(gNoise(p*2.3)-.5)*.5+(gNoise(p*9.)-.5)*.3-blade.a*.25);
 vec3 earth=vec3(.12,.086,.052)*(.7+.6*gNoise(p*17.))*(.8+.4*gNoise(p*1.7));
 diffuseColor.rgb=mix(turf,earth,soil)*crushed(flat_,p)*vColor;
 diffuseColor.rgb*=lay.a;
 turfTilt.xy*=mix(.9,.35,soil);`
      );
      swap(s, "fragmentShader", "#include <normal_fragment_maps>", "normal=normalize(normal+(viewMatrix*vec4(turfTilt.x,0.,turfTilt.y,0.)).xyz*(1.-smoothstep(9.,34.,away)));");
      swap(s, "fragmentShader", "#include <lights_physical_fragment>", MATT);
      swap(s, "fragmentShader", "#include <lights_fragment_begin>", throughLight(".5*(1.-soil)", ".62*(1.-soil)"));
    },
    "lawn-sheet"
  );
}
// Where a blade's root is and what the plan says about it.
const ROOT_GLSL = `
uniform highp sampler2D levelMap;uniform vec2 centre;uniform vec4 field;uniform vec4 gust;
attribute vec2 cell;varying vec3 vTint;varying vec3 vUp;varying vec2 vCard;
float levelAt(vec2 p){
 vec2 q=vec2(p.x*.5+128.,p.y*.5+120.),i=floor(q),f=q-i;ivec2 k=ivec2(i);
 float b=texelFetch(levelMap,k+ivec2(1,0),0).r,c=texelFetch(levelMap,k+ivec2(0,1),0).r;
 if(f.x+f.y<=1.)return texelFetch(levelMap,k,0).r*(1.-f.x-f.y)+b*f.x+c*f.y;
 return b*(1.-f.y)+c*(1.-f.x)+texelFetch(levelMap,k+ivec2(1,1),0).r*(f.x+f.y-1.);
}
// Gusts cross the lawn as long bands with ragged fronts.
float breeze(vec2 p){float q=dot(p,gust.zw);return gust.y*(.35+.65*sin(q*.42-gust.x*1.9+3.*gNoise(p*.09)))*(.5+.8*gNoise(p*.27-gust.zw*gust.x*.7));}`;
const PLACE = `
 float pitch=field.x,count=field.y;
 vec2 id=cell+count*floor((centre/pitch-cell)/count+.5);
 vec2 chance=gHash2(id),root=(id+chance)*pitch;
 vec2 off=abs(root-centre)/(count*pitch*.5);
 float d=distance(root,cameraPosition.xz);
 float keep=(1.-smoothstep(.8,.97,max(off.x,off.y)+(chance.x-.5)*.1))*(1.-smoothstep(field.w*.72,field.w,d+(chance.y-.5)*field.w*.25));
 vec4 lay=planAt(root);`;

function bladeMaterial({ pitch, count, near, far, card }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide });
  if (card) Object.assign(m, { map: card, alphaTest: 0.35, alphaToCoverage: true });
  m.userData.uniforms = { centre: { value: new THREE.Vector2() }, field: { value: new THREE.Vector4(pitch, count, near, far) } };
  return dress(
    m,
    (s) => {
      swap(s, "vertexShader", "#include <common>", "#include <common>\n" + LAWN + ROOT_GLSL);
      swap(s, "vertexShader", "#include <beginnormal_vertex>", "vec3 objectNormal;");
      swap(s, "vertexShader", "#include <defaultnormal_vertex>", "");
      swap(s, "vertexShader", "#include <normal_vertex>", "");
      swap(
        s,
        "vertexShader",
        "#include <begin_vertex>",
        `${PLACE}
 float t=position.y,which=position.z;
 vec2 own=gHash2(id*1.7+which*17.31);
 ${card ? "keep*=smoothstep(field.z*.5,field.z,d);" : "root+=(own-.5)*pitch*1.5;lay=planAt(root);"}
 float clump=gNoise(root*1.9+5.),tall=(${card ? ".085" : ".058"}+.03*own.x)*(.62+.8*clump)*lay.b*keep;
 tall*=step(.02+.05*own.y,lay.r)*(1.-.75*lay.g)*step(lay.g*1.1,own.y+.18);
 vec3 press=pressAtPoint(root);
 float a=6.2832*own.x+which*2.4;vec2 lean=vec2(cos(a),sin(a));
 float bend=.25+.75*own.y+.4*lay.b;
 float wind=breeze(root)*(.35+.9*lay.b);
 lean=normalize(lean*bend+gust.zw*wind*1.6+1e-4);
 bend=clamp(bend*.6+wind*.55,0.,1.1);
 lean=normalize(mix(lean,press.xy+1e-4,press.z));bend=mix(bend,1.7,press.z);
 float down=mix(1.,.28,press.z);
 ${
   card
     ? `vec2 side=vec2(-sin(a),cos(a));float wide=pitch*.95*(.8+.5*own.y);
 vec3 spot=vec3(root.x,0.,root.y)+vec3(side.x,0.,side.y)*position.x*wide*.5;
 spot.xz+=lean*t*tall*bend*.7;spot.y=levelAt(spot.xz)+t*tall*down*1.25-.006;
 vCard=vec2((position.x*.5+.5+floor(own.x*4.))*.25,t);`
     : `vec2 side=vec2(-lean.y,lean.x);side=normalize(side+(own-.5)*.9);
 float wide=max(.0027+.0018*own.x,d*.0011)*(1.-t*t*.96);
 vec3 spot=vec3(root.x,0.,root.y);
 spot.xz+=side*position.x*wide+lean*tall*bend*t*t;
 spot.y=levelAt(root)+tall*down*(t-.34*bend*t*t)-.004;
 vCard=vec2(position.x,t);`
 }
 if(tall<.004)spot=vec3(root.x,-60.,root.y);
 vec3 transformed=spot;
 vTint=turfColour(root,lay)*(.78+.5*own.y)*lay.a*crushed(press,root);
 vTint=mix(vTint,vTint*vec3(1.4,1.1,.7),step(.92,own.x)*.7);
 vUp=normalize((viewMatrix*vec4(normalize(vec3(lean.x*.5,1.,lean.y*.5)+vec3(side.x,0.,side.y)*position.x*${card ? ".25" : ".55"}),0.)).xyz);
 vec3 transformedNormal=vUp;`
      );
    },
    (s) => {
      swap(s, "fragmentShader", "#include <common>", "#include <common>\nvarying vec3 vTint;varying vec3 vUp;varying vec2 vCard;");
      swap(
        s,
        "fragmentShader",
        "#include <map_fragment>",
        card
          ? `// The canvas is black where it is empty: take that back out of the soft edges.
 vec4 blades=texture2D(map,vCard);blades.rgb/=max(blades.a,.12);diffuseColor.a*=blades.a;diffuseColor.rgb=vTint*blades.rgb*mix(2.4,3.1,vCard.y);`
          : "diffuseColor.rgb=vTint*mix(.42,1.55,vCard.y)*(1.-.12*abs(vCard.x));"
      );
      swap(s, "fragmentShader", "#include <normal_fragment_begin>", "vec3 normal=normalize(vUp);vec3 nonPerturbedNormal=normal;");
      swap(s, "fragmentShader", "#include <lights_physical_fragment>", MATT);
      swap(s, "fragmentShader", "#include <lights_fragment_begin>", throughLight(".5", ".3+.75*vCard.y"));
    },
    "lawn-blade" + (card ? "-card" : "")
  );
}
// Clover in patches, daisies in drifts, leaves near the trees they fell from.
function sundryMaterial(map, pitch, count, far) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.7, side: THREE.DoubleSide, alphaTest: 0.4 });
  m.userData.uniforms = { centre: { value: new THREE.Vector2() }, field: { value: new THREE.Vector4(pitch, count, 0, far) } };
  return dress(
    m,
    (s) => {
      swap(s, "vertexShader", "#include <common>", "#include <common>\n" + LAWN + ROOT_GLSL);
      swap(s, "vertexShader", "#include <beginnormal_vertex>", "vec3 objectNormal;");
      swap(s, "vertexShader", "#include <defaultnormal_vertex>", "");
      swap(s, "vertexShader", "#include <normal_vertex>", "");
      swap(
        s,
        "vertexShader",
        "#include <begin_vertex>",
        `${PLACE}
 vec2 own=gHash2(id*2.3+4.),side=gHash2(id*3.1+9.);
 float clover=smoothstep(.55,.72,gNoise(root*.31+20.)),drift=smoothstep(.6,.78,gNoise(root*.19+40.)*.7+gNoise(root*1.1)*.3),litter=.03+.5*lay.g;
 float kind=own.x<litter?(own.y<.45?2.:3.):own.x<litter+clover*.8?0.:own.x<litter+clover*.8+drift*.34?1.:9.;
 float size=kind<.5?.045+.04*side.x:kind<1.5?.011+.004*side.x:.036+.026*side.x;
 float high=kind<.5?.032:kind<1.5?.055+.02*side.y:.03+.02*side.y;
 size*=keep*step(.06,lay.r);
 vec3 press=pressAtPoint(root);high*=mix(1.,.3,press.z);
 float a=6.2832*side.y;vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy;
 vec3 tilt=normalize(vec3((own.y-.5)*.5,1.,(side.x-.5)*.5));
 if(kind>1.5)tilt=normalize(vec3((own.y-.5)*1.3,1.,(side.x-.5)*1.3));
 vec3 spot=vec3(root.x+q.x*size,0.,root.y+q.y*size);
 spot.y=levelAt(root)+high-dot(tilt.xz,q*size)/tilt.y+(kind>1.5?.18*dot(position.xy,position.xy)*size:0.);
 if(kind>8.||size<.002)spot=vec3(root.x,-60.,root.y);
 vec3 transformed=spot;vCard=vec2((position.x*.5+.5+kind)*.25,position.y*.5+.5);
 vTint=(kind<.5?turfColour(root,lay)*vec3(6.6,6.1,5.6):vec3(.8))*(.75+.4*own.y)*lay.a;vUp=normalize((viewMatrix*vec4(tilt,0.)).xyz);
 vec3 transformedNormal=vUp;`
      );
    },
    (s) => {
      swap(s, "fragmentShader", "#include <common>", "#include <common>\nvarying vec3 vTint;varying vec3 vUp;varying vec2 vCard;");
      swap(s, "fragmentShader", "#include <map_fragment>", "vec4 bit=texture2D(map,vCard);diffuseColor=vec4(bit.rgb/max(bit.a,.2)*vTint,bit.a);");
      swap(s, "fragmentShader", "#include <normal_fragment_begin>", "vec3 normal=normalize(vUp);vec3 nonPerturbedNormal=normal;");
      swap(s, "fragmentShader", "#include <lights_physical_fragment>", MATT);
      swap(s, "fragmentShader", "#include <lights_fragment_begin>", throughLight(".4", ".35"));
    },
    "lawn-sundry"
  );
}

// ---- Geometry --------------------------------------------------------------------
function cells(source, count) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = source.index;
  for (const k of ["position", "normal", "uv"]) if (source.attributes[k]) g.setAttribute(k, source.attributes[k]);
  const at = new Float32Array(count * count * 2);
  for (let i = 0; i < count * count; i++) at.set([i % count, Math.floor(i / count)], i * 2);
  g.setAttribute("cell", new THREE.InstancedBufferAttribute(at, 2));
  g.instanceCount = count * count;
  return g;
}
function flat(pos, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  return g;
}
// Five blades to a tuft, each two segments and a tip.
function tuft() {
  const pos = [],
    index = [];
  for (let b = 0; b < 5; b++) {
    const o = pos.length / 3;
    for (const [x, t] of [[-1, 0], [1, 0], [-1, 0.52], [1, 0.52], [0, 1]]) pos.push(x, t, b);
    index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  return flat(pos, index);
}
const card = () => flat([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]);
const tile = () => flat([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]);

// The sheet follows the terrain's own two-metre triangles and is cut along the
// drawn edge, which then rolls over into a small lip of roots and soil.
function sheet(x0, x1, z0, z1) {
  const pos = [],
    nor = [],
    col = [],
    index = [],
    seen = new Map();
  const slope = (x, z) => {
    const nx = (grade(x - 1, z) - grade(x + 1, z)) / 2,
      nz = (grade(x, z - 1) - grade(x, z + 1)) / 2,
      l = 1 / Math.hypot(nx, 1, nz);
    return [nx * l, l, nz * l];
  };
  const put = (x, y, z, n, c) => {
    pos.push(x, y, z);
    nor.push(...n);
    col.push(...c);
    return pos.length / 3 - 1;
  };
  const vertex = (x, z) => {
    const key = Math.round(x * 512) * 1048576 + Math.round(z * 512);
    if (!seen.has(key)) seen.set(key, put(x, gardenY + LIFT + grade(x, z), z, slope(x, z), [1, 1, 1]));
    return seen.get(key);
  };
  const rim = new Map();
  const lip = (x, z) => {
    const key = x.toFixed(3) + "," + z.toFixed(3);
    if (rim.has(key)) return rim.get(key);
    let nx = turfAt(x - 0.3, z) - turfAt(x + 0.3, z),
      nz = turfAt(x, z - 0.3) - turfAt(x, z + 0.3);
    const l = 1 / (Math.hypot(nx, nz) || 1);
    nx *= l;
    nz *= l;
    const y = gardenY + grade(x, z),
      rough = 0.012 * Math.sin(x * 9 + z * 7) + 0.01 * Math.sin(x * 23 - z * 17);
    const ring = [
      [0, LIFT, [nx * 0.3, 0.95, nz * 0.3], [0.9, 0.95, 0.85]],
      [0.045 + rough, LIFT * 0.62, [nx * 0.9, 0.45, nz * 0.9], [0.62, 0.66, 0.6]],
      [0.05 + rough * 1.6, -0.012, [nx, 0.1, nz], [0.45, 0.36, 0.3]],
    ].map(([out, up, n, c]) => put(x + nx * out, y + up, z + nz * out, n, c));
    rim.set(key, ring);
    return ring;
  };
  const cut = (tri) => {
    const d = tri.map(([x, z]) => turfAt(x, z)),
      poly = [],
      edge = [];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3,
        [a, b] = [tri[i], tri[j]];
      if (d[i] > 0) poly.push(a);
      if (d[i] > 0 !== d[j] > 0) {
        const t = d[i] / (d[i] - d[j]),
          p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        poly.push(p);
        edge.push([p, d[i] > 0]);
      }
    }
    if (poly.length < 3) return;
    const ids = poly.map((p) => vertex(...p));
    for (let i = 2; i < ids.length; i++) index.push(ids[0], ids[i], ids[i - 1]);
    if (edge.length < 2) return;
    const [from, to] = edge[0][1] ? edge : [edge[1], edge[0]],
      A = lip(...from[0]),
      B = lip(...to[0]);
    for (let i = 0; i < 2; i++) index.push(A[i], B[i], A[i + 1], B[i], B[i + 1], A[i + 1]);
  };
  for (let z = z0; z < z1; z += 2)
    for (let x = x0; x < x1; x += 2) {
      const d = [turfAt(x, z), turfAt(x + 2, z), turfAt(x, z + 2), turfAt(x + 2, z + 2), turfAt(x + 1, z + 1)];
      if (d.every((v) => v < -1.5)) continue;
      const k = d.every((v) => v > 1.5) ? 1 : 2;
      for (let j = 0; j < k; j++)
        for (let i = 0; i < k; i++) {
          const s = 2 / k,
            a = x + i * s,
            b = z + j * s;
          cut([[a, b], [a + s, b], [a, b + s]]);
          cut([[a + s, b], [a + s, b + s], [a, b + s]]);
        }
    }
  if (!index.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

export function sowLawns(scene) {
  const maps = turfMaps(),
    ground = sheetMaterial(maps);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 2; j++) {
      const g = sheet(-224 + i * 112, -112 + i * 112, -232 + j * 92, j ? -48 : -140);
      if (!g) continue;
      const mesh = new THREE.Mesh(g, ground);
      mesh.receiveShadow = true;
      mesh.userData.static = true;
      scene.add(mesh);
    }
  // Phones get the same lawn with fewer, wider blades.
  const small = innerWidth * innerHeight < 700000;
  const cards = bladeCards();
  const rings = [
    { source: tuft(), pitch: small ? 0.14 : 0.107, count: small ? 50 : 78, near: 0, far: 7.4, ahead: 3.2 },
    { source: card(), card: cards, pitch: 0.2, count: small ? 80 : 128, near: 5, far: 23, ahead: 9.5 },
    { source: card(), card: cards, pitch: 0.52, count: small ? 60 : 108, near: 19, far: 52, ahead: 23 },
  ].map((r) => ({ ...r, material: bladeMaterial(r) }));
  rings.push({ source: tile(), pitch: 0.36, count: 56, ahead: 8, material: sundryMaterial(sundries(), 0.36, 56, 18) });
  const look = new THREE.Vector3();
  for (const r of rings) {
    const mesh = new THREE.Mesh(cells(r.source, r.count), r.material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.userData.static = mesh.userData.far = true;
    const centre = r.material.userData.uniforms.centre.value;
    mesh.onBeforeRender = (_, __, camera) => {
      camera.getWorldDirection(look);
      const l = Math.hypot(look.x, look.z) || 1;
      centre.set(camera.position.x + (look.x / l) * r.ahead, camera.position.z + (look.z / l) * r.ahead);
    };
    r.mesh = mesh;
    scene.add(mesh);
  }
  return {
    // Press the turf under the chair and let it stand up again.
    update(dt, now, vehicle, wind = 2) {
      uniforms.gust.value.x = now;
      uniforms.gust.value.y = 0.2 + Math.min(0.8, wind * 0.06);
      const here = vehicle.z < AREA.z1 + 14;
      for (const r of rings) r.mesh.visible = here || r.mesh.visible;
      if (vehicle.z > 40) for (const r of rings) r.mesh.visible = false;
      if (vehicle.z > AREA.z1 + 4) return;
      follow(vehicle.x, vehicle.z);
      recover(dt);
      uniforms.pressAt.value.set(track.x * FINE, track.z * FINE);
      const m = vehicle.ax,
        speed = Math.hypot(vehicle.vx, vehicle.vz),
        dx = speed > 0.3 ? vehicle.vx / speed : m[6],
        dz = speed > 0.3 ? vehicle.vz / speed : m[8];
      if (vehicle.contacts) {
        const steps = Math.min(12, Math.ceil((speed * dt) / 0.09) || 1);
        for (let k = 0; k < steps; k++) {
          const back = (k / steps) * speed * dt,
            x = vehicle.x - dx * back,
            z = vehicle.z - dz * back;
          for (const s of [-1, 1]) {
            stamp(x + m[0] * 0.33 * s, z + m[2] * 0.33 * s, dx, dz, 0.15, 1);
            for (const f of [-0.36, 0.38]) stamp(x + m[0] * 0.25 * s + m[6] * f, z + m[2] * 0.25 * s + m[8] * f, dx, dz, 0.12, 0.8);
          }
          stamp(x, z, dx, dz, 0.4, 0.28);
        }
      }
      if (track.dirty) pressMap.needsUpdate = true;
      track.dirty = false;
    },
  };
}
