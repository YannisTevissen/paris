import * as THREE from "./vendor/three.module.js";
import "./atmosphere.js";
import { haze } from "./haze.js";
import { pavement } from "./pavement.js";
import { aired, sitsAs, windowMap } from "./portrait.js";
// The stuff the far city is made of. Everything beyond the square, from kerbs to domes, goes
// into a few big meshes that share one material; each face says what it is and the shader
// draws the windows, ironwork, seams and joints on it, blending them to their average before
// they get too small to see.
export const KIND = { wall: 0, roof: 1, stone: 2, road: 3, paving: 4, earth: 5, tower: 6, gold: 7, dormer: 8, foliage: 9 };
const SECTORS = 8;

const NOISE = `
float cityHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float cityNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(cityHash(i),cityHash(i+vec2(1,0)),f.x),mix(cityHash(i+vec2(0,1)),cityHash(i+vec2(1,1)),f.x),f.y);}
float strip(float x,float a,float b,float w){w=max(w,.0008);return clamp((x-a)/w+.5,0.,1.)*clamp((b-x)/w+.5,0.,1.);}
float rows(float x,float a,float b,float w){return mix(strip(fract(x),a,b,w),b-a,smoothstep(.3,.85,w));}`;
const SURFACE = `
 int kind=int(vFace.z+.5);float own=fract(vFace.w),storeys=floor(vFace.w),rough=.88,shiny=0.,glass=0.;vec3 lamp=vec3(0.),base=diffuseColor.rgb;
 vec2 at=vFace.xy,wide=fwidth(at);float blur=max(wide.x,wide.y);vec2 ground=vCity.xz;
 float mottle=cityNoise(ground*.09+vCity.y*.13)*.6+cityNoise(ground*.6+vCity.y*.8)*.4;
 if(kind==0){
  vec2 cell=floor(at);float up=fract(at.y),street=1.-smoothstep(1.-wide.y,1.+wide.y,at.y),n=cell.y;
  float chance=cityHash(cell+own*317.),dim=mix(.32,.16,smoothstep(.6,1.4,blur));
  base*=.86+.2*mottle;base*=1.-.3*exp(-at.y*1.1);
  // String courses, and the dirt that gathers under them.
  base*=1.+.1*rows(at.y,0.,.05,wide.y)-.3*rows(at.y,.94,1.,wide.y);
  base*=1.-.16*street*rows(at.y*7.,0.,.14,wide.y*7.);
  bool grand=n==2.||n==storeys-1.;
  float frame=rows(at.x,.24,.76,wide.x)*rows(at.y,.06,.86,wide.y);base*=1.+.09*frame;
  if(own>.52)base=mix(base,vec3(.5,.5,.47)*(.75+.25*rows(at.y*16.,0.,.55,wide.y*16.)),(rows(at.x,.13,.3,wide.x)+rows(at.x,.7,.87,wide.x))*rows(at.y,.1,.8,wide.y)*(1.-street));
  float pane=rows(at.x,.31,.69,wide.x)*rows(at.y,.09,.8,wide.y);
  // Shop fronts on some ground floors, arched doors and tall windows on the others.
  float shop=step(.42,own)*street;
  pane=mix(pane,rows(at.x,.06,.94,wide.x)*strip(at.y,.14,.7,wide.y),shop);
  vec3 trade=.5+.5*cos(6.283*(own*5.+vec3(0.,.35,.6)));
  base=mix(base,trade*.22+.03,shop*.86);
  float bars=max(rows(at.x,.485,.515,wide.x),max(rows(at.x,.31,.335,wide.x)+rows(at.x,.665,.69,wide.x),rows(at.y,.52,.545,wide.y)))*(1.-shop);
  float cloth=step(.55,chance)*smoothstep(.12,.17,abs(fract(at.x)-.5))*(1.-smoothstep(.5,1.,blur));
  vec3 room=mix(vec3(.028,.033,.038),vec3(.34,.32,.28),cloth*.55)*(1.-.45*smoothstep(.62,.8,up));
  base=mix(base,mix(room,vec3(.42,.41,.38),min(1.,bars)*.8),pane);glass=pane*(1.-min(1.,bars));
  // Wrought iron: a balcony right along the grand floors, a rail at every other window.
  float rail=rows(at.y,.09,.33,wide.y)*(1.-street)*mix(pane,1.,float(grand));
  float lace=max(rows(at.x*15.,0.,.3,wide.x*15.),max(rows(at.y,.09,.115,wide.y),rows(at.y,.3,.33,wide.y)));
  base=mix(base,vec3(.02,.022,.025),rail*lace*step(1.,at.y));base*=1.-.34*float(grand)*rows(at.y,.02,.08,wide.y)*(1.-street);
  float on=mix(step(1.-dim,chance),dim,smoothstep(.6,1.4,blur));on=mix(on,.75*step(.3,cityHash(vec2(own,3.))),shop);
  lamp=mix(vec3(1.,.62,.3),vec3(1.,.78,.52),cityHash(cell+7.))*pane*on*(.35+.65*cityHash(cell+own*91.+3.))*(1.-.6*min(1.,bars));
 }else if(kind==1){
  base*=.78+.36*mottle;base*=1.-.2*rows(at.x/.62,0.,.12,wide.x/.62);base*=.93+.1*cityNoise(vec2(at.x*1.7,at.y*.2+own*40.));
  rough=.5;shiny=.35;
 }else if(kind==2){
  base*=.8+.3*mottle;base*=1.-.13*rows(at.y/.52,0.,.09,wide.y/.52);
 }else if(kind==3){
  float worn=cityNoise(at*vec2(1.3,.12));base*=.8+.35*mottle*worn+.1*rows(at.x/3.2+.5,.2,.8,wide.x/3.2);
  float line=strip(abs(at.x),0.,.08,wide.x)*rows(at.y/9.,0.,.34,wide.y/9.)+strip(abs(at.x),abs(own*40.)-.3,abs(own*40.)-.18,wide.x);
  base=mix(base,vec3(.55),min(1.,line)*.7);rough=.82;
 }else if(kind==4){
  base*=.8+.34*mottle;base*=1.-.13*max(rows(at.x/.9,0.,.05,wide.x/.9),rows(at.y/.9,0.,.05,wide.y/.9));
 }else if(kind==5){
  base*=.62+.42*cityNoise(ground*.21)+.36*cityNoise(ground*2.7+4.)*(1.-smoothstep(.4,1.2,length(fwidth(ground))));
 }else if(kind==6){
  vec2 cell=floor(at);float pane=rows(at.y,.28,.86,wide.y)*rows(at.x,.06,.94,wide.x),chance=cityHash(cell+own*173.),far=smoothstep(.6,1.4,blur);
  base*=.9+.16*mottle;base=mix(base,vec3(.035,.045,.052)*(1.-far*.2),pane);glass=pane;
  lamp=vec3(1.,.8,.56)*pane*mix(step(.74,chance),.24,far)*(.3+.6*cityHash(cell+5.));
 }else if(kind==7){
  base*=.8+.24*rows(at.x,.12,.88,wide.x);rough=.34;shiny=.85;
 }else if(kind==8){
  float pane=strip(at.x,.2,.8,wide.x)*strip(at.y,.12,.78,wide.y),bars=max(strip(at.x,.47,.53,wide.x),strip(at.y,.44,.49,wide.y));
  base=mix(base,mix(vec3(.03,.036,.042),vec3(.45),bars*.8),pane);glass=pane*(1.-bars);
  lamp=vec3(1.,.66,.36)*pane*step(.7,own)*(1.-bars*.7);
 }else{
  float leafy=cityNoise(ground*.16+vCity.y*.3)*.6+cityNoise(ground*.7+vCity.y)*.4;base*=.45+.95*leafy;
 }
 float flat2=smoothstep(.6,.95,abs(vCityNormal.y));
 float wet=(kind==3||kind==4||kind==1)?flat2*max(weatherFilm.y,weatherFilm.x*.4*smoothstep(.45,.7,mottle)):0.;
 base*=1.-.38*wet;rough=mix(rough,.16,wet*.85);
 rough=mix(rough,.07,glass);shiny*=1.-glass;
 // Street canyons: how high the opposite roofs stand against how high the sun does.
 vec2 flatSun=citySun.xz;float lift=citySun.y/(flat2>.5?max(.05,length(flatSun)):max(.04,dot(vCityNormal.xz,flatSun)));
 float jag=(cityNoise(vec2(dot(vCity.xz,normalize(flatSun.yx*vec2(1.,-1.)+1e-4)),vCity.y*.1)*.11)-.5)*.34;
 float open=mix(smoothstep(vHorizon-.12+jag,vHorizon+.12+jag,lift),.55,cityNight),hollow=1./(1.+.85*max(0.,vHorizon));
 diffuseColor.rgb=base;`;

export function cityMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.userData.castShadow = false;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { citySun: { value: haze.sun }, cityNight: pavement.nightLight, weatherFilm: pavement.weatherFilm });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 face;attribute float open;varying vec4 vFace;varying vec3 vCity,vCityNormal;varying float vHorizon;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFace=face;vCity=position;vCityNormal=normal;vHorizon=open;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform vec3 citySun,weatherFilm;uniform float cityNight;varying vec4 vFace;varying vec3 vCity,vCityNormal;varying float vHorizon;${NOISE}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${SURFACE}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=rough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=shiny;")
      .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color*=open;"))
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse*=hollow;reflectedLight.indirectSpecular*=hollow*(.35+.65*glass);")
      // Windows light up one by one, and the lamps below wash the lower floors.
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=cityNight*(lamp*1.25+base*vec3(1.,.62,.32)*.5*smoothstep(.15,1.5,vHorizon));");
  };
  m.customProgramCacheKey = () => "far-city";
  return m;
}

// ---- Laying faces --------------------------------------------------------------------------
class Pile {
  constructor() {
    this.size = 0;
    this.grow(4096);
  }
  grow(room) {
    const grown = (Type, k, old) => {
      const a = new Type(room * k);
      if (old) a.set(old);
      return a;
    };
    this.position = grown(Float32Array, 3, this.position);
    this.normal = grown(Int8Array, 4, this.normal);
    this.color = grown(Uint8Array, 4, this.color);
    this.face = grown(Float32Array, 4, this.face);
    this.open = grown(Float32Array, 1, this.open);
    this.room = room;
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export class Mason {
  constructor() {
    this.piles = Array.from({ length: SECTORS }, () => new Pile());
    // Moves a point before it is laid, for landmarks drawn nearer than they are.
    this.eye = null;
  }
  // Four corners, anticlockwise from the bottom left as seen from outside. `uv` spans the face,
  // `open` is how steeply the surroundings rise in front of its bottom and top edges.
  quad(a, b, c, d, kind, colour, uv = [0, 0, 1, 1], seed = 0, open = [0, 0]) {
    if (this.eye) [a, b, c, d] = [a, b, c, d].map(this.eye);
    // Some faces come to a point, so take the larger of the two halves.
    const n = [cross(sub(b, a), sub(c, a)), cross(sub(c, a), sub(d, a))].sort((p, q) => Math.hypot(...q) - Math.hypot(...p))[0],
      len = Math.hypot(...n) || 1,
      turn = Math.atan2(a[0], -a[2]) / (Math.PI * 2),
      pile = this.piles[Math.floor((turn + 1) * SECTORS + 0.5) % SECTORS];
    if (pile.size + 4 > pile.room) pile.grow(pile.room * 2);
    [a, b, c, d].forEach((p, i) => {
      const k = pile.size++;
      pile.position.set(p, k * 3);
      for (let j = 0; j < 3; j++) {
        pile.normal[k * 4 + j] = Math.round((n[j] / len) * 127);
        pile.color[k * 4 + j] = Math.max(0, Math.min(255, Math.round(colour[j] * 255)));
      }
      pile.face.set([uv[i === 1 || i === 2 ? 2 : 0], uv[i > 1 ? 3 : 1], kind, seed], k * 4);
      pile.open[k] = open[i > 1 ? 1 : 0];
    });
  }
  // A box in a turned frame; `skip` leaves out the bottom and whatever cannot be seen.
  box(frame, u0, u1, y0, y1, w0, w1, kind, colour, seed = 0, scale = 1, open = [0, 0]) {
    const p = frame,
      lx = (u1 - u0) / scale,
      lz = (w1 - w0) / scale,
      h = (y1 - y0) / scale;
    this.quad(p(u0, y0, w1), p(u1, y0, w1), p(u1, y1, w1), p(u0, y1, w1), kind, colour, [0, 0, lx, h], seed, open);
    this.quad(p(u1, y0, w0), p(u0, y0, w0), p(u0, y1, w0), p(u1, y1, w0), kind, colour, [0, 0, lx, h], seed, open);
    this.quad(p(u0, y0, w0), p(u0, y0, w1), p(u0, y1, w1), p(u0, y1, w0), kind, colour, [0, 0, lz, h], seed, open);
    this.quad(p(u1, y0, w1), p(u1, y0, w0), p(u1, y1, w0), p(u1, y1, w1), kind, colour, [0, 0, lz, h], seed, open);
    this.quad(p(u0, y1, w1), p(u1, y1, w1), p(u1, y1, w0), p(u0, y1, w0), kind === KIND.tower || kind === KIND.wall ? KIND.roof : kind, kind === KIND.tower || kind === KIND.wall ? [0.3, 0.31, 0.32] : colour, [0, 0, lx, lz], seed);
  }
  // A turned solid: domes, drums, lanterns, pots. Profile is [radius, height] from the bottom.
  lathe([x, y, z], profile, sides, kind, colour, ribs = 1, seed = 0) {
    const at = (r, h, i) => [x + Math.sin((i / sides) * Math.PI * 2) * r, y + h, z + Math.cos((i / sides) * Math.PI * 2) * r];
    for (let k = 1; k < profile.length; k++) {
      const [r0, h0, own] = profile[k - 1],
        [r1, h1] = profile[k];
      for (let i = 0; i < sides; i++) this.quad(at(r0, h0, i), at(r0, h0, i + 1), at(r1, h1, i + 1), at(r1, h1, i), own?.kind ?? kind, own?.colour ?? colour, [i * ribs, h0, (i + 1) * ribs, h1], own?.seed ?? seed);
    }
  }
  build(material) {
    return this.piles.map((pile, i) => {
      const n = pile.size,
        g = new THREE.BufferGeometry(),
        index = new Uint32Array((n / 4) * 6);
      for (let q = 0; q < n / 4; q++) index.set([0, 1, 2, 0, 2, 3].map((k) => q * 4 + k), q * 6);
      g.setAttribute("position", new THREE.BufferAttribute(pile.position.slice(0, n * 3), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(pile.normal.slice(0, n * 4), 4, true));
      g.setAttribute("color", new THREE.BufferAttribute(pile.color.slice(0, n * 4), 4, true));
      g.setAttribute("face", new THREE.BufferAttribute(pile.face.slice(0, n * 4), 4));
      g.setAttribute("open", new THREE.BufferAttribute(pile.open.slice(0, n), 1));
      g.setIndex(new THREE.BufferAttribute(index, 1));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, material);
      mesh.name = "city-" + i;
      sitsAs(mesh, (sheets) => sketch(sheets, g));
      return mesh;
    });
  }
}
// For the ray-traced photo: the same walls with a printed window to each bay.
let plain = null;
function sketch(sheets, g) {
  const of = (roughness, map = null) => new THREE.MeshStandardMaterial({ roughness, map, vertexColors: true });
  plain ??= { walls: of(0.85, windowMap()), rest: of(0.9) };
  const { position: p, normal: n, color: c, face: f } = Object.fromEntries(Object.entries(g.attributes).map(([name, a]) => [name, a.array]));
  sheets.geometry(
    g,
    (i) => (f[i * 4 + 2] === KIND.wall || f[i * 4 + 2] === KIND.tower ? plain.walls : plain.rest),
    (i) => {
      const colour = aired([0, 1, 2].map((k) => c[i * 4 + k] / 255), Math.hypot(p[i * 3], p[i * 3 + 2] + 18));
      return [p.subarray(i * 3, i * 3 + 3), [n[i * 4] / 127, n[i * 4 + 1] / 127, n[i * 4 + 2] / 127], [f[i * 4], f[i * 4 + 1]], colour];
    }
  );
}
// Local axes for one front: u along it, y up, w outwards.
export const frameAt = (x, y, z, ax, az) => (u, h, w) => [x + ax * u - az * w, y + h, z + az * u + ax * w];

// ---- Paris buildings -----------------------------------------------------------------------
const STONES = [[0.6, 0.53, 0.41], [0.66, 0.6, 0.48], [0.55, 0.49, 0.39], [0.69, 0.64, 0.54], [0.6, 0.55, 0.46], [0.5, 0.45, 0.37], [0.71, 0.68, 0.61]],
  ZINC = [[0.3, 0.34, 0.38], [0.36, 0.4, 0.43], [0.27, 0.3, 0.34], [0.33, 0.36, 0.37]],
  SLATE = [[0.13, 0.15, 0.18], [0.17, 0.18, 0.21]],
  PLASTER = [[0.55, 0.5, 0.42], [0.47, 0.41, 0.34], [0.6, 0.56, 0.5]],
  POTS = [0.44, 0.22, 0.13];
const pickOf = (list, rnd) => list[Math.floor(rnd() * list.length)];
const lit = (c, k) => c.map((v) => v * k);

// One address: front and back walls, party walls, a mansard with dormers, chimney stacks.
// `detail` 2 is for streets you can ride up to, 1 for roofs seen across the river.
export function building(m, p, W, D, H, rnd, { detail = 1, gap = 16, corner = 0 } = {}) {
  const floors = Math.max(3, Math.round(H / 3.3)),
    seed = floors + Math.min(0.99, rnd()),
    bays = Math.max(2, Math.round(W / 2.65)),
    stone = lit(pickOf(STONES, rnd), 0.86 + rnd() * 0.24),
    dark = rnd() < 0.3,
    steep = pickOf(dark ? SLATE : ZINC, rnd),
    zinc = pickOf(ZINC, rnd),
    plaster = pickOf(PLASTER, rnd),
    facing = 21,
    open = (y0, y1, g = gap) => [Math.max(0, facing - y0) / g, Math.max(0, facing - y1) / g],
    rise = 2.9 + rnd() * 0.9,
    lean = 1 + rnd() * 0.5,
    ridge = H + rise + 1 + rnd() * 0.9,
    top = H + rise;
  const front = (w, back) => {
    const [l, r] = back ? [W, 0] : [0, W];
    if (!back || detail > 1) m.quad(p(l, 0, w), p(r, 0, w), p(r, H, w), p(l, H, w), KIND.wall, stone, [0, 0, bays, floors], back ? floors + ((seed * 7.3) % 0.4) : seed, open(0, H, back ? 11 : gap));
    // Below street level, where the ground falls away.
    if (!back) m.quad(p(l, -4, w), p(r, -4, w), p(r, 0, w), p(l, 0, w), KIND.stone, stone, [0, 0, W, 4], seed, open(-2, 0));
    const s = back ? -1 : 1;
    m.quad(p(l, H, w), p(r, H, w), p(r, top, w - s * lean), p(l, top, w - s * lean), KIND.roof, steep, [0, 0, W, rise], seed, [0.12, 0]);
    m.quad(p(l, top, w - s * lean), p(r, top, w - s * lean), p(r, ridge, -D / 2), p(l, ridge, -D / 2), KIND.roof, zinc, [0, 0, W, D / 2], seed);
  };
  front(0, false);
  front(-D, true);
  for (const [u, s] of [[0, -1], [W, 1]]) {
    const street = corner === s || corner === 2,
      ends = s < 0 ? [-D, 0] : [0, -D],
      q = (h, w) => p(u, h, w);
    m.quad(q(-4, ends[0]), q(-4, ends[1]), q(H, ends[1]), q(H, ends[0]), street ? KIND.wall : KIND.stone, street ? stone : plaster, street ? [0, (-4 / H) * floors, Math.round(D / 2.65), floors] : [0, 0, D, H], seed, street ? open(0, H) : [1.4, 0.5]);
    const inner = [ends[0] + Math.sign(ends[1] - ends[0]) * lean, ends[1] - Math.sign(ends[1] - ends[0]) * lean];
    m.quad(q(H, ends[0]), q(H, ends[1]), q(top, inner[1]), q(top, inner[0]), KIND.stone, plaster, [0, 0, D, rise], seed, [0.4, 0.1]);
    m.quad(q(top, inner[0]), q(top, inner[1]), q(ridge, -D / 2), q(ridge, -D / 2), KIND.stone, plaster, [0, 0, D, 1.5], seed);
  }
  // Chimney stacks stand on the party walls, a row of clay pots along each.
  const stacks = detail > 1 ? 3 : 1 + (rnd() < 0.6);
  for (let i = 0; i < stacks; i++) {
    const u = i % 2 ? W - 0.35 : 0.35,
      deep = 1.6 + rnd() * 2.6,
      w = -D * (i < 2 ? 0.2 + rnd() * 0.16 : 0.66 + rnd() * 0.14),
      h = ridge + 0.5 + rnd() * 1.3;
    m.box(p, u - 0.32, u + 0.32, top - 0.6, h, w - deep / 2, w + deep / 2, KIND.stone, plaster, seed);
    if (detail > 1) for (let k = 0; k < 2; k++) m.quad(p(u + (k ? 0.12 : -0.12), h, w - (k ? 1 : -1) * deep * 0.42), p(u + (k ? 0.12 : -0.12), h, w + (k ? 1 : -1) * deep * 0.42), p(u + (k ? 0.08 : -0.08), h + 0.55, w + (k ? 1 : -1) * deep * 0.42), p(u + (k ? 0.08 : -0.08), h + 0.55, w - (k ? 1 : -1) * deep * 0.42), KIND.stone, POTS);
  }
  if (detail < 2) return;
  const cornice = lit(stone, 1.05);
  for (const [y, out, h] of [[H - 0.25, 0.55, 0.45], [(H / floors) * 2, 0.7, 0.16], [(H / floors) * (floors - 1), 0.7, 0.16]]) {
    m.quad(p(-0.05, y, out), p(W + 0.05, y, out), p(W + 0.05, y + h, out), p(-0.05, y + h, out), KIND.stone, cornice, [0, 0, W, h], seed, open(y, y));
    m.quad(p(0, y + h, out), p(W, y + h, out), p(W, y + h, 0), p(0, y + h, 0), KIND.stone, cornice, [0, 0, W, out], seed, open(y, y));
    m.quad(p(W, y, out), p(0, y, out), p(0, y, 0), p(W, y, 0), KIND.stone, lit(stone, 0.55), [0, 0, W, out], seed, [2, 2]);
  }
  const step = rnd() < 0.4 ? 1 : 2;
  for (let i = step === 1 ? 0 : 0.5; i < bays - 0.4; i += step) {
    const u = ((i + 0.5) * W) / bays,
      w0 = -0.25,
      half = 0.62,
      y0 = H + 0.35,
      y1 = H + 0.35 + rise * 0.68,
      back = -lean * 0.85 - 0.25;
    m.quad(p(u - half, y0, w0), p(u + half, y0, w0), p(u + half, y1, w0), p(u - half, y1, w0), KIND.dormer, lit(stone, 1.05), [0, 0, 1, 1], floors + ((seed * 37 + i * 0.37) % 1), [0.1, 0]);
    m.quad(p(u - half, y0, back), p(u - half, y0, w0), p(u - half, y1, w0), p(u - half, y1, back), KIND.roof, steep);
    m.quad(p(u + half, y0, w0), p(u + half, y0, back), p(u + half, y1, back), p(u + half, y1, w0), KIND.roof, steep);
    m.quad(p(u - half - 0.12, y1, w0 + 0.15), p(u + half + 0.12, y1, w0 + 0.15), p(u + half + 0.12, y1 + 0.3, back), p(u - half - 0.12, y1 + 0.3, back), KIND.roof, zinc);
  }
}

// A block from the sixties and after: slabs and towers with a plant room on the roof.
export function modern(m, p, W, D, H, rnd) {
  const colour = lit(pickOf([[0.5, 0.48, 0.44], [0.62, 0.6, 0.56], [0.36, 0.33, 0.3], [0.44, 0.46, 0.48], [0.3, 0.27, 0.24]], rnd), 0.9 + rnd() * 0.2);
  m.box(p, 0, W, -4, H, -D, 0, KIND.tower, colour, Math.round(H / 3) + rnd() * 0.99, 3.1, [1.1, 0]);
  m.box(p, W * 0.25, W * 0.7, H, H + 3.4, -D * 0.75, -D * 0.25, KIND.stone, lit(colour, 0.8));
}

// Far rooftops: one front, the slope above it, one flank and a chimney or two.
export function rooftops(m, p, W, H, rnd) {
  const floors = Math.max(3, Math.round(H / 3.3)),
    seed = floors + rnd() * 0.99,
    stone = lit(pickOf(STONES, rnd), 0.86 + rnd() * 0.2),
    zinc = pickOf(rnd() < 0.25 ? SLATE : ZINC, rnd),
    rise = 3.4 + rnd() * 2,
    D = 12;
  m.quad(p(0, -6, 0), p(W, -6, 0), p(W, H, 0), p(0, H, 0), KIND.wall, stone, [0, (-6 / H) * floors, Math.round(W / 2.65), floors], seed, [1.4, 0]);
  m.quad(p(0, H, 0), p(W, H, 0), p(W - 0.6, H + rise, -3), p(0.6, H + rise, -3), KIND.roof, zinc, [0, 0, W, rise], seed);
  const s = rnd() < 0.5 ? 0 : 1,
    [a, b] = s ? [0, -D] : [-D, 0],
    u = s ? W : 0;
  m.quad(p(u, -6, a), p(u, -6, b), p(u, H + rise, b < a ? b : -3), p(u, H + rise, b < a ? -3 : a), KIND.stone, pickOf(PLASTER, rnd), [0, 0, D, H], seed, [1.2, 0]);
  for (let i = 0; i < 1 + (rnd() < 0.6); i++) {
    const at = rnd() * (W - 2.4),
      h = H + rise + 0.8 + rnd() * 1.6;
    m.quad(p(at, H + rise - 1, -2.6), p(at + 2.2, H + rise - 1, -2.6), p(at + 2.2, h, -2.6), p(at, h, -2.6), KIND.stone, rnd() < 0.5 ? lit(POTS, 1.2) : pickOf(PLASTER, rnd), [0, 0, 2, 3]);
  }
}
