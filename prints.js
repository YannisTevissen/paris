import * as THREE from "./vendor/three.module.js";
import { map } from "./geodata.js";

// Everything printed, enamelled or cast with a pattern, drawn once on a single sheet:
// signs, plans, magazines, labels, tiles, grates and covers.
const S = 2048;
let sheet, ctx;
const regions = {};
let x = 0,
  y = 0,
  row = 0;
function place(name, w, h, draw) {
  if (x + w + 8 > S) {
    x = 0;
    y += row + 8;
    row = 0;
  }
  ctx.save();
  ctx.beginPath();
  // Bleed four pixels past the edge so small mip levels keep the colour.
  ctx.rect(x, y, w + 8, h + 8);
  ctx.clip();
  ctx.translate(x + 4, y + 4);
  draw(ctx, w, h);
  ctx.restore();
  const p = 1;
  regions[name] = [(x + 4 + p) / S, 1 - (y + 4 + h - p) / S, (x + 4 + w - p) / S, 1 - (y + 4 + p) / S];
  x += w + 8;
  row = Math.max(row, h);
}
export const WHITE = [8 / S, 1 - 8 / S];
let seed = 77;
const rand = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const fill = (g, c, w, h) => {
  g.fillStyle = c;
  g.fillRect(-4, -4, w + 8, h + 8);
};
const text = (g, s, x, y, font, color, width, align = "center") => {
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillText(s, x, y, width);
};
const serif = '"Didot","Bodoni 72","Georgia",serif',
  sans = '"Avenir Next","Helvetica Neue","Arial",sans-serif';

// Specks, scuffs and a yellowed edge: print left outside for years.
function age(g, w, h, amount = 1) {
  for (let i = 0; i < (w * h * amount) / 260; i++) {
    g.fillStyle = rand() < 0.5 ? `rgba(60,45,25,${0.03 + rand() * 0.07})` : `rgba(255,250,235,${0.03 + rand() * 0.07})`;
    g.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 3);
  }
  const e = g.createLinearGradient(0, 0, 0, h);
  e.addColorStop(0, "rgba(70,55,30,.05)");
  e.addColorStop(0.75, "rgba(70,55,30,0)");
  e.addColorStop(1, `rgba(55,42,24,${0.22 * amount})`);
  g.fillStyle = e;
  g.fillRect(-4, -4, w + 8, h + 8);
}
const ring = (g, r, c) => {
  g.beginPath();
  g.arc(c, c, r, 0, 7);
};
// Cast-iron tree grate, 1.9 m across: two rows of radial slots between raised rings.
function grate(g, w) {
  const c = w / 2,
    k = w / 1.9;
  fill(g, "#050505", w, w);
  g.fillStyle = "#6d6f6b";
  ring(g, 0.95 * k, c);
  g.fill();
  g.lineCap = "round";
  g.strokeStyle = "#020202";
  for (const [a, b, n, t] of [
    [0.39, 0.6, 40, 0.024],
    [0.665, 0.875, 64, 0.026],
  ]) {
    g.lineWidth = t * k;
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n) * 2 * Math.PI;
      g.beginPath();
      g.moveTo(c + Math.cos(u) * a * k, c + Math.sin(u) * a * k);
      g.lineTo(c + Math.cos(u) * b * k, c + Math.sin(u) * b * k);
      g.stroke();
    }
  }
  g.strokeStyle = "#a3a59f";
  g.lineWidth = 0.02 * k;
  for (const r of [0.355, 0.632, 0.925]) {
    ring(g, r * k, c);
    g.stroke();
  }
  // The four castings meet at open joints.
  g.strokeStyle = "#0a0a0a";
  g.lineWidth = 0.012 * k;
  for (let i = 0; i < 2; i++) {
    g.beginPath();
    g.moveTo(i ? c : 0, i ? 0 : c);
    g.lineTo(i ? c : w, i ? w : c);
    g.stroke();
  }
  g.fillStyle = "#2a221a";
  ring(g, 0.335 * k, c);
  g.fill();
  for (let i = 0; i < 900; i++) {
    const a = rand() * 7,
      r = Math.sqrt(rand()) * 0.33 * k;
    g.fillStyle = `rgba(${90 + rand() * 60},${70 + rand() * 45},${45 + rand() * 30},.5)`;
    g.fillRect(c + Math.cos(a) * r, c + Math.sin(a) * r, 1 + rand() * 4, 1 + rand() * 3);
  }
}
function roundCover(g, w, word) {
  const c = w / 2;
  fill(g, "#101110", w, w);
  g.fillStyle = "#55574f";
  ring(g, c - 1, c);
  g.fill();
  g.fillStyle = "#1b1c1a";
  ring(g, c * 0.87, c);
  g.fill();
  g.fillStyle = "#6a6c66";
  ring(g, c * 0.85, c);
  g.fill();
  g.save();
  ring(g, c * 0.79, c);
  g.clip();
  g.fillStyle = "#34352f";
  g.fillRect(0, 0, w, w);
  g.fillStyle = "#8b8d85";
  // Raised studs in offset rows.
  for (let j = 0; j < 22; j++) for (let i = 0; i < 22; i++) g.fillRect((i + (j % 2) * 0.5) * (w / 21), j * (w / 21), w / 34, w / 38);
  g.restore();
  g.fillStyle = "#4b4d46";
  g.fillRect(c * 0.42, c * 0.84, c * 1.16, c * 0.32);
  text(g, word, c, c, `700 ${w * 0.11}px ${sans}`, "#b0b2aa", c * 1.05);
}
function squareCover(g, w, h, word) {
  fill(g, "#101110", w, h);
  g.fillStyle = "#5b5d56";
  g.fillRect(3, 3, w - 6, h - 6);
  g.fillStyle = "#161714";
  g.fillRect(12, 12, w - 24, h - 24);
  g.fillStyle = "#4a4c45";
  g.fillRect(15, 15, w - 30, h - 30);
  g.save();
  g.beginPath();
  g.rect(20, 20, w - 40, h - 40);
  g.clip();
  g.strokeStyle = "#8f9189";
  g.lineWidth = 3;
  for (let j = 0; j < h / 12; j++)
    for (let i = 0; i < w / 12; i++) {
      g.beginPath();
      const a = i * 12 + 6,
        b = j * 12 + 6,
        d = (i + j) % 2 ? 1 : -1;
      g.moveTo(a - 4, b - 4 * d);
      g.lineTo(a + 4, b + 4 * d);
      g.stroke();
    }
  g.restore();
  g.fillStyle = "#4a4c45";
  g.fillRect(w * 0.24, h / 2 - 13, w * 0.52, 26);
  text(g, word, w / 2, h / 2 + 1, `700 19px ${sans}`, "#b0b2aa", w * 0.48);
}
function drain(g, w, h) {
  fill(g, "#4c4e47", w, h);
  g.fillStyle = "#020202";
  for (let i = 0; i < 9; i++) for (const j of [0, 1]) g.fillRect(16 + i * ((w - 32) / 9) + 4, 14 + j * (h / 2 - 4), (w - 32) / 9 - 11, h / 2 - 22);
}
// White bevelled tiles in running bond, 15 by 7.5 cm, a metre across.
function tiles(g, w, h) {
  fill(g, "#7c786c", w, h);
  const a = w / 6,
    b = h / 13;
  for (let j = 0; j < 13; j++)
    for (let i = -1; i < 6; i++) {
      const X = (i + (j % 2) / 2) * a + 1.4,
        Y = j * b + 1.2,
        W = a - 2.8,
        H = b - 2.4,
        t = 222 + rand() * 22;
      g.fillStyle = `rgb(${t},${t - 4},${t - 15})`;
      g.fillRect(X, Y, W, H);
      g.fillStyle = "rgba(255,255,255,.75)";
      g.fillRect(X, Y, W, 2.2);
      g.fillStyle = "rgba(60,50,35,.28)";
      g.fillRect(X, Y + H - 2.6, W, 2.6);
      g.fillRect(X + W - 2.4, Y, 2.4, H);
    }
  age(g, w, h, 1.4);
}
function metroSign(g, w, h) {
  fill(g, "#e3cf74", w, h);
  g.strokeStyle = "#1f4a30";
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(16, h * 0.2);
  g.bezierCurveTo(w * 0.2, 2, w * 0.8, 2, w - 16, h * 0.2);
  g.bezierCurveTo(w - 6, h * 0.5, w - 6, h * 0.6, w - 18, h * 0.82);
  g.bezierCurveTo(w * 0.8, h - 2, w * 0.2, h - 2, 18, h * 0.82);
  g.bezierCurveTo(6, h * 0.6, 6, h * 0.5, 16, h * 0.2);
  g.stroke();
  // Hand-drawn capitals: each one leans and swells a little differently.
  const word = "METROPOLITAIN",
    pitch = (w - 74) / word.length;
  [...word].forEach((c, i) => {
    g.save();
    g.translate(37 + (i + 0.5) * pitch, h * 0.52 + Math.sin(i * 1.9) * 2.5);
    g.rotate(Math.sin(i * 2.7) * 0.035);
    g.scale(c === "M" ? 0.72 : c === "I" ? 1.1 : 0.88, 1.85);
    g.font = `900 ${h * 0.36}px "Bodoni 72","Didot","Georgia",serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.strokeStyle = g.fillStyle = "#1d5236";
    g.lineWidth = 3.4;
    g.strokeText(c, 0, 0);
    g.fillText(c, 0, 0);
    g.restore();
  });
  age(g, w, h, 0.8);
}
function streetPlate(g, w, h, [small, name, part]) {
  fill(g, "#0f5b3a", w, h);
  g.fillStyle = "#e9ead9";
  g.fillRect(6, 6, w - 12, h - 12);
  const b = g.createLinearGradient(0, 0, w, h);
  b.addColorStop(0, "#1c3f86");
  b.addColorStop(0.5, "#16336f");
  b.addColorStop(1, "#122a5e");
  g.fillStyle = b;
  g.fillRect(9, 9, w - 18, h - 18);
  text(g, part, w / 2, 24, `600 15px ${sans}`, "#f1f0e4", w - 40);
  text(g, small, w / 2, h * 0.42, `600 23px ${sans}`, "#f5f3e8", w - 34);
  text(g, name, w / 2, h * 0.72, `700 35px ${sans}`, "#f8f6ea", w - 30);
  for (const [a, c] of [
    [16, 16],
    [w - 16, 16],
    [16, h - 16],
    [w - 16, h - 16],
  ]) {
    g.fillStyle = "#b9b4a4";
    g.beginPath();
    g.arc(a, c, 3, 0, 7);
    g.fill();
  }
  age(g, w, h, 0.5);
}
// The district drawn from the same survey as the square itself.
function plan(g, w, h) {
  fill(g, "#efe9d9", w, h);
  const top = 54,
    k = w / 340,
    at = ([a, b]) => [w / 2 + a * k, top + (h - top) * 0.42 + (b - 40) * k];
  const trace = (ring) => {
    ring.forEach((p, i) => g[i ? "lineTo" : "moveTo"](...at(p)));
    g.closePath();
  };
  g.save();
  g.beginPath();
  g.rect(0, top, w, h - top);
  g.clip();
  g.fillStyle = "#cfe0b4";
  g.fillRect(0, top, w, at([0, -48])[1] - top);
  g.fillStyle = "#fffdf4";
  g.beginPath();
  for (const area of map.roads) for (const r of area) trace(r);
  g.fill("evenodd");
  g.fillStyle = "#d8c7a4";
  g.strokeStyle = "#a08c68";
  g.lineWidth = 0.8;
  for (const [, r, , palace] of map.buildings) {
    g.fillStyle = palace ? "#c98f63" : "#dccdae";
    g.beginPath();
    trace(r);
    g.fill();
    g.stroke();
  }
  g.fillStyle = "#8ec3df";
  g.beginPath();
  trace(map.basin);
  g.fill();
  g.fillStyle = "rgba(110,160,80,.75)";
  for (const t of map.trees) {
    g.beginPath();
    g.arc(...at(t), 1.8, 0, 7);
    g.fill();
  }
  g.fillStyle = "#1d3f8c";
  for (const [, a, b] of map.metro) {
    g.beginPath();
    g.arc(...at([a, b]), 5, 0, 7);
    g.fill();
  }
  text(g, "Palais de Chaillot", ...at([0, 34]), `600 13px ${sans}`, "#4a3522");
  text(g, "Jardins du Trocadéro", ...at([0, -70]), `italic 14px ${serif}`, "#3f5a2c");
  text(g, "Place du Trocadéro", ...at([0, 140]), `600 12px ${sans}`, "#333");
  g.fillStyle = "#cf2b20";
  g.beginPath();
  g.arc(...at([-20, 61]), 6, 0, 7);
  g.fill();
  text(g, "Vous êtes ici", at([-20, 61])[0], at([-20, 61])[1] - 13, `700 12px ${sans}`, "#cf2b20");
  g.restore();
  g.fillStyle = "#4b3a29";
  g.fillRect(-4, -4, w + 8, top);
  text(g, "PLAN DU QUARTIER", 18, 27, `700 24px ${sans}`, "#f1e7cf", w - 40, "left");
  age(g, w, h, 0.3);
}
function lines(g, w, h) {
  fill(g, "#f3f0e4", w, h);
  g.fillStyle = "#1b3f7f";
  g.fillRect(-4, -4, w + 8, 34);
  text(g, "Plan des lignes", w / 2, 15, `700 17px ${sans}`, "#fff");
  g.lineCap = g.lineJoin = "round";
  // A schematic plan: level, upright and slanted runs, round corners, evenly spaced stops.
  const X = (x) => 14 + (x * (w - 28)) / 20,
    Y = (y) => 46 + (y * (h - 92)) / 26;
  g.save();
  g.strokeStyle = "#cfe0e6";
  g.lineWidth = 9;
  g.beginPath();
  [[-1, 12], [4, 12], [7, 15], [12, 15], [16, 19], [21, 19]].forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
  g.stroke();
  const PLAN = [
    ["#f2c931", [[0, 6], [3, 9], [15, 9], [20, 14]]],
    ["#1c67ad", [[1, 3], [4, 3], [8, 7], [16, 7], [19, 4]]],
    ["#9a9940", [[2, 17], [2, 13], [6, 9], [6, 2]]],
    ["#bb4d98", [[10, 0], [10, 12], [13, 15], [13, 25]]],
    ["#de8b53", [[15, 0], [15, 11], [11, 15], [11, 23], [8, 26]]],
    ["#79bb92", [[1, 8], [1, 11], [5, 15], [17, 15], [20, 18]]],
    ["#df9ab1", [[13, 1], [13, 5], [18, 10], [18, 24]]],
    ["#8e6538", [[0, 20], [4, 20], [9, 15], [9, 11], [19, 1]]],
    ["#328e5b", [[5, 24], [5, 20], [8, 17], [8, 4], [5, 1]]],
    ["#c5a3ca", [[3, 23], [15, 23], [17, 21], [17, 12], [14, 9], [14, 3]]],
  ];
  const stops = new Map();
  for (const [c, run] of PLAN) {
    g.strokeStyle = c;
    g.lineWidth = 3.4;
    g.beginPath();
    g.moveTo(X(run[0][0]), Y(run[0][1]));
    for (let i = 1; i < run.length - 1; i++) g.arcTo(X(run[i][0]), Y(run[i][1]), X(run[i + 1][0]), Y(run[i + 1][1]), 9);
    g.lineTo(X(run.at(-1)[0]), Y(run.at(-1)[1]));
    g.stroke();
    for (let i = 0; i < run.length - 1; i++) {
      const [x, y] = run[i],
        [u, v] = run[i + 1],
        n = Math.max(Math.abs(u - x), Math.abs(v - y));
      for (let k = 0; k <= n; k++) {
        const key = [x + ((u - x) * k) / n, y + ((v - y) * k) / n].join();
        stops.set(key, (stops.get(key) ?? new Set()).add(c));
      }
    }
  }
  for (const [key, colours] of stops) {
    const [x, y] = key.split(",").map(Number),
      change = colours.size > 1;
    if (!change && (x + y) % 2) continue;
    g.fillStyle = "#fff";
    g.strokeStyle = change ? "#222" : [...colours][0];
    g.lineWidth = change ? 1.3 : 1;
    g.beginPath();
    g.arc(X(x), Y(y), change ? 3 : 1.6, 0, 7);
    g.fill();
    g.stroke();
    // Names too small to read, as they are from a chair rolling past.
    g.fillStyle = "rgba(40,44,60,.62)";
    g.fillRect(X(x) + 4, Y(y) - 4.5, 7 + rand() * 13, 1.5);
  }
  PLAN.forEach(([c], i) => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(22 + i * ((w - 44) / 9), h - 17, 6, 0, 7);
    g.fill();
  });
  g.restore();
  age(g, w, h, 0.6);
}
function menu(g, w, h) {
  fill(g, "#1c201e", w, h);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(230,230,220,${rand() * 0.035})`;
    g.fillRect(rand() * w, rand() * h, 30 + rand() * 80, 4 + rand() * 18);
  }
  const chalk = '"Bradley Hand","Chalkboard SE","Segoe Print",cursive';
  text(g, "Ce midi", w / 2, 34, `700 34px ${chalk}`, "#f4efdf");
  g.strokeStyle = "#e9c86a";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(50, 58);
  g.quadraticCurveTo(w / 2, 68, w - 50, 56);
  g.stroke();
  ["Soupe à l'oignon", "Œuf mayonnaise", "Poulet rôti, frites", "Gratin du jour", "Tarte aux pommes", "Vin chaud"].forEach((s, i) =>
    text(g, s, w / 2 + (rand() - 0.5) * 8, 92 + i * 37, `600 23px ${chalk}`, i === 5 ? "#e9a08a" : "#ece7d8", w - 24)
  );
}
const INKS = ["#c7382b", "#1f4f8f", "#e2b53a", "#246b4a", "#20262b", "#d9d2c0", "#8b3b6d", "#e4793a", "#3b8ea5", "#efe7d6"];
const TITLES = ["PROMENADES", "RIVE", "LE JARDIN", "TERRASSE", "CUISINES", "VOYAGES", "L'ATELIER", "MARÉE", "CINÉ", "VÉLO", "ROMANS", "TOITS"];
function cover(g, w, h, i) {
  const a = INKS[i % 10],
    b = INKS[(i * 3 + 4) % 10],
    c = INKS[(i * 7 + 2) % 10];
  fill(g, a, w, h);
  g.fillStyle = b;
  if (i % 3 === 0) {
    g.beginPath();
    g.arc(w * 0.55, h * 0.62, w * 0.34, 0, 7);
    g.fill();
    g.fillStyle = c;
    g.fillRect(0, h * 0.76, w, h * 0.3);
  } else if (i % 3 === 1) {
    g.beginPath();
    g.moveTo(0, h);
    g.lineTo(w * 0.4, h * 0.42);
    g.lineTo(w * 0.62, h * 0.7);
    g.lineTo(w * 0.8, h * 0.5);
    g.lineTo(w, h * 0.8);
    g.lineTo(w, h);
    g.fill();
    g.fillStyle = c;
    g.beginPath();
    g.arc(w * 0.72, h * 0.36, w * 0.11, 0, 7);
    g.fill();
  } else {
    for (let k = 0; k < 5; k++) {
      g.fillStyle = k % 2 ? b : c;
      g.fillRect(w * (0.1 + k * 0.17), h * (0.4 + 0.09 * ((k * 3) % 4)), w * 0.13, h);
    }
  }
  text(g, TITLES[i], w / 2, h * 0.14, `800 ${h * 0.15}px ${i % 2 ? serif : sans}`, /e2b53a|d9d2c0|efe7d6/.test(a) ? "#1d1d1d" : "#fbf6e8", w * 0.9);
  g.fillStyle = "rgba(255,255,255,.55)";
  for (let k = 0; k < 3; k++) g.fillRect(w * 0.08, h * (0.27 + k * 0.045), w * (0.2 + rand() * 0.3), 1.6);
}
function newspaper(g, w, h, i) {
  fill(g, "#ece6d6", w, h);
  text(g, ["La Gazette du Square", "Le Matin des Quais"][i], w / 2, 13, `700 15px ${serif}`, "#161616", w - 12);
  g.fillStyle = "#1a1a1a";
  g.fillRect(6, 24, w - 12, 1);
  g.fillStyle = "#8d8a82";
  g.fillRect(8, 40, w - 16, h * 0.32);
  g.fillStyle = "#5d5a54";
  g.fillRect(8, 40 + h * 0.2, w - 16, h * 0.12);
  g.fillStyle = "#222";
  g.fillRect(8, 30, w * 0.72, 5);
  g.fillStyle = "rgba(40,40,40,.55)";
  for (let c = 0; c < 3; c++)
    for (let k = 0; k < 16; k++) g.fillRect(8 + (c * (w - 12)) / 3, h * 0.58 + k * 4.2, (w - 12) / 3 - 5 - (k % 5 === 4 ? rand() * 14 : 0), 1.7);
}
function poster(g, w, h, i) {
  if (i === 0) {
    const s = g.createLinearGradient(0, 0, 0, h);
    s.addColorStop(0, "#17324d");
    s.addColorStop(0.6, "#e98d5a");
    s.addColorStop(1, "#f4d49a");
    fill(g, s, w, h);
    g.fillStyle = "#122433";
    g.beginPath();
    g.moveTo(-4, h);
    for (let a = 0; a <= 10; a++) g.lineTo((a / 10) * w, h * (0.78 - 0.05 * Math.abs(Math.sin(a * 2.3))));
    g.lineTo(w + 4, h + 4);
    g.fill();
    text(g, "NUITS", w / 2, 66, `800 62px ${sans}`, "#fff3dc", w - 24);
    text(g, "D'HIVER", w / 2, 122, `800 50px ${sans}`, "#fff3dc", w - 24);
    text(g, "Lectures sous les arbres", w / 2, h - 26, `600 17px ${sans}`, "#f8e6c4", w - 24);
  } else {
    fill(g, "#eadfc8", w, h);
    for (let k = 0; k < 7; k++) {
      g.strokeStyle = ["#c5412f", "#1e5b57", "#e0a93b"][k % 3];
      g.lineWidth = 15;
      g.beginPath();
      g.arc(w * 0.5, h * 0.72, 16 + k * 17, Math.PI * (0.9 + k * 0.04), Math.PI * (2.0 + k * 0.05));
      g.stroke();
    }
    text(g, "CARROUSEL", w / 2, 52, `800 40px ${serif}`, "#22302e", w - 24);
    text(g, "fête foraine", w / 2, 92, `italic 28px ${serif}`, "#c5412f", w - 24);
  }
  age(g, w, h, 0.5);
}
// Steel cabinet door: louvres, lock, warning triangle, stickers and a tag half scrubbed off.
function cabinet(g, w, h) {
  fill(g, "#8f9587", w, h);
  g.strokeStyle = "rgba(20,22,18,.75)";
  g.lineWidth = 3;
  g.strokeRect(8, 8, w / 2 - 9, h - 16);
  g.strokeRect(w / 2 + 1, 8, w / 2 - 9, h - 16);
  for (let i = 0; i < 7; i++) {
    g.fillStyle = "rgba(15,17,14,.75)";
    g.fillRect(28, 28 + i * 9, w / 2 - 50, 4);
    g.fillStyle = "rgba(255,255,255,.18)";
    g.fillRect(28, 32 + i * 9, w / 2 - 50, 2);
  }
  g.fillStyle = "#3a3d38";
  g.fillRect(w / 2 + 9, h * 0.42, 9, 34);
  g.fillStyle = "#e9c21c";
  g.beginPath();
  g.moveTo(w * 0.75, 30);
  g.lineTo(w * 0.75 + 24, 72);
  g.lineTo(w * 0.75 - 24, 72);
  g.fill();
  g.fillStyle = "#111";
  g.beginPath();
  g.moveTo(w * 0.75 + 3, 40);
  g.lineTo(w * 0.75 - 6, 57);
  g.lineTo(w * 0.75 + 1, 57);
  g.lineTo(w * 0.75 - 3, 69);
  g.lineTo(w * 0.75 + 8, 53);
  g.lineTo(w * 0.75 + 1, 53);
  g.fill();
  // Tag, scrubbed.
  g.lineCap = "round";
  g.strokeStyle = "rgba(44,40,90,.62)";
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(24, h * 0.62);
  g.bezierCurveTo(60, h * 0.4, 70, h * 0.8, 96, h * 0.55);
  g.bezierCurveTo(120, h * 0.42, 118, h * 0.78, 150, h * 0.58);
  g.bezierCurveTo(180, h * 0.46, 170, h * 0.75, 214, h * 0.5);
  g.stroke();
  for (let i = 0; i < 30; i++) {
    g.fillStyle = `rgba(146,151,138,${0.1 + rand() * 0.25})`;
    g.fillRect(rand() * w, h * 0.4 + rand() * h * 0.4, 20 + rand() * 40, 6 + rand() * 10);
  }
  for (const [X, Y, W, H, c, a, t, ink] of [
    [44, 214, 46, 46, "#e4572e", 0.2, "OUI", "#fff"],
    [150, 262, 60, 32, "#f3ead2", -0.12, "chat perdu", "#222"],
    [196, 118, 40, 52, "#246a73", 0.06, "RIO", "#f4d35e"],
    [70, 300, 52, 30, "#f4d35e", -0.3, "salut", "#1d1d1d"],
    [92, 128, 34, 34, "#1d1d1d", 0.4, "13", "#fff"],
  ]) {
    g.save();
    g.translate(X, Y);
    g.rotate(a);
    g.fillStyle = "rgba(0,0,0,.3)";
    g.fillRect(-W / 2 + 1, -H / 2 + 2, W, H);
    g.fillStyle = c;
    if (t === "13") {
      g.beginPath();
      g.arc(0, 0, W / 2, 0, 7);
      g.fill();
    } else g.fillRect(-W / 2, -H / 2, W, H);
    text(g, t, 0, 0, `700 ${Math.min(17, H * 0.5)}px ${sans}`, ink, W - 6);
    // A torn corner.
    g.fillStyle = "#e4e0d2";
    g.beginPath();
    g.moveTo(W / 2, H / 2);
    g.lineTo(W / 2 - 13, H / 2);
    g.lineTo(W / 2, H / 2 - 10);
    g.fill();
    g.restore();
  }
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(60,52,36,${rand() * 0.09})`;
    g.fillRect(rand() * w, rand() * h * 0.5, 1 + rand() * 4, 60 + rand() * 180);
  }
  age(g, w, h, 1.4);
}
function letters(g, w, h) {
  fill(g, "#f1b71c", w, h);
  for (const [X, a, b] of [
    [w * 0.27, "PARIS", "BANLIEUE"],
    [w * 0.73, "AUTRES", "DESTINATIONS"],
  ]) {
    g.fillStyle = "#14110a";
    g.fillRect(X - w * 0.19, h * 0.17, w * 0.38, 15);
    g.fillStyle = "rgba(255,255,255,.5)";
    g.fillRect(X - w * 0.19, h * 0.17 + 15, w * 0.38, 2);
    text(g, a, X, h * 0.075, `700 15px ${sans}`, "#1c3a70", w * 0.4);
    text(g, b, X, h * 0.125, `600 12px ${sans}`, "#1c3a70", w * 0.4);
  }
  g.fillStyle = "#fbf6e6";
  g.fillRect(w * 0.2, h * 0.36, w * 0.6, h * 0.27);
  g.fillStyle = "#1c3a70";
  g.fillRect(w * 0.2, h * 0.36, w * 0.6, 17);
  text(g, "Heures des levées", w / 2, h * 0.36 + 9, `700 11px ${sans}`, "#fff", w * 0.55);
  g.fillStyle = "rgba(30,30,40,.6)";
  for (let i = 0; i < 6; i++) {
    g.fillRect(w * 0.24, h * 0.44 + i * 9, w * 0.24, 2);
    g.fillRect(w * 0.6, h * 0.44 + i * 9, w * 0.14, 2);
  }
  g.strokeStyle = "rgba(60,40,0,.55)";
  g.lineWidth = 2;
  g.strokeRect(9, h * 0.33, w - 18, h * 0.63);
  g.fillStyle = "#4a3b12";
  g.beginPath();
  g.arc(w * 0.86, h * 0.72, 5, 0, 7);
  g.fill();
  age(g, w, h, 1.2);
}
function terminal(g, w, h) {
  fill(g, "#e9ebe6", w, h);
  g.fillStyle = "#1d2422";
  g.fillRect(14, 28, w - 28, h * 0.3);
  g.fillStyle = "#6fd08a";
  g.fillRect(22, 36, w - 44, 26);
  text(g, "BONJOUR", w / 2, 50, `700 17px ${sans}`, "#10251a", w - 50);
  g.fillStyle = "#dfe9e2";
  for (let i = 0; i < 4; i++) g.fillRect(24, 76 + i * 15, (w - 48) * (0.9 - i * 0.14), 6);
  g.fillStyle = "#2f8f5b";
  g.fillRect(0, h * 0.42, w, h * 0.13);
  text(g, "VÉLOS", w / 2, h * 0.487, `800 28px ${sans}`, "#fff", w - 30);
  g.fillStyle = "#b9c0ba";
  g.fillRect(w * 0.3, h * 0.62, w * 0.4, w * 0.4);
  g.fillStyle = "#333";
  for (let i = 0; i < 12; i++) g.fillRect(w * (0.35 + (i % 3) * 0.11), h * 0.645 + Math.floor(i / 3) * w * 0.09, 10, 8);
  age(g, w, h, 0.6);
}
function man(g, w, h, walking) {
  fill(g, "#040404", w, h);
  g.strokeStyle = g.fillStyle = "#fff";
  g.lineCap = "round";
  g.beginPath();
  g.arc(w / 2, h * 0.16, w * 0.12, 0, 7);
  g.fill();
  const line = (t, ...p) => {
    g.lineWidth = t * w;
    g.beginPath();
    p.forEach(([a, b], i) => g[i ? "lineTo" : "moveTo"](a * w, b * h));
    g.stroke();
  };
  line(0.2, [0.5, 0.34], [0.5, 0.56]);
  if (walking) {
    line(0.13, [0.5, 0.58], [0.66, 0.74], [0.68, 0.9]);
    line(0.13, [0.48, 0.58], [0.38, 0.76], [0.24, 0.89]);
    line(0.09, [0.52, 0.34], [0.72, 0.5]);
    line(0.09, [0.48, 0.34], [0.28, 0.5]);
  } else {
    line(0.13, [0.42, 0.58], [0.42, 0.9]);
    line(0.13, [0.58, 0.58], [0.58, 0.9]);
    line(0.09, [0.36, 0.33], [0.34, 0.58]);
    line(0.09, [0.64, 0.33], [0.66, 0.58]);
  }
}
function lens(g, w) {
  const c = w / 2;
  fill(g, "#777", w, w);
  const s = g.createRadialGradient(c, c * 0.9, 2, c, c, c);
  s.addColorStop(0, "#fff");
  s.addColorStop(0.6, "#d6d6d6");
  s.addColorStop(1, "#5c5c5c");
  g.fillStyle = s;
  ring(g, c, c);
  g.fill();
  g.strokeStyle = "rgba(0,0,0,.16)";
  g.lineWidth = 1.4;
  for (let i = -8; i < 9; i++) {
    g.beginPath();
    g.moveTo(c + i * 7, 0);
    g.lineTo(c + i * 7, w);
    g.moveTo(0, c + i * 7);
    g.lineTo(w, c + i * 7);
    g.stroke();
  }
}
function weave(g, w, h, a, b) {
  fill(g, a, w, h);
  const n = 16,
    s = w / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const over = (i + j) % 2,
        mark = (i % 4 === 1 && j % 4 === 1) || (i % 4 === 2 && j % 4 === 2) || (i % 4 === 3 && j % 4 === 1);
      g.fillStyle = mark ? b : a;
      g.fillRect(i * s, j * s, s, s);
      g.fillStyle = "rgba(0,0,0,.32)";
      if (over) g.fillRect(i * s, j * s + s - 1.6, s, 1.6);
      else g.fillRect(i * s + s - 1.6, j * s, 1.6, s);
      g.fillStyle = "rgba(255,255,255,.22)";
      if (over) g.fillRect(i * s, j * s, s, 1.4);
      else g.fillRect(i * s, j * s, 1.4, s);
    }
}
function board(g, w, h, s, bg, ink, font) {
  fill(g, bg, w, h);
  g.strokeStyle = ink;
  g.globalAlpha = 0.6;
  g.lineWidth = 2;
  g.strokeRect(6, 6, w - 12, h - 12);
  g.globalAlpha = 1;
  text(g, s, w / 2, h / 2 + 2, font, ink, w - 34);
  age(g, w, h, 0.7);
}
export const STREETS = [
  ["PLACE", "DU TROCADÉRO"],
  ["AVENUE", "KLÉBER"],
  ["AVENUE", "RAYMOND POINCARÉ"],
  ["AVENUE", "D'EYLAU"],
  ["AVENUE", "GEORGES MANDEL"],
  ["AVENUE", "PAUL DOUMER"],
  ["AVENUE DU", "PRÉSIDENT WILSON"],
].map((s) => [...s, "16e Arrt"]);

function paint() {
  sheet = document.createElement("canvas");
  sheet.width = sheet.height = S;
  ctx = sheet.getContext("2d");
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, S, S);
  place("white", 24, 512, (g, w, h) => fill(g, "#fff", w, h));
  place("grate", 512, 512, grate);
  place("plan", 512, 512, plan);
  place("tiles", 512, 512, tiles);
  place("menu", 256, 330, menu);
  place("poster0", 256, 384, (g, w, h) => poster(g, w, h, 0));
  place("poster1", 256, 384, (g, w, h) => poster(g, w, h, 1));
  place("cabinet", 256, 384, cabinet);
  place("letters", 224, 320, letters);
  place("lines", 256, 384, lines);
  place("terminal", 160, 384, terminal);
  place("walk", 80, 128, (g, w, h) => man(g, w, h, true));
  place("stop", 80, 128, (g, w, h) => man(g, w, h, false));
  place("lens", 120, 120, lens);
  place("water", 256, 256, (g, w) => roundCover(g, w, "EAUX"));
  place("sewer", 256, 256, (g, w) => roundCover(g, w, "ASSAINISST"));
  place("telecom", 256, 176, (g, w, h) => squareCover(g, w, h, "TÉLÉCOM"));
  place("gas", 160, 160, (g, w, h) => squareCover(g, w, h, "GAZ"));
  place("drain", 256, 160, drain);
  place("weaveRed", 128, 128, (g, w, h) => weave(g, w, h, "#e9dcc0", "#8e2622"));
  place("weaveGreen", 128, 128, (g, w, h) => weave(g, w, h, "#e6dcc4", "#1f5a45"));
  for (const i of [0, 1]) place("paper" + i, 128, 176, (g, w, h) => newspaper(g, w, h, i));
  place("metro", 640, 200, metroSign);
  STREETS.forEach((s, i) => place("street" + i, 300, 150, (g, w, h) => streetPlate(g, w, h, s)));
  // Relief of the metro shields: a raised border round one flowing, doubled stem.
  place("shield", 160, 240, (g, w, h) => {
    fill(g, "#8c8c8c", w, h);
    g.lineCap = g.lineJoin = "round";
    const swell = (width, tone, pts) => {
      g.strokeStyle = tone;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(...pts[0]);
      for (let i = 1; i < pts.length; i += 3) g.bezierCurveTo(...pts[i], ...pts[i + 1], ...pts[i + 2]);
      g.stroke();
    };
    for (const [width, tone] of [
      [20, "#5e5e5e"],
      [13, "#c4c4c4"],
      [6, "#ffffff"],
    ]) {
      g.strokeStyle = tone;
      g.lineWidth = width;
      g.beginPath();
      g.ellipse(w / 2, h / 2, w * 0.36, h * 0.4, 0, 0, 7);
      g.stroke();
      for (const s of [-1, 1]) {
        const X = (v) => w / 2 + s * v;
        swell(width, tone, [[X(5), h * 0.72], [X(8), h * 0.5], [X(18), h * 0.3], [X(28), h * 0.3], [X(44), h * 0.34], [X(38), h * 0.6], [X(24), h * 0.8]]);
      }
    }
  });
  place("studs", 240, 160, (g, w, h) => {
    fill(g, "#8f8d86", w, h);
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 6; i++) {
        const X = (i + 0.5) * 40,
          Y = (j + 0.5) * 40,
          d = g.createRadialGradient(X, Y, 5, X, Y, 13);
        d.addColorStop(0, "#f4f1e6");
        d.addColorStop(0.75, "#d9d6cb");
        d.addColorStop(1, "rgba(120,118,110,0)");
        g.fillStyle = d;
        g.fillRect(X - 14, Y - 14, 28, 28);
      }
  });
  // Sprigs of small leaves on a clear ground; the shader cuts them out.
  for (const [name, long, wide, n] of [["box", 17, 10, 80], ["laurel", 34, 13, 34]])
    place(name, 192, 192, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < n; i++) {
        const a = rand() * 7,
          r = Math.sqrt(rand()) * w * 0.4,
          v = 165 + rand() * 90;
        g.save();
        g.translate(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
        g.rotate(a + (rand() - 0.5) * 1.8);
        const s = 0.7 + rand() * 0.6;
        g.scale(s, s);
        g.fillStyle = `rgb(${v * (0.85 + rand() * 0.15)},${v},${v * 0.8})`;
        g.beginPath();
        g.moveTo(-long * 0.6, 0);
        g.quadraticCurveTo(0, -wide, long * 0.6, 0);
        g.quadraticCurveTo(0, wide, -long * 0.6, 0);
        g.fill();
        g.strokeStyle = "rgba(30,40,20,.5)";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(-long * 0.55, 0);
        g.lineTo(long * 0.55, 0);
        g.stroke();
        g.restore();
      }
    });
  place("press", 512, 64, (g, w, h) => board(g, w, h, "JOURNAUX  ·  PRESSE  ·  PLANS", "#12382a", "#ead9a4", `600 30px ${serif}`));
  place("chestnuts", 400, 100, (g, w, h) => board(g, w, h, "MARRONS CHAUDS", "#7a1d1a", "#f6dfa6", `700 40px ${serif}`));
  place("cafe", 512, 64, (g, w, h) => board(g, w, h, "CAFÉ  DE  LA  PLACE", "#4d1518", "#f1dfb2", `600 36px ${serif}`));
  for (let i = 0; i < 12; i++) place("cover" + i, 96, 128, (g, w, h) => cover(g, w, h, i));
  place("label", 128, 160, (g, w, h) => {
    fill(g, "#2f8a4d", w, h);
    text(g, "TRI", w / 2, 46, `800 40px ${sans}`, "#fff");
    text(g, "merci", w / 2, 92, `600 25px ${sans}`, "#fff");
    age(g, w, h, 1);
  });
}

export const region = (name) => (sheet || paint(), regions[name]);
let texture;
export function print() {
  if (texture) return texture;
  if (!sheet) paint();
  texture = new THREE.CanvasTexture(sheet);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
