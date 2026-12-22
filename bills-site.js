import {
  W, H, SANS, DIDONE, SLAB, lerp, step, dice,
  speck, cloud, ink, film, crayon, screen, flat, shape, line, brush,
  type,
} from "./press.js";
// Four bills for the owner's own pages, from four studios that never met.
const TAU = Math.PI * 2;
const CLARENDON = `Superclarendon,${SLAB}`;

// `type` to a measure. Where a font is missing the size gives way, not the letters.
function set(g, text, x, y, size, o) {
  g.save();
  g.font = `${o.style || ""} ${o.weight || 400} ${size}px ${o.font || SANS}`;
  const k = o.width / g.measureText(text).width;
  g.restore();
  type(g, text, x, y, (size * k) / Math.max(0.92, Math.min(1.08, k)), o);
}
// Fat capitals cut with a knife, 100 units tall, evenodd: no phone carries such a font.
const FAT = {
  O: [68, "M34-2C60-2 68 12 68 32V68C68 90 58 102 34 102S0 90 0 68V32C0 12 10-2 34-2ZM34 18C28 18 26 22 26 30V70C26 78 28 82 34 82S42 78 42 70V30C42 22 40 18 34 18Z"],
  U: [68, "M0 0H26V70C26 78 28 82 34 82S42 78 42 70V0H68V68C68 90 58 102 34 102S0 90 0 68Z"],
  V: [74, "M0 0H27L37 64 47 0H74L52 100H22Z"],
  E: [55, "M0 0H54V21H26V38H50V59H26V79H55V100H0Z"],
  R: [70, "M0 0H36C58 0 68 10 68 30C68 44 63 52 54 56C64 60 67 68 67 80V92Q67 98 70 100H43Q41 96 41 90V78Q41 67 32 67H26V100H0ZM26 20V47H32Q42 47 42 33T32 20Z"],
  T: [66, "M0 0H66V22H46V100H20V22H0Z"],
  "É": [55, "M0 0H54V21H26V38H50V59H26V79H55V100H0ZM14-8 30-32H57L36-8Z"],
  I: [26, "M0 0H26V100H0Z"],
  D: [68, "M0 0H32C58 0 68 10 68 32V68C68 90 58 100 32 100H0ZM26 20V80H31Q42 80 42 69V31Q42 20 31 20Z"],
  P: [68, "M0 0H36C58 0 68 11 68 33S58 66 36 66H26V100H0ZM26 20V46H32Q42 46 42 33T32 20Z"],
  Q: [70, "M34-2C60-2 68 12 68 32V68C68 78 66 86 62 91L73 103 59 116 46 101Q41 102 34 102C10 102 0 90 0 68V32C0 12 10-2 34-2ZM34 18C28 18 26 22 26 30V70C26 78 28 82 34 82S42 78 42 70V30C42 22 40 18 34 18Z"],
  S: [66, "M65 35H40V29C40 21 38 18 33 18S26 21 26 27C26 35 31 38 43 45C60 55 67 62 67 76C67 94 56 102 34 102S0 92 0 71V64H25V72C25 80 28 82 34 82S41 79 41 74C41 66 37 62 24 55C8 46 0 39 0 26C0 8 11-2 34-2S65 8 65 28Z"],
  C: [66, "M66 40H41V30C41 21 39 18 34 18S26 21 26 30V70C26 79 28 82 34 82S41 79 41 70V58H66V68C66 91 57 102 34 102S0 91 0 68V32C0 9 11-2 34-2S66 9 66 32Z"],
  H: [68, "M0 0H26V38H42V0H68V100H42V60H26V100H0Z"],
  L: [52, "M0 0H26V79H52V100H0Z"],
  M: [90, "M0 0H34L45 50 56 0H90V100H65V42L53 100H37L25 42V100H0Z"],
  A: [74, "M22 0H52L74 100H47L45 83H29L27 100H0ZM37 26L32 64H42Z"],
  G: [68, "M67 35H42V30C42 21 40 18 34 18S26 21 26 30V70C26 79 28 82 34 82S42 79 42 70V64H34V46H68V100H52L49 91Q42 102 28 102C9 102 0 90 0 68V32C0 9 11-2 34-2S67 9 67 30Z"],
  F: [52, "M0 0H52V21H26V40H48V61H26V100H0Z"],
  1: [42, "M20 0H42V100H16V33Q10 36 0 37V18Q15 14 20 0Z"],
  2: [62, "M0 37V30C0 8 10-2 31-2S62 8 62 28C62 46 51 57 30 79H62V100H0V82C27 54 37 41 37 28C37 21 35 18 31 18S25 21 25 29V37Z"],
  3: [63, "M0 33V28C0 8 10-2 31-2S62 7 62 25C62 37 58 44 49 48C59 52 63 60 63 73C63 93 53 102 31 102S0 92 0 71V64H25V72C25 79 27 82 31 82S37 79 37 72C37 62 33 59 22 59V40C33 40 37 38 37 28C37 21 35 18 31 18S25 21 25 28V33Z"],
  0: [64, "M32-2C56-2 64 12 64 32V68C64 90 55 102 32 102S0 90 0 68V32C0 12 9-2 32-2ZM32 18C27 18 25 22 25 30V70C25 78 27 82 32 82S39 78 39 70V30C39 22 37 18 32 18Z"],
  9: [63, "M0 32C0 9 10-2 31-2S63 9 63 32V64C63 91 53 102 30 102C10 102 1 93 1 74H26C26 80 27 83 31 83S38 79 38 70V60Q33 65 24 65C7 65 0 54 0 38ZM31 17C27 17 25 20 25 27V39C25 46 27 49 31 49S38 46 38 39V27C38 20 35 17 31 17Z"],
  "+": [54, "M17 28H37V46H54V65H37V83H17V65H0V46H17Z"],
  ":": [26, "M0 22H26V48H0ZM0 74H26V100H0Z"],
  "?": [62, "M18 70V64C18 52 24 47 30 41C35 36 37 33 37 27C37 21 35 18 31 18S25 21 25 28V35H0V28C0 8 9-2 31-2S62 8 62 27C62 40 56 46 50 52C44 58 43 61 43 65V70ZM17 77H43V100H17Z"],
  " ": [24, ""],
};

// Swiss school. Each step is a little smaller than the last, until there are none.
function site(g) {
  const paper = "#f4f0e7",
    red = "#dd2c12",
    black = "#14120e",
    base = 818,
    thick = 26,
    R = 104,
    turn = 756,
    flight = [[-90, 262], [66, 262]],
    ramp = [];
  let [x, y] = flight[1];
  for (let t = 114; t > 5; t *= 0.73) {
    y += t * 0.84;
    flight.push([x, y]);
    x += t * 0.96;
    flight.push([x, y]);
  }
  const foot = [turn, base - thick / 2],
    p1 = [x + 125, y + 109],
    p2 = [turn - 170, foot[1]];
  for (let i = 0; i <= 60; i++) {
    const u = i / 60,
      v = 1 - u;
    ramp.push([0, 1].map((a) => v ** 3 * [x, y][a] + 3 * v * v * u * p1[a] + 3 * v * u * u * p2[a] + u ** 3 * foot[a]));
  }
  flat(g, paper);
  // Raking light: treads white, risers black, and the slope a screen in between.
  const back = (i, [px, py]) => {
    const d = 1 - step(0.2, 1, i / 60);
    return `${px + 70 * d} ${py - 50 * d}`;
  };
  const slope = new Path2D(`M${ramp.map((p) => p.join(" ")).join("L")}L${ramp.map((p, i) => back(i, p)).reverse().join("L")}Z`);
  shape(g, "#ffffff", slope);
  g.save();
  g.clip(slope);
  screen(g, black, [x, y - 60, 330, 330], (px) => 0.62 * (1 - step(x - 40, x + 170, px)), { pitch: 8.5, angle: 0.62 });
  g.restore();
  for (let i = 1; i < flight.length; i++) {
    const [ax, ay] = flight[i - 1],
      [bx, by] = flight[i];
    shape(g, i % 2 ? "#ffffff" : black, `M${ax} ${ay}L${bx} ${by}l70-50L${ax + 70} ${ay - 50}Z`);
  }
  // The whole monument, drawn out into one line, which turns and underlines.
  shape(g, red, `M${flight.concat(ramp).map((p) => p.join(" ")).join("L")}V${base + thick / 2}H-90Z`);
  line(g, red, thick, `M${turn - 1} ${base}A${R} ${R} 0 0 1 ${turn} ${base + 2 * R}H46`, "butt");
  [["SANS UNE", 643], ["SEULE", 412], ["MARCHE", 559]].forEach(([t, width], i) => type(g, t, 851, 138 + i * 115, 128, { weight: 700, align: "right", width, color: black, track: -2 }));
  type(g, "(Contrairement", 46, 722, 46, { weight: 700, width: 332, color: "#ffffff" });
  type(g, "au Trocadéro.)", 46, 776, 46, { weight: 700, width: 316, color: "#ffffff" });
  type(g, "yannistevissen.fr", 43, 957, 97, { weight: 700, width: 778, color: black });
  type(g, "Entrée libre.", 46, 1126, 34, { weight: 700, color: black });
  type(g, "De plain-pied.", 450, 1126, 34, { weight: 700, align: "center", color: black });
  type(g, "Ouvert la nuit.", 851, 1126, 34, { weight: 700, align: "right", color: black });
  // Both wheels stay on the ground.
  const z = 1.12,
    rear = ramp[27],
    front = ramp.find(([px, py]) => Math.hypot(px - rear[0], py - rear[1]) > 88 * z && px > rear[0]);
  g.save();
  g.translate(...rear);
  g.rotate(Math.atan2(front[1] - rear[1], front[0] - rear[0]));
  g.scale(z, z);
  chair(g, black, red, paper);
  g.restore();
  film(g, 0.1, "#000000", "overlay", 1.4);
}
// The power chair of the game in profile, going right, on the
// ground from the origin to 88 further on. Whoever is in it is enjoying the slope.
function chair(g, color, coat, gap) {
  const disc = (x, y, r, c) => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  };
  const shell = "M-36-34C-40-60-22-70 2-70H48C74-70 92-56 98-38L88-26H-26Z",
    seat = "M-22-76H58Q68-76 68-87Q66-98 56-98L-8-102C-20-138-30-172-38-206C-42-224-62-222-64-206C-62-158-52-112-38-84Q-33-76-22-76Z",
    leg = "M0-116H50Q62-116 66-106L90-64",
    shoe = "M76-62L106-66C110-58 126-57 136-50Q140-46 138-41H82Z",
    chest = "M-22-102C-26-132-38-150-36-174C-33-196 0-198 8-178C16-154 20-128 18-102Z",
    far = "M-2-180L44-216L62-274",
    near = "M-22-180L-52-226L-46-286";
  const rider = (c, grow) => {
    line(g, c, 32 + grow, leg);
    line(g, c, 17 + grow, far);
    line(g, c, 19 + grow, near);
    for (const d of [shoe, chest]) {
      if (grow) line(g, c, grow, d);
      shape(g, c, d);
    }
    disc(-4, -217, 23 + grow / 2, c);
  };
  shape(g, color, seat);
  line(g, color, 8, "M82-60L98-33H135");
  rider(gap, 9);
  shape(g, color, shell);
  rider(coat, 0);
  g.beginPath();
  g.arc(-4, -217, 27, 0.55, 2.2);
  g.strokeStyle = gap;
  g.lineWidth = 6;
  g.stroke();
  line(g, gap, 17, "M-22-128H46");
  line(g, color, 10, "M-24-128H46");
  // Scarf, a good second behind.
  shape(g, coat, "M-10-204C-44-204-62-190-90-200C-108-206-122-200-138-188C-120-186-112-178-96-176C-66-172-42-186-8-182Z");
  shape(g, color, "M36-137H60V-152H66V-130H36Z");
  disc(63, -155, 6.5, color);
  // Driven from the front: the big wheel leads, the caster follows.
  disc(-6, -18, 24, gap);
  disc(-6, -18, 18, color);
  disc(-6, -18, 6, gap);
  disc(60, -36, 43, gap);
  disc(60, -36, 36, color);
  for (let i = 0; i < 5; i++) {
    g.save();
    g.translate(60, -36);
    g.rotate((i / 5) * TAU);
    shape(g, gap, "M-7-9H-2V-25H-7ZM2-9H7V-25H2Z");
    g.restore();
  }
}

// Capitals drawn with flared stems, 100 units tall, for the pharmacy bill.
const FLARED = {
  U: [75, "M0 0C4 30 2 50 3 66C4 90 18 101 38 101C60 101 72 88 72 64C72 44 71 24 75 0H57C59 26 59 46 58 66C57 80 50 86 41 86C30 86 26 78 26 64C26 44 25 26 28 0Z"],
  P: [65, "M2 0C6 34 6 66 1 100H29C25 84 25 72 25 62C52 66 66 50 65 30C64 8 46-2 2 0ZM25 14C38 12 44 20 43 32C42 45 36 50 25 48Z"],
  T: [74, "M0-2C20 3 52 3 74-2L71 20C62 15 54 14 49 14C46 44 47 70 52 100H22C27 70 27 44 25 14C18 14 10 16 3 20Z"],
  O: [83, "M41-2C70-2 83 20 83 50C83 82 68 102 41 102C14 102-1 82-1 50C-1 20 12-2 41-2ZM42 14C30 14 25 28 25 50C25 74 31 87 42 87C53 87 59 74 59 50C59 28 53 14 42 14Z"],
  C: [72, "M70 28C66 8 56-2 40-2C14-2-1 20-1 50C-1 82 14 102 40 102C58 102 68 90 72 72L56 68C53 80 49 86 42 86C31 86 25 74 25 50C25 28 30 14 41 14C49 14 52 20 54 32Z"],
  R: [76, "M2 0C6 34 6 66 1 100H29C25 84 25 74 25 62C38 62 40 80 48 100H78C66 84 62 62 50 57C62 50 65 42 65 29C64 8 46-2 2 0ZM25 14C38 12 43 18 43 30C43 43 36 47 25 46Z"],
  E: [58, "M2 0C6 34 6 66 1 100L56 102L59 80C50 85 38 86 26 85C25 76 25 66 26 57C34 56 42 57 50 60V41C42 44 34 45 26 44C25 34 25 24 26 15C36 14 46 15 55 20L53-2Z"],
};
function flared(text, x, y, width, height, gap = 9) {
  const set = [...text].map((c) => FLARED[c]),
    s = width / (set.reduce((a, [w]) => a + w + gap, -gap)),
    path = new Path2D();
  let at = 0;
  for (const [w, d] of set) {
    path.addPath(new Path2D(d), new DOMMatrix([s, 0, 0, height / 100, x + at * s, y]));
    at += w + gap;
  }
  return path;
}

// Colour lithograph on a night ground, the way pharmacies advertised in 1910.
// The remedy is a report, so what comes out of the bottle is a reader.
function uptocure(g) {
  const c = {
    night: "#0a1b21",
    mint: "#8ef0c9",
    sky: "#7dd8f0",
    foam: "#e6fff3",
    jade: "#2f9a86",
    pine: "#0f4a4b",
    cream: "#fbf1d8",
    tan: "#c3ac7f",
    amber: "#f3a73c",
    rust: "#cf5a2a",
    brick: "#a83c12",
  };
  flat(g, c.night);
  crayon(g, "#17464f", [70, 300, 760, 530], (x, y) => 0.8 - Math.hypot((x - 450) / 400, (y - 600) / 300) * 0.74);
  // One endless page, folded like a banderole: down in front of the reader's
  // hand, away behind the tail, up again on the far side for the last notes.
  const papers = (page) => {
    for (let i = 0; i < page.length - 1; i++) {
      const [ax, ay, au, av] = page[i],
        [bx, by, bu, bv] = page[i + 1];
      g.lineWidth = 1.2;
      g.strokeStyle = g.fillStyle = (bx - ax) * (av + bv) < (by - ay) * (au + bu) ? c.cream : c.tan;
      const q = new Path2D(`M${ax - au} ${ay - av}L${ax + au} ${ay + av}L${bx + bu} ${by + bv}L${bx - bu} ${by - bv}Z`);
      g.fill(q);
      g.stroke(q);
    }
  };
  const near = scroll([[228, 374, 70, -8], [204, 318, 76, -10], [172, 334, 80, -4], [162, 430, 82, 2], [148, 550, 82, 9], [134, 654, 80, 22], [150, 742, 80, 44]]),
    away = scroll([[783, 735, -59, 35], [798, 690, -60, 22], [807, 622, -62, 8], [798, 556, -62, -2], [782, 506, -60, -12]]),
    back = new Path2D("M70 698L230 786C320 816 410 760 500 768C590 776 660 802 724 770L842 700C760 716 650 672 550 680C440 688 340 720 200 700Z");
  shape(g, c.tan, back);
  g.save();
  g.clip(back);
  crayon(g, "#8f7a50", [200, 670, 560, 140], (x, y) => 0.95 - Math.min(Math.hypot((x - 500) / 130, (y - 716) / 90), Math.abs(x - 236) / 60, Math.abs(x - 722) / 60));
  g.restore();
  bottle(g, c);
  // Smoke: out of the neck, one swing of the hips, then a chest and shoulders.
  const body = new Path2D("M428 780C428 752 456 744 468 726C482 704 454 690 424 676C376 654 338 628 342 584C346 548 392 536 452 536C520 536 556 552 562 590C568 634 572 668 552 700C530 734 472 742 472 780Z");
  const armL = brush([[450, 590], [360, 594], [292, 572], [270, 524], [284, 470]], (t) => lerp(100, 38, t ** 0.7)),
    armR = brush([[460, 590], [566, 598], [646, 576], [676, 520], [682, 466]], (t) => lerp(104, 38, t ** 0.7));
  smoke(g, armL, c, [240, 450, 220, 200], (x, y) => (y - 562 + (330 - x) * 0.32) / 46);
  smoke(g, armR, c, [450, 450, 270, 200], (x, y) => (y - 566 - (x - 580) * 0.3) / 46);
  g.save();
  g.clip(new Path2D("M0 0H900V754H512Q450 768 388 754H0Z"));
  smoke(g, body, c, [330, 530, 250, 250], (x, y) => (x - 452 - 56 * step(620, 706, y) + 56 * step(706, 752, y)) / lerp(112, 34, step(600, 715, y)) - 0.5 * step(600, 540, y));
  for (const [w, ...pts] of [[8, [474, 746], [512, 724], [532, 696], [530, 656]], [5.5, [496, 748], [532, 726], [551, 696], [552, 664]]])
    shape(g, c.foam, brush(pts, (t) => w * Math.sin(Math.PI * t) + 0.4));
  g.restore();
  line(g, c.mint, 20, "M296 424Q288 392 236 390");
  papers(near);
  papers(away);
  let run = 0;
  const r = dice(47);
  for (let i = 32; i < near.length - 5; i++) {
    const [x, y, u, v] = near[i];
    run += Math.hypot(near[i + 1][0] - x, near[i + 1][1] - y);
    if (run < 15) continue;
    run = 0;
    const end = r() < 0.22 ? r(0.5, 0) : 0.78;
    line(g, c.night, 3.2, `M${x - u * 0.78} ${y - v * 0.78}L${x + u * end} ${y + v * end}`, "butt");
  }
  const at = ([x, y, u, v], f) => {
    g.save();
    g.translate(x, y);
    g.rotate(Math.atan2(v, u));
    f();
    g.restore();
  };
  at(near[29], () => set(g, "RAPPORT", 0, 10, 29, { font: DIDONE, weight: 700, align: "center", width: 126, color: c.brick }));
  for (let i = 0; i < 3; i++) {
    const [x, y, u, v] = away[41 - i * 11];
    at([x, y, -u, -v], () => {
      type(g, `${47 + i}`, -50, 12, 29, { font: DIDONE, weight: 700, color: c.brick });
      line(g, c.night, 3.2, `M-12-4H48M-12 8H${40 - i * 14}`, "butt");
    });
  }
  g.save();
  g.translate(452, 440);
  genie(g, c);
  g.restore();
  hands(g, c);
  const title = flared("UPTOCURE", 46, 50, 804, 154);
  g.save();
  g.translate(7, 8);
  shape(g, c.rust, title, "evenodd");
  g.restore();
  shape(g, c.cream, title, "evenodd");
  g.save();
  g.clip(title, "evenodd");
  crayon(g, c.amber, [40, 40, 820, 175], (x, y) => (y - 92) / 122);
  g.restore();
  set(g, "La recherche sur les maladies rares, accessible à tous", 450, 250, 35, { font: DIDONE, style: "italic", weight: 700, align: "center", width: 790, color: c.mint });
}
// A strip through [x, y, u, v] frames: centre and half-width, smoothly joined.
function scroll(keys, n = 12) {
  const out = [],
    key = (i) => keys[Math.max(0, Math.min(keys.length - 1, i))];
  for (let i = 0; i < keys.length - 1; i++)
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([0, 1, 2, 3].map((a) => {
        const [p, q, r, s] = [key(i - 1)[a], key(i)[a], key(i + 1)[a], key(i + 2)[a]];
        return q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)));
      }));
    }
  out.push(keys[keys.length - 1]);
  return out;
}
// Four crayon stones on one shape, printed in a single pull: side() runs from
// -1 in the light to +1 in the shade, and the grain decides who gets the pixel.
const stone = document.createElement("canvas");
function smoke(g, path, { foam, mint, jade, pine }, [x, y, w, h], side) {
  const k = g.getTransform().a,
    pw = Math.ceil(w * k),
    ph = Math.ceil(h * k),
    image = new ImageData(pw, ph),
    d = image.data,
    [F, M, J, P] = [foam, mint, jade, pine].map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  for (let j = 0, i = 0; j < ph; j++)
    for (let n = 0; n < pw; n++, i += 4) {
      const u = x + n / k,
        v = y + j / k,
        s = side(u, v),
        q = 0.64 * speck(u, v, 1.7),
        lit = step(-0.07, 0.07, 0.24 - 0.95 * s - q),
        high = step(-0.07, 0.07, -0.53 - 0.8 * s - q),
        dark = step(-0.07, 0.07, 1.1 * s - 0.3 - q);
      for (let a = 0; a < 3; a++) d[i + a] = lerp(lerp(lerp(J[a], M[a], lit), F[a], high), P[a], dark);
      d[i + 3] = 255;
    }
  stone.width = pw;
  stone.height = ph;
  stone.getContext("2d").putImageData(image, 0, 0);
  shape(g, jade, path);
  g.save();
  g.clip(path);
  g.drawImage(stone, x, y, pw / k, ph / k);
  g.restore();
}
// Head and collar, looking down and left, already at note 47.
function genie(g, { night, mint, foam, jade, pine, cream, amber, rust }) {
  shape(g, cream, "M-66 92L-20 66L40 70L74 98L40 132L6 104L-36 134Z");
  shape(g, amber, "M4 108L-46 84C-54 104-52 128-42 142ZM4 108L56 88C64 108 62 130 52 146Z");
  line(g, rust, 4, "M-40 98L-8 110M-36 126L-8 112M52 102L16 110M48 130L16 114");
  g.beginPath();
  g.arc(5, 110, 13, 0, TAU);
  g.fillStyle = rust;
  g.fill();
  const head = new Path2D("M-46-62C-30-96 40-100 66-60C90-20 78 40 44 70C16 92-30 90-48 66C-58 52-54 40-56 32L-84 24C-100 18-100 6-90 0L-62-22C-64-36-56-48-46-62Z"),
    quiff = new Path2D("M62 6C104-40 112-112 72-152C40-184-20-186-52-154C-78-126-70-86-40-78C-46-60-40-50-30-44Z");
  smoke(g, quiff, { mint, jade, foam, pine }, [-80, -190, 190, 210], (x, y) => (x - 26 - (y + 90) * 0.12) / 66);
  // The curl itself, wound in one stroke.
  shape(g, pine, brush([[58, -46], [62, -104], [22, -138], [-24, -128], [-34, -98], [-10, -84], [8, -100], [-6, -110]], (t) => 11 * Math.sin(Math.PI * Math.min(0.98, t * 0.9 + 0.08)) + 0.5));
  shape(g, mint, head);
  g.save();
  g.clip(head);
  crayon(g, jade, [-110, -110, 200, 210], (x, y) => (x - 10 + y * 0.3) / 80);
  crayon(g, foam, [-110, -110, 200, 210], (x, y) => 0.75 - Math.hypot(x + 46, y + 34) / 62);
  g.restore();
  // Ear, brow, lowered eye behind the glass.
  shape(g, jade, "M34-16C54-26 62-6 52 12C46 24 34 22 32 10Z");
  line(g, pine, 3.5, "M40-8C50-10 50 4 42 10");
  shape(g, night, brush([[-66, -40], [-46, -58], [-26, -58], [-8, -44]], (t) => 14 * Math.sin(Math.PI * Math.min(0.96, t + 0.1)) + 2));
  g.fillStyle = foam;
  g.beginPath();
  g.arc(-40, -10, 24, 0, TAU);
  g.fill();
  shape(g, mint, "M-64-10A24 24 0 0 1-16-10Q-40-2-64-10Z");
  line(g, night, 5, "M-64-10A24 24 0 1 0 -16-10A24 24 0 1 0 -64-10M-16-10L36-14");
  line(g, night, 5, "M-61-8Q-40 1-19-8");
  g.fillStyle = night;
  g.beginPath();
  g.arc(-46, 1, 7.4, 0, TAU);
  g.fill();
  shape(g, night, "M-62 34C-40 22-14 26 2 42C22 58 46 46 40 26C62 44 46 78 12 72C-10 68-22 58-36 56C-52 56-66 66-86 60C-112 50-108 24-94 18C-92 34-78 42-62 34Z");
  line(g, jade, 3, "M-88 48C-70 54-60 44-44 44M-10 48C6 62 26 62 40 52");
}
function hands(g, { night, mint, jade, cream, tan, amber, rust }) {
  // Right hand of the reader, on our left: a fist shut on the edge of the page.
  for (const [y, tip] of [[411, 217], [428, 207], [445, 209], [461, 220]]) {
    const finger = (dy) => `M282 ${lerp(y, 440, 0.25) + dy}Q250 ${y - 5 + dy} ${tip} ${y + 1 + dy}`;
    line(g, night, 21, finger(0));
    line(g, jade, 15, finger(0));
    line(g, mint, 10, finger(-2.4));
  }
  shape(g, mint, "M264 478C264 464 256 450 256 432C256 410 272 398 292 404C320 414 320 446 306 478Z");
  shape(g, jade, "M306 478C320 446 320 414 292 404C306 424 306 450 292 478Z");
  // The other one holds the saucer up on its fingertips.
  for (const [x, foot, y] of [[651, 668, 416], [669, 677, 418], [687, 687, 418], [705, 697, 418], [724, 704, 415]]) {
    line(g, night, 18, `M${x} ${y}Q${x} 438 ${foot} 450`);
    line(g, jade, 12.5, `M${x} ${y}Q${x} 438 ${foot} 450`);
    line(g, mint, 8, `M${x - 2} ${y}Q${x - 2} 438 ${foot - 2} 450`);
  }
  shape(g, mint, "M660 440Q686 448 712 440Q712 462 703 480H663Q652 460 660 440Z");
  shape(g, jade, "M712 440Q712 462 703 480H688Q700 460 700 443Z");
  // Cuffs, a size too wide.
  for (const [x, y, a] of [[284, 482, -0.1], [683, 482, -0.04]]) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    shape(g, tan, "M-32-14Q0-22 32-14Q0-4-32-14Z");
    shape(g, cream, "M-32-14Q0-5 32-14L29 17Q0 25-29 17Z");
    shape(g, amber, "M-5-5H5V9H-5Z");
    g.restore();
  }
  g.save();
  g.translate(688, 374);
  const cup = new Path2D("M-56-50H56C54 4 32 27 0 27S-54 4-56-50Z");
  shape(g, rust, cup);
  g.save();
  g.clip(cup);
  crayon(g, amber, [-60, -56, 120, 90], (x) => (-10 - x) / 60);
  g.restore();
  line(g, rust, 12, "M50-36C90-44 90 2 38 6");
  shape(g, "#4a2213", "M-56-50C-56-65 56-65 56-50C56-36-56-36-56-50Z");
  shape(g, cream, "M-84 27H84C56 46-56 46-84 27Z");
  for (const [x, y] of [[-22, -58], [4, -64]])
    shape(g, cream, brush([[x, y], [x + 9, y - 13], [x - 5, y - 26], [x + 7, y - 40]], (t) => 7 * Math.sin(Math.PI * t) + 0.5));
  g.restore();
}
function bottle(g, { night, mint, sky, foam, cream, rust, brick }) {
  const glass = new Path2D("M404 772H496V796C498 814 560 816 720 824C812 832 852 858 852 914V1202H48V914C48 858 88 832 180 824C340 816 402 814 404 796Z");
  shape(g, "#15505c", glass);
  g.save();
  g.clip(glass);
  // Only what the label leaves in sight.
  for (const box of [[48, 810, 190, 70], [48, 880, 50, 270], [48, 1150, 190, 52]]) {
    crayon(g, "#2c8b98", box, (x, y) => 0.9 - (x - 40) / 190 + (y < 830 ? 0.2 : 0));
    crayon(g, sky, box, (x, y) => 0.95 - Math.abs(x - 76 - Math.max(0, 854 - y) * 2.4) / 18);
  }
  for (const box of [[720, 814, 132, 66], [778, 880, 74, 270], [720, 1150, 132, 52]]) crayon(g, night, box, (x) => (x - 720) / 190);
  crayon(g, mint, [380, 774, 140, 70], (x, y) => 0.95 - Math.abs(x - 450) / 40 - step(790, 840, y) * 0.7);
  g.restore();
  shape(g, "#2c8b98", "M388 754Q450 742 512 754V778Q450 790 388 778Z");
  shape(g, night, "M388 754Q450 740 512 754Q450 768 388 754Z");
  line(g, sky, 4, "M388 754Q450 768 512 754Q450 740 388 754Z");
  line(g, foam, 5, "M398 768V774M410 770V778");
  // The label, corners clipped with scissors, as on every jar of the shop.
  shape(g, cream, "M122 846H778L808 876V1152L778 1182H122L92 1152V876Z");
  line(g, rust, 5, "M127 858H773L796 881V1147L773 1170H127L104 1147V881Z");
  line(g, rust, 2.5, "M368 874V982", "butt");
  const text = { font: CLARENDON, weight: 700, align: "center", color: night };
  set(g, "POSOLOGIE", 235, 896, 31, { ...text, width: 206, color: brick });
  set(g, "un rapport,", 235, 934, 36, { ...text, width: 213 });
  set(g, "avec un café.", 235, 971, 36, { ...text, width: 236 });
  set(g, "EFFET INDÉSIRABLE", 581, 896, 31, { ...text, width: 392, color: brick });
  set(g, "on lit même les notes", 581, 934, 36, { ...text, width: 392 });
  set(g, "de bas de page.", 581, 971, 36, { ...text, width: 286 });
  set(g, "uptocure.com", 450, 1054, 100, { ...text, font: DIDONE, width: 620 });
  set(g, "Libre, gratuit, sans ordonnance.", 450, 1116, 32, { ...text, width: 560 });
  set(g, "Ne remplace pas votre médecin.", 450, 1151, 32, { ...text, width: 560 });
}

// Vitreous enamel: five stencils fired on sheet iron, then forty years of door.
function ouvert(g) {
  const c = { blue: "#16378f", dark: "#0b1c50", white: "#f8f5ec", yellow: "#f8c630", pale: "#4f7ade", crust: "#e58f2b", bake: "#b45f1a" },
    k = g.getTransform().a,
    r = dice(66);
  flat(g, "#1d3a2d");
  const plate = new Path2D("M66 14H834Q886 14 886 66V1134Q886 1186 834 1186H66Q14 1186 14 1134V66Q14 14 66 14Z");
  g.save();
  g.translate(3, 9);
  shape(g, "#08140f", plate);
  g.restore();
  shape(g, c.blue, plate);
  g.save();
  g.clip(plate);
  // The iron is slightly domed: light on two edges, shade on the others.
  line(g, "#6f8ce0", 9, "M20 1130V66Q20 20 66 20H830");
  line(g, c.dark, 12, "M70 1184H834Q884 1184 884 1134V70");
  g.restore();
  line(g, c.white, 9, "M104 56H796A44 44 0 0 0 844 104V1096A44 44 0 0 0 796 1144H104A44 44 0 0 0 56 1096V104A44 44 0 0 0 104 56Z");
  // OUVERT, bent over the basket slice by slice so that the stems stay upright.
  const straight = document.createElement("canvas"),
    bent = document.createElement("canvas");
  straight.width = bent.width = Math.ceil(W * k);
  straight.height = Math.ceil(260 * k);
  bent.height = Math.ceil(350 * k);
  const t = straight.getContext("2d"),
    b = bent.getContext("2d"),
    s = 700 / 456;
  t.scale(k, k);
  let at = 90;
  for (const l of "OUVERT") {
    const p = new Path2D();
    p.addPath(new Path2D(FAT[l][1]), new DOMMatrix([s, 0, 0, 2.4, at, 8]));
    t.fill(p, "evenodd");
    at += (FAT[l][0] + 11) * s;
  }
  for (let x = 0; x < bent.width; x++) b.drawImage(straight, x, 0, 1, straight.height, x, 88 * k * ((x / k - 450) / 380) ** 2, 1, straight.height);
  b.globalCompositeOperation = "source-in";
  const stamp = (color, from, to) => {
    b.fillStyle = color;
    b.fillRect(0, 0, bent.width, bent.height);
    for (let i = from; i >= to; i -= 1.5) g.drawImage(bent, i, 84 + i, W, 350);
  };
  stamp(c.dark, 28, 19);
  stamp(c.pale, 18, 3);
  stamp(c.white, 0, 0);
  basket(g, c);
  // A counter to put it on, all across the plate.
  g.fillStyle = c.white;
  g.fillRect(52, 858, 796, 98);
  g.fillStyle = c.yellow;
  g.fillRect(52, 865, 796, 84);
  const words = { font: SLAB, weight: 700, align: "center" };
  set(g, "même le dimanche, même en août", 450, 922, 46, { ...words, width: 742, color: c.dark });
  set(g, "Les données ouvertes sur", 450, 1001, 38, { ...words, width: 499, color: c.white });
  set(g, "l’amyotrophie spinale", 450, 1042, 38, { ...words, width: 430, color: c.white });
  set(g, "Tout est en libre-service.", 450, 1085, 31.5, { ...words, weight: 400, width: 392, color: c.yellow });
  set(g, "Merci de citer la source en sortant.", 450, 1120, 31.5, { ...words, weight: 400, width: 543, color: c.yellow });
  // Reflection of the street, then the knocks, which stop where the iron does.
  g.save();
  g.clip(plate);
  g.globalAlpha = 0.1;
  shape(g, "#ffffff", "M14 14H560C430 260 250 470 14 640ZM640 14H716C560 330 330 610 14 800V716C300 540 510 300 640 14Z");
  g.globalAlpha = 1;
  for (const [x, y, q] of [[886, 408, 33], [14, 778, 27], [612, 1187, 29], [250, 13, 21], [886, 906, 17], [752, 566, 6], [116, 512, 4.5]]) chip(g, x, y, q, r);
  for (const [x, y, q] of [[62, 62, 27], [838, 62, 0], [62, 1138, 0], [838, 1138, 34]]) {
    if (q) chip(g, x + 6, y + 5, q, r);
    g.fillStyle = "#0b1c50";
    g.beginPath();
    g.arc(x + 1, y + 2, 14, 0, TAU);
    g.fill();
    g.fillStyle = "#c9c2b0";
    g.beginPath();
    g.arc(x, y, 12, 0, TAU);
    g.fill();
    line(g, "#4a4338", 3.4, `M${x - 8} ${y - 5}L${x + 8} ${y + 5}`, "butt");
    line(g, "#7d7462", 2, `M${x - 11} ${y + 5}A12 12 0 0 0 ${x + 11} ${y + 5}`);
  }
  g.restore();
}
// Struck enamel: a pale ring of ground coat, bare iron inside, rust running down.
function chip(g, x, y, size, r) {
  const n = 9,
    turn = r(TAU),
    wild = Array.from({ length: n }, () => r(1.2, 0.74));
  const at = (i, q) => [x + Math.cos(turn + (i / n) * TAU) * q * wild[(i + n) % n] * 1.12, y + Math.sin(turn + (i / n) * TAU) * q * wild[(i + n) % n]];
  const ring = (q) => {
    const p = new Path2D();
    wild.forEach((w, i) => (wild[i] = w + r(0.09, -0.09)));
    for (let i = 0; i <= n; i++) {
      const [ax, ay] = at(i, q),
        [bx, by] = at(i + 1, q);
      if (i) p.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
      else p.moveTo((ax + bx) / 2, (ay + by) / 2);
    }
    return p;
  };
  if (size > 14)
    ink(g, "#8a4417", [x - size, y, size * 2, size * 4], (a, b) => 0.75 * step(0.35, 0.75, cloud(a / 5, b / 60)) * (1 - (b - y) / (size * 4)) * (1 - ((a - x) / size) ** 2));
  shape(g, "#0b1c50", ring(size * 1.1));
  shape(g, "#dcdfe6", ring(size));
  shape(g, "#a9b2c6", ring(size * 0.88));
  shape(g, "#6d3a1b", ring(size * 0.78));
  shape(g, "#2a1c17", ring(size * 0.6));
}
// Baguettes in a normal distribution, under the handle that fits them.
function basket(g, { dark, white, yellow, crust, bake }) {
  const cx = 450,
    rim = 728,
    bell = (d, top) => rim - top * Math.exp(-((d / 146) ** 2));
  let handle = "";
  for (let d = -292; d <= 292; d += 8) handle += `${handle ? "L" : "M"}${cx + d} ${bell(d, 296)}`;
  line(g, dark, 34, handle);
  line(g, white, 25, handle);
  line(g, dark, 5, handle);
  for (let i = -3; i <= 3; i++) {
    const x = cx + i * 60,
      y = bell(i * 60, 252),
      loaf = `M${x - 25} ${rim + 20}V${y + 32}C${x - 25} ${y - 10} ${x + 25} ${y - 10} ${x + 25} ${y + 32}V${rim + 20}Z`;
    line(g, dark, 9, loaf);
    shape(g, crust, loaf);
    shape(g, bake, `M${x + 25} ${rim + 20}V${y + 32}C${x + 25} ${y + 14} ${x + 17} ${y + 3} ${x + 6} ${y + 1}C${x + 15} ${y + 12} ${x + 15} ${y + 24} ${x + 15} ${y + 40}V${rim + 20}Z`);
    for (let j = 0; rim - y > 40 + j * 42; j++) shape(g, white, `M${x - 17} ${y + 44 + j * 42}Q${x - 6} ${y + 20 + j * 42} ${x + 16} ${y + 17 + j * 42}Q${x + 5} ${y + 36 + j * 42} ${x - 17} ${y + 44 + j * 42}Z`);
  }
  const body = new Path2D(`M176 ${rim}H724L680 860H220Z`);
  line(g, dark, 9, body);
  shape(g, yellow, body);
  g.save();
  g.clip(body);
  for (let j = 0; j < 6; j++)
    for (let i = 0; i < 17; i++) {
      const x = 166 + i * 36 + (j % 2) * 18,
        y = rim + 18 + j * 24;
      line(g, bake, 4, `M${x} ${y - 11}Q${x + 18} ${y - 19} ${x + 36} ${y - 11}V${y + 10}`);
    }
  g.restore();
  line(g, dark, 38, `M168 ${rim}H732`);
  line(g, yellow, 28, `M168 ${rim}H732`);
  // The rim is an axis, with its graduations.
  for (let i = -9; i <= 9; i++) line(g, dark, 4, `M${cx + i * 30} ${rim - 14}V${rim + (i % 2 ? -4 : 5)}`, "butt");
  // A grocer's slate: that curve is a distribution, and nobody pays.
  g.save();
  g.translate(560, 793);
  g.rotate(-0.07);
  line(g, dark, 9, "M-116-49H116V49H-116Z");
  shape(g, white, "M-116-49H116V49H-116Z");
  shape(g, "#1b211f", "M-107-40H107V40H-107Z");
  set(g, "Distribution", 0, -7, 36, { font: DIDONE, style: "italic", weight: 700, align: "center", width: 183, color: white });
  set(g, "gratuite", 0, 27, 36, { font: DIDONE, style: "italic", weight: 700, align: "center", width: 118, color: yellow });
  g.restore();
}

export const SHEETS = {
  site: { title: "Sans une seule marche", draw: site },
  uptocure: { title: "UpToCure", draw: uptocure },
  ouvert: { title: "Ouvert", draw: ouvert },
};
