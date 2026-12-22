import * as THREE from "./vendor/three.module.js";
import { Clay, FINISH as F, dice, finish, lumps, pipe, shape, turned } from "./park-kit.js";
import { throughLight, uniforms } from "./grass.js";
import { bedAt, turfAt, wearAt } from "./park-plan.js";
import { groundHeight } from "./terrain.js";
import { segment } from "./contacts.js";

// Everything that grows besides grass and the tall trees: clipped hedges and
// yews, rhododendrons, winter bedding, ferns, willows, roots and stumps. Leaves
// are small painted cards set over a dark body, so no plant shows a flat side.
const { PI, sin, cos } = Math;

// ---- Painted leaves, sixteen to a sheet -------------------------------------------
const CELLS = ["box", "yew", "laurel", "fern", "berry", "willow", "willowLow", "reed", "pansy", "pansyFace", "cyclamen", "hellebore", "cabbage", "rosette", "bud", "ivy"];
function sheet() {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d"),
    rnd = dice(77);
  const leaf = (x, y, a, l, w, light, hue = 95, sat = 34, vein = 0.5) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    const s = g.createLinearGradient(-w, 0, w, 0);
    s.addColorStop(0, `hsl(${hue},${sat}%,${light * 0.78}%)`);
    s.addColorStop(0.48, `hsl(${hue},${sat}%,${light}%)`);
    s.addColorStop(0.52, `hsl(${hue - 4},${sat}%,${light * 1.18}%)`);
    s.addColorStop(1, `hsl(${hue - 6},${sat}%,${light}%)`);
    g.fillStyle = s;
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(-w, -l * 0.25, -w * 0.9, -l * 0.75, 0, -l);
    g.bezierCurveTo(w * 0.9, -l * 0.75, w, -l * 0.25, 0, 0);
    g.fill();
    if (vein) {
      g.strokeStyle = `hsla(${hue - 15},${sat}%,${light * 1.5}%,${vein})`;
      g.lineWidth = Math.max(1, w * 0.1);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -l * 0.9);
      g.stroke();
    }
    g.restore();
  };
  const twig = (x0, y0, x1, y1, w = 4) => {
    g.strokeStyle = "#54452f";
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2 + 8, (y0 + y1) / 2, x1, y1);
    g.stroke();
  };
  const draw = {
    // Box: many small round leaves on forked twigs.
    box() {
      for (let t = 0; t < 7; t++) {
        const a = (t - 3) * 0.3 + rnd() * 0.2,
          l = 150 + rnd() * 80;
        twig(0, 0, sin(a) * l, -cos(a) * l, 3);
        for (let k = 0; k < 17; k++) {
          const f = 0.15 + (0.88 * k) / 17;
          leaf(sin(a) * l * f, -cos(a) * l * f, a + (k % 2 ? 1 : -1) * (0.6 + rnd() * 0.5), 30 + rnd() * 13, 11 + rnd() * 4, 19 + f * 11 + rnd() * 9, 96 + rnd() * 16, 36);
        }
      }
    },
    yew() {
      for (let t = 0; t < 8; t++) {
        const a = (t - 3.5) * 0.28 + rnd() * 0.2,
          l = 150 + rnd() * 85;
        twig(0, 0, sin(a) * l, -cos(a) * l, 3);
        for (let k = 0; k < 40; k++) {
          const f = 0.12 + (0.9 * k) / 40;
          leaf(sin(a) * l * f, -cos(a) * l * f, a + (k % 2 ? 1 : -1) * (0.85 + rnd() * 0.3), 34 * (1.1 - f * 0.4), 4, 20 + f * 14 + rnd() * 8, 112 + rnd() * 16, 32, 0);
        }
      }
    },
    // Rhododendron: long leathery leaves in whorls.
    laurel() {
      for (const [x, y, s] of [[-52, -62, 0.86], [58, -84, 0.92], [0, -150, 1.05]]) {
        twig(0, 0, x, y, 6);
        for (let k = 0; k < 11; k++) leaf(x, y, (k / 11) * 6.28 + rnd() * 0.3, (84 + rnd() * 26) * s, 17 + rnd() * 5, 21 + rnd() * 13, 100 + rnd() * 18, 34, 0.75);
        for (let k = 0; k < 6; k++) leaf(x, y, (k / 6) * 6.28 + 0.4, 52 * s, 13, 33 + rnd() * 8, 92, 40, 0.8);
      }
    },
    fern() {
      for (let t = 0; t < 3; t++) {
        const a = (t - 1) * 0.5;
        for (let k = 0; k < 40; k++) {
          const f = k / 40,
            b = a + f * f * (t - 1) * 0.6,
            x = sin(b) * 235 * f,
            y = -cos(b) * 235 * f;
          for (const s of [-1, 1]) leaf(x, y, b + s * (1.25 - f * 0.4), 60 * sin(PI * (0.16 + f * 0.84)) + 5, 4.2, 19 + rnd() * 12 + f * 6, 88 + rnd() * 12, 38, 0.2);
        }
      }
    },
    // Cotoneaster: small leaves and red berries.
    berry() {
      draw.box();
      for (let k = 0; k < 44; k++) {
        const a = (rnd() - 0.5) * 2,
          r = 60 + rnd() * 150,
          x = sin(a) * r,
          y = -cos(a) * r;
        g.fillStyle = `hsl(${4 + rnd() * 10},78%,${36 + rnd() * 12}%)`;
        g.beginPath();
        g.arc(x, y, 7 + rnd() * 3, 0, 7);
        g.fill();
        g.fillStyle = "rgba(255,225,205,.7)";
        g.fillRect(x - 3, y - 4, 3, 3);
      }
    },
    // Two halves of a hanging strand, top and bottom.
    willow(drop = 0) {
      for (const x of [-84, -30, 22, 80]) {
        const s = (x + 84) / 40;
        g.strokeStyle = "#8c8248";
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + 4, -256 + (drop ? rnd() * 90 : 0));
        g.stroke();
        for (let k = 0; k < 26; k++) {
          const y = -k * 9.8 - 4;
          if (drop && k > 17 + s) break;
          leaf(x, y, (k % 2 ? 1 : -1) * (0.3 + rnd() * 0.45), 46 + rnd() * 26, 5.5, 24 + rnd() * 13, 70 + rnd() * 22, 34, 0.35);
        }
      }
    },
    willowLow: () => draw.willow(1),
    reed() {
      for (let k = 0; k < 24; k++) {
        const a = (rnd() - 0.5) * 0.9;
        leaf((rnd() - 0.5) * 70, 0, a, 150 + rnd() * 92, 7, 22 + rnd() * 17, 58 + rnd() * 40, 26, 0.3);
      }
    },
    // Petals are drawn pale: each plant tints them its own colour.
    pansy() {
      for (const [x, y, s, a] of [[-56, -66, 0.78, -0.3], [58, -84, 0.84, 0.25], [2, -176, 0.86, 0]]) {
        g.save();
        g.translate(x, y);
        g.rotate(a);
        g.scale(s, s);
        draw.pansyFace(1);
        g.restore();
      }
    },
    pansyFace(raw) {
      if (!raw) g.translate(0, -122);
      const petal = (a, r, w, v) => {
        g.save();
        g.rotate(a);
        const s = g.createRadialGradient(0, -20, 6, 0, -40, r);
        s.addColorStop(0, `rgb(${v * 0.62},${v * 0.6},${v * 0.62})`);
        s.addColorStop(0.55, `rgb(${v},${v},${v})`);
        s.addColorStop(1, `rgb(${v * 0.93},${v * 0.93},${v * 0.95})`);
        g.fillStyle = s;
        g.beginPath();
        g.moveTo(0, 6);
        g.bezierCurveTo(-w * 1.25, -r * 0.2, -w, -r * 1.05, -w * 0.15, -r);
        g.bezierCurveTo(w * 0.9, -r * 1.08, w * 1.25, -r * 0.25, 0, 6);
        g.fill();
        g.restore();
      };
      petal(-0.42, 96, 50, 176);
      petal(0.42, 96, 50, 186);
      petal(-1.5, 88, 46, 214);
      petal(1.5, 88, 46, 220);
      petal(PI, 92, 62, 244);
      g.fillStyle = "rgba(22,8,26,.86)";
      for (const [a, r, w] of [[-1.5, 48, 23], [1.5, 48, 23], [PI, 54, 30]]) {
        g.save();
        g.rotate(a);
        g.beginPath();
        g.moveTo(0, 0);
        for (let k = -4; k <= 4; k++) g.lineTo((k / 4) * w, -r * (k % 2 ? 0.8 : 1.05) * (1 - 0.05 * k * k * 0.5));
        g.fill();
        g.restore();
      }
      g.fillStyle = "#ffd02a";
      g.beginPath();
      g.arc(0, 4, 11, 0, 7);
      g.fill();
    },
    cyclamen() {
      for (const [x, y, s] of [[-58, -70, 0.9], [52, -104, 1], [-12, -164, 1.05]]) {
        g.strokeStyle = "#6a3a37";
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(x * 1.2, y * 0.6, x, y);
        g.stroke();
        for (let k = 0; k < 5; k++) {
          const v = 205 + rnd() * 50,
            a = (k - 2) * 0.42;
          g.fillStyle = `rgb(${v},${v},${v})`;
          g.save();
          g.translate(x, y);
          g.rotate(a);
          g.beginPath();
          g.moveTo(-6, 0);
          g.bezierCurveTo(-26 * s, -24, -16 * s, -66 * s, 4, -78 * s);
          g.bezierCurveTo(20 * s, -58, 20 * s, -20, 6, 0);
          g.fill();
          g.restore();
        }
        g.fillStyle = "rgba(90,0,40,.75)";
        g.beginPath();
        g.ellipse(x, y, 15, 9, 0, 0, 7);
        g.fill();
      }
    },
    hellebore() {
      for (const [x, y, s] of [[-54, -76, 0.95], [56, -110, 1], [-10, -186, 0.9]]) {
        for (let k = 0; k < 5; k++) {
          const v = 212 + rnd() * 40;
          g.save();
          g.translate(x, y);
          g.rotate(k * 1.257 + 0.2);
          g.fillStyle = `rgb(${v},${v},${v * 0.95})`;
          g.beginPath();
          g.moveTo(0, 0);
          g.bezierCurveTo(-34 * s, -20, -30 * s, -58 * s, 0, -62 * s);
          g.bezierCurveTo(30 * s, -58 * s, 34 * s, -20, 0, 0);
          g.fill();
          g.strokeStyle = "rgba(120,120,90,.35)";
          g.lineWidth = 2;
          g.stroke();
          g.restore();
        }
        for (let k = 0; k < 26; k++) {
          const a = rnd() * 6.28,
            r = 6 + rnd() * 13;
          g.fillStyle = k % 3 ? "#e8dc7a" : "#a9bd55";
          g.beginPath();
          g.arc(x + cos(a) * r, y + sin(a) * r, 3.4, 0, 7);
          g.fill();
        }
      }
    },
    // Ornamental cabbage from above: frilled leaves paling to a coloured heart.
    cabbage() {
      g.translate(0, -124);
      for (let ring = 0; ring < 6; ring++)
        for (let k = 0; k < 11 - ring; k++) {
          const a = (k / (11 - ring)) * 6.283 + ring * 0.4,
            r = 118 - ring * 19;
          g.save();
          g.rotate(a);
          g.fillStyle = ring < 1 ? `hsl(112,40%,${17 + rnd() * 5}%)` : ring < 2 ? `hsl(100,26%,${30 + rnd() * 6}%)` : `rgb(${206 + ring * 9},${196 + ring * 8},${206 + ring * 9})`;
          g.beginPath();
          g.moveTo(0, 0);
          for (let q = -6; q <= 6; q++) g.lineTo(q * (5.4 - ring * 0.5), -r * (0.84 + 0.1 * cos(q * 0.45) + (q % 2 ? 0.055 : 0)));
          g.fill();
          g.strokeStyle = "rgba(255,255,255,.22)";
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(0, -r * 0.8);
          g.stroke();
          g.restore();
        }
    },
    rosette() {
      for (let k = 0; k < 30; k++) leaf((rnd() - 0.5) * 60, -rnd() * 60, (rnd() - 0.5) * 2.3, 76 + rnd() * 80, 19, 24 + rnd() * 16, 98 + rnd() * 16, 38, 0.5);
    },
    bud() {
      draw.laurel();
      for (const [x, y] of [[-52, -62], [58, -84], [0, -150]])
        for (let k = 0; k < 22; k++) {
          const a = rnd() * 6.28,
            r = 30 * Math.sqrt(rnd());
          g.fillStyle = `hsl(${332 + rnd() * 14},${46 + rnd() * 20}%,${52 + rnd() * 26}%)`;
          g.beginPath();
          g.ellipse(x + cos(a) * r, y + sin(a) * r, 12, 9, a, 0, 7);
          g.fill();
        }
    },
    ivy() {
      for (let k = 0; k < 34; k++) {
        const x = (rnd() - 0.5) * 190,
          y = -20 - rnd() * 205,
          l = 24 + rnd() * 16;
        for (const [a, s] of [[0, 1], [0.85, 0.76], [-0.85, 0.76], [1.7, 0.5], [-1.7, 0.5]]) leaf(x, y, a + PI + (rnd() - 0.5) * 0.3, 48 * s, 14 * s, l, 116, 32, 0.6);
      }
    },
  };
  CELLS.forEach((name, i) => {
    g.save();
    g.beginPath();
    g.rect((i % 4) * 256 + 2, (i >> 2) * 256 + 2, 252, 252);
    g.clip();
    g.translate((i % 4) * 256 + 128, (i >> 2) * 256 + 252);
    draw[name]();
    g.restore();
  });
  // Bleed the leaf colour into the empty parts, so distant leaves keep no dark rim.
  const image = g.getImageData(0, 0, 1024, 1024),
    d = image.data;
  for (let cell = 0; cell < 16; cell++) {
    const x0 = (cell % 4) * 256,
      y0 = (cell >> 2) * 256,
      sum = [0, 0, 0, 0];
    for (let y = y0; y < y0 + 256; y++)
      for (let x = x0; x < x0 + 256; x++) {
        const k = (y * 1024 + x) * 4;
        if (d[k + 3] > 200) for (let q = 0; q < 4; q++) sum[q] += q < 3 ? d[k + q] : 1;
      }
    for (let y = y0; y < y0 + 256; y++)
      for (let x = x0; x < x0 + 256; x++) {
        const k = (y * 1024 + x) * 4;
        if (d[k + 3] < 8) for (let q = 0; q < 3; q++) d[k + q] = sum[q] / sum[3];
      }
  }
  // A plain data texture: a canvas would multiply the hidden colour away again.
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), 1024, 1024);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 6;
  t.needsUpdate = true;
  return t;
}
export function leafMaterial() {
  const m = new THREE.MeshStandardMaterial({ map: sheet(), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.45, roughness: 0.66 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { gust: uniforms.gust });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float sway;uniform vec4 gust;").replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
 float push=gust.y*(.45+.55*sin(dot(position.xz,gust.zw)*.42-gust.x*1.9));
 transformed.xz+=sway*(gust.zw*push*.5+.09*vec2(sin(gust.x*2.3+position.x*3.+position.y*2.),cos(gust.x*1.9+position.z*3.)));`
    );
    s.fragmentShader = s.fragmentShader
      // Mipmaps thin the leaves out with distance: ask for less coverage there.
      .replace("#include <alphatest_fragment>", "if(diffuseColor.a<mix(.45,.13,smoothstep(5.,55.,length(vViewPosition))))discard;\ndiffuseColor.a=1.;")
      // Both sides of a leaf card belong to the same rounded mass.
      .replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularColor*=.4;material.specularF90=.3;")
      .replace("#include <lights_fragment_begin>", throughLight(".16", ".2"));
  };
  m.customProgramCacheKey = () => "park-leaves";
  return m;
}

// Leaf cards for one part of the gardens.
const KEPT = new Set(["pansy", "cyclamen", "hellebore", "cabbage", "willow", "willowLow"]);
export class Leaves {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = [];
    this.sway = [];
    this.index = [];
    this.first = []; // Drawn at any distance: blooms and willow strands.
  }
  // A card from its stem at p, growing along `up`, facing away from the plant.
  card(p, up, out, w, h, cell, colour, sway = 0, curl = 0) {
    const i = CELLS.indexOf(cell),
      u = (i % 4) / 4,
      v = (i >> 2) / 4,
      o = this.pos.length / 3;
    // Across the card: square to its growth, as level with the surface as it can be.
    let ax = up[1] * out[2] - up[2] * out[1],
      ay = up[2] * out[0] - up[0] * out[2],
      az = up[0] * out[1] - up[1] * out[0];
    const l = 1 / (Math.hypot(ax, ay, az) || 1);
    ax *= l;
    ay *= l;
    az *= l;
    for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      const c = curl * t * t * h;
      this.pos.push(p[0] + ax * s * w * 0.5 + up[0] * t * h + out[0] * c, p[1] + ay * s * w * 0.5 + up[1] * t * h + out[1] * c, p[2] + az * s * w * 0.5 + up[2] * t * h + out[2] * c);
      const n = [out[0] + ax * s * 0.35, out[1] + ay * s * 0.35, out[2] + az * s * 0.35],
        m = 1 / Math.hypot(...n);
      this.nor.push(n[0] * m, n[1] * m, n[2] * m);
      this.uv.push(u + (0.5 + s * 0.49) / 4, v + (0.985 - t * 0.97) / 4);
      const k = curl < 0 ? 1 : 0.55 + 0.45 * t; // Hanging strands have no foot in the shade.
      this.col.push(colour[0] * k, colour[1] * k, colour[2] * k);
      this.sway.push(sway * t);
    }
    (KEPT.has(cell) ? this.first : this.index).push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  // Cards are drawn in random order, so a distant garden can leave some out.
  shuffle() {
    const all = this.index;
    for (let i = all.length / 6 - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      for (let k = 0; k < 6; k++) [all[i * 6 + k], all[j * 6 + k]] = [all[j * 6 + k], all[i * 6 + k]];
    }
  }
  build(parent, material) {
    if (!this.pos.length) return null;
    this.shuffle();
    const kept = this.first.length;
    this.index = this.first.concat(this.index);
    const g = shape(this.pos, this.nor, this.uv, this.index);
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("sway", new THREE.Float32BufferAttribute(this.sway, 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = mesh.userData.static = mesh.userData.halves = true;
    parent.add(mesh);
    // How much to draw, from the few that matter (0) to every leaf (1).
    mesh.thin = (f) => g.setDrawRange(0, kept + 6 * Math.round(((this.index.length - kept) / 6) * f));
    return mesh;
  }
}

const unit = (v) => {
  const l = 1 / (Math.hypot(...v) || 1);
  return [v[0] * l, v[1] * l, v[2] * l];
};
const body = {
  box: finish("#33481c", 0.85, 0, "leaves"),
  yew: finish("#1d3018", 0.85, 0, "leaves"),
  clipped: finish("#141f12", 0.98, 0, "leaves"),
  laurel: finish("#1c2c14", 0.8, 0, "leaves"),
};
let rnd = dice(5);
// Set a sprig on a surface, leaning at random but always outwards.
function sprig(L, p, n, size, cell, tone, sway = 0, lift = 0.55, sunk = 0.32) {
  const a = [rnd() - 0.5, rnd() - 0.35, rnd() - 0.5],
    up = unit([n[0] * lift + a[0], n[1] * lift + a[1], n[2] * lift + a[2]]),
    v = tone * rnd.between(0.72, 1.2),
    warm = rnd.between(0.92, 1.12);
  L.card([p[0] - n[0] * size * sunk, p[1] - n[1] * size * sunk, p[2] - n[2] * size * sunk], up, n, size * rnd.between(0.85, 1.15), size, cell, [v * warm, v, v * 0.92], sway);
}

// ---- Clipped hedges ---------------------------------------------------------------
// Runs along a line wherever there is lawn to stand on, so paths keep their gaps.
export function hedge(at, line, { w, h, cell = "box", size = 0.15, density = 38, solid = true, need = w / 2 + 0.12, label = "Haie" }, obstacles) {
  let run = [];
  const flush = () => {
    // Long runs are grown in lengths, so each belongs to its own part of the garden.
    const last = run.length - 1,
      cut = 28;
    for (let i = 0; last > 2 && i < last; ) {
      const j = last - i - cut < 4 ? last : i + cut;
      grow(at, run.slice(i, j + 1), w, h, cell, size, density, solid, label, obstacles, i === 0, j === last);
      i = j;
    }
    run = [];
  };
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1],
      [bx, bz] = line[i],
      n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / (w > 0.7 ? 0.8 : 0.5)));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n,
        z = az + ((bz - az) * k) / n;
      if (turfAt(x, z) > need && wearAt(x, z) < 0.35) run.push([x, z]);
      else flush();
    }
  }
  flush();
}
function grow(at, run, w, h, cell, size, density, solid, label, obstacles, head, tail) {
  const { kit, leaves } = at(...run[run.length >> 1]),
    pos = [],
    nor = [],
    index = [],
    N = 9;
  // Cross-section of a hedge as shears leave it: a little narrower at the top.
  const rib = Array.from({ length: N }, (_, j) => {
    const a = PI * (1 - j / (N - 1)),
      k = 1 / Math.hypot(Math.abs(cos(a)) ** 2.2, Math.abs(sin(a)) ** 2.2) ** 0.62;
    return [cos(a) * k, sin(a) * k];
  });
  const last = run.length - 1,
    tone = 0.92 + 0.16 * rnd(),
    step = Math.hypot(run[1][0] - run[0][0], run[1][1] - run[0][1]);
  run.forEach(([x, z], i) => {
    const a = run[Math.max(0, i - 1)],
      b = run[Math.min(last, i + 1)],
      l = 1 / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1),
      sx = -(b[1] - a[1]) * l,
      sz = (b[0] - a[0]) * l,
      slope = (groundHeight(...b) - groundHeight(...a)) * l,
      y = groundHeight(x, z) - 0.04,
      tip = (i === 0 && head) || (i === last && tail),
      end = tip ? 0.72 : 1;
    rib.forEach(([u, v], j) => {
      const swell = 1 + 0.07 * lumps(x * 1.3, v * 2 + j, z * 1.3),
        across = (u * w * 0.5 - Math.sign(u) * 0.045) * swell * end * (1 - 0.1 * v),
        up = Math.max(0, v * h - 0.045) * (1 + 0.035 * lumps(x * 0.7, 3, z * 0.7)) * (end < 1 ? 0.93 : 1);
      pos.push(x + sx * across, y + up, z + sz * across);
      const n = unit([sx * u * h, v * w * 0.8, sz * u * h]);
      nor.push(...n);
      if (i < last && j < N - 1) {
        const o = i * N + j;
        index.push(o, o + N, o + 1, o + 1, o + N, o + N + 1);
      }
    });
    if (tip) {
      const o = i * N;
      for (let j = 1; j < N - 1; j++) index.push(...(i ? [o, o + j + 1, o + j] : [o, o + j, o + j + 1]));
    }
    // Sprigs all over it, darker towards the foot.
    const count = density * step * (w + 2 * h) * (tip ? 1.5 : i === last ? 0 : 1);
    for (let k = 0; k < count; k++) {
      const f = rnd() * (N - 1.001),
        j = Math.floor(f),
        t = f - j,
        u = rib[j][0] * (1 - t) + rib[j + 1][0] * t,
        v = rib[j][1] * (1 - t) + rib[j + 1][1] * t,
        s = (rnd() - 0.5) * 2 * step,
        n = unit([sx * u * h, v * w * 0.8, sz * u * h]),
        across = u * w * 0.5 * end * (1 - 0.1 * v);
      if (tip) {
        const d = i ? 1 : -1;
        n[0] = n[0] * 0.4 + sz * d;
        n[2] = n[2] * 0.4 - sx * d;
      }
      sprig(leaves, [x + sx * across + sz * s * 0.5, y + v * h * 0.97 + slope * s * 0.5, z + sz * across - sx * s * 0.5], unit(n), size, cell, tone * (0.44 + 0.34 * Math.min(1, v * 1.1)), 0, 1.1, 0.62);
    }
  });
  kit.add(shape(pos, nor, pos.filter((_, i) => i % 3 < 2), index), body[cell] ?? body.box);
  if (!obstacles) return;
  // Follow bends with short straight pieces.
  const piece = Math.max(2, Math.round(6 / step));
  for (let i = 0; i < last; i += piece) {
    const a = run[i],
      b = run[Math.min(last, i + piece)],
      top = Math.max(groundHeight(...a), groundHeight(...b)) + h;
    obstacles.push(segment({ x: 0, z: 0, w: 0, d: 0, h: top, soft: !solid, label }, a[0], a[1], b[0], b[1], Math.max(0.06, w * 0.5 - 0.06)));
  }
}

// ---- Shrubs and topiary --------------------------------------------------------------
const blobs = new Map();
function blob(k) {
  if (!blobs.has(k)) {
    const g = new THREE.IcosahedronGeometry(1, 2),
      p = g.attributes.position,
      v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.multiplyScalar(0.86 + 0.17 * lumps(v.x * 1.7 + k * 9, v.y * 1.7, v.z * 1.7) + 0.05 * lumps(v.x * 4, v.y * 4 + k, v.z * 4));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    // The corners are separate: give them the normal of the rounded mass.
    g.setAttribute("normal", new THREE.Float32BufferAttribute(Array.from(p.array, (_, i) => p.array[i]), 3));
    blobs.set(k, g);
  }
  return blobs.get(k);
}
export function shrub(at, x, z, r, h, cell, obstacles, { size = 0.4, tone = 1, cards = 32 } = {}) {
  const { kit, leaves } = at(x, z),
    y = groundHeight(x, z),
    k = Math.floor(rnd() * 4),
    turn = rnd() * 6.28;
  kit.push(x, y, z, turn);
  kit.add(blob(k), body.laurel, 0, h * 0.42, 0, 0, 0, 0, r * 0.84, h * 0.52, r * 0.84);
  kit.pop();
  const n = cards * (r * r * 2 + r * h * 2.2);
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.28,
      v = rnd.between(-0.42, 1),
      q = Math.sqrt(1 - Math.min(1, v * v)),
      d = unit([cos(a) * q, v, sin(a) * q]),
      s = 0.93 + 0.17 * lumps(cos(a + turn) * q * 1.7 + k * 9, v * 1.7, sin(a + turn) * q * 1.7);
    const p = [x + d[0] * r * s, y + h * 0.42 + d[1] * h * 0.56 * s, z + d[2] * r * s];
    if (p[1] < y + 0.03) continue;
    sprig(leaves, p, unit([d[0], d[1] * 1.1 + 0.2, d[2]]), size * rnd.between(0.8, 1.25), cell === "bud" && rnd() < 0.86 ? "laurel" : cell, tone * (0.55 + 0.5 * (v + 0.42)), 0.035, 0.7);
  }
  // Brushing through the outer leaves is fine; the woody middle is not.
  if (obstacles && r > 0.5) obstacles.push({ x, z, radius: r * 0.55, w: r * 1.1, d: r * 1.1, h: y + h * 0.8, soft: h < 0.7, label: "Massif" });
}
// Clipped yew: cone, ball on a stem, or a stack of discs.
export function topiary(at, x, z, form, scale, obstacles, lift = 0) {
  const { kit, leaves } = at(x, z),
    y = groundHeight(x, z) + lift;
  const outline = {
    cone: [[0.5, 0.06], [0.55, 0.16], [0.44, 0.7], [0.27, 1.35], [0.1, 1.95], [0, 2.08]],
    tiers: [[0.5, 0.06], [0.58, 0.2], [0.56, 0.48], [0.4, 0.62], [0.12, 0.66], [0.12, 0.8], [0.4, 0.84], [0.45, 0.98], [0.42, 1.16], [0.28, 1.26], [0.1, 1.3], [0.1, 1.44], [0.24, 1.46], [0.31, 1.62], [0.24, 1.82], [0, 1.92]],
    ball: Array.from({ length: 11 }, (_, i) => [0.5 * sin((PI * i) / 10), 1.3 - 0.5 * cos((PI * i) / 10)]),
  }[form].map(([r, v]) => [r * scale, v * scale]);
  kit.push(x, y, z, rnd() * 6);
  kit.add(turned(outline.map(([r, v]) => [Math.max(0, r - 0.035), v]), 14), lift ? body.clipped : body.yew);
  if (form === "ball") kit.rod([0, 0, 0], [0.02, 0.9 * scale, 0], 0.045, F.bark, 0.035, 7);
  kit.pop();
  for (let i = 1; i < outline.length; i++) {
    const [r0, v0] = outline[i - 1],
      [r1, v1] = outline[i],
      l = Math.hypot(r1 - r0, v1 - v0),
      count = PI * (r0 + r1) * l * (lift ? 480 : 64);
    for (let k = 0; k < count; k++) {
      const t = rnd(),
        a = rnd() * 6.28,
        r = r0 + (r1 - r0) * t,
        n = unit([(cos(a) * (v1 - v0)) / l, (r0 - r1) / l, (sin(a) * (v1 - v0)) / l]);
      sprig(leaves, [x + cos(a) * r, y + v0 + (v1 - v0) * t, z + sin(a) * r], n, lift ? 0.057 : 0.13, "yew", (lift ? 0.42 : 0.85) + 0.25 * n[1]);
    }
  }
  obstacles?.push({ x, z, radius: (form === "ball" ? 0.2 : 0.46) * scale, w: 0.9 * scale, d: 0.9 * scale, h: y + 1.9 * scale, label: "Topiaire" });
}

// ---- Bedding ---------------------------------------------------------------------------
const PURPLE = [0.36, 0.14, 0.62],
  WINE = [0.5, 0.05, 0.13],
  GOLD = [1, 0.62, 0.05],
  CREAM = [0.98, 0.93, 0.78],
  ROSE = [0.8, 0.22, 0.4],
  WHITE = [0.95, 0.95, 0.92],
  BLUSH = [0.82, 0.55, 0.62],
  LILAC = [0.72, 0.42, 0.7];
// Drifts of two or three plants per bed, as the city's gardeners set them out.
const MIXES = [
  [["pansy", PURPLE], ["pansy", GOLD], ["cabbage", LILAC]],
  [["cyclamen", ROSE], ["hellebore", CREAM], ["cabbage", WHITE]],
  [["pansy", GOLD], ["pansy", WINE], ["hellebore", BLUSH]],
  [["pansy", WHITE], ["cyclamen", ROSE], ["pansy", PURPLE]],
];
export function flowerBed(at, bed, density = 13) {
  const { x, z, a, b, ribbon, mix } = bed,
    pos = [],
    nor = [],
    index = [];
  const rings = 5,
    sides = ribbon ? 60 : 34;
  const dome = (u, v) => groundHeight(u, v) + 0.02 + 0.16 * Math.min(1, Math.max(0, -bedAt(u, v)) / 0.8) ** 0.7;
  // The soil: domed, crumbly, its rim tucked under the turf.
  const outline = (q, k) => {
    const t = (q / sides) * 2 * PI;
    if (!ribbon) return [x + cos(t) * a * k, z + sin(t) * b * k];
    // Two long sides sampled evenly.
    const side = q < sides / 2 ? 1 : -1,
      f = (q % (sides / 2)) / (sides / 2 - 1);
    return [x + side * a * k, z + side * (1 - 2 * f) * b];
  };
  const { kit } = at(x, z);
  for (let j = 0; j <= rings; j++)
    for (let q = 0; q <= sides; q++) {
      const [u, v] = outline(q % sides, (j / rings) * 1.02);
      pos.push(u, dome(u, v), v);
      nor.push(0, 1, 0);
      if (j < rings && q < sides) {
        const o = j * (sides + 1) + q;
        index.push(o, o + sides + 1, o + 1, o + 1, o + sides + 1, o + sides + 2);
      }
    }
  const soil = shape(pos, nor, pos.filter((_, i) => i % 3 < 2), index);
  // Whichever way round it was drawn, the soil faces the sky.
  {
    const [i0, i1, i2] = index.slice(-3),
      P = (i) => new THREE.Vector3(...pos.slice(i * 3, i * 3 + 3));
    if (P(i1).sub(P(i0)).cross(P(i2).sub(P(i0))).y < 0) soil.setIndex([...index].reverse());
  }
  kit.add(soil, F.soil);
  const step = 1 / Math.sqrt(density),
    plants = MIXES[mix];
  for (let v = z - b; v < z + b; v += step)
    for (let u = x - a; u < x + a; u += step) {
      const px = u + (rnd() - 0.5) * step * 0.7,
        pz = v + (rnd() - 0.5) * step * 0.7,
        d = -bedAt(px, pz);
      if (d < 0.1) continue;
      const drift = lumps(px * 0.42 + mix * 7, 1, pz * 0.42) + 0.3 * lumps(px * 2, 4, pz * 2),
        rim = !ribbon && d < 0.5,
        [cell, colour] = plants[rim ? 0 : drift > 0.12 ? 1 : drift < -0.3 ? 2 : 0],
        y = dome(px, pz),
        { leaves } = at(px, pz),
        turn = rnd() * 6.28,
        size = rnd.between(0.85, 1.2),
        shade = rnd.between(0.75, 1.1);
      for (let k = 0; k < 2; k++) {
        const t = turn + k * 1.6;
        leaves.card([px, y - 0.02, pz], unit([cos(t) * 0.35, 1, sin(t) * 0.35]), unit([sin(t) * 0.5, 0.9, -cos(t) * 0.5]), 0.34 * size, 0.19 * size, "rosette", [0.8 * shade, 0.95 * shade, 0.7 * shade], 0.01);
      }
      const tone = [0, 1, 2].map((q) => Math.min(1.1, colour[q] * rnd.between(0.85, 1.15)));
      if (cell === "cabbage") {
        const s = 0.31 * size;
        leaves.card([px + cos(turn) * s * 0.5, y + 0.07, pz + sin(turn) * s * 0.5], unit([-cos(turn), 0.08, -sin(turn)]), [0, 1, 0], s, s, cell, tone, 0.004, 0.12);
        continue;
      }
      for (let k = 0; k < 3; k++) {
        const t = turn + k * 2.1,
          s = (cell === "pansy" ? 0.16 : 0.18) * size,
          n = unit([cos(t) * 0.75, 0.75, sin(t) * 0.75]);
        leaves.card([px + cos(t) * 0.05, y + 0.06, pz + sin(t) * 0.05], unit([-n[0] * 0.4, 1, -n[2] * 0.4]), n, s, s, cell, tone, 0.025);
      }
    }
}
export function tufts(at, x, z, cell, count, spread, size, tone = 1) {
  for (let i = 0; i < count; i++) {
    const a = rnd() * 6.28,
      r = spread * Math.sqrt(rnd()),
      px = x + cos(a) * r,
      pz = z + sin(a) * r,
      y = groundHeight(px, pz) - 0.03,
      { leaves } = at(px, pz),
      s = size * rnd.between(0.7, 1.25);
    for (let k = 0; k < 4; k++) {
      const t = a + k * 1.57 + rnd() * 0.5,
        n = unit([cos(t), 0.9, sin(t)]);
      leaves.card([px, y, pz], unit([cos(t) * (cell === "reed" ? 0.22 : 0.75), 1, sin(t) * (cell === "reed" ? 0.22 : 0.75)]), n, s * (cell === "reed" ? 0.6 : 0.85), s, cell, [tone, tone, tone * 0.9], 0.12 * s, cell === "fern" ? 0.25 : 0.1);
    }
  }
}

// ---- Trees ------------------------------------------------------------------------------
// Surface roots: thick by the trunk, snaking out and sinking into the ground.
export function roots(at, x, z, scale = 1) {
  const { kit } = at(x, z),
    n = 5 + Math.floor(rnd() * 3),
    start = rnd() * 6.28;
  for (let i = 0; i < n; i++) {
    let a = start + (i / n) * 6.28 + rnd() * 0.5,
      px = x + cos(a) * 0.14 * scale,
      pz = z + sin(a) * 0.14 * scale;
    const reach = rnd.between(0.9, 2) * scale,
      pts = [[px, groundHeight(px, pz) + 0.3 * scale, pz]];
    for (let k = 1; k <= 5; k++) {
      a += (rnd() - 0.5) * 0.7;
      px += (cos(a) * reach) / 5;
      pz += (sin(a) * reach) / 5;
      pts.push([px, groundHeight(px, pz) + [0, 0.09, 0.03, 0.01, -0.02, -0.12][k] * scale, pz]);
    }
    const r = rnd.between(0.08, 0.125) * scale;
    kit.add(pipe(pts, [r, r * 0.95, r * 0.72, r * 0.55, r * 0.4, r * 0.25], 6, 9), ROOT);
  }
}
const ROOT = finish("#b39d7c", 0.95, 0, "bark");
export function stump(at, x, z, r, h, obstacles) {
  const { kit } = at(x, z),
    y = groundHeight(x, z);
  const c = new Clay();
  c.limb([0, -0.1, 0], [0, h, 0], r * 1.02, r * 0.92, 0.1);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + rnd() * 0.4,
      l = r * rnd.between(1.7, 2.6);
    c.limb([cos(a) * r * 0.6, h * 0.35, sin(a) * r * 0.6], [cos(a) * l, -0.08, sin(a) * l], r * 0.36, r * 0.12, 0.14);
  }
  c.hollow((px, py) => h - py - 0.02 * sin(px * 9), 0.02);
  c.relief((px, py, pz) => 0.018 * lumps(Math.atan2(px, pz) * 7, py * 1.4, 3));
  kit.push(x, y, z, rnd() * 6);
  kit.add(
    c.skin([-r * 2.8, -0.1, -r * 2.8, r * 2.8, h + 0.05, r * 2.8], r * 0.15, (px, py, pz, nx, ny) => (ny > 0.7 && py > h - 0.06 ? [2.1, 1.75, 1.3] : [1, 1, 1])),
    ROOT
  );
  // Growth rings on the cut, and bracket fungus on the shaded side.
  for (let k = 1; k < 9; k++) kit.add(new THREE.TorusGeometry(r * 0.1 * k, 0.004, 3, 22), finish("#6b4f33", 0.9), 0.01, h - 0.012, 0, PI / 2);
  for (let k = 0; k < 4; k++) kit.add(turned([[0, -0.03], [0.09, -0.01], [0.1, 0.005], [0.06, 0.02], [0, 0.025]], 10), finish("#b98c58", 0.8), cos(k * 0.3) * r * 0.98, h * (0.3 + 0.13 * k), sin(k * 0.3) * r * 0.98, 0, 0, 0, 1 - k * 0.15);
  kit.pop();
  obstacles.push({ x, z, radius: r, w: r * 2, d: r * 2, h: y + h, label: "Souche" });
}
// Weeping willow: a leaning trunk, arching limbs and curtains of thin branches.
export function willow(at, x, z, height, lean, obstacles) {
  const { kit, leaves } = at(x, z),
    y = groundHeight(x, z),
    [lx, lz] = lean;
  const fork = [x + lx * 0.5, y + height * 0.36, z + lz * 0.5];
  kit.add(pipe([[x, y - 0.2, z], [x + lx * 0.1, y + height * 0.12, z + lz * 0.1], [x + lx * 0.3, y + height * 0.25, z + lz * 0.3], fork], [0.52, 0.36, 0.32, 0.3], 10, 12), ROOT);
  const limbs = 9;
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * 6.28 + rnd() * 0.4,
      reach = rnd.between(2.6, 4.6),
      top = y + height * rnd.between(0.74, 1);
    const tip = [fork[0] + cos(a) * reach, top - height * 0.12, fork[2] + sin(a) * reach];
    const limb = new THREE.CatmullRomCurve3(
      [fork, [fork[0] + cos(a) * reach * 0.3, (fork[1] + top) / 2 + 0.4, fork[2] + sin(a) * reach * 0.3], [fork[0] + cos(a) * reach * 0.66, top, fork[2] + sin(a) * reach * 0.66], tip].map((p) => new THREE.Vector3(...p))
    );
    kit.add(pipe(limb.getPoints(8), [0.19, 0.13, 0.08, 0.035], 7, 10), ROOT);
    for (let k = 0; k < 34; k++) {
      const p = limb.getPointAt(0.3 + 0.7 * Math.sqrt(rnd())),
        b = a + (rnd() - 0.5) * 2.4,
        out = rnd() * 1.7;
      let px = p.x + cos(b) * out,
        pz = p.z + sin(b) * out,
        py = p.y + 0.25 - out * 0.25;
      const n = unit([cos(b), 0.35, sin(b)]),
        floor = Math.max(0.35, (py - groundHeight(px, pz)) * rnd.between(0.35, 0.93)),
        parts = Math.max(2, Math.round(floor / 1.25)),
        tone = rnd.between(0.55, 1.2) * (0.75 + out * 0.2);
      for (let q = 0; q < parts; q++) {
        const l = floor / parts,
          open = 0.24 * (1 - q / parts),
          down = unit([cos(b) * open, -1, sin(b) * open]);
        leaves.card([px, py, pz], down, n, 0.62, l * 1.06, q === parts - 1 ? "willowLow" : "willow", [tone * 0.86, tone * 0.92, tone * 0.72], 0.1 + 0.16 * q, -0.0001);
        px += down[0] * l;
        py += down[1] * l;
        pz += down[2] * l;
      }
    }
  }
  roots(at, x, z, 1.4);
  obstacles.push({ x, z, radius: 0.42, w: 0.84, d: 0.84, h: y + height * 0.4, label: "Saule" });
}

// ---- Stones --------------------------------------------------------------------------------
const stones = new Map();
function boulder(k, fine = false) {
  const key = k + (fine ? "f" : "");
  if (!stones.has(key)) {
    const c = new Clay(),
      r = dice(91 + k * 37);
    c.ball(0, 0, 0, 0.8 + r() * 0.2, 0.62 + r() * 0.16, 0.7 + r() * 0.25, 0.1);
    // Split faces, then weathering.
    for (let i = 0; i < 11; i++) {
      const n = unit([r() - 0.5, r() - 0.35, r() - 0.5]),
        d = 0.42 + r() * 0.24;
      c.hollow((x, y, z) => d - (x * n[0] + y * n[1] + z * n[2]), 0.05);
    }
    c.relief((x, y, z) => 0.05 * lumps(x * 2.4 + k, y * 3.2, z * 2.4) + 0.028 * lumps(x * 6, y * 15, z * 6));
    stones.set(
      key,
      c.skin([-1.15, -0.95, -1.15, 1.15, 0.95, 1.15], fine ? 0.2 : 0.34, (x, y, z, nx, ny) => {
        const moss = Math.max(0, ny - 0.35 + 0.5 * lumps(x * 3, y * 3, z * 3)) * 0.8,
          v = 0.72 + 0.3 * lumps(x * 1.5, y * 6, z * 1.5) * 0.5 + 0.2 * ny;
        return [v * (1 - 0.45 * moss), v * (1 - 0.16 * moss), v * (1 - 0.62 * moss)];
      })
    );
  }
  return stones.get(key);
}
export function rock(at, x, z, s, obstacles, { sink = 0.3, flat = 0.8, look = F.rock } = {}) {
  const { kit } = at(x, z),
    y = groundHeight(x, z);
  kit.push(x, y, z, 0);
  kit.add(boulder(Math.floor(rnd() * 5), s > 0.6), look, 0, s * (0.62 * flat - sink), 0, (rnd() - 0.5) * 0.3, rnd() * 6.28, (rnd() - 0.5) * 0.3, s, s * flat, s * rnd.between(0.8, 1.05));
  kit.pop();
  if (s > 0.4) obstacles?.push({ x, z, radius: s * 0.74, w: s * 1.5, d: s * 1.5, h: y + s * (1.2 * flat - sink), label: "Rocher" });
}
