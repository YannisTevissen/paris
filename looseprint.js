import * as THREE from "./vendor/three.module.js";

// One sheet of drawings for all the loose things: woven seats, cardboard
// print, newspapers, chalk menus. Colour on one canvas, relief on another.
// Pure red is a stand-in: the shader swaps it for the colour of each copy.
const SIZE = 2048;
const TINT = "#ff0000";
const CELLS = {
  weave: [8, 8, 496, 496],
  marble: [520, 8, 496, 496],
  cardSide: [1032, 8, 496, 336],
  cardTop: [1544, 8, 496, 336],
  cardPlain: [1032, 360, 496, 144],
  crateLong: [1544, 360, 496, 248],
  crateShort: [1544, 624, 336, 248],
  crateFloor: [1032, 520, 336, 224],
  page: [8, 520, 336, 480],
  inside: [360, 520, 336, 480],
  pile: [712, 520, 304, 144],
  chalkA: [8, 1016, 336, 512],
  chalkB: [360, 1016, 336, 512],
  label: [712, 680, 304, 144],
  tin: [712, 840, 304, 176],
  football: [1032, 760, 496, 248],
  beachball: [1032, 1024, 496, 248],
  lattice: [712, 1032, 144, 496],
  wire: [872, 1032, 144, 144],
  canopy: [872, 1192, 144, 336],
  olive: [1032, 1288, 496, 496],
  bark: [1544, 888, 144, 336],
  soil: [1544, 1240, 496, 496],
  grip: [1704, 888, 96, 336],
  notice: [1816, 888, 216, 144],
  plate: [1816, 1048, 216, 80],
  mat: [8, 1544, 496, 368],
  cards: [520, 1544, 496, 368],
};
export const uvOf = (name) => {
  const [x, y, w, h] = CELLS[name];
  return [(x + 2) / SIZE, 1 - (y + h - 2) / SIZE, (w - 4) / SIZE, (h - 4) / SIZE];
};

let seed = 5;
const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const pick = (list) => list[Math.floor(rand() * list.length)];
const between = (a, b) => a + (b - a) * rand();
const grey = (v) => `rgb(${v},${v},${v})`;

function speckle(g, w, h, n, tones, size = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = pick(tones);
    g.fillRect(rand() * w, rand() * h, between(0.5, size), between(0.5, size));
  }
}
function blot(g, x, y, r, tone) {
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  f.addColorStop(0, tone);
  f.addColorStop(1, tone.replace(/[\d.]+\)$/, "0)"));
  g.fillStyle = f;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
}
// A paragraph as grey rules of uneven length: words nobody could read anyway.
function lines(g, x, y, w, n, step, tone) {
  g.fillStyle = tone;
  for (let i = 0; i < n; i++) {
    let at = x;
    const end = x + (i === n - 1 ? w * between(0.3, 0.8) : w);
    while (at < end - 3) {
      const word = Math.min(end - at, between(4, 17));
      g.fillRect(at, y + i * step, word, step * 0.42);
      at += word + 2.4;
    }
  }
}

const DRAW = {
  // Resin cane: over two, under two, with a chevron in the second colour.
  weave(g, h, W, H) {
    const s = W / 44;
    g.fillStyle = "#241a12";
    g.fillRect(0, 0, W, H);
    h.fillStyle = grey(20);
    h.fillRect(0, 0, W, H);
    for (let j = 0; j < 44; j++)
      for (let i = 0; i < 44; i++) {
        const over = (i + j) % 4 < 2,
          zig = Math.abs(((i + 200) % 16) - 8) + j,
          dark = over ? zig % 8 < 4 : (zig + 2) % 8 < 3;
        const x = i * s,
          y = j * s,
          k = 0.86 + rand() * 0.14;
        g.fillStyle = dark ? `rgb(${255 * k},0,0)` : `rgb(${236 * k},${222 * k},${190 * k})`;
        const f = over ? h.createLinearGradient(0, y, 0, y + s) : h.createLinearGradient(x, 0, x + s, 0);
        f.addColorStop(0, grey(60));
        f.addColorStop(0.5, grey(235));
        f.addColorStop(1, grey(60));
        h.fillStyle = f;
        for (const c of [g, h]) over ? c.fillRect(x, y + s * 0.1, s, s * 0.8) : c.fillRect(x + s * 0.1, y, s * 0.8, s);
      }
  },
  marble(g, h, W, H) {
    g.fillStyle = "#e4e0d7";
    g.fillRect(0, 0, W, H);
    h.fillStyle = grey(128);
    h.fillRect(0, 0, W, H);
    for (let i = 0; i < 60; i++) blot(g, rand() * W, rand() * H, between(30, 120), `rgba(${pick(["170,168,164", "214,206,190", "255,253,248"])},.13)`);
    for (let i = 0; i < 26; i++) {
      let x = rand() * W,
        y = rand() * H,
        a = 0.7 + rand() * 0.6;
      g.strokeStyle = `rgba(96,98,102,${between(0.06, 0.3)})`;
      g.lineWidth = between(0.4, 2.2);
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 26; k++) {
        a += between(-0.45, 0.45);
        x += Math.cos(a) * 13;
        y += Math.sin(a) * 13;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // Rings left by cups and glasses.
    for (const [x, y, r] of [[170, 190, 25], [186, 204, 25], [330, 290, 21], [250, 370, 31]]) {
      g.strokeStyle = "rgba(94,58,26,.3)";
      g.lineWidth = 2.4;
      g.beginPath();
      g.arc(x, y, r, rand() * 3, 5 + rand() * 1.8);
      g.stroke();
    }
  },
  cardSide(g, h, W, H) {
    cardboard(g, h, W, H);
    const ink = "rgba(48,34,24,.82)";
    g.strokeStyle = g.fillStyle = ink;
    g.lineWidth = 5;
    // This way up, keep dry, handle with care.
    for (const x of [58, 104]) {
      g.beginPath();
      g.moveTo(x, 292);
      g.lineTo(x, 232);
      g.moveTo(x - 15, 250);
      g.lineTo(x, 230);
      g.lineTo(x + 15, 250);
      g.stroke();
    }
    g.fillRect(34, 300, 94, 6);
    g.beginPath();
    g.arc(188, 262, 27, Math.PI, 0);
    g.closePath();
    g.fill();
    g.fillRect(186, 258, 4, 40);
    g.beginPath();
    g.moveTo(240, 232);
    g.lineTo(282, 232);
    g.quadraticCurveTo(280, 266, 263, 268);
    g.lineTo(263, 296);
    g.lineTo(276, 302);
    g.lineTo(246, 302);
    g.lineTo(259, 296);
    g.lineTo(259, 268);
    g.quadraticCurveTo(242, 266, 240, 232);
    g.fill();
    g.fillStyle = "#e9e6dc";
    g.fillRect(338, 206, 124, 92);
    lines(g, 346, 214, 88, 4, 8, "rgba(20,20,24,.8)");
    g.fillStyle = "#1c1c20";
    for (let x = 346; x < 452; x += between(2.4, 6)) g.fillRect(x, 254, between(1, 3), 34);
    blot(g, 90, 60, 60, "rgba(70,46,20,.2)");
    tape(g, h, W / 2 - 32, 0, 64, 78);
  },
  cardTop(g, h, W, H) {
    cardboard(g, h, W, H);
    g.fillStyle = "rgba(40,24,10,.75)";
    g.fillRect(0, H / 2 - 2, W, 4);
    h.fillStyle = grey(10);
    h.fillRect(0, H / 2 - 3, W, 6);
    tape(g, h, 0, H / 2 - 32, W, 64);
  },
  cardPlain: cardboard,
  crateLong: (g, h, W, H) => crate(g, h, W, H, 9),
  crateShort: (g, h, W, H) => crate(g, h, W, H, 6),
  crateFloor(g, h, W, H) {
    g.fillStyle = TINT;
    g.fillRect(0, 0, W, H);
    for (let x = 14; x < W - 20; x += 26) for (let y = 14; y < H - 20; y += 26) g.clearRect(x, y, 17, 17);
  },
  page(g, h, W, H) {
    paper(g, h, W, H);
    g.fillStyle = "#17171a";
    g.fillRect(20, 58, W - 40, 2);
    g.textAlign = "center";
    g.font = "700 38px Didot, 'Bodoni 72', Georgia, serif";
    g.fillText("La Gazette du Soir", W / 2, 46, W - 50);
    lines(g, 60, 66, W - 120, 1, 9, "rgba(20,20,24,.7)");
    lines(g, 22, 88, W - 60, 2, 30, "#1b1b1e");
    photo(g, 22, 158, 190, 132);
    lines(g, 22, 298, 190, 2, 7, "rgba(20,20,24,.65)");
    for (const x of [22, 121]) lines(g, x, 324, 91, 19, 7.4, "rgba(20,20,24,.62)");
    lines(g, 226, 160, 88, 41, 7.4, "rgba(20,20,24,.62)");
    fold(g, h, W, H);
  },
  inside(g, h, W, H) {
    paper(g, h, W, H);
    lines(g, 22, 24, 200, 1, 22, "#1b1b1e");
    for (const x of [22, 121, 220]) lines(g, x, 60, 91, 24, 7.4, "rgba(20,20,24,.6)");
    photo(g, 121, 250, 190, 116);
    lines(g, 22, 250, 91, 27, 7.4, "rgba(20,20,24,.6)");
    for (const x of [121, 220]) lines(g, x, 380, 91, 10, 7.4, "rgba(20,20,24,.6)");
    fold(g, h, W, H);
  },
  pile(g, h, W, H) {
    g.fillStyle = "#cfc9bb";
    g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 1.5) {
      const v = between(120, 235);
      g.fillStyle = `rgba(${v},${v * 0.97},${v * 0.9},.7)`;
      g.fillRect(0, y, W, 1.2);
      h.fillStyle = grey(between(70, 200));
      h.fillRect(0, y, W, 1.4);
    }
  },
  chalkA: (g, h, W, H) => chalk(g, h, W, H, "Menu", ["Soupe à l'oignon", "Œuf mayonnaise", "Croque-monsieur", "Tarte aux pommes"]),
  chalkB: (g, h, W, H) => chalk(g, h, W, H, "Café", ["Expresso", "Noisette", "Crème", "Chocolat chaud", "Thé à la menthe"]),
  label(g, h, W, H) {
    g.fillStyle = "#ece5d2";
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "#8a6a2e";
    g.lineWidth = 3;
    g.strokeRect(86, 10, 132, H - 20);
    g.fillStyle = TINT;
    g.fillRect(92, 88, 120, 14);
    g.fillStyle = "#2a2320";
    g.textAlign = "center";
    g.font = "italic 30px Didot, Georgia, serif";
    g.fillText("Cuvée du Pont", 152, 60, 112);
    lines(g, 112, 110, 80, 2, 8, "rgba(30,24,20,.75)");
  },
  tin(g, h, W, H) {
    g.fillStyle = TINT;
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#f3efe6";
    for (const x of [76, 228]) {
      g.beginPath();
      g.moveTo(x - 44, 150);
      g.bezierCurveTo(x - 60, 70, x + 10, 100, x + 6, 24);
      g.bezierCurveTo(x + 48, 62, x + 60, 110, x + 40, 150);
      g.fill();
    }
    g.fillStyle = "rgba(20,20,24,.75)";
    g.fillRect(0, 0, W, 5);
    lines(g, 128, 40, 44, 11, 9, "rgba(255,255,255,.75)");
  },
  football: (g, h, W, H) => globe(g, h, W, H, panels),
  beachball: (g, h, W, H) => globe(g, h, W, H, gores),
  lattice(g, h, W, H) {
    g.strokeStyle = TINT;
    const rung = (y) => {
      g.lineWidth = 11;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    };
    g.lineWidth = 24;
    g.strokeRect(0, -20, W, H + 40);
    for (let y = 0; y <= H; y += 62) {
      rung(y);
      g.lineWidth = 9;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y + 62);
      g.moveTo(W, y);
      g.lineTo(0, y + 62);
      g.stroke();
    }
  },
  wire(g, h, W, H) {
    g.strokeStyle = "#c9c9c9";
    g.lineWidth = 5;
    for (let i = 0; i <= 8; i++) {
      g.beginPath();
      g.moveTo((i * W) / 8, 0);
      g.lineTo((i * W) / 8, H);
      g.stroke();
    }
    for (const y of [2, H / 2, H - 2]) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }
  },
  // One gore of a parasol: faded along the top, stained at the hem.
  canopy(g, h, W, H) {
    g.fillStyle = TINT;
    g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(255,255,255,.1)";
    g.fillRect(0, 0, W, H * 0.7);
    speckle(g, W, H, 1600, ["rgba(0,0,0,.07)", "rgba(255,255,255,.06)"], 3);
    for (let i = 0; i < 8; i++) blot(g, rand() * W, between(0.5, 1) * H, between(10, 34), "rgba(60,48,30,.14)");
    for (const x of [0, W - 4]) {
      g.fillStyle = "rgba(0,0,0,.25)";
      g.fillRect(x, 0, 4, H);
      h.fillStyle = grey(210);
      h.fillRect(x, 0, 4, H);
    }
    g.fillStyle = "rgba(0,0,0,.22)";
    g.fillRect(0, H - 40, W, 2);
  },
  // A spray of narrow leaves, silver underneath.
  olive(g, h, W, H) {
    for (let t = 0; t < 9; t++) {
      let x = W / 2 + between(-40, 40),
        y = H - 10,
        a = -Math.PI / 2 + (t - 4) * 0.24;
      const steps = 22;
      for (let i = 0; i < steps; i++) {
        const nx = x + Math.cos(a) * 20,
          ny = y + Math.sin(a) * 20;
        a += between(-0.11, 0.11);
        g.strokeStyle = "#5b513c";
        g.lineWidth = 3.6 - (3 * i) / steps;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(nx, ny);
        g.stroke();
        x = nx;
        y = ny;
        if (i < 3) continue;
        for (const s of [-1, 1]) leaf(g, x, y, a + s * between(0.5, 1), between(30, 46), rand() < 0.3);
        if (rand() < 0.07) {
          g.fillStyle = pick(["#3a3a24", "#5e6330", "#2c2028"]);
          g.beginPath();
          g.ellipse(x + 6, y + 6, 6, 8, a, 0, 7);
          g.fill();
        }
      }
    }
  },
  bark(g, h, W, H) {
    g.fillStyle = "#7d7360";
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {
      const x = rand() * W,
        y = rand() * H,
        l = between(14, 70);
      g.fillStyle = pick(["rgba(40,34,26,.4)", "rgba(168,158,136,.35)", "rgba(96,104,74,.25)"]);
      g.fillRect(x, y, between(1.5, 6), l);
      h.fillStyle = grey(between(30, 230));
      h.fillRect(x, y, 3, l);
    }
  },
  // Potting soil with a torn edge, for the spill as well as the pot.
  soil(g, h, W, H) {
    const c = W / 2;
    for (let i = 0; i < 9000; i++) {
      const a = rand() * 7,
        reach = 0.62 + 0.2 * Math.sin(a * 3 + 1) + 0.12 * Math.sin(a * 7),
        r = Math.sqrt(rand()) * c * reach * (rand() < 0.06 ? 1.18 : 1);
      const x = c + Math.cos(a) * r,
        y = c + Math.sin(a) * r,
        s = between(1.2, 6);
      const v = between(0.55, 1.25);
      g.fillStyle = `rgb(${62 * v},${44 * v},${30 * v})`;
      h.fillStyle = grey(between(40, 240));
      for (const k of [g, h]) {
        k.beginPath();
        k.ellipse(x, y, s, s * 0.7, a, 0, 7);
        k.fill();
      }
    }
  },
  grip(g, h, W, H) {
    g.fillStyle = "#26282a";
    g.fillRect(0, 0, W, H);
    speckle(g, W, H, 5000, ["#3a3c3e", "#17181a", "#4b4c4c"], 2);
    speckle(h, W, H, 6000, [grey(60), grey(220)], 2.4);
    g.fillStyle = TINT;
    for (let y = 40; y < H; y += 82) g.fillRect(12, y, W - 24, 9);
  },
  notice(g, h, W, H) {
    g.fillStyle = "#e6e5de";
    g.fillRect(0, 0, W, H);
    g.fillStyle = TINT;
    g.fillRect(0, 0, W, 34);
    g.strokeStyle = "#3b3d3c";
    g.lineWidth = 7;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.arc(56, 86, 25, i * 2.094 + 0.2, i * 2.094 + 1.75);
      g.stroke();
    }
    lines(g, 104, 52, 94, 8, 10, "rgba(40,42,42,.8)");
  },
  plate(g, h, W, H) {
    g.fillStyle = "#efeee8";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#24282b";
    g.font = "700 54px Helvetica, Arial, sans-serif";
    g.textAlign = "center";
    g.fillText("41 706", W / 2, 59);
  },
  mat(g, h, W, H) {
    g.fillStyle = "#27405f";
    g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 3) {
      g.fillStyle = y % 6 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.12)";
      g.fillRect(0, y, W, 2);
    }
    g.strokeStyle = "#d9d2bd";
    g.lineWidth = 9;
    g.strokeRect(20, 20, W - 40, H - 40);
    speckle(g, W, H, 900, ["rgba(200,190,170,.3)"], 3);
  },
  // Postcards of nowhere in particular.
  cards(g, h, W, H) {
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        g.save();
        g.translate((i * W) / 4, (j * H) / 4);
        photo(g, 3, 3, W / 4 - 6, H / 4 - 6, `hsl(${between(10, 240)},45%,60%)`);
        g.restore();
      }
  },
};

function cardboard(g, h, W, H) {
  g.fillStyle = "#b08a5b";
  g.fillRect(0, 0, W, H);
  // The flutes show through the liner.
  for (let x = 0; x < W; x += 6) {
    g.fillStyle = "rgba(70,44,18,.055)";
    g.fillRect(x, 0, 2.5, H);
    h.fillStyle = grey(146);
    h.fillRect(x, 0, 3, H);
  }
  for (let i = 0; i < 20; i++) blot(g, rand() * W, rand() * H, between(20, 90), pick(["rgba(84,56,26,.12)", "rgba(222,190,144,.14)"]));
  speckle(g, W, H, 1500, ["rgba(70,44,20,.25)", "rgba(230,205,165,.25)"], 2.5);
  for (let i = 0; i < 9; i++) {
    g.strokeStyle = "rgba(236,214,178,.4)";
    g.lineWidth = between(0.6, 1.6);
    g.beginPath();
    const x = rand() * W,
      y = rand() * H;
    g.moveTo(x, y);
    g.lineTo(x + between(-70, 70), y + between(-30, 30));
    g.stroke();
  }
}
function tape(g, h, x, y, w, l) {
  g.fillStyle = "rgba(146,102,52,.62)";
  g.fillRect(x, y, w, l);
  for (let i = 0; i < 16; i++) {
    g.fillStyle = "rgba(255,236,200,.13)";
    g.fillRect(x + rand() * w, y + rand() * l, between(6, 40), 1.4);
  }
  h.fillStyle = grey(140);
  h.fillRect(x, y, w, l);
}
// Moulded sides: slots between ribs, and a hole for the hand.
function crate(g, h, W, H, n) {
  g.fillStyle = TINT;
  g.fillRect(0, 0, W, H);
  h.fillStyle = grey(110);
  h.fillRect(0, 0, W, H);
  const s = (W - 28) / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 3; j++) {
      const x = 14 + i * s + 6,
        y = 74 + j * 54;
      g.clearRect(x, y, s - 12, 40);
      h.fillStyle = grey(200);
      h.fillRect(x - 3, y - 3, s - 6, 46);
    }
  for (let i = 0; i <= n; i++) {
    h.fillStyle = grey(235);
    h.fillRect(11 + i * s, 60, 6, H - 60);
  }
  g.save();
  g.globalCompositeOperation = "destination-out";
  g.beginPath();
  g.roundRect(W / 2 - 62, 18, 124, 38, 18);
  g.fill();
  g.restore();
}
function paper(g, h, W, H) {
  g.fillStyle = "#d9d4c6";
  g.fillRect(0, 0, W, H);
  speckle(g, W, H, 900, ["rgba(120,110,90,.12)", "rgba(255,255,255,.2)"], 2);
}
const fold = (g, h, W, H) => {
  g.fillStyle = "rgba(70,62,50,.22)";
  g.fillRect(0, H / 2 - 1, W, 2.4);
  h.fillStyle = grey(70);
  h.fillRect(0, H / 2 - 2, W, 4);
};
// A sky, a skyline, a road: enough of a picture at arm's length.
function photo(g, x, y, w, h, tone = "#8c8d8c") {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = tone;
  g.fillRect(x, y, w, h);
  g.fillStyle = "rgba(255,255,255,.4)";
  g.fillRect(x, y, w, h * 0.45);
  for (let i = 0; i < 16; i++) {
    const t = between(0.1, 0.42) * h;
    g.fillStyle = `rgba(26,26,32,${between(0.25, 0.75)})`;
    g.fillRect(x + (i / 16) * w, y + h * 0.72 - t, w / 15, t);
  }
  g.fillStyle = "rgba(20,20,26,.5)";
  g.fillRect(x, y + h * 0.72, w, h * 0.28);
  g.restore();
}
function chalk(g, h, W, H, title, list) {
  g.fillStyle = "#23272a";
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 24; i++) blot(g, rand() * W, rand() * H, between(30, 110), "rgba(196,200,200,.055)");
  g.textAlign = "center";
  g.fillStyle = "#e9e5da";
  g.font = "700 64px 'Snell Roundhand', 'Brush Script MT', cursive";
  g.fillText(title, W / 2, 86);
  g.strokeStyle = "rgba(233,229,218,.7)";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(90, 112);
  g.quadraticCurveTo(W / 2, 128, W - 90, 110);
  g.stroke();
  g.font = "31px 'Chalkduster', 'Bradley Hand', 'Segoe Print', cursive";
  list.forEach((text, i) => {
    g.fillStyle = i % 2 ? "#e9e5da" : "#f0d9a0";
    g.save();
    g.translate(W / 2, 178 + i * (290 / list.length));
    g.rotate(between(-0.02, 0.02));
    g.fillText(text, 0, 0, W - 50);
    g.restore();
  });
  g.fillText("~", W / 2, H - 34);
}
function leaf(g, x, y, a, l, pale) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  const v = between(0.8, 1.2);
  g.fillStyle = pale ? `rgb(${150 * v},${160 * v},${132 * v})` : `rgb(${88 * v},${104 * v},${66 * v})`;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(l * 0.45, -l * 0.17, l, 0);
  g.quadraticCurveTo(l * 0.45, l * 0.17, 0, 0);
  g.fill();
  g.strokeStyle = "rgba(200,206,176,.5)";
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(l, 0);
  g.stroke();
  g.restore();
}
// Balls are drawn as globes, one direction per pixel.
function globe(g, h, W, H, look) {
  const a = g.createImageData(W, H),
    b = h.createImageData(W, H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const u = (i / W) * Math.PI * 2,
        v = (j / H) * Math.PI,
        [r, k, m, z] = look([-Math.cos(u) * Math.sin(v), Math.cos(v), Math.sin(u) * Math.sin(v)], u),
        n = 4 * (j * W + i);
      a.data.set([r, k, m, 255], n);
      b.data.set([z, z, z, 255], n);
    }
  const [x, y] = [g.canvas.at, g.canvas.top];
  g.putImageData(a, x, y);
  h.putImageData(b, x, y);
}
const GOLD = (1 + Math.sqrt(5)) / 2;
const PENTAGONS = [-1, 1].flatMap((s) => [-1, 1].flatMap((t) => [[0, s, t * GOLD], [s, t * GOLD, 0], [t * GOLD, 0, s]])).map((p) => p.map((v) => v / Math.hypot(1, GOLD)));
const HEXAGONS = [
  ...[-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => [a, b, c]))),
  ...[-1, 1].flatMap((s) => [-1, 1].flatMap((t) => [[0, s / GOLD, t * GOLD], [s / GOLD, t * GOLD, 0], [t * GOLD, 0, s / GOLD]])),
].map((p) => p.map((v) => v / Math.sqrt(3)));
function panels(d) {
  const at = (list, k) => list.map((p) => (p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) * k).sort((a, b) => b - a);
  const [five] = at(PENTAGONS, 0.974), // They sit a little further out.
    [six, next] = at(HEXAGONS, 1);
  const edge = five > six ? five - six : six - Math.max(five, next),
    seam = Math.min(1, edge / 0.011);
  const tone = (five > six ? 34 : 226) * (0.5 + 0.5 * seam);
  return [tone, tone, tone * 0.97, 110 + 60 * Math.min(1, edge / 0.03)];
}
const GORES = [[240, 236, 226], [214, 52, 44], [240, 236, 226], [34, 104, 176], [240, 236, 226], [240, 186, 44]];
function gores(d, u) {
  const t = (u / (Math.PI * 2)) * 6,
    f = t % 1,
    cap = Math.abs(d[1]) > 0.965;
  const c = cap ? [240, 236, 226] : GORES[Math.floor(t) % 6],
    seam = cap ? 1 : Math.min(1, (Math.min(f, 1 - f) * Math.hypot(d[0], d[2])) / 0.02);
  return [...c.map((v) => v * (0.75 + 0.25 * seam)), 120 + 80 * seam];
}

export function looseSheet() {
  const [colour, relief] = [0, 1].map(() => {
    const c = document.createElement("canvas");
    c.width = c.height = SIZE;
    return c.getContext("2d", { willReadFrequently: true });
  });
  relief.fillStyle = grey(128);
  relief.fillRect(0, 0, SIZE, SIZE);
  for (const [name, [x, y, w, h]] of Object.entries(CELLS)) {
    for (const g of [colour, relief]) {
      Object.assign(g.canvas, { at: x, top: y });
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      g.translate(x, y);
    }
    DRAW[name](colour, relief, w, h);
    for (const g of [colour, relief]) g.restore();
  }
  const texture = (g, srgb) => {
    const t = new THREE.CanvasTexture(g.canvas);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: texture(colour, true), bumpMap: texture(relief) };
}
