import * as THREE from "./vendor/three.module.js";
import { mergeGeometries } from "./vendor/jsm/utils/BufferGeometryUtils.js";
import { groundHeight } from "./terrain.js";
import { pavement } from "./pavement.js";
import { POSTERS, SMALL, paint } from "./posters.js";
import { W, H, dice, lerp, step, speck } from "./press.js";

// Morris columns and lit street panels: cast iron, paste, paper and glass.
// One atlas and one paper material serve every sheet in the city.
export const COLUMNS = [
  { x: -26, z: 68, turn: 1.9, show: ["site", "parle", "ouvert"] },
  { x: 26, z: 68, turn: -2.1, lit: true, spin: 0.07, show: ["uptocure", "site", "encore"] },
  { x: -24.5, z: 113.6, turn: 0.4, show: ["encore", "biais", "uptocure"] },
  { x: -70, z: 124.5, turn: 1.2, lit: true, show: ["site", "ouvert", "parle"] },
  { x: -61.5, z: 162.2, turn: 2.6, show: ["biais", "uptocure", "encore"] },
  { x: -17.4, z: 195.4, turn: -0.4, show: ["parle", "site", "ouvert"] },
  { x: 25.6, z: 194.6, turn: 0.9, lit: true, show: ["ouvert", "uptocure", "encore"] },
  { x: 69.8, z: 126.6, turn: -1.3, show: ["parle", "biais", "site"] },
];
// Panels stand across the pavement, so both faces meet the walkers.
export const PANELS = [
  { x: -46.5, z: 76.3, turn: Math.PI / 2, show: ["site", "uptocure"] },
  { x: 46.5, z: 76.3, turn: Math.PI / 2, show: ["uptocure", "site"] },
  { x: -93.6, z: 150.1, turn: Math.PI / 2 + 0.33, show: ["site", "uptocure"] },
];
const R = 0.7,
  FOOT = 0.86,
  HEAD = 3.42;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- paper --

const COLS = 4,
  ROWS = 2,
  names = Object.keys(POSTERS);
function cell(name, [x, y, w, h] = [0, 0, W, H]) {
  const i = names.indexOf(name),
    c = i % COLS,
    r = Math.floor(i / COLS),
    e = 0.0009;
  return [
    (c + x / W) / COLS + e,
    1 - (r + (y + h) / H) / ROWS + e,
    (c + (x + w) / W) / COLS - e,
    1 - (r + y / H) / ROWS - e,
  ];
}
const small = (name) => cell("small", SMALL[name]);

function printAll() {
  const size = matchMedia("(pointer: coarse)").matches ? 2048 : 4096,
    canvas = document.createElement("canvas"),
    w = size / COLS,
    h = (w * H) / W;
  canvas.width = size;
  canvas.height = Math.round(h * ROWS);
  const g = canvas.getContext("2d");
  names.forEach((name, i) => {
    g.save();
    g.translate((i % COLS) * w, Math.floor(i / COLS) * h);
    g.beginPath();
    g.rect(0, 0, w, h + 1);
    g.clip();
    g.scale(w / W, h / H);
    POSTERS[name].draw(g);
    g.restore();
  });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Creases, trapped air and brush marks as a normal map; alpha carries a slow
// cloud used for stains, runs and uneven gloss on paper and iron alike.
function reliefMap() {
  const n = 512,
    height = new Float32Array(n * n),
    data = new Uint8Array(n * n * 4),
    r = dice(7003);
  const smooth = (t) => t * t * (3 - 2 * t);
  const field = (x, y, px, py, seed) => {
    const u = (x / n) * px,
      v = (y / n) * py,
      i = Math.floor(u),
      j = Math.floor(v),
      a = smooth(u - i),
      b = smooth(v - j),
      at = (p, q) => speck((p % px) + seed, (q % py) + seed * 3, 1);
    return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b);
  };
  const air = Array.from({ length: 34 }, () => [r(n), r(n), r(17, 5), r(1.5, 0.5)]);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const bend = field(x, y, 6, 6, 11) * 60,
        fold = 1 - Math.abs(field(x + bend, y, 9, 4, 31) * 2 - 1) * 1.9,
        cross = 1 - Math.abs(field(x, y + bend, 5, 13, 57) * 2 - 1) * 2.2;
      let h = 3.4 * Math.max(0, fold) ** 5 + 1.9 * Math.max(0, cross) ** 6 + 3 * field(x, y, 7, 7, 90) + 0.16 * speck(x, y, 1);
      for (const [ax, ay, q, up] of air) {
        const dx = Math.abs(x - ax),
          dy = Math.abs(y - ay),
          d = Math.hypot(Math.min(dx, n - dx), Math.min(dy, n - dy)) / q;
        if (d < 1) h += up * (1 - d * d) ** 1.5 * 2.1;
      }
      height[y * n + x] = h;
      const slow = field(x, y, 5, 5, 140) * 0.5 + field(x, y, 13, 13, 170) * 0.3 + field(x, y, 41, 41, 210) * 0.2;
      data[(y * n + x) * 4 + 3] = 255 * step(0.28, 0.72, slow);
    }
  const m = n - 1;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = height[y * n + ((x + 1) & m)] - height[y * n + ((x - 1) & m)],
        dy = height[((y + 1) & m) * n + x] - height[((y - 1) & m) * n + x],
        l = 1 / Math.hypot(dx * 0.55, dy * 0.55, 1),
        i = (y * n + x) * 4;
      data[i] = 127.5 * (1 - dx * 0.55 * l);
      data[i + 1] = 127.5 * (1 - dy * 0.55 * l);
      data[i + 2] = 127.5 * (1 + l);
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.channel = 1;
  t.needsUpdate = true;
  return t;
}

let relief, paper;
// `sheet` is the place on the sheet in metres and its size; `stock` holds
// glazing, age, a random phase and the depth below the lamp in the canopy.
export function paperMaterial() {
  if (paper) return paper;
  relief ??= reliefMap();
  paper = new THREE.MeshPhysicalMaterial({
    map: printAll(),
    normalMap: relief,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.74,
    clearcoat: 1,
    clearcoatRoughness: 0.045,
    side: THREE.DoubleSide,
    shadowSide: THREE.DoubleSide,
  });
  paper.name = "posters";
  paper.userData.attributes = ["uv1", "sheet", "stock"];
  paper.onBeforeCompile = (shader) => {
    shader.uniforms.afterDark = pavement.nightLight;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 sheet,stock;varying vec4 vSheet,vStock;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvSheet=sheet;vStock=stock;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float afterDark;varying vec4 vSheet,vStock;")
      .replace(
        "#include <map_fragment>",
        `vec3 art=texture2D(map,vMapUv).rgb;
      float glass=vStock.x,age=vStock.y;
      // Age below zero marks a glazing bar in the colour of the iron.
      if(age<0.)art=vec3(.022,.042,.03);
      vec2 near=vSheet.xy,far=vSheet.zw-near;
      float edge=min(min(near.x,far.x),min(near.y,far.y));
      float cloud=texture2D(normalMap,vNormalMapUv*.43+.3).a,fine=texture2D(normalMap,vNormalMapUv*2.7).a;
      float runs=texture2D(normalMap,vec2(vNormalMapUv.x*2.3,vNormalMapUv.y*.09)).a;
      // Sunlight takes the reds first, then the contrast.
      float bleach=age*(.35+.65*cloud);
      float grey=dot(art,vec3(.3,.59,.11));
      art=mix(art,mix(vec3(grey),art,vec3(.42,.6,.72))*.7+vec3(.2,.215,.21),bleach*.8);
      // Rain carries the dust down from the canopy and leaves it along the foot.
      float open=1.-glass;
      art*=1.-open*(.1+.42*age)*smoothstep(.5,.95,runs)*(.35+.65*smoothstep(0.,1.4,vStock.w));
      art*=1.-open*(.12+.3*age)*(1.-smoothstep(0.,.13,near.y+.05*fine))*(.4+.6*cloud);
      // Cut edge: a hair of raw paper, worn wider on old sheets.
      float rim=(1.-smoothstep(.001,.0035+.012*age*fine,edge))*open;
      art=mix(art,vec3(.78,.75,.68),rim*.75);
      art*=1.-.3*open*(1.-smoothstep(.0,.03,edge))*(.3+.7*fine);
      if(!gl_FrontFacing)art=vec3(.7,.67,.6)*(.8+.3*cloud);
      art=mix(art,art*vec3(.93,.96,.95),glass);
      diffuseColor.rgb*=art;`
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(roughness-.2*fine+.12*age,.5,glass);")
      .replace(
        "#include <normal_fragment_maps>",
        THREE.ShaderChunk.normal_fragment_maps.replace("mapN.xy *= normalScale;", "mapN.xy*=normalScale*(1.-.9*glass)*(.7+.8*age);")
      )
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat*=glass;")
      .replace(
        "#include <emissivemap_fragment>",
        `float tubes=.88+.12*cos(vSheet.y*15.);
      totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.93,.82)*glass*step(-.5,age)*tubes*(.05+.95*afterDark);
      totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.7,.4)*open*afterDark*.62*exp(-1.15*vStock.w)*(1.-step(8.,vStock.w));`
      );
  };
  return paper;
}

// A sheet laid flat with its lower left corner at the origin, facing +Z.
// `peel` lifts one corner: the paper rolls round a small invisible cylinder.
function sheet(uv, w, h, { glass = 0, age = 0, seed = 0, nx = 1, ny = 1, peel = 0, under = 9 } = {}) {
  const pos = [],
    tex = [],
    tex1 = [],
    place = [],
    stock = [],
    index = [];
  const curl = 0.05,
    nl = Math.hypot(1, 0.8),
    [ax, ay] = [0.8 / nl, 1 / nl];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      // Rows crowd towards the corner that comes away.
      const s = i / nx,
        t = j / ny,
        u = peel ? 1 - (1 - s) ** 1.6 : s,
        v = peel ? 1 - (1 - t) ** 1.6 : t;
      let x = u * w,
        y = v * h,
        z = 0;
      const d = peel ? (x - w + peel) * ax + (y - h) * ay : -1;
      if (d > 0) {
        const a = Math.min(d / curl, 2.5),
          rest = d - a * curl,
          along = curl * Math.sin(a) + rest * Math.cos(a);
        z = curl * (1 - Math.cos(a)) + rest * Math.sin(a);
        x += ax * (along - d);
        y += ay * (along - d);
      }
      pos.push(x, y, z);
      tex.push(lerp(uv[0], uv[2], u), lerp(uv[1], uv[3], v));
      tex1.push((u * w) / 0.9 + seed * 7.31, (v * h) / 0.9 + seed * 3.7);
      place.push(u * w, v * h, w, h);
      stock.push(glass, age, seed, under + h - v * h);
    }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i,
        b = a + nx + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(tex, 2));
  g.setAttribute("uv1", new THREE.Float32BufferAttribute(tex1, 2));
  g.setAttribute("sheet", new THREE.Float32BufferAttribute(place, 4));
  g.setAttribute("stock", new THREE.Float32BufferAttribute(stock, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// A framed poster for anybody else's shelter or panel: a plane `width` wide
// (3:4 upright), centred on the origin and facing +Z. Add it to a Builder with
// the material returned: however many there are, they cost one draw call.
export function adPanel(name = "site", width = 1.2, { lit = true, age = 0 } = {}) {
  const h = (width * H) / W;
  return {
    geometry: sheet(cell(name), width, h, { glass: lit ? 1 : 0, age }).translate(-width / 2, -h / 2, 0),
    material: paperMaterial(),
    width,
    height: h,
  };
}
export const adNames = names.filter((n) => POSTERS[n].title);

// Wraps a flat sheet round the drum: x becomes arc length from angle zero.
function wrap(g, radius) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) / radius,
      r = radius + p.getZ(i);
    p.setXYZ(i, Math.sin(a) * r, p.getY(i), Math.cos(a) * r);
  }
  g.computeVertexNormals();
  return g;
}
const ring = TAU * R;
function paste(list, uv, at, y, w, h, o = {}) {
  const { tilt = 0, layer = 1, peel = 0 } = o;
  const g = sheet(uv, w, h, {
    nx: peel ? Math.ceil(10 + w * 8) : Math.max(2, Math.ceil(w * 12)),
    ny: peel ? Math.ceil(10 + w * 8) : 1,
    under: HEAD - y - h,
    ...o,
  });
  if (tilt) g.translate(-w / 2, -h / 2, 0).rotateZ(tilt).translate(w / 2, h / 2, 0);
  list.push(wrap(g.translate(at, y, 0), R + 0.002 + layer * 0.0026));
}

// Paste over paste: last month's sheets still show round this month's.
function pasted({ show, seed }) {
  const r = dice(seed * 977 + 5),
    list = [],
    others = adNames.filter((n) => !show.includes(n)),
    old = (i) => others[(seed * 3 + i) % others.length];
  for (let i = 0; i < 4; i++)
    paste(list, cell(old(i)), i * 1.1 + r(0.16), r(1.0, 0.9), 1.12, 1.493, {
      layer: 0, age: r(1, 0.8), seed: r(), tilt: r(0.03, -0.03),
    });
  for (let i = 0; i < 4; i++)
    paste(list, cell(old(i + 3)), i * 1.1 + r(0.2, 0.05), r(2.62, 2.46), 0.62, 0.827, {
      layer: 0, age: r(1, 0.75), seed: r(), tilt: r(0.04, -0.04),
    });
  let at = 0.06;
  show.forEach((name, i) => {
    const y = 1.07 + r(0.05);
    paste(list, cell(name), at, y, 1.2, 1.6, {
      layer: 2, age: r(0.36, 0.1), seed: r(), tilt: r(0.009, -0.009), peel: i === seed % 3 ? r(0.3, 0.2) : 0,
    });
    const top = y + 1.6;
    if (i === (seed + 1) % 3) paste(list, small("bal"), at + r(0.03, -0.03), top + 0.05, 1.2, 0.4, { layer: 3, age: r(0.3), seed: r(), tilt: r(0.012, -0.012) });
    else
      for (let k = 0; k < 2; k++)
        paste(list, cell(old(k + i * 2 + 1)), at + 0.03 + k * 0.6, top + r(0.03, 0.01), 0.52, 0.693, {
          layer: 2 + k, age: r(0.6, 0.15), seed: r(), tilt: r(0.02, -0.02),
        });
    at += 1.285;
  });
  // The last hand's breadth of drum belongs to the neighbours.
  ["chat", "valse", "grenier"].forEach((n, i) =>
    paste(list, small(n), at + r(0.05, -0.02), 1.0 + ((i * 2 + seed) % 3) * 0.66 + r(0.06), 0.4, 0.6, {
      layer: 3, age: r(0.45, 0.05), seed: r(), tilt: r(0.07, -0.07), peel: i ? 0 : 0.13,
    })
  );
  return list;
}
// Three tall windows with an enamel band above, lit from inside.
function glazed({ show, spin }) {
  const list = [],
    bay = ring / 3,
    w = 1.36,
    h = (w * H) / W;
  show.forEach((name, i) => {
    const at = i * bay + (bay - w) / 2;
    paste(list, cell(name), at, 0.93, w, h, { glass: 1, layer: 1 });
    paste(list, small("fronton"), at, 0.93 + h + 0.05, w, w / 3, { glass: 1, layer: 1 });
    // On the turning drum the bars belong to the skin.
    if (spin) {
      const bar = sheet(cell("small", [4, 304, 12, 292]), bay - w, HEAD - FOOT, { nx: 8, glass: 1, age: -1 }),
        p = bar.attributes.position;
      for (let k = 0; k < p.count; k++) p.setZ(k, 0.026 * Math.sin((p.getX(k) / (bay - w)) * Math.PI) ** 0.7);
      list.push(wrap(bar.translate(i * bay - (bay - w) / 2, FOOT, 0), R + 0.002));
    }
  });
  return list;
}

// ----------------------------------------------------------------- iron --

// Vertex colour is the paint; `finish` is gloss, height above the ground and,
// on the domes, a place in the ranks of fish scales. The scales are cut in the
// shader, so the plain copies keep them at no cost.
function ironMaterial() {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    normalMap: relief,
    normalScale: new THREE.Vector2(0.025, 0.025),
    metalness: 0.08,
    roughness: 1,
  });
  m.name = "cast-iron";
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 finish;varying vec4 vFinish;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvFinish=finish;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
      varying vec4 vFinish;
      float leaded(vec2 p,out float gap){
        float k=floor(p.y),f=p.y-k,c=abs(fract(p.x+.5*mod(k,2.))-.5)*2.,tip=.9-.55*c*c;
        float soft=clamp(fwidth(p.y)*1.5,.03,.5);
        float over=1.-smoothstep(tip-soft,tip+soft*.4,f);
        gap=(1.-over)*smoothstep(tip+.34,tip,f);
        return over*(.45+.55*f/tip)+(1.-over)*(.45-.4*(1.-f));
      }`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
      float cloud=texture2D(normalMap,vNormalMapUv*.29+.17).a,fine=texture2D(normalMap,vNormalMapUv*1.9).a;
      float runs=texture2D(normalMap,vec2(vNormalMapUv.x*1.4,vNormalMapUv.y*.05)).a;
      float upward=inverseTransformDirection(normalize(vNormal),viewMatrix).y;
      vec3 coat=diffuseColor.rgb*(.82+.34*cloud);
      // Splashes and shoe scuffs at the foot, dust on the ledges, runs below them.
      float low=1.-smoothstep(.02,.62,vFinish.y+.22*fine);
      coat=mix(coat,vec3(.052,.046,.036)*(.7+.7*cloud),low*.62);
      float dust=smoothstep(.35,.95,upward)*(.35+.65*cloud);
      coat=mix(coat,vec3(.23,.225,.2),dust*.5);
      coat*=1.-.3*smoothstep(.45,.9,runs)*(1.-abs(upward));
      float chip=smoothstep(.945,.98,fine*.62+cloud*.33+low*.08);
      coat=mix(coat,vec3(.085,.05,.032),chip*.8);
      // Granite of the kerb ring: speckle, no paint to chip.
      float stone=step(.7,vFinish.x);
      coat=mix(coat,diffuseColor.rgb*(.6+.35*cloud+.45*fine),stone);
      float gap=0.,scale=0.,shingle=step(.5,vFinish.w)*(1.-smoothstep(.12,.5,fwidth(vFinish.w)));
      if(shingle>0.){scale=leaded(vFinish.zw,gap);coat*=1.-.55*gap*shingle;coat*=.86+.24*fract(sin(dot(floor(vFinish.zw),vec2(12.9,78.2)))*437.5);}
      diffuseColor.rgb=coat;`
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(vFinish.x+.22*(fine-.5)+.3*dust+.24*low+.3*chip,.2,1.);")
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
      if(shingle>0.){
        vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition),a=cross(dy,normal),b=cross(normal,dx);
        float det=dot(dx,a),tall=.02*shingle;
        vec3 slope=sign(det)*(dFdx(scale)*a+dFdy(scale)*b)*tall;
        normal=normalize(abs(det)*normal-clamp(slope,-abs(det)*1.2,abs(det)*1.2));
      }`
      );
  };
  return m;
}
const GREEN = new THREE.Color("#2c3b2d"),
  STONE = new THREE.Color("#8d8a83"),
  PASTE = new THREE.Color("#5f655a"),
  BRONZE = new THREE.Color("#24272a");
// `shade(i)` darkens hollows and lifts edges where the brush runs thin.
function coat(g, color, gloss, shade, lift = 0) {
  const p = g.attributes.position,
    rgb = new Float32Array(p.count * 3),
    fin = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const s = shade ? shade(i) : 1;
    rgb.set([color.r * s, color.g * s, color.b * s], i * 3);
    fin.set([gloss, p.getY(i) + lift, 0, 0], i * 4);
  }
  g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
  g.setAttribute("finish", new THREE.BufferAttribute(fin, 4));
  if (!g.attributes.uv1) {
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) uv.set([(p.getX(i) + p.getZ(i)) / 0.9, p.getY(i) / 0.9], i * 2);
    g.setAttribute("uv1", new THREE.BufferAttribute(uv, 2));
  }
  return g;
}

// Rounds a run of [radius, height] points.
function curve(points, n) {
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))],
    out = [];
  for (let i = 0; i < points.length - 1; i++)
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(
        [0, 1].map((a) => {
          const [p, q, r, s] = [at(i - 1)[a], at(i)[a], at(i + 1)[a], at(i + 2)[a]];
          return q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)));
        })
      );
    }
  out.push(points[points.length - 1]);
  return out;
}
// Surface of revolution with relief(angle, 0..1 along the profile) in metres,
// pushed out along the profile's own normal. Hollows are painted darker.
function turned(points, seg, { relief: bump, color = GREEN, gloss = 0.36, deep = 0.03, shade = 1 } = {}) {
  const rows = points.length,
    pos = [],
    uv1 = [],
    low = [],
    index = [];
  let run = 0;
  points.forEach(([r, y], j) => {
    const a = points[Math.max(0, j - 1)],
      b = points[Math.min(rows - 1, j + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nr = (b[1] - a[1]) / l,
      ny = -(b[0] - a[0]) / l;
    if (j) run += Math.hypot(r - a[0], y - a[1]);
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * TAU,
        d = bump ? bump(t, j / (rows - 1)) : 0,
        q = r + nr * d;
      pos.push(Math.sin(t) * q, y + ny * d, Math.cos(t) * q);
      uv1.push((t * 0.8) / 0.9, (y + run * 0.2) / 0.9);
      low.push(bump ? lerp(0.5, 1.12, step(-deep, deep, d)) * shade : shade);
    }
  });
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i,
        b = a + seg + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv1", new THREE.Float32BufferAttribute(uv1, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let j = 0; j < rows; j++) {
    const a = j * (seg + 1),
      b = a + seg,
      v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  return coat(g, color, gloss, (i) => low[i]);
}

// Cast rosette: a boss in a ring of small leaves, on eight broad ones that curl
// up at the tip. The spokes fall on the ribs and in the clefts.
function rosette(size, depth) {
  const rings = 6,
    spokes = 32,
    pos = [0, 0, depth],
    low = [1.1],
    index = [];
  const height = (d, a) => {
    const leaf = Math.abs(Math.cos(a * 4)),
      small = Math.abs(Math.sin(a * 4)),
      boss = Math.sqrt(Math.max(0, 1 - (d / 0.27) ** 2));
    return Math.max(boss, d < 0.6 ? 0.42 * small ** 0.6 * Math.sin((Math.PI * (d + 0.12)) / 0.76) : 0, 0.16 + 0.4 * leaf ** 0.7 * d ** 0.6 * (1 - 0.75 * d ** 5));
  };
  for (let j = 1; j <= rings; j++)
    for (let i = 0; i < spokes; i++) {
      const d = j / rings,
        a = (i / spokes) * TAU,
        reach = d * size * lerp(1, 0.8 + 0.2 * Math.abs(Math.cos(a * 4)) ** 0.7, d ** 3),
        h = j === rings ? 0 : height(d, a);
      pos.push(Math.sin(a) * reach, Math.cos(a) * reach, h * depth);
      low.push(lerp(0.5, 1.15, step(0.1, 0.5, h)));
      const b = 1 + (j - 1) * spokes + i,
        c = 1 + (j - 1) * spokes + ((i + 1) % spokes);
      if (j === 1) index.push(0, c, b);
      else index.push(b - spokes, c, b, b - spokes, c - spokes, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return { g, low };
}
// Palmette for the cresting: a fan of swelling leaves on a small scroll.
function palmette() {
  const leaves = [-2, -1, 0, 1, 2].map((k) => {
    const tall = 0.094 - Math.abs(k) * 0.017;
    return new THREE.SphereGeometry(1, 5, 4)
      .scale(0.017, tall * 0.5, 0.011)
      .translate(0, tall * 0.5, 0)
      .rotateZ(-k * 0.5)
      .translate(k * 0.007, 0.018, 0);
  });
  leaves.push(new THREE.SphereGeometry(1, 6, 3).scale(0.05, 0.016, 0.013).translate(0, 0.012, 0));
  return mergeGeometries(leaves);
}

// The column, from the granite it is let into up to the point on its dome.
function columnGeometry(near) {
  const seg = near ? 72 : 24,
    n = near ? 2 : 1,
    parts = [];
  const add = (points, o, s = seg) => parts.push(turned(points, s, o));
  const bead = (r, y, h, o) => {
    const swell = (i, k) => [r - 0.012 + Math.sin((i / k) * Math.PI) * (h * 0.5 + 0.012), y + (i / k) * h];
    add(near ? [0, 1, 2, 3, 4].map((i) => swell(i, 4)) : [[r + h * 0.35, y], [r + h * 0.35, y + h]], o);
  };
  add([[0.99, -0.35], [0.99, 0.01], [0.975, 0.024], [0.85, 0.03]], { color: STONE, gloss: 0.82 });
  add(curve([[0.9, 0.0], [0.908, 0.06], [0.898, 0.115], [0.865, 0.145], [0.84, 0.15]], n), { shade: 0.85 });
  bead(0.858, 0.145, 0.045);
  // Gadroons swell out of the foot like petals. Six steps to each, so that the
  // clefts between them always fall on a vertex; the scallops above likewise.
  const petals = 24;
  add(curve([[0.85, 0.185], [0.86, 0.25], [0.85, 0.4], [0.812, 0.54], [0.785, 0.605]], near ? 3 : 1), {
    relief: near && ((a, t) => 0.026 * (Math.abs(Math.cos((a * petals) / 2)) ** 0.6 - 0.7) * Math.sin(Math.PI * t) ** 0.5),
    deep: 0.018,
    shade: near ? 1 : 0.88,
  }, near ? petals * 6 : seg);
  bead(0.79, 0.6, 0.05);
  add(curve([[0.79, 0.645], [0.768, 0.67], [0.762, 0.73], [0.765, 0.77], [0.79, 0.795]], n));
  bead(0.786, 0.79, 0.035);
  add([[0.79, 0.82], [0.775, FOOT - 0.016], [R + 0.01, FOOT - 0.004], [R - 0.01, FOOT]], { shade: 0.8 });
  add([[R, FOOT - 0.02], [R, HEAD + 0.1]], { color: PASTE, gloss: 0.62 });
  // Scalloped skirt over the top of the posters.
  const scallops = 24,
    steps = near ? 2 : 1;
  for (const inner of [0, 1]) {
    const hem = Array.from({ length: steps + 1 }, (_, j) => [0.808 - (0.012 * j) / steps - inner * 0.014, HEAD - 0.06 + (j / steps) * 0.2]),
      g = turned(hem, near ? scallops * 6 : 24, { shade: inner ? 0.45 : 1 }),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i)),
        t = (p.getY(i) - HEAD + 0.06) / 0.2;
      p.setY(i, p.getY(i) + (1 - t) * 0.07 * (1 - Math.abs(Math.cos((a * scallops) / 2)) ** 0.7));
    }
    if (inner) {
      g.index.array.reverse();
      const v = g.attributes.normal;
      for (let i = 0; i < v.array.length; i++) v.array[i] *= -1;
    }
    parts.push(g);
  }
  bead(0.8, HEAD + 0.13, 0.04);
  add(curve([[0.79, HEAD + 0.165], [0.818, HEAD + 0.19], [0.826, HEAD + 0.24], [0.826, HEAD + 0.35], [0.845, HEAD + 0.39]], n));
  bead(0.842, HEAD + 0.385, 0.03);
  // Cornice, with the lip that throws the rain clear of the posters.
  add(curve([[0.84, HEAD + 0.41], [0.88, HEAD + 0.43], [0.95, HEAD + 0.48], [0.972, HEAD + 0.52]], n), { shade: 0.85 });
  add([[0.96, HEAD + 0.52], [1.0, HEAD + 0.527], [1.006, HEAD + 0.54], [1.006, HEAD + 0.575], [0.998, HEAD + 0.588], [0.88, HEAD + 0.6]]);
  // Bell-shaped dome in fish-scale lead, then neck, ball and flame.
  const D = HEAD + 0.6,
    dome = turned(curve([[0.9, D - 0.01], [0.885, D + 0.07], [0.83, D + 0.2], [0.7, D + 0.35], [0.5, D + 0.5], [0.31, D + 0.62], [0.2, D + 0.74], [0.165, D + 0.82]], near ? 2 : 1), seg, { gloss: 0.48 }),
    ranks = 13,
    round = 28,
    f = dome.attributes.finish,
    p = dome.attributes.position;
  for (let i = 0; i < f.count; i++) {
    const row = Math.floor(i / (seg + 1)),
      col = i % (seg + 1),
      last = f.count / (seg + 1) - 1;
    if (p.getY(i) < D + 0.8) f.setXYZW(i, 0.48, p.getY(i), (col / seg) * round, 1 + (1 - row / last) * ranks);
  }
  parts.push(dome);
  bead(0.17, D + 0.81, 0.045);
  add(curve([[0.165, D + 0.85], [0.12, D + 0.9], [0.075, D + 0.96], [0.09, D + 1.0], [0.135, D + 1.05], [0.14, D + 1.1], [0.1, D + 1.16], [0.055, D + 1.19]], near ? 3 : 1), {}, near ? 24 : 8);
  add(curve([[0.055, D + 1.19], [0.078, D + 1.24], [0.082, D + 1.3], [0.055, D + 1.39], [0.024, D + 1.47], [0.004, D + 1.54]], near ? 3 : 1), {
    relief: near && ((a, t) => 0.008 * Math.cos(a * 6 + t * 5) * (1 - t)),
    deep: 0.008,
  }, near ? 24 : 6);
  if (near) {
    const flower = rosette(0.1, 0.05);
    for (let i = 0; i < 8; i++) {
      const g = flower.g.clone().translate(0, HEAD + 0.29, 0.822);
      parts.push(coat(g, GREEN, 0.34, (k) => flower.low[k]).rotateY((i / 8) * TAU));
    }
    const leaf = palmette();
    for (let i = 0; i < 24; i++) {
      const tall = i % 3 === 0 ? 1.7 : 1.15,
        g = leaf.clone().scale(tall, tall, tall).rotateX(0.2).translate(0, HEAD + 0.585, 0.95);
      parts.push(coat(g, GREEN, 0.34, (k) => lerp(0.75, 1.15, step(-0.004, 0.012, leaf.attributes.position.getZ(k)))).rotateY(((i + 0.5) / 24) * TAU));
    }
  }
  return join(parts);
}
function join(parts) {
  return mergeGeometries(
    parts.map((g) => {
      g.deleteAttribute("uv");
      return g.index ? g : g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    })
  );
}

// Bars and rails that hold the glass on the lit columns that stand still.
function mullions() {
  const parts = [],
    bay = TAU / 3;
  for (let i = 0; i < 3; i++) {
    const g = new THREE.CapsuleGeometry(0.036, HEAD - FOOT, 3, 10).scale(1, 1, 0.6).translate(0, (HEAD + FOOT) / 2, R + 0.004);
    parts.push(coat(g, GREEN, 0.34).rotateY(i * bay));
  }
  return parts;
}
function panelGeometry() {
  const w = 1.36,
    h = 1.86,
    q = 0.09,
    outline = (path, x, y, r) => {
      path.moveTo(-x + r, -y);
      path.lineTo(x - r, -y);
      path.quadraticCurveTo(x, -y, x, -y + r);
      path.lineTo(x, y - r);
      path.quadraticCurveTo(x, y, x - r, y + 0.012);
      path.quadraticCurveTo(0, y + 0.05, -x + r, y + 0.012);
      path.quadraticCurveTo(-x, y, -x, y - r);
      path.lineTo(-x, -y + r);
      path.quadraticCurveTo(-x, -y, -x + r, -y);
      return path;
    };
  const body = new THREE.ExtrudeGeometry(outline(new THREE.Shape(), w / 2, h / 2, q), {
    depth: 0.1, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.022, bevelSegments: 3, curveSegments: 5,
  }).translate(0, 1.62, -0.05);
  const parts = [coat(body, BRONZE, 0.4)];
  // A slim gasket round each poster.
  for (const s of [-1, 1]) {
    const rim = outline(new THREE.Shape(), 0.622, 0.822, 0.012);
    rim.holes.push(new THREE.Path([[-0.6, -0.8], [-0.6, 0.8], [0.6, 0.8], [0.6, -0.8]].map((p) => new THREE.Vector2(...p))));
    const g = new THREE.ExtrudeGeometry(rim, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1, curveSegments: 1 });
    parts.push(coat(g.rotateY(s > 0 ? 0 : Math.PI).translate(0, 1.62, s * 0.072), BRONZE, 0.3, () => 0.6));
  }
  const leg = curve([[0.31, 0.02], [0.27, 0.06], [0.2, 0.18], [0.185, 0.4], [0.2, 0.6], [0.26, 0.7]], 2);
  parts.push(turned(leg, 32, { color: BRONZE, gloss: 0.4 }).scale(1, 1, 0.33));
  parts.push(turned([[0.4, -0.3], [0.4, 0.014], [0.385, 0.026], [0.2, 0.03]], 32, { color: STONE, gloss: 0.8 }).scale(1, 1, 0.55));
  return join(parts);
}

// --------------------------------------------------------------- street --

const state = {};
export function placeAds(scene, obstacles) {
  const material = paperMaterial(),
    iron = ironMaterial(),
    papers = [],
    frames = [],
    spinning = [];
  const place = new THREE.Object3D(),
    at = ({ x, z, turn }) => {
      place.position.set(x, groundHeight(x, z), z);
      place.rotation.y = turn;
      place.updateMatrix();
      return place.matrix;
    };
  const spots = COLUMNS.map((c, i) => {
    const m = at(c).clone(),
      skin = (c.lit ? glazed : pasted)({ ...c, seed: i + 1 });
    if (c.spin) spinning.push({ geometry: mergeGeometries(skin), c });
    else papers.push(...skin.map((g) => g.applyMatrix4(m)));
    if (c.lit && !c.spin) frames.push(...mullions().map((g) => join([g]).applyMatrix4(m)));
    obstacles.push({ x: c.x, z: c.z, radius: 0.91, w: 1.82, d: 1.82, h: place.position.y + 5.5, label: "Colonne Morris" });
    return { x: c.x, z: c.z, m };
  });
  const body = panelGeometry();
  for (const p of PANELS) {
    const m = at(p).clone();
    frames.push(body.clone().applyMatrix4(m));
    p.show.forEach((name, i) =>
      papers.push(
        adPanel(name).geometry.translate(0, 1.62, 0.0735).rotateY(i * Math.PI).applyMatrix4(m)
      )
    );
    const u = 0.57 * Math.cos(p.turn),
      v = -0.57 * Math.sin(p.turn),
      o = { h: place.position.y + 2.6, label: "Panneau" };
    obstacles.push(Object.assign(o, capsule(p.x - u, p.z - v, p.x + u, p.z + v, 0.13)));
  }
  const add = (mesh, casts = true) => {
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    mesh.userData.static = true;
    scene.add(mesh);
    return mesh;
  };
  add(new THREE.Mesh(mergeGeometries(papers), material));
  add(new THREE.Mesh(mergeGeometries(frames), iron));
  state.near = add(new THREE.Mesh(columnGeometry(true), iron));
  state.near.visible = false;
  state.near.matrixAutoUpdate = false;
  state.far = add(new THREE.InstancedMesh(columnGeometry(false), iron, spots.length));
  spots.forEach((s, i) => state.far.setMatrixAt(i, s.m));
  state.far.computeBoundingSphere();
  state.spots = spots;
  state.shown = -1;
  state.turning = spinning.map(({ geometry, c }) => {
    const mesh = add(new THREE.Mesh(geometry, material), false);
    mesh.position.set(c.x, groundHeight(c.x, c.z), c.z);
    return { mesh, c };
  });
}
function capsule(ax, az, bx, bz, radius) {
  return {
    ax, az, bx, bz, radius,
    x: (ax + bx) / 2,
    z: (az + bz) / 2,
    w: Math.abs(ax - bx) + 2 * radius,
    d: Math.abs(az - bz) + 2 * radius,
  };
}

// The full casting stands in for its plain copy only where you can touch it.
const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
export function updateAds(pos, now) {
  if (!state.spots) return;
  for (const { mesh, c } of state.turning) mesh.rotation.y = c.turn + now * c.spin;
  let best = -1,
    reach = state.shown < 0 ? 20 * 20 : 23 * 23;
  state.spots.forEach((s, i) => {
    const d = (s.x - pos.x) ** 2 + (s.z - pos.z) ** 2;
    if (d < reach) (reach = d), (best = i);
  });
  if (best === state.shown) return;
  if (state.shown >= 0) state.far.setMatrixAt(state.shown, state.spots[state.shown].m);
  if (best >= 0) {
    state.far.setMatrixAt(best, hidden);
    state.near.matrix.copy(state.spots[best].m);
    state.near.matrixWorldNeedsUpdate = true;
  }
  state.near.visible = best >= 0;
  state.far.instanceMatrix.needsUpdate = true;
  state.shown = best;
}

// Night spill on the pavement, for the street lighting to pick up.
export const adLights = () => [
  ...COLUMNS.map((c) => ({
    x: c.x, z: c.z, y: groundHeight(c.x, c.z) + (c.lit ? 1.9 : 3.3), r: 4.8, power: c.lit ? 0.22 : 0.12, color: c.lit ? 0xffdcb8 : 0xffbd76,
  })),
  ...PANELS.map((p) => ({ x: p.x, z: p.z, y: groundHeight(p.x, p.z) + 1.6, r: 4, power: 0.16, color: 0xffe2c4 })),
];

// The "Look at the posters" view: this column's three first, then the rest.
export function hangPosters(wall, x, z) {
  const c = COLUMNS.reduce((a, b) => ((a.x - x) ** 2 + (a.z - z) ** 2 < (b.x - x) ** 2 + (b.z - z) ** 2 ? a : b)),
    order = [...c.show, ...adNames.filter((n) => !c.show.includes(n))],
    width = Math.min(900, Math.round(360 * Math.max(1, devicePixelRatio)));
  wall.replaceChildren(
    ...order.map((name, i) => {
      const figure = document.createElement("figure"),
        caption = document.createElement("figcaption"),
        canvas = document.createElement("canvas"),
        { title, says, link } = POSTERS[name];
      canvas.width = width;
      canvas.height = (width * H) / W;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", title);
      const a = Object.assign(document.createElement("a"), { href: link[1], target: "_blank", rel: "noopener", textContent: link[0] });
      caption.append(says, document.createElement("br"), a);
      figure.append(canvas, caption);
      // One sheet per frame keeps the dialog's opening smooth.
      setTimeout(() => paint(canvas, name), 30 + i * 45);
      return figure;
    })
  );
  wall.scrollLeft = 0;
}
