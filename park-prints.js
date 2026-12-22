import * as THREE from "./vendor/three.module.js";
import { AREA, BEDS, PADS, POND, STREAM, strolls } from "./park-plan.js";
import { map } from "./geodata.js";

// Everything printed or painted in the gardens shares one sheet: fairground
// landscapes, the kiosk's sign and slate, the garden plan and plant labels.
const S = 1024;
const cell = (x, y, w, h) => [x / S + 0.001, 1 - (y + h) / S + 0.001, (x + w) / S - 0.001, 1 - y / S - 0.001];
export const PRINT = {
  scenes: [0, 1, 2, 3].map((i) => cell(i * 256, 0, 256, 192)),
  sign: cell(0, 192, 768, 96),
  waffle: cell(768, 192, 256, 96),
  menu: cell(0, 288, 256, 352),
  plan: cell(256, 288, 512, 256),
  trees: cell(768, 288, 256, 256),
  play: cell(256, 544, 256, 96),
  cloth: cell(512, 544, 256, 256),
  lawn: cell(256, 640, 256, 96),
};
let sheet;
export function prints() {
  if (sheet) return sheet;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  let s = 17;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const within = (x, y, w, h, draw) => {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    draw(w, h);
    g.restore();
  };
  // Fairground landscapes, loosely brushed.
  const skies = [["#6f9fc4", "#f0d3a2"], ["#4d7fa8", "#e9c7b0"], ["#89b3c8", "#f3e2bd"], ["#51688f", "#e5a573"]];
  skies.forEach(([high, low], i) =>
    within(i * 256, 0, 256, 192, (w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h * 0.7);
      sky.addColorStop(0, high);
      sky.addColorStop(1, low);
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      for (let n = 0; n < 60; n++) {
        g.fillStyle = `rgba(255,246,226,${0.05 + rnd() * 0.12})`;
        g.beginPath();
        g.ellipse(rnd() * w, 20 + rnd() * 60, 10 + rnd() * 34, 4 + rnd() * 9, 0, 0, 7);
        g.fill();
      }
      const hill = (y, tone, k) => {
        g.fillStyle = tone;
        g.beginPath();
        g.moveTo(0, h);
        for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * 0.02 * k + i * 2) * 13 + Math.sin(x * 0.07 + k) * 4);
        g.lineTo(w, h);
        g.fill();
      };
      hill(112, "#8a9a8a", 1.2);
      if (i === 0) {
        g.fillStyle = "#6d5a48";
        g.beginPath();
        g.moveTo(108, 132);
        g.quadraticCurveTo(125, 90, 127, 28);
        g.quadraticCurveTo(130, 90, 148, 132);
        g.quadraticCurveTo(128, 104, 108, 132);
        g.fill();
        g.fillRect(116, 100, 24, 4);
        g.fillRect(121, 74, 14, 3);
      }
      if (i === 1) {
        g.fillStyle = "#3f7284";
        g.fillRect(0, 118, w, 74);
        for (let n = 0; n < 5; n++) {
          const x = 30 + n * 46,
            y = 112 + (n % 3) * 12;
          g.fillStyle = "#f4ead5";
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + 2, y - 36);
          g.lineTo(x + 19, y - 4);
          g.fill();
          g.fillStyle = "#6b3224";
          g.fillRect(x - 9, y, 28, 5);
        }
      }
      if (i === 2) {
        g.fillStyle = "#cdbb98";
        for (const [x, a, b] of [[92, 20, 52], [114, 34, 38], [150, 18, 58]]) g.fillRect(x, 124 - b, a, b + 12);
        g.fillStyle = "#4e5d6b";
        for (const [x, a, b] of [[92, 20, 52], [150, 18, 58]]) {
          g.beginPath();
          g.moveTo(x - 4, 124 - b);
          g.lineTo(x + a / 2, 92 - b);
          g.lineTo(x + a + 4, 124 - b);
          g.fill();
        }
      }
      if (i === 3) {
        g.fillStyle = "#b5402c";
        g.beginPath();
        g.ellipse(134, 58, 27, 32, 0, 0, 7);
        g.fill();
        g.fillStyle = "#edcf86";
        g.beginPath();
        g.ellipse(134, 58, 9, 32, 0, 0, 7);
        g.fill();
        g.fillStyle = "#5b3d22";
        g.fillRect(128, 98, 12, 8);
      }
      hill(140, "#5f7345", 1.7);
      hill(160, "#46582f", 2.3);
      for (let n = 0; n < 420; n++) {
        g.fillStyle = `hsla(${50 + rnd() * 60},45%,${22 + rnd() * 34}%,.35)`;
        g.fillRect(rnd() * w, 138 + rnd() * 54, 2 + rnd() * 7, 1 + rnd() * 3);
      }
    })
  );
  const text = (t, x, y, font, fill, align = "center") => {
    g.font = font;
    g.fillStyle = fill;
    g.textAlign = align;
    g.textBaseline = "middle";
    g.fillText(t, x, y);
  };
  within(0, 192, 768, 96, (w, h) => {
    g.fillStyle = "#7f1d22";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#e3bf74";
    g.lineWidth = 3;
    g.strokeRect(9, 9, w - 18, h - 18);
    text("CRÊPES  ·  GAUFRES  ·  MARRONS", w / 2, h / 2 + 2, "600 42px Didot, 'Bodoni 72', Georgia, serif", "#f3dfae");
  });
  within(768, 192, 256, 96, (w, h) => {
    g.fillStyle = "#f1e6cd";
    g.fillRect(0, 0, w, h);
    text("Chocolat chaud", w / 2, 34, "italic 30px Georgia, serif", "#6d2a1d");
    text("fait maison", w / 2, 68, "italic 22px Georgia, serif", "#8c5a3a");
  });
  within(0, 288, 256, 352, (w, h) => {
    g.fillStyle = "#262b29";
    g.fillRect(0, 0, w, h);
    for (let n = 0; n < 200; n++) {
      g.fillStyle = `rgba(235,235,225,${rnd() * 0.045})`;
      g.fillRect(rnd() * w, rnd() * h, 20 + rnd() * 60, 1 + rnd() * 5);
    }
    text("Crêpes", w / 2, 34, "italic 34px Georgia, serif", "#f3e9cd");
    const lines = [["Beurre & sucre", "3"], ["Citron", "3,5"], ["Chocolat", "4"], ["Caramel salé", "4,5"], ["Gaufre", "4"], ["Marrons chauds", "4"], ["Thé, café", "2"], ["Vin chaud", "4"]];
    lines.forEach(([a, b], i) => {
      text(a, 22, 78 + i * 33, "21px Georgia, serif", i % 3 === 2 ? "#e9c48a" : "#e8e6da", "left");
      text(b + " €", 236, 78 + i * 33, "21px Georgia, serif", "#e8e6da", "right");
    });
  });
  // The gardens' own plan, drawn from the same data as the paths.
  within(256, 288, 512, 256, (w, h) => {
    g.fillStyle = "#efe7d2";
    g.fillRect(0, 0, w, h);
    const k = 480 / (AREA.x1 - AREA.x0),
      X = (x) => 16 + (x - AREA.x0) * k,
      Z = (z) => 44 + (AREA.z1 - z) * k;
    g.fillStyle = "#a9bd84";
    g.fillRect(16, 44, 480, 200);
    g.strokeStyle = "#f8f1de";
    g.lineCap = g.lineJoin = "round";
    for (const { half, points } of strolls) {
      g.lineWidth = half * 2 * k + 1;
      g.beginPath();
      points.forEach(([x, z]) => g.lineTo(X(x), Z(z)));
      g.stroke();
    }
    g.fillStyle = "#f8f1de";
    g.fillRect(X(-20), 44, 40 * k, 200);
    for (const p of Object.values(PADS)) {
      g.beginPath();
      g.arc(X(p.x), Z(p.z), p.r * k, 0, 7);
      g.fill();
    }
    g.fillStyle = "#6fa3bd";
    g.beginPath();
    map.basin.forEach(([x, z]) => g.lineTo(X(x), Z(z)));
    g.fill();
    g.strokeStyle = "#6fa3bd";
    g.lineWidth = 2.4;
    g.beginPath();
    STREAM.forEach(([x, z]) => g.lineTo(X(x), Z(z)));
    g.stroke();
    g.beginPath();
    g.arc(X(POND.x), Z(POND.z), 7, 0, 7);
    g.fill();
    g.fillStyle = "#c5607c";
    for (const b of BEDS) g.fillRect(X(b.x) - 1.5, Z(b.z) - b.b * k, 3, 2 * b.b * k);
    g.fillStyle = "#557a3c";
    for (const [x, z] of map.trees)
      if (z < AREA.z1 && z > AREA.z0) {
        g.beginPath();
        g.arc(X(x), Z(z), 2.3, 0, 7);
        g.fill();
      }
    text("Jardins du Trocadéro", w / 2, 23, "600 24px Georgia, serif", "#26452f");
  });
  within(768, 288, 256, 256, (w, h) => {
    g.fillStyle = "#2b4a35";
    g.fillRect(0, 0, w, h);
    text("Platane commun", w / 2, 34, "600 24px Georgia, serif", "#f0e6c8");
    text("Platanus × hispanica", w / 2, 62, "italic 17px Georgia, serif", "#c9cfae");
    g.strokeStyle = "#dfe3c2";
    g.lineWidth = 2;
    g.beginPath();
    for (let n = 0; n <= 80; n++) {
      const a = (n / 80) * 6.283 - 1.57,
        r = 34 + 34 * (0.5 + 0.5 * Math.cos((a + 1.57) * 5)) ** 1.2 + 4 * Math.sin(a * 23);
      g.lineTo(w / 2 + Math.cos(a) * r, 150 + Math.sin(a) * r);
    }
    g.stroke();
    for (const a of [-1.57, -0.32, -2.82, 0.94, 2.2]) {
      g.beginPath();
      g.moveTo(w / 2, 168);
      g.lineTo(w / 2 + Math.cos(a) * 60, 150 + Math.sin(a) * 60);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(w / 2, 168);
    g.lineTo(w / 2 + 6, 236);
    g.stroke();
  });
  within(256, 544, 256, 96, (w, h) => {
    g.fillStyle = "#e8c04a";
    g.fillRect(0, 0, w, h);
    text("Aire de jeux", w / 2, 36, "700 30px 'Avenir Next', Verdana, sans-serif", "#24425a");
    text("de 3 à 10 ans", w / 2, 70, "500 20px 'Avenir Next', Verdana, sans-serif", "#24425a");
  });
  within(256, 640, 256, 96, (w, h) => {
    g.fillStyle = "#2b4a35";
    g.fillRect(0, 0, w, h);
    text("Pelouse autorisée", w / 2, h / 2, "26px Georgia, serif", "#f0e6c8");
  });
  // Picnic cloth: red and cream gingham with creases.
  within(512, 544, 256, 256, (w, h) => {
    g.fillStyle = "#efe5d2";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(160,28,32,.55)";
    for (let n = 0; n < 16; n += 2) {
      g.fillRect(n * 16, 0, 16, h);
      g.fillRect(0, n * 16, w, 16);
    }
    g.fillStyle = "rgba(60,40,30,.12)";
    for (const n of [64, 128, 192]) {
      g.fillRect(n, 0, 3, h);
      g.fillRect(0, n, w, 3);
    }
  });
  sheet = new THREE.CanvasTexture(c);
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.anisotropy = 8;
  return sheet;
}
