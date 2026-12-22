import * as THREE from "./vendor/three.module.js";
import { sheet, rand } from "./sheets.js";
// The layers of the street kit. Each is painted once: a surface that repeats
// every `tile` metres, or a sheet of cut-outs and panels addressed by cell.
const SIZE = 512,
  RELIEF = 256;
const between = (a, b) => a + (b - a) * rand();
const pick = (a) => a[Math.floor(rand() * a.length)];
const mono = (v, warm = 0) => `rgb(${Math.round(v + warm)},${Math.round(v)},${Math.round(v - warm)})`;
const SANS = "'Avenir Next Condensed','Arial Narrow',Arial,sans-serif",
  SERIF = "'Didot','Bodoni 72',Georgia,serif",
  HAND = "'Bradley Hand','Segoe Print','Comic Sans MS',cursive";
const clear = (P) => P.colour.clearRect(0, 0, P.w, P.h);

function paint(P) {
  P.fill(0, 0, 512, 512, "#f4f4f4", 0.5, 0.42);
  P.speckle(0, 0, 512, 512, 7000, ["#fff", "#c9c9c9", "#a8a8a8"], 0.22, 2);
  for (let i = 0; i < 46; i++) {
    const x = rand() * 512,
      y = rand() * 512;
    P.line([[x, y], [x + between(-34, 34), y + between(-14, 14)]], between(0.6, 1.6), "rgba(90,86,80,.34)", 0.46, 0.7);
  }
  for (let i = 0; i < 16; i++) P.smear(rand() * 512, rand() * 512, between(20, 90), between(20, 120), "#8d8a84", 0.16);
}
function metal(P) {
  P.fill(0, 0, 512, 512, "#dcdcdc", 0.5, 0.4);
  for (let i = 0; i < 900; i++) {
    const v = between(150, 250);
    P.colour.globalAlpha = 0.13;
    P.fill(rand() * 512 - 60, rand() * 512, between(30, 190), 1, mono(v), undefined, undefined);
  }
  P.colour.globalAlpha = 1;
  // Zinc spangle and a few spots of rust.
  for (let i = 0; i < 260; i++) P.disc(rand() * 512, rand() * 512, between(3, 11), `rgba(255,255,255,${between(0.02, 0.1)})`, undefined, between(0.32, 0.52));
  for (let i = 0; i < 9; i++) P.smear(rand() * 512, rand() * 512, between(5, 18), between(8, 40), "#7a4a2a", 0.4);
}
function wood(P) {
  // Four boards, each with its own tone, grain and nail heads.
  for (let b = 0; b < 4; b++) {
    const y = b * 128,
      tone = between(196, 238);
    P.fill(0, y, 512, 128, `rgb(${tone},${tone * 0.955},${tone * 0.9})`, 0.52, 0.72);
    for (let i = 0; i < 70; i++) {
      const v = y + rand() * 128,
        w = between(0.6, 2.4),
        amp = between(1, 5),
        ph = rand() * 7;
      const run = [];
      for (let x = 0; x <= 512; x += 32) run.push([x, Math.max(y, Math.min(y + 126, v + amp * Math.sin((x / 512) * 2 * Math.PI + ph)))]);
      P.line(run, w, `rgba(80,58,38,${between(0.06, 0.24)})`, between(0.42, 0.5), 0.8);
    }
    if (rand() < 0.7) {
      const x = between(60, 450),
        v = y + between(34, 94);
      for (let r = 13; r > 1; r -= 3) P.draw((g) => (g.beginPath(), g.ellipse(x, v, r * 1.6, r, 0, 0, 7), g.fill()), `rgba(76,50,30,${0.12 + 0.02 * (13 - r)})`);
    }
    P.fill(0, y, 512, 4, "#2a2019", 0.2, 0.95);
    for (const x of [24, 488]) P.disc(x, y + 64, 4, "#3c3833", 0.42, 0.5);
  }
}
function rattan(P) {
  P.fill(0, 0, 512, 512, "#3a3029", 0.25, 0.6);
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 16; i++) {
      const x = i * 32,
        y = j * 32,
        over = (i + j) % 2,
        c = (i + (j % 4 < 2 ? 0 : 2)) % 4 < 2 ? "#f1ede2" : "#9a9890";
      if (over) P.fill(x - 2, y + 5, 36, 22, c, 0.75, 0.42);
      else P.fill(x + 5, y - 2, 22, 36, c, 0.62, 0.42);
      P.line(over ? [[x, y + 7], [x + 32, y + 7]] : [[x + 7, y], [x + 7, y + 32]], 2, "rgba(255,255,255,.35)");
    }
}
function canvasCloth(P) {
  P.fill(0, 0, 512, 512, "#f2f0ec", 0.5, 0.86);
  for (let i = 0; i < 512; i += 4) {
    P.fill(i, 0, 2, 512, "rgba(120,116,108,.10)", 0.46);
    P.fill(0, i, 512, 1, "rgba(120,116,108,.12)", 0.55);
  }
  for (let i = 0; i < 14; i++) P.smear(rand() * 512, rand() * 512, between(10, 40), between(60, 260), "#6f695f", 0.12);
}
function ashlar(P) {
  // Dressed limestone: courses of 34 cm, no two blocks quite the same.
  for (let j = 0; j < 8; j++)
    for (let i = -1; i < 4; i++) {
      const x = i * 128 + (j % 2) * 64,
        t = between(227, 245);
      P.fill(x, j * 64, 128, 64, `rgb(${t},${t * 0.955},${t * between(0.86, 0.9)})`, between(0.52, 0.58), 0.84);
      P.fill(x, j * 64, 128, 3, "rgba(108,94,76,.42)", 0.3, 0.95);
      P.fill(x, j * 64, 2, 64, "rgba(108,94,76,.34)", 0.34, 0.95);
    }
  P.speckle(0, 0, 512, 512, 6000, ["#fffaf0", "#b3a289", "#8f826e"], 0.32, 1.8);
  for (let i = 0; i < 12; i++) P.smear(rand() * 512, rand() * 512, between(6, 26), between(60, 200), "#7c705e", 0.13);
}
function render(P) {
  P.fill(0, 0, 512, 512, "#e9e4da", 0.5, 0.9);
  P.speckle(0, 0, 512, 512, 12000, ["#fff", "#b9b1a3", "#90887b"], 0.36, 2.4);
  for (let i = 0; i < 22; i++) P.smear(rand() * 512, rand() * 512, between(30, 110), between(30, 120), pick(["#a59b8a", "#fffdf6"]), 0.2);
}
function zinc(P) {
  P.fill(0, 0, 512, 512, "#e2e6e9", 0.5, 0.52);
  for (let x = 0; x < 512; x += 128) {
    P.fill(x, 0, 10, 512, "#f4f6f7", 0.85, 0.45);
    P.fill(x + 10, 0, 5, 512, "#8b9196", 0.4, 0.7);
    for (let i = 0; i < 5; i++) P.smear(x + rand() * 128, rand() * 512, between(6, 22), between(90, 260), pick(["#7b8288", "#ffffff", "#a59c8e"]), 0.22);
  }
  P.fill(0, 508, 512, 4, "#868c90", 0.32, 0.7);
}
function slate(P) {
  for (let j = 0; j < 12; j++)
    for (let i = -1; i < 8; i++) {
      const t = between(165, 238);
      P.fill(i * 64 + (j % 2) * 32, (j * 512) / 12, 64, 43, `rgb(${t * 0.95},${t * 0.98},${t})`, between(0.5, 0.62), between(0.5, 0.75));
      P.fill(i * 64 + (j % 2) * 32, (j * 512) / 12, 2, 43, "#4a4d52", 0.3, 0.9);
    }
  for (let j = 0; j < 12; j++) P.fill(0, (j * 512) / 12, 512, 4, "#54575c", 0.26, 0.9);
}
function brick(P) {
  P.fill(0, 0, 512, 512, "#cbbfa9", 0.36, 0.95);
  for (let j = 0; j < 16; j++)
    for (let i = -1; i < 5; i++) {
      const t = between(0.8, 1.12);
      P.fill(i * 110 + (j % 2) * 55 - 20, j * 32 + 3, 104, 26, `rgb(${222 * t},${176 * t},${142 * t})`, between(0.55, 0.64), 0.85);
    }
}
function railing(P) {
  clear(P);
  const iron = "#d8d8d8",
    bar = (a, w) => P.line(a, w, iron, 0.7, 0.5);
  bar([[0, 12], [512, 12]], 22);
  bar([[0, 66], [512, 66]], 10);
  bar([[0, 440], [512, 440]], 10);
  bar([[0, 494], [512, 494]], 18);
  for (let x = 32; x < 512; x += 64) bar([[x, 66], [x, 494]], 9);
  for (let x = 64; x < 512; x += 128) {
    P.draw((g) => ((g.lineWidth = 9), g.beginPath(), g.ellipse(x, 252, 50, 78, 0, 0, 7), g.stroke()), iron, 0.72, 0.5);
    P.draw((g) => ((g.lineWidth = 8), g.beginPath(), g.arc(x, 252, 17, 0, 7), g.stroke()), iron, 0.72, 0.5);
    for (const s of [-1, 1]) {
      P.draw((g) => ((g.lineWidth = 8), g.beginPath(), g.arc(x + s * 24, 128, 22, s > 0 ? 1.7 : -1.4, s > 0 ? 6.2 : 1.4 + 1.8), g.stroke()), iron, 0.7, 0.5);
      P.draw((g) => ((g.lineWidth = 8), g.beginPath(), g.arc(x + s * 24, 380, 22, 0, 4.9), g.stroke()), iron, 0.7, 0.5);
    }
  }
  bar([[0, 466], [512, 466]], 5);
}
// Four casements behind their panes: drawn curtains, sheers, a blind, a dark room.
function windows(P) {
  for (let k = 0; k < 4; k++) {
    const x = (k % 2) * 256,
      y = Math.floor(k / 2) * 256;
    P.fill(x, y, 256, 256, "#1b2024", 0.4, 0.13);
    const g = P.colour.createLinearGradient(0, y, 0, y + 256);
    g.addColorStop(0, "rgba(120,138,152,.55)");
    g.addColorStop(0.55, "rgba(46,52,58,.2)");
    g.addColorStop(1, "rgba(18,18,20,.5)");
    P.fill(x, y, 256, 256, g);
    if (k === 0)
      for (const s of [0, 1])
        for (let i = 0; i < 9; i++) P.fill(x + (s ? 180 : 14) + i * 7, y, 6, 256, `rgba(${168 + (i % 2) * 34},${158 + (i % 2) * 34},${140 + (i % 2) * 30},.86)`);
    if (k === 1) for (let i = 0; i < 38; i++) P.fill(x + i * 7, y + 26, 6, 230, `rgba(226,222,212,${0.36 + 0.24 * Math.abs(Math.sin(i * 1.1))})`);
    if (k === 2) {
      P.fill(x, y, 256, 128, "rgba(216,206,184,.92)");
      P.fill(x, y + 126, 256, 5, "#8b8371");
    }
    if (k === 3) {
      P.fill(x + 150, y + 150, 76, 106, "rgba(58,44,32,.8)");
      for (let i = 0; i < 26; i++) P.disc(x + between(16, 96), y + between(150, 236), between(4, 12), `rgba(58,84,44,${between(0.4, 0.9)})`);
    }
    const f = (a, b, w, h) => P.fill(x + a, y + b, w, h, "#efebe1", 0.72, 0.5);
    f(0, 0, 13, 256);
    f(243, 0, 13, 256);
    f(0, 0, 256, 11);
    f(0, 241, 256, 15);
    f(116, 0, 24, 256);
    f(0, 58, 256, 9);
    f(0, 150, 256, 6);
    P.fill(x + 126, y, 3, 256, "#8f897b", 0.45, 0.7);
  }
}
// Window displays seen from across the street.
function shops(P) {
  for (let k = 0; k < 4; k++) {
    const x = (k % 2) * 256,
      y = Math.floor(k / 2) * 256;
    P.fill(x, y, 256, 256, ["#5a4630", "#4b4c4a", "#5e5038", "#54403a"][k], 0.4, 0.14);
    const g = P.colour.createLinearGradient(0, y, 0, y + 256);
    g.addColorStop(0, "rgba(255,214,150,.55)");
    g.addColorStop(0.5, "rgba(120,86,54,.12)");
    g.addColorStop(1, "rgba(10,8,6,.55)");
    P.fill(x, y, 256, 256, g);
    for (let s = 0; s < 4; s++) {
      const base = y + 86 + s * 44;
      P.fill(x + 12, base, 232, 5, "#d2b88c");
      for (let i = 0; i < 15; i++) {
        const w = between(7, 15),
          h = between(10, 32),
          hue = pick([28, 36, 44, 18, 205, 95, 350]) + between(-14, 14) + k * 6;
        P.fill(x + 16 + i * 15, base - h, w, h, `hsl(${hue},${between(8, 40)}%,${between(26, 72)}%)`);
      }
    }
    for (const u of [0.25, 0.5, 0.75]) P.smear(x + 256 * u, y + 22, 26, 26, "#fff3d2", 0.95);
    P.fill(x, y, 256, 8, "#24201c", 0.7, 0.4);
    P.fill(x, y, 7, 256, "#24201c", 0.7, 0.4);
    P.fill(x + 249, y, 7, 256, "#24201c", 0.7, 0.4);
    P.fill(x, y + 238, 256, 18, "#24201c", 0.7, 0.4);
    P.fill(x + (k % 2 ? 84 : 162), y, 6, 256, "#24201c", 0.7, 0.4);
  }
}
function doors(P) {
  // Left: a carriage door. Right: a glazed shop door.
  P.fill(0, 0, 256, 512, "#f0f0f0", 0.5, 0.36);
  for (const s of [0, 128]) {
    P.fill(s + 3, 0, 4, 512, "#9a9a9a", 0.3, 0.6);
    for (const [y, h] of [[20, 180], [222, 74], [318, 168]]) {
      P.fill(s + 18, y, 94, h, "#8c8c8c", 0.34, 0.5);
      P.fill(s + 24, y + 6, 82, h - 12, "#e2e2e2", 0.62, 0.36);
      P.fill(s + 34, y + 16, 62, h - 32, "#cfcfcf", 0.7, 0.36);
    }
  }
  P.fill(125, 0, 6, 512, "#4c4c4c", 0.2, 0.7);
  P.disc(146, 286, 8, "#d9b566", 0.85, 0.25);
  P.disc(110, 286, 8, "#d9b566", 0.85, 0.25);
  P.fill(0, 486, 256, 26, "#b7a06a", 0.6, 0.36);
  P.fill(256, 0, 256, 512, "#ececec", 0.6, 0.36);
  P.fill(292, 34, 184, 330, "#201d1a", 0.36, 0.12);
  P.smear(384, 120, 110, 160, "#ffcf8e", 0.6);
  P.fill(292, 392, 184, 92, "#cfcfcf", 0.5, 0.36);
  P.line([[300, 210], [300, 300]], 9, "#d9b566", 0.9, 0.25);
}
function foliage(P, leaf, twig, n) {
  clear(P);
  for (let i = 0; i < 16; i++)
    P.line([[256, 300], [256 + between(-120, 120), 256 + between(-150, 150)], [256 + between(-230, 230), 256 + between(-230, 230)]], between(2, 5), twig, 0.4, 0.9);
  for (let i = 0; i < n; i++) {
    const a = rand() * 7,
      d = 232 * Math.sqrt(rand());
    leaf(256 + d * Math.cos(a), 256 + d * Math.sin(a), rand() * 7, i / n);
  }
}
const blade = (P, x, y, a, l, w, c, up = 0.6) =>
  P.draw(
    (g) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.beginPath();
      g.moveTo(0, -l);
      g.quadraticCurveTo(w, 0, 0, l);
      g.quadraticCurveTo(-w, 0, 0, -l);
      g.fill();
      g.restore();
    },
    c,
    up,
    0.55
  );
const leaves = (P) =>
  foliage(
    P,
    (x, y, a, t) => {
      const l = 24 + 44 * t * between(0.6, 1.2);
      blade(P, x, y, a, between(11, 19), between(9, 15), `hsl(${between(82, 112)},${between(24, 42)}%,${l}%)`, 0.3 + 0.5 * t);
      blade(P, x, y, a, 11, 1.6, `hsla(90,25%,${l + 16}%,.5)`);
    },
    "#4a3a29",
    820
  );
const flowers = (P) =>
  foliage(
    P,
    (x, y, a, t) => {
      if (t < 0.52) return blade(P, x, y, a, between(18, 32), between(8, 13), `hsl(${between(88, 120)},${between(26, 42)}%,${18 + 40 * t}%)`, 0.3 + 0.3 * t);
      // Heads stay near white: the vertex colour decides what bloom it is.
      const r = between(10, 19),
        petals = 5 + Math.floor(rand() * 4);
      for (let k = 0; k < petals; k++)
        blade(P, x + r * 0.6 * Math.cos(a + (k * 6.28) / petals), y + r * 0.6 * Math.sin(a + (k * 6.28) / petals), a + (k * 6.28) / petals + 1.57, r * 0.72, r * 0.8, mono(between(196, 252)), 0.8);
      P.disc(x, y, r * 0.24, "#d8a83c", 0.9);
    },
    "#4c6336",
    430
  );
function net(P) {
  clear(P);
  for (let i = 0; i < 512; i += 8) {
    P.fill(i, 0, 5, 512, "#f0f3f0", 0.6, 0.8);
    P.fill(0, i, 512, 5, "#e2e7e2", 0.55, 0.8);
  }
  for (let i = 0; i < 512; i += 128) {
    P.fill(0, i, 512, 7, "#c9d1ca", 0.7, 0.8);
    for (let x = 32; x < 512; x += 64) P.disc(x, i + 3, 5, "#6c706c", 0.8, 0.4);
  }
}
function sheeting(P) {
  // Corrugated panels of a building-site fence.
  P.fill(0, 0, 512, 512, "#eeeeee", 0.5, 0.5);
  for (let x = 0; x < 512; x += 32)
    for (let k = 0; k < 32; k++) P.fill(x + k, 0, 1, 512, `rgba(70,70,70,${0.13 - 0.13 * Math.cos((k / 32) * 6.28)})`, 0.5 + 0.34 * Math.cos((k / 32) * 6.28));
  for (let i = 0; i < 20; i++) P.smear(rand() * 512, rand() * 512, between(8, 50), between(40, 180), pick(["#6f6a61", "#ffffff"]), 0.18);
  for (let i = 0; i < 6; i++) P.smear(rand() * 512, 500, 40, 22, "#6b4a30", 0.3);
}
export const SHOP_NAMES = ["PAINS & BRIOCHES", "PRIMEURS", "CORDONNERIE", "CAFÉ-COMPTOIR", "MERCERIE", "ÉPICERIE FINE", "RELIURE & PAPIERS", "FLEURS"];
function signs(P, first) {
  const looks = [
    ["#23382f", "#ecd9a4"], ["#e6dcc6", "#3a4a34"], ["#5a1f1c", "#f0dfb8"], ["#1d2a3d", "#e6d6ac"],
    ["#eee9dd", "#5b2a3b"], ["#33261d", "#e3c98f"], ["#27413f", "#efe7d2"], ["#efeadf", "#24507a"],
  ];
  for (let k = 0; k < 4; k++) {
    const [bg, fg] = looks[first + k],
      y = k * 128;
    P.fill(0, y, 512, 128, bg, 0.5, 0.36);
    P.draw((g) => ((g.lineWidth = 3), g.strokeRect(10, y + 12, 492, 104)), fg, 0.58, 0.3);
    P.text(SHOP_NAMES[first + k], 256, y + 68, 52, fg, { font: SERIF, width: 460, up: 0.75, matt: 0.3 });
  }
}
// Enamel street names, then notices: two columns of four.
export const PLATES = { kleber: 0, poincare: 1, eylau: 2, mandel: 3, wilson: 4, doumer: 5, franklin: 6, longchamp: 7 };
function plates(P) {
  const names = [
    ["AVENUE", "KLÉBER"], ["AVENUE RAYMOND", "POINCARÉ"], ["AVENUE", "D'EYLAU"], ["AVENUE", "GEORGES MANDEL"],
    ["AVENUE DU", "PRÉSIDENT WILSON"], ["AVENUE", "PAUL DOUMER"], ["RUE", "BENJAMIN FRANKLIN"], ["RUE DE", "LONGCHAMP"],
  ];
  names.forEach(([a, b], k) => {
    const x = (k % 2) * 256,
      y = Math.floor(k / 2) * 128;
    P.fill(x, y, 256, 128, "#23563f", 0.5, 0.2);
    P.fill(x + 8, y + 8, 240, 112, "#1d3f7c", 0.56, 0.16);
    P.draw((g) => ((g.lineWidth = 2), g.strokeRect(x + 13, y + 13, 230, 102)), "#f2f0e8", 0.6);
    P.text("16e Arrt", x + 128, y + 30, 17, "#f2f0e8", { font: SANS });
    P.text(a, x + 128, y + 56, 24, "#f2f0e8", { font: SANS });
    P.text(b, x + 128, y + 90, 32, "#f2f0e8", { font: SANS, weight: 700, width: 214 });
  });
}
// Road signs, four by four, 128 pixels each.
export const ROAD_SIGNS = { noEntry: 0, oneWay: 1, works: 2, roadClosed: 3, noParking: 4, cycle: 5, busLane: 6, crossing: 7, detour: 8, thirty: 9, giveWay: 10, bus: 11, chevron: 12, stripes: 13, giveBack: 14, permit: 15 };
function roadSigns(P) {
  clear(P);
  const at = (k) => [(k % 4) * 128, Math.floor(k / 4) * 128];
  const round = (k, ring, face) => {
    const [x, y] = at(k);
    P.disc(x + 64, y + 64, 62, "#f1efe9", 0.6, 0.3);
    P.disc(x + 64, y + 64, 60, ring, 0.6, 0.28);
    P.disc(x + 64, y + 64, 46, face, 0.6, 0.28);
    return [x, y];
  };
  const triangle = (k, face) => {
    const [x, y] = at(k),
      tri = (r) => (g) => {
        g.beginPath();
        for (const a of [-1.571, 0.524, 2.618]) g.lineTo(x + 64 + r * Math.cos(a), y + 74 + r * Math.sin(a));
        g.closePath();
        g.fill();
      };
    P.draw(tri(70), "#c3272b", 0.6, 0.3).draw(tri(48), face, 0.6, 0.3);
    return [x, y];
  };
  const panel = (k, c) => {
    const [x, y] = at(k);
    P.fill(x + 3, y + 3, 122, 122, "#f1efe9", 0.6, 0.3).fill(x + 7, y + 7, 114, 114, c, 0.6, 0.28);
    return [x, y];
  };
  let [x, y] = round(0, "#c1272d", "#c1272d");
  P.fill(x + 20, y + 53, 88, 22, "#f1efe9");
  [x, y] = panel(1, "#1c4fa0");
  P.fill(x + 54, y + 48, 20, 60, "#f1efe9").draw((g) => (g.beginPath(), g.moveTo(x + 64, y + 14), g.lineTo(x + 98, y + 56), g.lineTo(x + 30, y + 56), g.fill()), "#f1efe9");
  [x, y] = triangle(2, "#f0b323");
  P.disc(x + 58, y + 46, 7, "#161616").line([[x + 56, y + 56], [x + 62, y + 74], [x + 52, y + 94]], 8, "#161616").line([[x + 62, y + 74], [x + 74, y + 94]], 7, "#161616").line([[x + 58, y + 62], [x + 84, y + 78]], 5, "#161616");
  P.draw((g) => (g.beginPath(), g.moveTo(x + 76, y + 96), g.lineTo(x + 88, y + 76), g.lineTo(x + 104, y + 96), g.fill()), "#161616");
  round(3, "#c1272d", "#f1efe9");
  [x, y] = round(4, "#c1272d", "#1c4fa0");
  P.line([[x + 32, y + 32], [x + 96, y + 96]], 13, "#c1272d");
  [x, y] = round(5, "#1c4fa0", "#1c4fa0");
  for (const u of [40, 88]) P.draw((g) => ((g.lineWidth = 6), g.beginPath(), g.arc(x + u, y + 76, 17, 0, 7), g.stroke()), "#f1efe9");
  P.line([[x + 40, y + 76], [x + 54, y + 50], [x + 78, y + 50], [x + 62, y + 76], [x + 40, y + 76]], 6, "#f1efe9").line([[x + 88, y + 76], [x + 76, y + 40]], 6, "#f1efe9");
  [x, y] = panel(6, "#1c4fa0");
  P.text("BUS", x + 64, y + 66, 46, "#f1efe9", { font: SANS, weight: 800 });
  [x, y] = panel(7, "#1c4fa0");
  P.draw((g) => (g.beginPath(), g.moveTo(x + 64, y + 16), g.lineTo(x + 112, y + 104), g.lineTo(x + 16, y + 104), g.fill()), "#f1efe9");
  P.disc(x + 66, y + 48, 7, "#161616").line([[x + 65, y + 56], [x + 63, y + 76], [x + 52, y + 98]], 7, "#161616").line([[x + 63, y + 76], [x + 78, y + 96]], 7, "#161616");
  [x, y] = at(8);
  P.fill(x + 1, y + 30, 126, 68, "#161616", 0.6, 0.3).fill(x + 5, y + 34, 118, 60, "#f0b323", 0.6, 0.3).text("Déviation", x + 58, y + 65, 25, "#161616", { font: SANS, weight: 700 });
  P.draw((g) => (g.beginPath(), g.moveTo(x + 120, y + 64), g.lineTo(x + 104, y + 50), g.lineTo(x + 104, y + 78), g.fill()), "#161616");
  [x, y] = round(9, "#c1272d", "#f1efe9");
  P.text("30", x + 64, y + 67, 56, "#161616", { font: SANS, weight: 800 });
  triangle(10, "#f1efe9");
  [x, y] = at(11);
  P.disc(x + 64, y + 64, 60, "#f1efe9", 0.6, 0.3).disc(x + 64, y + 64, 54, "#1e7f74", 0.6, 0.3).text("BUS", x + 64, y + 67, 42, "#f1efe9", { font: SANS, weight: 800 });
  const slant = (k, a, b) => {
    const [u, v] = at(k);
    P.fill(u, v, 128, 128, b, 0.55, 0.34);
    P.colour.save();
    P.colour.beginPath();
    P.colour.rect(u, v, 128, 128);
    P.colour.clip();
    for (let i = -1; i < 4; i++) {
      P.colour.fillStyle = a;
      P.colour.beginPath();
      for (const [p, q] of [[i * 64, 128], [i * 64 + 32, 128], [i * 64 + 96, 0], [i * 64 + 64, 0]]) P.colour.lineTo(u + p, v + q);
      P.colour.fill();
    }
    P.colour.restore();
  };
  slant(12, "#c1272d", "#f1efe9");
  slant(13, "#c1272d", "#f1efe9");
  [x, y] = at(14);
  P.fill(x + 1, y + 34, 126, 60, "#f0b323", 0.6, 0.3).text("RUE BARRÉE", x + 64, y + 65, 25, "#161616", { font: SANS, weight: 800, width: 116 });
  [x, y] = at(15);
  P.fill(x + 16, y, 96, 128, "#f6f4ec", 0.55, 0.7).fill(x + 24, y + 9, 80, 12, "#24507a");
  for (let i = 0; i < 12; i++) P.fill(x + 24, y + 32 + i * 7, between(40, 80), 2.4, "#6a6a6a");
}
// Stand-in posters until the advertising module supplies its own: plain
// colour studies, no brand and no message.
function posters(P) {
  const looks = [["#20506b", "#e9b65a", "#f3ead6"], ["#c5533c", "#f2d7a0", "#3b2530"], ["#2f5d46", "#e8e2cc", "#d98a3d"], ["#ded4bf", "#28395a", "#b8443a"]];
  looks.forEach(([bg, a, b], k) => {
    const x = (k % 2) * 256,
      y = Math.floor(k / 2) * 256;
    P.fill(x, y, 256, 256, bg, 0.5, 0.3);
    P.colour.save();
    P.colour.beginPath();
    P.colour.rect(x, y, 256, 256);
    P.colour.clip();
    P.disc(x + 150, y + 104, 66, a);
    for (let i = 0; i < 5; i++) P.draw((g) => (g.beginPath(), g.ellipse(x + 40 + i * 48, y + 250 - i * 9, 74, 60 + i * 8, 0.3, 0, 7), g.fill()), i % 2 ? b : a);
    P.smear(x + 60, y + 60, 130, 130, "#ffffff", 0.18);
    P.colour.restore();
  });
}
function boards(P) {
  // Chalked menus: a slate on the pavement, a framed card by the door.
  const dishes = ["Soupe à l'oignon", "Œuf mayonnaise", "Poireaux vinaigrette", "Bavette, frites", "Sole meunière", "Blanquette", "Tarte fine", "Île flottante", "Café crème"];
  for (let k = 0; k < 4; k++) {
    const x = (k % 2) * 256,
      y = Math.floor(k / 2) * 256,
      slateBoard = k !== 1;
    P.fill(x, y, 256, 256, slateBoard ? "#25282a" : "#f3eddc", 0.5, slateBoard ? 0.9 : 0.5);
    if (slateBoard) for (let i = 0; i < 8; i++) P.smear(x + between(40, 216), y + between(30, 226), 70, 26, "#c9ccc8", 0.09);
    const ink = slateBoard ? "#eeeae0" : "#33291f";
    P.text(["Menu du jour", "La Carte", "Marché", "Formule midi"][k], x + 128, y + 34, 34, slateBoard ? "#f2cf7c" : "#7c2a22", { font: HAND, width: 220 });
    P.line([[x + 58, y + 58], [x + 198, y + 56]], 2, ink);
    for (let i = 0; i < 6; i++) P.text(dishes[(i + k * 3) % 9], x + 128, y + 84 + i * 28, 23, ink, { font: slateBoard ? HAND : SERIF, weight: 500, width: 216 });
  }
}
function card(P) {
  // Removal boxes, and slatted crates beside them.
  P.fill(0, 0, 256, 512, "#c39a68", 0.5, 0.86);
  for (let i = 0; i < 256; i += 5) P.fill(i, 0, 2, 512, "rgba(120,84,48,.13)", 0.46);
  P.speckle(0, 0, 256, 512, 1600, ["#e0bd8c", "#8c6538"], 0.3, 2);
  P.fill(0, 226, 256, 46, "rgba(222,200,160,.8)", 0.56, 0.34);
  P.line([[0, 249], [256, 249]], 2, "#6f5030", 0.3);
  P.text("FRAGILE", 128, 130, 40, "rgba(150,42,30,.8)", { font: SANS, weight: 800 });
  P.text("cuisine", 130, 360, 40, "rgba(28,28,32,.75)", { font: HAND });
  for (let j = 0; j < 4; j++) {
    const t = between(190, 226);
    P.fill(256, j * 128, 256, 100, `rgb(${t},${t * 0.86},${t * 0.64})`, 0.62, 0.86);
    P.fill(256, j * 128 + 100, 256, 28, "#2f2419", 0.15, 0.95);
    for (let i = 0; i < 24; i++) P.line([[256, j * 128 + rand() * 100], [512, j * 128 + rand() * 100]], 1, "rgba(96,66,36,.22)", 0.55);
    for (const x of [270, 498]) P.disc(x, j * 128 + 50, 3, "#77716a", 0.4, 0.4);
  }
}
// Trays from above: apples, lemons, tomatoes, aubergines, leeks, carrots…
export const TRAYS = 16;
function produce(P) {
  const kinds = [
    ["ball", 8, "#8fae3c"], ["ball", 7, "#e7c33b"], ["ball", 7, "#c63a26"], ["pod", 12, "#3a2238"], ["leaf", 13, "#5d8a3a"], ["pod", 9, "#d9772b"], ["ball", 9, "#d98a35"], ["ball", 4, "#7a1f33"],
    ["leaf", 16, "#77964a"], ["ball", 10, "#a9874f"], ["pod", 9, "#cfd8a4"], ["ball", 3.4, "#b8242c"], ["leaf", 12, "#3c5f33"], ["ball", 9, "#e8e1cc"], ["pod", 10, "#7d9d49"], ["ball", 6, "#6d3a5a"],
  ];
  kinds.forEach(([kind, r, c], k) => {
    const x = (k % 4) * 128,
      y = Math.floor(k / 4) * 128,
      hue = new THREE.Color(c);
    P.fill(x, y, 128, 128, "#1d150e", 0.2, 0.9);
    P.colour.save();
    P.colour.beginPath();
    P.colour.rect(x, y, 128, 128);
    P.colour.clip();
    const n = Math.min(520, 15000 / (r * r));
    for (let i = 0; i < n; i++) {
      const u = x + rand() * 128,
        v = y + rand() * 128,
        k2 = between(0.72, 1.2) * (0.55 + (0.5 * i) / n),
        col = "#" + hue.clone().multiplyScalar(k2 * k2).getHexString();
      if (kind === "ball") {
        P.disc(u, v, r, col, 0.35 + (0.5 * i) / n, 0.42);
        P.disc(u - r * 0.3, v - r * 0.35, r * 0.3, "rgba(255,255,255,.22)");
      } else blade(P, u, v, kind === "pod" ? between(-0.3, 0.3) + 1.2 : rand() * 7, r * 1.7, kind === "pod" ? r * 0.7 : r * 1.3, col, 0.35 + (0.5 * i) / n);
    }
    P.colour.restore();
  });
}
function rubble(P) {
  P.fill(0, 0, 512, 512, "#a79d8f", 0.3, 0.95);
  for (let i = 0; i < 520; i++) {
    const t = between(120, 236),
      r = between(6, 34) * (1 - (0.6 * i) / 520),
      x = rand() * 512,
      y = rand() * 512,
      a = rand() * 6,
      n = 5 + Math.floor(rand() * 3);
    const c = rand() < 0.16 ? `rgb(${t * 0.95},${t * 0.66},${t * 0.5})` : `rgb(${t},${t * 0.95},${t * 0.87})`;
    for (const [s, col] of [[1.12, "rgba(40,34,28,.45)"], [1, c]])
      P.draw((g) => (g.beginPath(), Array.from({ length: n }, (_, k) => g.lineTo(x + s * r * Math.cos(a + (k * 6.28) / n), y + s * r * 0.8 * Math.sin(a + (k * 6.28) / n))), g.fill()), col, 0.3 + (0.5 * i) / 520, 0.92);
  }
}
function vinyl(P) {
  // Upholstery and tarpaulin: soft folds.
  P.fill(0, 0, 512, 512, "#e8e8e8", 0.5, 0.5);
  for (let i = 0; i < 40; i++) {
    const x = rand() * 512,
      y = rand() * 512;
    P.line([[x, y], [x + between(-80, 80), y + between(40, 160)]], between(5, 16), "rgba(255,255,255,.12)", 0.62);
    P.line([[x + 9, y], [x + 9 + between(-80, 80), y + between(40, 160)]], between(4, 12), "rgba(60,60,60,.12)", 0.4);
  }
}
// A plane tree photographed flat, for rows no one can reach.
function farTree(P) {
  clear(P);
  P.line([[256, 512], [254, 400], [260, 300]], 22, "#6d6152", 0.6, 0.9);
  for (let i = 0; i < 9; i++) P.line([[258, 330], [256 + between(-90, 90), 240], [256 + between(-170, 170), between(80, 240)]], between(4, 9), "#5f5446", 0.5, 0.9);
  for (let i = 0; i < 1500; i++) {
    const a = rand() * 7,
      d = Math.sqrt(rand()),
      lump = 0.84 + 0.16 * Math.sin(a * 5 + 1),
      x = 256 + 214 * d * lump * Math.cos(a),
      y = 188 + 172 * d * lump * Math.sin(a),
      lit = 1 - (y - 16) / 360;
    P.disc(x, y, between(5, 15), `hsl(${between(56, 92)},${between(22, 40)}%,${13 + 26 * lit * between(0.6, 1.3)}%)`, 0.35 + 0.4 * rand(), 0.8);
  }
}
const glowing = (k) => (u, v) => (u * k) % 1 > 0.03 && (v * k) % 1 > 0.03 ? 255 : 0;
const TABLE = [
  ["paint", 1.1, paint, 0.5],
  ["metal", 0.9, metal, 0.4],
  ["wood", 0.9, wood, 1],
  ["rattan", 0.22, rattan, 1.1],
  ["canvas", 0.9, canvasCloth, 0.7],
  ["ashlar", 2.72, ashlar, 0.9],
  ["render", 2.4, render, 0.9],
  ["zinc", 2.4, zinc, 0.8],
  ["slate", 2.3, slate, 0.9],
  ["brick", 1.3, brick, 0.9],
  ["railing", 1, railing, 1],
  ["windows", 1, windows, 0.8, glowing(2)],
  ["shops", 1, shops, 0.6, glowing(2)],
  ["doors", 1, doors, 1.1, (u, v) => (u > 0.57 && u < 0.93 && v > 0.07 && v < 0.71 ? 255 : 0)],
  ["leaves", 1, leaves, 1.1],
  ["flowers", 1, flowers, 1.1],
  ["net", 1.3, net, 0.6],
  ["sheeting", 1.3, sheeting, 0.9],
  ["signsA", 1, (P) => signs(P, 0), 0.8],
  ["signsB", 1, (P) => signs(P, 4), 0.8],
  ["plates", 1, plates, 0.7],
  ["roadSigns", 1, roadSigns, 0.6],
  ["posters", 1, posters, 0.2],
  ["boards", 1, boards, 0.5],
  ["card", 1, card, 0.8],
  ["produce", 1, produce, 1.3],
  ["rubble", 1.6, rubble, 1.4],
  ["vinyl", 0.8, vinyl, 0.9],
  ["farTree", 1, farTree, 0.9],
];
export const LAYERS = Object.fromEntries(TABLE.map(([name, tile], index) => [name, { index, tile }]));
const array = (data, size, colour) => {
  const t = new THREE.DataArrayTexture(data, size, size, TABLE.length);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 6;
  t.needsUpdate = true;
  return t;
};
// Bleed colour into the empty texels of a cut-out, so its edges never go black.
function bleed(px) {
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  for (let i = 0; i < px.length; i += 4)
    if (px[i + 3] > 128) {
      r += px[i];
      g += px[i + 1];
      b += px[i + 2];
      n++;
    }
  if (n * 4 === px.length) return;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] < 24) px.set([r / n, g / n, b / n], i);
}
export function paintLayers() {
  const colour = new Uint8Array(SIZE * SIZE * 4 * TABLE.length),
    surface = new Uint8Array(RELIEF * RELIEF * 4 * TABLE.length);
  TABLE.forEach(([, , draw, strength, mask], i) => {
    const P = sheet(SIZE);
    draw(P);
    const px = P.colour.getImageData(0, 0, SIZE, SIZE).data;
    bleed(px);
    colour.set(px, i * SIZE * SIZE * 4);
    surface.set(P.surface(strength, [RELIEF, RELIEF], mask), i * RELIEF * RELIEF * 4);
  });
  return { colour: array(colour, SIZE, true), surface: array(surface, RELIEF, false) };
}
