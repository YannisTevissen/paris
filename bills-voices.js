import {
  W, H, SANS, NARROW, DIDONE, HEAVY, SLAB,
  lerp, clamp, step, dice, speck, cloud, ink, crayon, screen,
  flat, glow, shape, line, brush, type, lines,
} from "./press.js";
// Bills about voices, wheelchairs and slanted data, and the sheet of small jobs.
const TAU = Math.PI * 2;
const sheet = [0, 0, W, H];
// A separate plate, so that one ink can be worn before it meets the paper.
// Shaken by a unit or two, it gets the edges a brush leaves.
function plate(g, draw, [x, y, w, h] = sheet, shake = 0) {
  const k = g.getTransform().a,
    blank = () => {
      const c = document.createElement("canvas");
      c.width = Math.ceil(w * k);
      c.height = Math.ceil(h * k);
      return [c, c.getContext("2d")];
    };
  let [c, f] = blank();
  f.scale(k, k);
  f.translate(-x, -y);
  draw(f);
  if (shake) {
    const n = Math.max(1, Math.round(2.5 * k)),
      slip = (i, seed) => (cloud(i / k / 17, seed) - 0.5) * 2 * shake * k;
    const [rows, p] = blank();
    for (let j = 0; j < c.height; j += n) p.drawImage(c, 0, j, c.width, n, slip(j, 40), j, c.width, n);
    [c, f] = blank();
    for (let i = 0; i < c.width; i += n) f.drawImage(rows, i, 0, n, c.height, i, slip(i, 70), n, c.height);
  }
  g.drawImage(c, x, y, c.width / k, c.height / k);
}
const dot = (g, color, x, y, r, ry = r, a = 0) => {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, r, ry, a, 0, TAU);
  g.fill();
};
// Type set to a measure. Where Impact is missing, a black narrow sans stands in;
// a line that still doesn't fit is set smaller, not squashed.
let impact;
function fit(g, text, x, y, size, o) {
  let { font = SANS, weight = 400, style = "", width, track = 0 } = o;
  const measure = (f, t) => {
    g.font = f;
    return g.measureText(t).width;
  };
  g.save();
  if (font === HEAVY) {
    impact ??= ["Impact", "Haettenschweiler", "Anton"].some((f) => measure(`40px ${f},monospace`, "MiWl") !== measure("40px monospace", "MiWl"));
    if (!impact) [font, weight] = ["sans-serif-condensed," + NARROW, 900];
  }
  const set = `${style} ${weight} ${size}px ${font}`,
    long = track ? [...text].reduce((a, c) => a + measure(set, c) + track, -track) : measure(set, text),
    k = width / long;
  g.restore();
  return type(g, text, x, y, size * Math.min(1, k / 0.91), { ...o, font, weight, width: Math.min(width, long * 1.1) });
}

// Gouache for a boulevard comedy. The mouth is the theatre: the upper lip is the
// curtain, the lower teeth are footlights, and the whole cast shouts at once.
const bend = (d) => {
  const n = d.match(/-?[\d.]+/g).map(Number),
    seg = [];
  for (let i = 2; i < n.length; i += 6) seg.push(n.slice(i - 2, i + 6));
  return (t) => {
    const i = Math.min(seg.length - 1, Math.floor(clamp(t) * seg.length)),
      u = clamp(t) * seg.length - i,
      v = 1 - u,
      q = seg[i];
    return [0, 1].map((k) => v * v * v * q[k] + 3 * v * v * u * q[2 + k] + 3 * v * u * u * q[4 + k] + u * u * u * q[6 + k]);
  };
};
const night = "#231732";
function parle(g) {
  const red = "#d9232e",
    r = dice(212);
  flat(g, "#c6ddd4");
  // Ground laid in with a wide brush, left to right, not quite evenly.
  for (let i = 0; i < 46; i++) {
    const y = r(H),
      x = r(500, -200);
    g.globalAlpha = r(0.5, 0.15);
    shape(g, i % 3 ? "#d8e9e1" : "#b9d4cb", brush([[x, y], [x + 260, y + r(9, -9)], [x + r(900, 420), y + r(12, -12)]], (t) => r(1.5, 0.5) + 34 * Math.sin(Math.PI * Math.min(0.98, t + 0.08)) ** 0.4, 10));
  }
  g.globalAlpha = 1;
  const top = "M22 540C118 452 196 262 330 236C392 226 430 254 450 272C470 254 508 226 570 236C704 262 782 452 878 540",
    hem = "M22 540C104 494 206 384 312 358C372 346 404 374 450 374C496 374 528 346 588 358C694 384 796 494 878 540",
    gum = "M22 540C108 580 184 752 320 796C400 818 500 818 580 796C716 752 792 580 878 540",
    chin = "M22 540C76 724 210 898 450 902C690 898 824 724 878 540",
    A = bend(top),
    B = bend(hem),
    C = bend(gum),
    D = bend(chin),
    ring = (e, f) => {
      const q = new Path2D();
      for (let i = 0; i <= 80; i++) q.lineTo(...e(i / 80));
      for (let i = 80; i >= 0; i--) q.lineTo(...f(i / 80));
      return q;
    };
  crayon(g, "#93bab2", [0, 210, W, 720], (x, y) => 0.6 - Math.abs(Math.hypot((x - 450) / 440, (y - 566) / 345) - 1) * 2.1 - 0.25 * step(500, 250, y));
  shape(g, night, ring(B, C));
  g.save();
  g.clip(ring(B, C));
  // Backstage: a lit cloth, then the boards, which are the tongue.
  glow(g, 450, 640, 420, "#6a2a5c", 0.9, 0.6);
  shape(g, "#e8657a", "M96 860C150 740 270 690 330 686C390 682 420 706 450 706S510 682 570 686C630 690 750 740 804 860Z");
  shape(g, "#f49aa6", brush([[262, 726], [330, 702], [404, 716], [446, 734]], (t) => 15 * Math.sin(Math.PI * Math.min(0.97, t + 0.05)) ** 0.7));
  shape(g, "#f49aa6", brush([[470, 726], [520, 706], [580, 704], [640, 722]], (t) => 12 * Math.sin(Math.PI * Math.min(0.97, t + 0.05)) ** 0.7));
  shape(g, "#b9364f", brush([[450, 712], [445, 760], [451, 840]], (t) => 4 + 9 * t));
  g.restore();
  // Lips.
  shape(g, red, ring(A, B));
  shape(g, red, ring(C, D));
  // The curtain's folds, gathered at the corners and at the bow.
  g.save();
  g.clip(ring(A, B));
  for (let i = 1; i < 34; i++) {
    const t = i / 34 + r(0.008, -0.008),
      p = A(t),
      q = B(lerp(t, 0.5, -0.03)),
      m = [(p[0] + q[0]) / 2 + (t - 0.5) * 26, (p[1] + q[1]) / 2 + 6];
    const wide = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (i % 2) shape(g, "#9c1226", brush([p, m, q], (u) => wide * (0.05 + 0.13 * u ** 1.4)));
    else shape(g, "#f0555a", brush([[p[0], p[1] + wide * 0.16], m, [q[0], q[1] - wide * 0.12]], (u) => wide * 0.075 * Math.sin(Math.PI * Math.min(0.97, u + 0.06)) ** 0.8));
  }
  g.restore();
  // Gold fringe along the hem.
  for (let i = 2; i <= 86; i++) {
    const [x, y] = B(i / 88),
      l = 25 * Math.min(1, Math.sin((Math.PI * i) / 88) * 2.4);
    line(g, i % 2 ? "#f3bd3c" : "#d08a1d", 6.4, `M${x} ${y + 2}l${r(2, -2)} ${l + r(3)}`);
  }
  const q = new Path2D();
  for (let i = 1; i <= 79; i++) q.lineTo(...B(i / 80));
  line(g, "#f7d36b", 9, q);
  // Lips modelled in crayon, then two loaded strokes of shine.
  g.save();
  const lips = ring(A, B);
  lips.addPath(ring(C, D));
  g.clip(lips);
  const fall = (x) => ((x - 450) / 428) ** 2;
  crayon(g, "#8c0f24", [20, 540, 860, 364], (x, y) => 0.2 + (y - 868 + 190 * fall(x)) / 95);
  crayon(g, "#8c0f24", [20, 226, 860, 320], (x, y) => 0.62 - Math.abs(x - 450) / 90 - (y - 270) / 260);
  crayon(g, "#ff6a62", [20, 226, 860, 320], (x, y) => 0.5 - Math.abs(y - 262 - 250 * fall(x) ** 0.8) / 70 - 14 / (Math.abs(x - 450) + 1));
  g.restore();
  shape(g, "#f58f8f", brush([[250, 790], [330, 822], [430, 838]], (t) => 17 * Math.sin(Math.PI * Math.min(0.97, t + 0.05)) ** 0.7));
  shape(g, "#f58f8f", brush([[470, 842], [510, 840], [548, 834]], (t) => 13 * Math.sin(Math.PI * Math.min(0.97, t + 0.05)) ** 0.7));
  // Footlights, where the teeth would be. The cast stands in front of their glow.
  const teeth = [0, 1, 2, 3, 4].map((i) => C(0.372 + i * 0.064));
  for (const [x, y] of teeth) glow(g, x, y - 14, 66, "#ffe9a8", 0.6);
  troupe(g);
  for (const [x, y] of teeth) {
    shape(g, "#fff8e6", `M${x - 21} ${y + 10}C${x - 24} ${y - 30} ${x + 24} ${y - 30} ${x + 21} ${y + 10}Q${x} ${y + 19} ${x - 21} ${y + 10}Z`);
    line(g, "#d9b98a", 2.6, `M${x - 9} ${y + 8}L${x - 6} ${y - 14}M${x + 9} ${y + 8}L${x + 6} ${y - 14}`);
  }
  // Speech: everyone's at once. Same speaker, same colour.
  const balloon = (x, y, w, h) => `M${x - w} ${y}C${x - w} ${y - h * 0.8} ${x - w * 0.6} ${y - h} ${x} ${y - h}S${x + w} ${y - h * 0.8} ${x + w} ${y}S${x + w * 0.6} ${y + h} ${x} ${y + h}S${x - w} ${y + h * 0.8} ${x - w} ${y}Z`;
  plate(g, (f) => {
    shape(f, "#f6c02f", balloon(230, 428, 114, 50) + balloon(670, 428, 114, 50));
    shape(f, "#f6c02f", "M250 468C284 508 306 560 288 612C322 566 324 506 298 462ZM650 468C618 506 598 536 607 584C580 550 576 504 602 462Z");
    shape(f, "#fdf3dc", balloon(450, 450, 116, 52));
    shape(f, "#fdf3dc", "M434 494C442 514 448 534 451 556C456 534 462 514 472 492Z");
  }, [100, 360, 700, 270], 3);
  for (const [x, y, ...words] of [[228, 397, "LAISSEZ-MOI", "FINIR !"], [450, 419, "MAIS JE N’AI PAS", "COMMENCÉ !"], [672, 397, "MAIS LAISSEZ-LE", "FINIR !"]])
    words.forEach((t, i) => paint(g, t, x, y + i * 36, 26, 0.63, night, 22));
  plate(g, (f) => {
    paint(f, "QUI PARLE ?", 450, 34, 172, 0.5604, night);
    // Dry bristles towards the end of each stroke.
    ink(f, "#000000", [30, 20, 840, 230], (x, y) => 0.85 * step(0.6, 0.78, 0.55 * cloud(x / 3.4, y / 60) + 0.5 * cloud(x / 70 + 5, y / 46) + 0.1 * speck(x, y)), "destination-out");
  }, [30, 20, 840, 230]);
  fit(g, "Comédie en plusieurs voix, toutes en même temps", 450, 958, 38, { font: DIDONE, style: "italic", align: "center", width: 796, color: night });
  const end = 52 + type(g, "Par ordre d’interruption :", 52, 1010, 28, { font: DIDONE, style: "italic", color: night });
  line(g, night, 2, `M${end + 20} 1002H848`, "butt");
  const cast = { font: DIDONE, weight: 700, width: 250, color: night };
  fit(g, "LOCUTEUR 1", 52, 1060, 37, cast);
  fit(g, "LOCUTEUR 2", 325, 1060, 37, cast);
  fit(g, "LOCUTEUR 3,", 598, 1060, 37, cast);
  type(g, "qui était en fait", 598, 1099, 28, { font: DIDONE, style: "italic", color: night });
  fit(g, "LOCUTEUR 1", 598, 1142, 37, { ...cast, color: "#a8121e" });
  lines(g, ["D’après une thèse de doctorat sur l’art", "de savoir qui parle, et quand."], 52, 1112, 25, 32, { font: DIDONE, color: night });
}
// The cast, one pot of paint at a time: legs, cloth, skin, trimmings. Flat gouache,
// then crayon on the side the footlights don't reach.
function troupe(g) {
  const box = [130, 500, 640, 316],
    back = (x) => 450 - Math.abs(x - 450),
    each = (part) => (f) => {
      for (const [x, side, incognito] of [[226, 1, false], [674, -1, true]]) {
        f.save();
        f.translate(x, 796);
        f.scale(side * 1.03, 1.03);
        MAN[part](f, incognito);
        f.restore();
      }
      f.save();
      f.translate(450, 806);
      LADY[part](f);
      f.restore();
    },
    coats = [[130, 620, 230, 130], [540, 620, 230, 130]],
    dress = [380, 630, 140, 160];
  plate(g, (f) => {
    each("legs")(f);
    crayon(f, "#160d20", [130, 700, 640, 100], (x) => 0.72 - (back(x) - 180) / 70, "source-atop");
    crayon(f, "#b8a5c9", [400, 552, 100, 90], (x, y) => 0.75 - (x - 412) / 48, "source-atop");
  }, box, 2.6);
  plate(g, (f) => {
    each("cloth")(f);
    // Bristle marks run down the coats, and across the dress.
    for (const b of coats) {
      crayon(f, "#c9760f", b, (x, y) => 0.7 - (back(x) - 160) / 80 + 0.2 * step(690, 735, y), "source-atop");
      ink(f, "#ffe384", b, (x, y) => 0.85 * step(0.6, 0.66, 0.62 * cloud(x / 2.4, y / 50) + 0.38 * cloud(x / 26, y / 22 + 9)) * step(196, 226, back(x)), "source-atop");
    }
    crayon(f, "#1f5a8e", dress, (x) => 0.72 - (x - 392) / 74 + 0.1 * Math.sin(x / 7), "source-atop");
    ink(f, "#86c6e8", dress, (x, y) => 0.8 * step(0.62, 0.68, 0.62 * cloud((x - (x - 450) * (y - 660) / 200) / 2.4, y / 40 + 3) + 0.38 * cloud(x / 24, y / 24)) * step(440, 470, x), "source-atop");
  }, box, 2.6);
  plate(g, (f) => {
    each("skin")(f);
    for (const x of [180, 636]) crayon(f, "#d98a62", [x, 540, 84, 130], (u) => 0.68 - (back(u) - 192) / 44, "source-atop");
    crayon(f, "#d98a62", [416, 580, 68, 110], (x) => 0.66 - (x - 420) / 40, "source-atop");
    for (const [x, y] of [[238, 620], [662, 620], [432, 634], [468, 634]]) crayon(f, "#ee7f6d", [x - 22, y - 22, 44, 44], (u, v) => 0.72 - Math.hypot(u - x, v - y) / 21, "source-atop");
  }, box, 2.4);
  plate(g, each("trim"), box, 2);
}
// In profile, shouting. The same man twice; the second time, incognito.
const swell = (a, b) => (t) => lerp(a, b, t) * (0.94 + 0.1 * Math.sin(5 * t));
const MAN = {
  legs(g) {
    const cloth = "#47346a";
    shape(g, cloth, brush([[-14, -100], [-20, -56], [-31, -7]], swell(36, 19)));
    shape(g, cloth, brush([[14, -100], [20, -56], [27, -7]], swell(36, 19)));
  },
  cloth(g) {
    const coat = "#f6c02f",
      seam = "#c9760f";
    shape(g, coat, "M-28-150C-14-166 14-166 27-150C36-128 34-104 40-78C18-64-14-66-34-79C-41-62-56-52-76-52C-56-80-52-118-28-150Z");
    for (let i = 0; i < 4; i++) shape(g, "#dd9219", brush([[-20 + i * 13, -152], [-24 + i * 15, -118], [-28 + i * 18, -78]], (t) => 3 + 4 * Math.sin(Math.PI * t)));
    // One fist on the hip, one finger in the air.
    const hip = [[-20, -138], [-54, -114], [-28, -88]],
      up = [[2, -128], [54, -108], [94, -148]];
    shape(g, seam, brush(hip, swell(25, 21)));
    shape(g, coat, brush(hip, swell(20, 16)));
    shape(g, seam, brush(up, swell(25, 20)));
    shape(g, coat, brush(up, swell(21, 17)));
  },
  skin(g) {
    const skin = "#f6cfae";
    dot(g, skin, 97, -157, 12);
    shape(g, skin, brush([[96, -158], [102, -174], [106, -192]], () => 8));
    // Head: all jaw.
    shape(g, skin, "M-16-150C-18-166-36-176-34-204C-32-232-8-244 14-240C30-238 38-226 38-214L55-198Q55-189 40-190L38-184L4-178L30-156Q30-141 12-141L10-146Z");
  },
  trim(g, incognito) {
    const hair = "#c9552b",
      cream = "#fff8e6";
    shape(g, cream, "M-44-13H-20V0H-56C-57-8-52-12-44-13ZM16-13H38C54-13 62-8 62 0H16Z");
    shape(g, "#d9232e", "M19-133L3-143Q1-133 4-122ZM19-133L34-142Q37-133 34-123Z");
    dot(g, "#d9232e", 19, -133, 4.6);
    shape(g, night, "M40-190L38-184L30-156L-2-172Q-2-184 10-188Z");
    shape(g, "#d9232e", "M0-172Q10-182 30-158Z");
    shape(g, cream, "M12-189L38-188L36-180L14-181Z");
    // Hair in four strokes of the same brush.
    for (const [p, w] of [
      [[[-28, -186], [-33, -212], [-14, -234]], 14],
      [[[-22, -196], [-22, -218], [2, -238]], 15],
      [[[-14, -208], [-2, -230], [24, -238]], 16],
      [[[-4, -224], [14, -238], [34, -230]], 10],
    ]) shape(g, hair, brush(p, (t) => w * (0.55 + 0.6 * Math.sin(Math.PI * Math.min(0.94, t + 0.06)))));
    line(g, "#b06b4c", 3.4, "M-14-196Q-22-202-20-190T-12-186");
    if (!incognito) {
      dot(g, night, 24, -212, 4.4, 5.4);
      shape(g, night, brush([[10, -227], [22, -224], [35, -219]], (t) => 7 - 2 * t));
      return;
    }
    line(g, night, 2.8, "M-32-200L30-206");
    dot(g, night, 28, -210, 14, 15);
    dot(g, cream, 28, -210, 9.4, 10.4);
    dot(g, night, 31, -209, 4);
    dot(g, "#ec7f74", 53, -199, 12, 11);
    line(g, cream, 5, "M46-190C30-198 8-194-6-174C12-184 26-176 42-181C56-174 68-178 80-164C78-186 62-200 46-190Z");
    shape(g, night, "M46-190C30-198 8-194-6-174C12-184 26-176 42-181C56-174 68-178 80-164C78-186 62-200 46-190Z");
    // A hat borrowed from someone smaller.
    shape(g, "#4f9d8c", "M-22-240C-20-280 26-284 30-246Z");
    shape(g, "#25604f", "M-22-251L30-257L30-246L-22-240Z");
    shape(g, "#4f9d8c", brush([[-38, -234], [2, -245], [46, -246]], () => 11));
  },
};
const LADY = {
  legs(g) {
    for (const s of [-1, 1]) shape(g, "#47346a", `M${s * 20}-44L${s * 23}-6L${s * 39} 2H${s * 10}L${s * 8}-44Z`);
    dot(g, "#f4efe6", 0, -229, 18, 17);
    dot(g, "#f4efe6", 0, -194, 35, 34);
  },
  cloth(g) {
    const dress = "#3f8fc0";
    shape(g, dress, "M-24-142Q0-154 24-142C28-120 30-104 34-92C42-66 52-48 64-34Q0-16-64-34C-52-48-42-66-34-92C-30-104-28-120-24-142Z");
    for (const [u, v, r] of [[-30, -43, 5], [-13, -36, 4.6], [12, -37, 5.2], [36, -43, 4.4], [-24, -64, 4.4], [1, -61, 5.4], [23, -65, 4.8], [-12, -89, 5], [13, -91, 4.2], [0, -116, 4.6]]) dot(g, "#fdf3dc", u, v, r, r * 0.88, u);
    for (const s of [-1, 1]) shape(g, dress, brush([[s * 14, -136], [s * 50, -120], [s * 63, -152]], swell(20, 15)));
  },
  skin(g) {
    const skin = "#f1bf9d";
    for (const s of [-1, 1]) {
      dot(g, skin, s * 64, -160, 11);
      line(g, skin, 6, `M${s * 60}-164L${s * 55}-179M${s * 64}-166L${s * 65}-183M${s * 69}-164L${s * 75}-178`);
    }
    shape(g, skin, "M-10-160H10V-140Q0-131-10-140Z");
    dot(g, skin, 0, -184, 28, 34);
  },
  // White hair, a bun, and the mouth of someone who has waited her turn.
  trim(g) {
    for (const s of [-1, 1]) shape(g, "#f4efe6", brush([[s * -4, -216], [s * 18, -212], [s * 31, -186]], (t) => 15 - 7 * t));
    dot(g, night, 0, -169, 13, 17);
    shape(g, "#d9232e", "M-10-159Q0-172 10-159Q0-149-10-159Z");
    for (const s of [-1, 1]) shape(g, night, brush([[s * 19, -189], [s * 12, -196], [s * 5, -189]], () => 5));
  },
};
// Letters laid down with a loaded flat brush.
const HAND = {
  A: [84, [[[42, 0], [24, 50], [2, 100]], [[40, 2], [58, 48], [82, 98]], [[16, 68], [44, 62], [70, 66]]]],
  C: [68, [[[66, 20], [44, 2], [14, 20], [6, 54], [20, 90], [46, 97], [68, 80]]]],
  E: [60, [[[58, 6], [30, 4], [10, 10], [8, 50], [10, 92], [34, 96], [62, 90]], [[10, 50], [30, 47], [50, 48]]]],
  F: [56, [[[10, 2], [11, 50], [8, 100]], [[6, 8], [32, 5], [58, 5]], [[10, 50], [30, 48], [48, 50]]]],
  I: [18, [[[9, 2], [11, 50], [8, 98]]]],
  J: [42, [[[34, 2], [36, 50], [32, 86], [16, 96], [0, 84]]]],
  L: [58, [[[10, 2], [9, 50], [10, 92], [34, 94], [60, 88]]]],
  M: [98, [[[18, 2], [12, 50], [6, 100]], [[18, 4], [32, 40], [49, 74]], [[49, 74], [66, 40], [80, 2]], [[80, 4], [87, 50], [92, 98]]]],
  N: [78, [[[10, 0], [11, 50], [8, 100]], [[11, 4], [38, 50], [66, 96]], [[68, 0], [70, 50], [68, 100]]]],
  O: [82, [[[46, 4], [16, 14], [6, 52], [20, 92], [48, 96], [74, 72], [74, 28], [42, 4]]]],
  P: [66, [[[10, 4], [12, 50], [8, 100]], [[2, 10], [40, 0], [62, 24], [46, 54], [12, 58]]]],
  Q: [92, [[[60, 8], [18, 14], [6, 52], [22, 92], [54, 94], [80, 70], [78, 28], [52, 6]], [[50, 66], [70, 84], [96, 108]]]],
  R: [74, [[[10, 4], [12, 50], [8, 100]], [[2, 10], [40, 0], [60, 22], [46, 48], [12, 54]], [[28, 52], [48, 74], [76, 98]]]],
  S: [58, [[[56, 14], [32, 1], [8, 20], [22, 45], [46, 56], [54, 80], [32, 98], [2, 88]]]],
  U: [76, [[[8, 4], [8, 50], [18, 90], [44, 92], [64, 70], [68, 4]]]],
  Z: [62, [[[4, 7], [32, 5], [58, 5]], [[56, 6], [32, 48], [6, 92]], [[4, 94], [34, 93], [64, 95]]]],
  "?": [58, [[[4, 20], [22, 0], [50, 8], [52, 34], [32, 50], [28, 70]], [[20, 95], [29, 94], [39, 95]]]],
  "!": [18, [[[10, 0], [10, 34], [8, 68]], [[1, 94], [9, 93], [17, 94]]]],
  "-": [34, [[[2, 54], [17, 52], [32, 53]]]],
  "’": [12, [[[9, 0], [8, 14], [2, 26]]]],
  " ": [22, []],
};
HAND.É = [60, [...HAND.E[1], [[26, -12], [36, -20], [46, -30]]]];
function paint(g, text, x, y, size, squeeze, color, pen = 25) {
  const set = [...text].map((c) => HAND[c]),
    gap = 20,
    k = size / 100,
    s = k * squeeze;
  let at = x - (set.reduce((a, [w]) => a + w + gap, -gap) * s) / 2;
  for (const [w, strokes] of set) {
    for (const p of strokes) shape(g, color, brush(p.map(([u, v]) => [at + u * s, y + v * k]), (t) => pen * s * (0.86 + 0.24 * Math.sin(3 * t + 0.4))));
    at += (w + gap) * s;
  }
}

// Silkscreen, five passes. Seven pulls of the same chair; the eighth had other plans.
function encore(g) {
  const pink = "#ff5fa2",
    yellow = "#ffd51c",
    black = "#17121c",
    cream = "#fff8ea",
    r = dice(911);
  flat(g, "#fff3e2");
  // The ground is pulled frame by frame; the frames never quite meet.
  g.globalCompositeOperation = "multiply";
  const cw = 300,
    ch = 262,
    y0 = 262,
    cells = [];
  g.fillStyle = pink;
  g.fillRect(0, 0, W, y0 + 2);
  g.fillRect(0, y0 + 3 * ch - 1, W, 200);
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 3; i++) {
      if (i === 2 && j) continue;
      g.fillStyle = pink;
      g.fillRect(i * cw + r(3, -2), y0 + j * ch + r(3, -2), cw + r(3, -2), ch + r(3, -2));
      cells.push([(i + 0.5) * cw, y0 + (j + 0.5) * ch + 2, 0, 0.392]);
    }
  g.globalCompositeOperation = "source-over";
  const S = Object.fromEntries(Object.entries(STENCIL).map(([k, d]) => [k, new Path2D(d)]));
  const pull = (f, d, color, x, y, a, s, rule = "evenodd") => {
    f.save();
    f.translate(x, y);
    f.rotate(a);
    f.scale(s, s);
    f.translate(-352, -346);
    f.fillStyle = color;
    f.fill(d, rule);
    f.restore();
  };
  // The eighth frame was left unprinted: paper, Ben Day dots, a shadow and one turn.
  const star = [738, 742, 2.86, 0.475],
    turn = (t, w = 0) => [750 + Math.cos(t) * (127 + w), 752 + Math.sin(t) * (212 + w)];
  g.save();
  g.beginPath();
  g.rect(2 * cw + 2, y0 + ch + 2, cw, 2 * ch - 4);
  g.clip();
  screen(g, "#ff9d3a", [600, 524, 300, 524], (x, y) => 0.1 + 0.75 * step(700, 1060, y), { pitch: 13, angle: 0.5 });
  shape(g, black, "M640 1012C650 990 860 988 872 1012C862 1034 652 1036 640 1012Z");
  const from = 2.35,
    to = 7.3,
    [[ax, ay], [bx, by], [cx, cy]] = [turn(to, -36), turn(to, 36), turn(to + 0.3, -4)];
  shape(g, "#f2341f", brush(Array.from({ length: 14 }, (_, i) => turn(lerp(from, to + 0.03, i / 13))), (t) => 4 + 24 * t ** 0.8));
  shape(g, "#f2341f", `M${ax} ${ay}L${bx} ${by}L${cx} ${cy}Z`);
  g.restore();
  // Blank paper behind the wheel, or the arrow shows through its spokes.
  dot(g, cream, 637, 680, 34);
  const jobs = [...cells, star];
  for (const [x, y, a, s] of jobs) {
    const off = () => [x + r(5, -5), y + r(4, -4)];
    pull(g, S.all, cream, ...off(), a, s, "nonzero");
    pull(g, S.shell, yellow, ...off(), a, s);
    pull(g, S.leather, "#16b3b6", ...off(), a, s);
    g.globalCompositeOperation = "multiply";
    pull(g, S.shade, "#ff9d5c", ...off(), a, s);
    g.globalCompositeOperation = "source-over";
  }
  // Key plate: too much ink here, too little there, as the squeegee pleased.
  plate(g, (f) => {
    for (const [x, y, a, s] of jobs) pull(f, S.key, black, x, y, a, s);
    cut(f, "ENCORE", 34, 146, 116, { width: 832, color: black, weight: 27, gap: 17 });
    cut(f, "UN FAUTEUIL", 34, 246, 84, { width: 832, color: black, weight: 28, gap: 15 });
    const dry = Array.from({ length: 9 }, () => r(0.2, -0.12));
    dry[5] = dry[8] = -0.06;
    ink(f, "#000000", sheet, (x, y) => {
      const n = Math.min(2, (x / cw) | 0) + 3 * Math.max(0, Math.min(2, ((y - y0) / ch) | 0)),
        d = y < y0 ? 0.02 : dry[n];
      return 0.95 * step(0.74, 0.86, 0.36 * speck(x, y, 1.5) + 0.42 * cloud(x / 42, y / 90 + 3) + 0.3 * cloud(x / 2.2, y / 260) + d);
    }, "destination-out");
  });
  const small = { weight: 700, color: black };
  lines(g, ["On demande à une IA de dessiner", "une personne handicapée. L’IA dessine", "un fauteuil. À chaque fois."], 34, 1094, 28, 38, small);
  lines(g, ["(Celui-ci, au moins,", "fait des saltos.)"], 616, 1094, 28, 38, small);
}
// Capitals sawn off flush at one top and one baseline. Each letter is given half
// the weight of the stroke, `h` up and down and `v` across, and fills its width.
const saw = (a, b) => `M${a - (b - a) * 0.1} -10L${b + (b - a) * 0.1} 110`;
// How much wider a slanting stroke is than an upright one.
const slant = (run, v, h) => v * Math.hypot(1, ((run / 100) * h) / v);
const post = (x) => saw(x, x);
const arc = (w, v, h, a, b) =>
  Array.from({ length: 41 }, (_, i) => {
    const t = lerp(a, b, i / 40);
    return `${i ? "L" : "M"}${w / 2 + Math.cos(t) * (w / 2 - v)} ${50 + Math.sin(t) * (50 - h)}`;
  }).join("");
const CUT = {
  A: [82, (w, v, h) => saw(w / 2 - 0.35 * v, slant(w / 2, v, h)) + saw(w / 2 + 0.35 * v, w - slant(w / 2, v, h)) + `M${w * 0.2} ${80 - h}H${w * 0.8}`],
  C: [76, (w, v, h) => arc(w * 1.2, v, h, 5.42, 0.86)],
  E: [48, (w, v, h) => post(v) + `M0 ${h}H${w}M0 50H${w * 0.88}M0 ${100 - h}H${w}`],
  F: [46, (w, v, h) => post(v) + `M0 ${h}H${w}M0 52H${w * 0.86}`],
  I: [0, (w, v) => post(v)],
  L: [46, (w, v, h) => post(v) + `M0 ${100 - h}H${w}`],
  N: [72, (w, v, h) => post(v) + post(w - v) + saw(slant(w - 2 * v, v, h), w - slant(w - 2 * v, v, h))],
  O: [96, (w, v, h) => arc(w, v, h, 0, TAU) + "Z"],
  R: [60, (w, v, h) => post(v) + `M0 ${h}H${w * 0.5}C${w * 1.02 - v} ${h} ${w * 1.02 - v} 57 ${w * 0.5} 57H0` + `M${w * 0.42} 52L${w - 1.1 * v + 4} 110`],
  S: [56, (w, v, h) => { const c = ((h - 6.4) * 4) / 3; return `M${w - v} 26C${w - v} ${c} ${v} ${c} ${v} 27C${v} 53 ${w - v} 46 ${w - v} 73C${w - v} ${100 - c} ${v} ${100 - c} ${v} 74`; }],
  T: [58, (w, v, h) => post(w / 2) + `M0 ${h}H${w}`],
  U: [70, (w, v, h) => `M${v}-10V62C${v} ${113 - 1.33 * h} ${w - v} ${113 - 1.33 * h} ${w - v} 62V-10`],
  V: [78, (w, v, h) => saw(slant(w / 2, v, h), w / 2 - 0.35 * v) + saw(w - slant(w / 2, v, h), w / 2 + 0.35 * v)],
  Y: [74, (w, v) => `M${1.2 * v - 0.17 * w / 2} -10L${w / 2} 56L${w - 1.2 * v + 0.17 * w / 2} -10M${w / 2} 50V110`],
  ".": [0, (w, v, h) => `M0 ${100 - h}H${w}M0 ${100 - 1.5 * h}H${w}`],
  " ": [10, () => ""],
};
// Pairs that the eye would push together or apart.
const KERN = { YA: -15, TE: -3, EV: 0, VI: -1, "N.": 1, ".F": 2, FA: -12, AU: -2, UT: -3 };
function cut(g, text, x, y, high, { width, weight, gap, color }) {
  const h = weight / 2,
    k = high / 100,
    all = [...text],
    room = all.map((c, i) => (i ? gap + (KERN[all[i - 1] + c] ?? 0) : 0));
  let s = k,
    v = h,
    wide;
  for (let i = 0; i < 6; i++) {
    wide = all.map((c) => (c === "I" ? 2 * v : c === "." ? 2.5 * v : CUT[c][0]));
    s = width / wide.concat(room).reduce((a, b) => a + b);
    v = (h * k) / s;
  }
  g.save();
  g.beginPath();
  g.rect(x - 5, y - high, width + 10, high);
  g.clip();
  g.translate(x, y - high);
  g.strokeStyle = color;
  g.lineWidth = weight * k;
  g.lineCap = "butt";
  g.lineJoin = "miter";
  let at = 0;
  all.forEach((c, i) => {
    at += room[i];
    const p = new Path2D();
    p.addPath(new Path2D(CUT[c][1](wide[i], v, h)), new DOMMatrix([s, 0, 0, k, at * s, 0]));
    g.stroke(p);
    at += wide[i];
  });
  g.restore();
}

// Constructivist, on green stock. Every line obeys the slant except one,
// which has a weight on the end of it.
function biais(g) {
  const green = "#147055",
    black = "#161513",
    bone = "#f7eedb",
    brass = "#ffc531",
    lean = -0.235;
  flat(g, green);
  crayon(g, "#0a4333", [0, 0, W, 620], (x, y) => 0.8 - (x * 0.5 + y) / 700);
  const frame = (f, draw) => {
    f.save();
    f.translate(450, 560);
    f.rotate(lean);
    draw(f);
    f.restore();
  };
  // The chart: bars of noughts and ones, on axes that are sure of themselves.
  const bars = [[-196, 138], [-40, 262], [116, 204], [272, 441], [428, 335]],
    r = dice(1923),
    inks = [new Path2D(), new Path2D()];
  bars.forEach(([x, h], i) => {
    let d = `M${x} 100V${100 - h}H${x + 132}V100Z`;
    for (let y = 114 - h; y < 72; y += 35)
      for (let n = 0; n < 4; n++) {
        const u = x + 12 + n * 29;
        d += r() < 0.5 ? `M${u + 5} ${y}H${u + 16}L${u + 21} ${y + 5}V${y + 20}L${u + 16} ${y + 25}H${u + 5}L${u} ${y + 20}V${y + 5}ZM${u + 7} ${y + 6}V${y + 19}H${u + 14}V${y + 6}Z` : `M${u + 7} ${y}H${u + 15}v25H${u + 7}V${y + 9}L${u + 2} ${y + 10}V${y + 5}Z`;
      }
    inks[i % 2].addPath(new Path2D(d));
  });
  frame(g, () => {
    for (let i = 1; i < 8; i++) line(g, "#2f8a6a", 3.5, `M-222 ${100 - i * 66}H760`, "butt");
    g.fillStyle = green;
    for (const [x, h] of bars) g.fillRect(x, 100 - h, 132, h);
    shape(g, black, inks[0], "evenodd");
    shape(g, bone, inks[1], "evenodd");
    // Litho crayon: every bar darkens towards its foot.
    g.save();
    g.clip(inks[1], "evenodd");
    crayon(g, "#c2ab7f", [-60, -350, 480, 460], (x, y) => 0.12 + (y + 60) / 400);
    g.restore();
    g.fillStyle = black;
    g.fillRect(-760, 100, 1500, 48);
    line(g, bone, 13, "M-222 100V-424", "butt");
    shape(g, bone, "M-222-478L-194-414H-250Z");
    for (let i = 1; i < 8; i++) line(g, bone, 8, `M-222 ${100 - i * 66}h-26`, "butt");
    fit(g, "HANDICAP, SOCIÉTÉ ET IA", -466, 135, 34, { font: HEAVY, color: bone, track: 6, width: 456 });
    block(g, "UNE HISTOIRE DE", -466, 168, 54, 540, bone);
    block(g, "BIAIS", -466, 240, 206, 674, bone);
  });
  ink(g, green, [0, 290, W, 830], (x, y) => 0.9 * step(0.84, 0.92, speck(x, y, 1.6)) * step(0.45, 0.8, cloud(x / 80 + 3, y / 80)));
  // The mason, the string and the only honest line on the sheet.
  mason(g, 724, 134, black, green);
  for (const [c, w] of [[black, 15], [brass, 9.5]]) line(g, c, w, "M818 82V896", "butt");
  g.save();
  g.translate(818, 884);
  g.scale(1.3, 1.3);
  const bob = "M-13 0H13V12H32V70L0 128L-32 70V12H-13Z";
  line(g, black, 7, bob);
  shape(g, brass, bob);
  shape(g, black, "M-32 26H32V38H-32ZM-22 50H-14V68L-2 96L-22 70Z");
  g.restore();
  lines(g, ["Cette affiche est droite.", "Ce sont les données qui penchent."], 856, 1112, 41, 50, { weight: 700, align: "right", color: bone });
}
// Block capitals, corners clipped.
const BLOCK = {
  A: [76, "M0 100V18L18 0H58L76 18V100H46V76H30V100ZM30 28V52H46V28Z"],
  B: [76, "M0 0H62L76 14V38L64 50L76 62V86L62 100H0ZM30 25V39H46V25ZM30 61V75H46V61Z"],
  D: [76, "M0 0H58L76 18V82L58 100H0ZM30 26V74H46V26Z"],
  E: [64, "M0 0H64V26H30V38H58V62H30V74H64V100H0Z"],
  H: [76, "M0 0H30V37H46V0H76V100H46V63H30V100H0Z"],
  I: [30, "M0 0H30V100H0Z"],
  N: [80, "M0 0H28L50 46V0H80V100H52L30 54V100H0Z"],
  O: [76, "M14 0H62L76 14V86L62 100H14L0 86V14ZM30 26V74H46V26Z"],
  R: [76, "M0 0H62L76 14V44L64 56L76 68V100H46V68H30V100H0ZM30 25V43H46V25Z"],
  S: [76, "M14 0H76V26H30V38H62L76 52V86L62 100H0V74H46V62H14L0 48V14Z"],
  T: [74, "M0 0H74V26H52V100H22V26H0Z"],
  U: [76, "M0 0H30V74H46V0H76V86L62 100H14L0 86Z"],
  " ": [22, ""],
};
function block(g, text, x, y, high, width, color) {
  const set = [...text].map((c) => BLOCK[c]),
    gap = text.length > 6 ? 13 : 9,
    k = width / set.reduce((a, [w]) => a + w + gap, -gap),
    p = new Path2D();
  let at = x;
  for (const [w, d] of set) {
    p.addPath(new Path2D(d), new DOMMatrix([k, 0, 0, high / 100, at, y]));
    at += (w + gap) * k;
  }
  shape(g, color, p, "evenodd");
}
// Sitting on the edge, facing right, string in the outstretched hand. Origin at the seat.
function mason(g, x, y, black, ground) {
  g.save();
  g.translate(x, y);
  const body = "M-24 8C-34-20-28-62-8-72C6-78 20-72 22-58L92-56V-44L20-36L18-18L56-14C64-12 66-6 64 2L58 58H72V70H38L42 14L-2 14Z";
  line(g, ground, 9, body);
  shape(g, black, body);
  line(g, black, 15, "M2-84V-66", "butt");
  dot(g, black, 4, -96, 17, 19);
  shape(g, black, "M-16-104C-14-124 20-126 24-108L42-104V-98H-16Z");
  dot(g, black, 94, -50, 9);
  g.restore();
}

export const SMALL = {
  bal: [0, 0, 900, 300],
  fronton: [0, 300, 900, 300],
  chat: [0, 600, 300, 450],
  valse: [300, 600, 300, 450],
  grenier: [600, 600, 300, 450],
  blank: [10, 1060, 130, 130],
  kraft: [160, 1060, 130, 130],
};
export function small(g) {
  flat(g, "#e9e2cf");
  const black = "#191816";
  // Newsstand placard. Reviewer number two looks over the edge of the page.
  g.fillStyle = "#ffd21f";
  g.fillRect(0, 0, 900, 300);
  reviewer(g, 764, 124, black);
  fit(g, "LE RELECTEUR N° 2", 26, 98, 88, { font: HEAVY, width: 610, color: black });
  fit(g, "N’EST PAS CONVAINCU", 26, 204, 99, { font: HEAVY, width: 848, color: black });
  g.fillStyle = black;
  g.fillRect(0, 224, 900, 76);
  fit(g, "mais il a un article à vous faire citer", 450, 276, 44, { font: SLAB, weight: 700, align: "center", width: 836, color: "#ffd21f" });
  // Enamel header for the lit columns.
  const green = "#17392b",
    gold = "#d9b566",
    cream = "#f6e9c4";
  g.fillStyle = green;
  g.fillRect(0, 300, 900, 300);
  line(g, gold, 5, "M26 326H874V574H26Z", "butt");
  line(g, gold, 2, "M38 338H862V562H38Z", "butt");
  // Fired gloss, then the lettering with its thickness of enamel.
  g.save();
  g.beginPath();
  g.rect(0, 300, 900, 300);
  g.clip();
  g.globalAlpha = 0.09;
  shape(g, "#ffffff", "M0 300H900V372Q470 408 0 470Z");
  g.globalAlpha = 1;
  for (const [y, color] of [[486, "#0c2118"], [481, cream]]) cut(g, "YANNISTEVISSEN.FR", 64, y, 96, { width: 772, color, weight: 17, gap: 11.5 });
  for (const x of [52, 848])
    for (const y of [352, 548]) {
      dot(g, "#0c2118", x, y + 1.5, 7);
      dot(g, gold, x, y, 5.6);
      line(g, "#5d4a1d", 1.8, `M${x - 3.6} ${y - 2}L${x + 3.6} ${y + 2}`);
    }
  g.restore();
  type(g, "visite libre  ·  sans file d’attente", 450, 535, 36, { font: DIDONE, style: "italic", align: "center", color: gold });
  notice(g, black);
  waltz(g);
  clearance(g, black);
  g.fillStyle = "#c39a63";
  g.fillRect(150, 1050, 150, 150);
}
function reviewer(g, x, y, black) {
  g.save();
  g.translate(x, y);
  const pale = "#fff3cf";
  // Bald head, ears, eight fingers on the ledge.
  for (const s of [-1, 1]) {
    shape(g, black, `M${s * 70}-52C${s * 92}-66 ${s * 96}-28 ${s * 72}-22Z`);
    shape(g, pale, `M${s * 70}-47C${s * 86}-57 ${s * 88}-32 ${s * 72}-28Z`);
  }
  shape(g, black, "M-78 0C-82-150 82-150 78 0Z");
  shape(g, pale, "M-72 0C-76-140 76-140 72 0Z");
  line(g, black, 3, "M-16-108Q0-114 16-108M-22-97Q0-103 24-98");
  for (const s of [-1, 1]) {
    // Spectacles over eyelids at half mast, looking down at you.
    dot(g, black, s * 33, -44, 31);
    dot(g, "#ffffff", s * 33, -44, 24.5);
    g.save();
    g.beginPath();
    g.arc(s * 33, -44, 24.5, 0, TAU);
    g.clip();
    dot(g, black, s * 33 - 11, -34, 9.5);
    g.fillStyle = "#e5b98c";
    g.fillRect(s * 33 - 30, -80, 60, 37);
    g.fillStyle = black;
    g.fillRect(s * 33 - 30, -44, 60, 4.5);
    g.restore();
  }
  line(g, black, 6, "M-4-48Q0-52 4-48M-63-48L-74-52M63-48L74-52");
  line(g, black, 9, "M-58-82L-14-80");
  line(g, black, 9, "M14-90Q36-112 60-94");
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const u = s * 96 + (i - 1.5) * 15;
      line(g, black, 16, `M${u}-5V2`);
      line(g, pale, 10, `M${u}-5V2`);
    }
  g.restore();
}
// Lost pen, photocopied once too often.
function notice(g, black) {
  const paper = "#f4f1ea",
    r = dice(17);
  g.fillStyle = paper;
  g.fillRect(0, 600, 300, 450);
  fit(g, "STYLO PERDU", 16, 658, 53, { font: HEAVY, width: 268, color: black });
  g.save();
  g.beginPath();
  g.rect(16, 672, 268, 184);
  g.clip();
  g.fillStyle = "#e3e0d8";
  g.fillRect(16, 672, 268, 184);
  screen(g, black, [16, 672, 268, 184], (x, y) => 0.06 + 0.42 * step(70, 220, Math.hypot(x - 112, (y - 768) * 1.15)), { pitch: 4.6 });
  // What it was writing when it was taken.
  const scrawl = "M58 838C78 818 92 822 84 834S104 846 110 832S132 822 126 836S146 842 159 836";
  line(g, paper, 11, scrawl);
  line(g, black, 4.5, scrawl);
  // Far jaw, pen, near jaw: the pen is held by the middle, and only there.
  g.translate(124, 764);
  g.rotate(-0.45);
  const both = (d, w) => {
    line(g, paper, w + 9, d, "butt");
    line(g, black, w, d, "butt");
  };
  both("M96-26H-14Q-29-26-29-12V20", 17);
  const pen = "M-14-88Q-14-94-8-94H8Q14-94 14-88V50H-14Z",
    nib = "M-13 50H13L4 78V88H-4V78Z";
  line(g, paper, 15, pen + nib);
  line(g, black, 7, pen);
  shape(g, "#ffffff", pen);
  shape(g, black, nib + "M-14-94H14V-62H-14Z");
  line(g, black, 3, "M-14 38H14", "butt");
  line(g, "#ffffff", 3, "M-7 56L-1 74", "butt");
  line(g, paper, 11, "M17-84H24V-34", "butt");
  line(g, black, 5.5, "M10-84H23V-34", "butt");
  line(g, "#b9b5ab", 4, "M-6-54V34", "butt");
  both("M96 30H42Q30 30 30 18V-8", 17);
  // Wrist, elbow, and off the edge of the photograph.
  both("M92-44V48", 34);
  both("M108 2H220", 46);
  for (const y of [-26, 30]) dot(g, paper, 92, y, 5);
  dot(g, paper, 132, 2, 15);
  dot(g, black, 132, 2, 8);
  g.restore();
  fit(g, "Vu pour la dernière fois", 16, 883, 24, { weight: 700, width: 262, color: black });
  fit(g, "dans la pince d’un robot.", 16, 911, 24, { weight: 700, width: 268, color: black });
  for (let i = 0; i < 7; i++) {
    const x = (i * 300) / 7;
    if (i) line(g, black, 1.2, `M${x} 926V1050`, "butt");
    if (i === 1 || i === 4 || i === 5) {
      g.fillStyle = "#8d8a80";
      const from = 930 + r(9);
      g.fillRect(x, from, 300 / 7, 1050 - from);
      continue;
    }
    g.save();
    g.translate(x + 30, 1045);
    g.rotate(-Math.PI / 2);
    fit(g, "Rends-le !", 0, 0, 24, { weight: 700, color: black, width: 113 });
    g.restore();
  }
  line(g, black, 1.2, "M0 926H300", "butt");
  // Toner where it should not be.
  ink(g, black, [0, 600, 300, 450], (x, y) => 0.55 * step(0.86, 0.93, speck(x, y, 1.2)) + 0.13 * step(0.72, 0.8, cloud(x / 1.6, 9 + y / 900)));
}
// Dancing lessons for people with forty papers to read by Monday.
function waltz(g) {
  const navy = "#1d3557",
    red = "#c93a22";
  g.fillStyle = "#bcd8dc";
  g.fillRect(300, 600, 300, 450);
  fit(g, "Lire un article", 320, 646, 44, { font: DIDONE, style: "italic", width: 260, color: navy });
  fit(g, "en trois pas", 320, 688, 44, { font: DIDONE, style: "italic", width: 206, color: navy });
  // The dance floor is the paper itself.
  g.save();
  g.translate(450, 872);
  g.rotate(0.035);
  g.fillStyle = "#1d355733";
  g.fillRect(-119, -161, 250, 334);
  g.fillStyle = "#fffdf6";
  g.fillRect(-126, -168, 250, 334);
  g.fillStyle = navy;
  g.fillRect(-92, -150, 182, 11);
  g.fillRect(-58, -134, 114, 7);
  g.fillStyle = "#c3cfd6";
  for (let i = 0; i < 24; i++) {
    const y = -112 + i * 11;
    for (const x of [-110, 7]) if (!(x > 0 && i > 4 && i < 15) && !(x < 0 && i > 18)) g.fillRect(x, y, i % 6 === 5 ? 60 : 101, 5);
  }
  line(g, navy, 3, "M14-60V48H108", "butt");
  line(g, "#4f8f95", 5, "M18 40C46 36 44-30 66-26S86-46 106-52");
  g.restore();
  // A left shoe and a right one: the big toes face each other.
  const sole = (x, y, a, side) => {
    const d = "M-13-24C-15-40-4-48 5-46C15-44 16-28 13-16C11-6 8-2 8 6H-7C-7-4-11-12-13-24ZM-7 12H8C10 32-8 32-7 12Z";
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.scale(side, 1);
    line(g, "#fffdf6", 9, d);
    shape(g, side > 0 ? navy : red, d);
    g.restore();
  };
  const pair = (x, y, a) => {
    for (const s of [-1, 1]) sole(x - s * 19 * Math.cos(a), y - s * 19 * Math.sin(a), a - s * 0.13, s);
  };
  g.setLineDash([2, 9]);
  line(g, red, 4, "M378 764C330 838 470 800 510 858S470 1000 392 990");
  g.setLineDash([]);
  pair(366, 768, -0.05);
  pair(520, 890, 1.15);
  pair(357, 992, -0.42);
  const tag = (n, text, x, y, w) => {
    g.fillStyle = navy;
    g.fillRect(x, y - 24, w, 34);
    dot(g, red, x + 4, y - 7, 19);
    type(g, n, x + 4, y + 2, 25, { weight: 700, align: "center", color: "#ffffff" });
    fit(g, text, x + 30, y + 1, 24, { weight: 700, color: "#ffffff", width: w - 40 });
  };
  tag("1", "le titre", 440, 774, 122);
  tag("2", "les figures", 324, 892, 160);
  tag("3", "la conclusion", 408, 1032, 186);
}
// Everything must go, on the brightest stock in the shop.
function clearance(g, black) {
  g.fillStyle = "#ff7a3d";
  g.fillRect(600, 600, 300, 450);
  fit(g, "VIDE-", 620, 706, 114, { font: HEAVY, width: 260, color: black });
  fit(g, "DISQUE", 620, 786, 90, { font: HEAVY, width: 260, color: black });
  for (const [t, x, y, a] of [["final_v2", 822, 874, 0.09], ["final", 684, 872, -0.07]]) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    line(g, "#ff7a3d", 9, "M-66-62H54L66-50V62H-66Z");
    shape(g, black, "M-66-62H54L66-50V62H-66Z");
    shape(g, "#fff3e2", "M-56 0H56V62H-56Z");
    shape(g, "#b9b3a8", "M-34-62H34V-14H-34Z");
    shape(g, black, "M10-56H23V-20H10Z");
    line(g, "#d8472f", 4, "M-56 10H56", "butt");
    type(g, t, 0, 45, t.length > 5 ? 26 : 32, { weight: 700, align: "center", color: black });
    g.restore();
  }
  fit(g, "Tout doit disparaître :", 620, 973, 25, { weight: 700, width: 260, color: black });
  type(g, "final, final_v2,", 620, 1002, 25, { weight: 700, color: black });
  fit(g, "final_v2_VRAIMENT.", 620, 1032, 27, { weight: 700, width: 260, color: black });
}

export const SHEETS = {
  parle: { title: "Qui parle ?", draw: parle },
  encore: { title: "Encore un fauteuil", draw: encore },
  biais: { title: "Une histoire de biais", draw: biais },
};

// The game's own power chair, photographed and cut into screens (660 units a side).
const STENCIL = {
  all: "M439 30l47-1 15 3 8 4 5 4 6 9 3 6 1 0 1-2 1-1 2 0 2 1 3 18 0 15-5 32-3 35-6 40 1 2 6 3 6 4 3 7 0 8-1 16-3 6-6 4-1 3 7 16 7 18 3 18 1 18 0 20-3 16-3 9-5 9 0 4-1 3-49 14-39 9 1 1 48 7 33 6 25 8 18 10 2 3-1 1-2 0-1 2 7 7 7 11 1 0 12 0 6 2 1 3 1 17 11 4 2 3 0 3 1 1 8 5 4 4 3 5 4 10 1 9-1 13-3 14-6 11-5 7-8 6-5 2-11 1-7-1-7-3-7-6-2 0-12 25-8 11-7 7-9 7-9 5-18 4-12 0-12-2-14-7-5-3-8-7-7-10-5-10-5-14-1-1-23 6-7 1-24-3-1 1 2 10 0 15-1 10-6 15-7 10-8 8-8 4-9 2-12 0-12-6-5-4-5-5-5-11-2-15 0-9 2-9 6-15 9-13 0-1-1-1-47-11-11 5-13 5-9 1-11 0-6 15 1 2 23 7 7 3 3 4-1 2-3 2-19 6-32 9-7 0-7-1-17-3-74-19-21-7-7-4-2-2 1-1 10 1 34-9 2-1 0-6 1-14 5-12 6-10-3-15-4-5 1-3 4-2 2-2 1-17 4-3 8-1 6 2 5 3 10-2 2-2 5-8 0-2-4-1-1-2 0-7 1-9 5-13 6-13 9-14 10-11 12-10 11-6 1-2-3-6-2-10-2-9 1-11 6-13 4-6 7-5 9-4 15-3 0-1-7-4-5-3-4-6-2-5-2-11 0-16 1-7 2-5 5-5 4-2 12-3 20 1 16 3 11 3 1-1-5-18-7-13-6-8-7-3-9-1-31 4-2-2 1-2-1-1-34 6-19 1-15-2-2-2 0-3 2-3 4-2 16-6 55-13 19-3 13-1 16 1 5 1 3 3-2 4-10 5-8 3 0 1 10 5 8 7 4 6 5 10 7 19 5 19 4 38 2 1 19-1 18 2 0-2-9-13-6-15-2-1-10-2-2-2-2-3 1-3 2-2 10-5 1-2 1-39-2-38 3-25 3-17 8-22 11-23 7-12 11-15 13-13 11-8 12-6zM521 272l-3 3-6 3-1 1 6 8 3 7 1 10-1 21 9 0 1-2 0-11-2-21-5-18-1-1zM528 341l-4 6-5 3-13 6-11 4 0 1 3 1 17 3 5-2 5-6 3-11zM549 485l-2 2-2 7 1 6 2 1 6-3 2 1 1 2-2 3-6 7 0 2 2 1 6-2 2 1 0 3-1 2-8 7-2 15-5 16 4 9 1 4-3 2-5-4-2 0-1 2 3 10-2 3-2 1-5-6-9 7-6 3-9 2-2 2-1 1 1 2 8 2 7 0 6-1 6-4 7-5 8-9 5-9 7-19 4-19 0-9-1-11-3-13-4-8-3-3zM619 508l-1 1 1 3 3 9 1 14 0 3-7 12-3 4-7 5-8 1 2 2 6 0 7-3 5-6 4-8 3-11 0-11-2-9zM167 525l0 2 5 4 4 6 1 1 3-1 2 1 0 1-4 4 1 1 1 0 2-3 1-4-1-2-3-4-4-3-4-2zM196 545l-1 13-3 11 3 1 16 4 2 1 2-1-1-2 5-12-1-2-12-6zM365 573l0 2 5 6 3 8 1 9-2 12-2 6-7 10-6 4-4 2-10 0 0 1 3 1 4 1 5 0 9-5 6-8 5-11 2-12-1-13-4-9-4-4z",
  leather: "M437 39l14-1 3 1 15 0 3 1 8 0 5 1 7 3 5 4 6 8 2 5 3 10 2 13 0 41-1 3-1 19-8 49 0 3 1 2 1 0 1-1 1-5 8-56 0-8 1-3 0-17 1-2 1 0 1 2 0 17-1 3-1 19-12 71-1 1-1-1 1-8-1-1-3 3 0 3-2 2-10-1-23 6-4 1-2 4 1 1 30-1 7 3 0 11-1 3 0 17-1 6-2 2-3 0-11-2-14-1-10 1-5 1-4 3-3 3-3 4-2 9 0 17-2 2-25-25-20-16-2-3 15-6 13-8 19-17 1-2 0-1-1 0-7 0-4 1-15 13-6 3-4-1 0-1 0-2-1-1-8-1-9 0-5 1-3 3-3 1-5-6 5-5 1-6-1-4-4-3-4-1-4 1-4 3-2-1-1-56 2-10 2-20 11-31 14-27 13-19 10-10 13-8 11-4zM514 87l1-1 1 2-1 7-1 1-1-2zM268 178l26-1 5 2 3 2 1 2-1 2-4 3-6 3-17 6-16 4-37 8-19 3-16 1-15-3-2-2-1-2 1-2 4-3 6-3 17-6 16-4 38-8zM519 197l1-1 4 2 6 4 2 4 1 6-1 21-3 6-3 2-3 3-1 0-9-13 4-29zM498 236l1 0 1 2-2 29-1 0-1-2 0-16 1-3 0-9zM351 237l1-1 5 5-3 4-2 4-1-1zM512 253l1-1 5 9 4 9-4 5-5 3-3-2zM377 267l3 0 17 12 34 33 4 6 2 8 5 7 5 4 0 1-18 4-15 4-13 10-19 17-8 5-10 5-20 6-11 2-11 0-41-13-21 0-12 0-9-3-11-6-4-3-5-6-3-7 1-7 5-12 8-10 7-5 11-4 73-12 16-1 3-1 16 0 3 1 6 0 6 3 7 5 5 1 0-1-7-4-11-10-6-9-4-8-2-7 2-2 10 0zM520 330l6 0 3 7-3 8-8 6-11 5-14 5-21 5-3-1-2-3-9-18 0-1 1-2 22 3 19 0 9-2 5-4 4-6zM448 343l4 0 3 3 9 18 0 2-1 1-65 13-24 18-5 1-2 2-3 2-14 4-22 0-14-2-7-2-4-5-4-3-3 0-11 4-11-2-6-7-3-1-14 4-19-7-6-3-7-7-3-7 1-4 14 11 15 5 32 0 6 1 35 12 18 0 18-4 14-4 6-3 13-10 19-17 10-6 12-4zM211 400l7-1 7 1 48 9 33 10 9 4 5 3 3 4 2 7-2 11-3 7-4 3-5 2-5 1-12 0-3-1-8 0-3-1-14-1-4-2-3-3-1-5-1 0-2 4-2 2-7 0-14-3-2-2 1-7-1-5-1-1-3 1-7 9-2 2-13-4-2-3-2-5 1-9 3-15 3-7 2-3z",
  shell: "M440 34l31-1 3 1 14 0 3 1 5 0 6 2 6 3 6 6 3 6 4 12 2 12 0 8 1 3 0 26-1 3 0 13-1 3 0 8-1 3-1 13-11 68-2 2-3-2-2-2 0-4 3-14 0-5 8-48 1-17 1-3 0-17 1-3-1-27-2-12-3-12-8-13-5-4-4-3-15-3-10 0-3-1-23 0-2-1zM501 238l2 1 4 5-1 5 0 26 2 2 1 0 7 8 5 13 0 24-2 8-3 6-3 3-5 3-10 3-26-1-15-3-13-19-9-11-1-20 3-10 4-6 5-3 8-3 20 0 19 3 4 0 1-3 0-16 1-3 0-10zM253 244l19-1 3 1 20 2 14 5 5 4 4 4 2 4 3 10 0 21-1 5-5 3-18 2-41 7-9-4-8-6-4-8-2-7 0-24 3-8 2-3 7-5zM436 320l1 0 4 4 8 12-2 1-7-6-3-6zM216 382l2 0 2 1 5-1 8 5 18 6 0 1-11 9-6 0-14-3-8 0-2 1-3 3-3 12-3 15 0 7 1 4 2 2 14 4 0 1-3 11 2 2 6-1 4-3 2-5 3-3 14 3 8 1 1 1-4 13 1 1 6 0 4-2 2-2 2-6 2-2 13 2 8 0 3 1 16 0 7-1 4-4 3-7 2-10 0-7-7-7-11-5-16-5-1-1 4-3 14-6 4 2 3-1 19 1 6 4 0 4 2 2 4 1 14 3 6 0 3 1 36 0 14-2 7-3 1-2 0-4 3-2 1-2 0-4 5-2 31 3 41 7 28 7 16 6 8 4 4 4 1 3 1 4 8 8 5 8 3 7 6 12 2 9 0 6-3 5-5 1-4-3-4-14-4-8-7-9-4-4-12-9-6-2-11 2-7 2-12 9-9 9-32 44-14 16-23-5-1-1-2-6 1-4-2-1-4 0-5 1-10 6-24 0-9-7-8-1-6 0-5-3-5 1-5 7-3 2-27 0-3 1-17 0-3 1-50 0-32-5-22-5-19-7-12-10-2-7 3-4 5-3 5-9 0-2-3 0-2-2-1-6 1-7 4-13 8-17 13-19 10-10 10-7zM444 449l-5 1-6 4-4 5-1 5 1 4 2 2 5 3 3 4-2 0-2-1-1 3 2 3 2-1 0-3 3-2 8-14-2-5 3-1 1-2 0-2-3-3zM530 475l6-1 2 1 2 2-2 2-2 2-3 0-4-3z",
  key: "M437 30l35-1 4 1 3-1 4 1 4-1 3 2 4-1 3 2 3 0 11 4 6 6 6 10 5-1 2 2 3 11-1 2 2 3-1 4 1 3 0 6-1 3 1 5-2 5 1 3-2 3 1 3-2 3 1 3-2 8 0 10-1 3-1 18-7 44 1 2 9 4 4 5 1 4 0 9 1 7-2 5 0 3-3 7-6 5 0 3 9 20 7 24-1 4 2 3-1 4 2 5 0 6-1 3 1 20-2 5 1 3-2 3 0 3-1 2-2 7-2 5-7 9-4 3-19 7-3-1-20 4-3 4-2-2-4 0-65 13-25 2-5-2-3-2-4 0-2 1 2 5-1 4 1 1 2 0 16-3 25-3 25-5 3 1 2-1 4 2 6 0 28 4 36 7 32 10 8 4 10 7 1 3-1 1-1-1-1 1 0 1 9 10 7 13 4 2 12 0 2 4 1 11 11 5 1 6 8 4 6 6 3 4 4 11-1 3 2 3 0 11-2 4 0 3-1 2 0 2-5 14-10 14-7 4-8 3-3-1-7 0-2-1-8-2-7-6-2-1-2 3-1 4-11 19-8 12-8 8-9 6-8 4-14 4-2-1-5 1-3-1-7 1-9-3-15-6-6-4-3-4-5-3-6-8-6-12-4-13-1-1-6 0-18 5-3 0-6 1-5-1-4 1-4-2-3 1-3-2-1 0-2 2 3 9-1 4 1 3-1 6 1 5-2 3 0 3-4 13-7 12-7 6-3 4-8 4-6 2-7 0-3-1-3 1-8-3-8-4-8-8-4-8-3-9 1-3-2-3 0-11 2-4 0-3 1-2 3-1 0-1-2-3 2-5 1-1 0-4 2-1 2 2 1-2 1 1 0 2-4 3 0 4 1 1 2-1 1 2-1 1-2 0-1 1 2 3 2 0 1-1 1 0 1-1-1-1 0-2 2 0 3-4-1-2-2 0-2 6-2 0 0-4 2-2-1-1 6-3 1 2 1-1 1-6 3-1 1-3 2-4 0-1-2-1-3 0-2 2 3 3 0 2-3 1 0-2-3-2-4 5-1 3-1 2-2-2-2 0 9-14-42-11-7-1-10 6-14 5-2-1-3 2-13 0-1-2 8-24-2-1-6-1-3 0-1 1-7 20-2 3-1 0-11-5-12-8 0-3 5-14 0-1-10-2-2 1-2 6-2 1-4-4-4-3-7-2-9 1-4 3-2 2 2 1 1 7 2 11-3 1-13-4 0 4 5 1 2 1 0 1-6 1-2-1-1 2 0 2 1 1 4-1 3 1 7 1 2-2 1-7 4-1 5 5 0 3-2 2-5 2-4-1-2 2 1 1 7 0 9 2 4 0 5 2 3 0 7-17 3-4 2 2-1 3 1 6-3 7-1 5 8 3 2 0 10 3 3-1 1 2 10 1 3 2 9 2 16 5 4 2 2 4-2 3-2 2-9 3-39 11-2-1-3 2-8 0-4-2-3 0-2-1-8-1-2-1-2 0-29-8-6-1-6-2-9-2-9-3-14-3-23-7-8-4-1-2 1-1 4-1 4 2 3-1 34-8 3-6-2-4 0-3 2-3-1-3 1-1 3 0 0-1-1-3 0-2 4-10 2-1 0-1 2-6-3-15-3-4 2-4 3-1 2-2 0-2-1-5 1-6 2-1 3 1 12 0 11-4 7-2 6-9-6-4 0-10 2-9 5-13 8-15 12-17 12-11 13-8 2 0 3 1 2 0 0-1-4-4-2-4-2-6 1-4 1 0 3 3 12 9 9 3 5 1 32 0 12 3 19 8 10 2 15 0 0-1-1 0-12 0-8-2-12-5-21-6-33 0-9-3-11-6-7-6-3-5-2-6 0-4 4-13 7-12 9-7 15-4 3 0 2-1-14-9-3-5-3-8 0-5-1-3 0-16 2-8 3-6 4-4 4-2 12-3 7 0 3 1 8 0 15 2 13 4 1 0 1-1-8-23-7-10-1-3-5-3-6-2-3-1-4 0-6 2-5-1-4 2-4-1-3 2-11-1 1-3-4 0-12 3-26 4-19 0-9-3-2-3 0-2 2-3 5-3 19-7 48-11 33-5 13 0 11 3 3 3-2 5-4 2-14 6 0 1 6 1 6 3 7 7 9 16 7 19 6 24-1 3 2 3-1 5 2 5-1 6 2 6 0 5 0 1 9 0 3-1 8 0 9 2 2-1 6 1 1-2-2-1-1-3-2-2-5-7-5-15-6-2-3 0-4-2-3-3 1-5 2-2 11-6 0-9 1-3 0-3 1-3 1 0 2 3 4 4 4 0 6-3 2-5-2-7-4-2-7 0-2 1-3 6-1 0-1-2 0-18 0-3-1-3 1-7-2-7 0-2 0-17 2-3-1-7 2-3 0-5 1-1 0-1 0-4 1-3 0-3 1-1 0-3 11-30 11-22 10-16 5-7 13-13 5-4 1-3 3-3 10-5zM431 36l-3 1 0 1 3 0zM433 36l2 1 27 0 3 1 11 0 7 1 10 4 7 6 4 8 4 11 2 11 0 8 1 3 0 24-1 3-1 25-1 3 0 4 1 0 2-17 0-8 1-3 0-40-3-17-2-8-4-6-5-7-6-3-8-2-7-1-13 0-3-1zM495 38l0 1 11 9 7 7 4 7 0 2 1 0-1-4-2-8-4-6-4-4-5-3zM438 41l-13 2-11 3-13 9-11 12-10 14-14 27-10 31-2 20-2 10 1 53 1 1 2-2 3-1 4 0 7 6 2 6-2 4-4 5 2 3 2 0 3-3 6-2 9 0 9 2 4 4 6-3 10-8 0-1-5 0-8-3-2-2 3-1 4-1 7 2 9-1 15-3 46-12 14-4 2-3-1-2-14-2-16 1-31 7-3 0-20 5-13 6-1 4-2 0-1-1 3-5 4-3 18-8 28-7 23-4 11 0 9 2 1-1 1-4 7-46 1-19 1-3 0-41-2-13-2-10-2-5-7-8-9-4-5-1-8 0-3-1-15 0-3-1zM518 85l0 11 1 3 0 12-1 3 0 17-1 3 0 8-1 3-1 13-7 41 0 5-3 14 0 4 1 0 1-2 0-4 7-40 4-28 0-8 1-3 1-37-1-5 0-9 0-1zM507 152l0 3 0 1 1 0 0-3 0-1zM269 180l-18 3-38 8-16 4-17 5-7 4-1 2 1 1 7 0 7 2 13-2 77-17 22-6 1-2-1-1-5-1zM450 230l-13 3-23 21-5 3-18 8-1 1 18 15 23 23 1 0 0-2 0-12 3-9 2-4 8-7 7-3 6-1 18 1 12 2 1-1 1-4 0-17 1-3 1-9-1-1-4-1-31 1-3-4zM379 242l-6 2 1 1 11 2 5 0 6-2 0-2-9-1zM502 242l-1 11-1 17 1 2 1 0 1-7 0-18 1-3-1-2zM258 246l-5 1-7 2-3 3-3 6-2 9 0 11 1 3 0 10 5 9 8 3 13 0 3 1 16 0 14-2 13-2 3-3 3-4 2-11 0-5-1-3 1-7-1-4-4-5-2-2-6-4-13-3-15-2-9 0-3-1zM358 248l-2 5 1 1 2 0 1-1zM378 269l-13 4-8 0-1 0 0 1 1 5 4 8 10 12 12 9 9 3 12 0 21 0 1-1-29-28-14-11-3-2zM457 272l-9 2-4 3-5 7-1 7-1 11 1 10 17 21 11 0 3 1 27 0 5-1 7-3 4-4 4-6 1-9 0-17-3-9-2-2-5-4-13-4-15-2-8 0-3-1zM521 273l-3 3-6 3 6 9 3 7 0 6 1 3-1 20 1 1 3-1 3 1 1-1 0-12 1-3-2-6 1-6-2-3 0-8-4-12zM339 304l-18 2-62 10-11 2-11 3-4 3-9 10-3 9-2 10 2 7 3 3 9 7 11 4 4 1 33 0 9 3 27 9 5 1 12 0 10-2 20-5 18-10 12-12-1-1-8-1-3-3 1-4 9-7 12-4 11-2 6 0 3-1 3 1 6 0 7-1 1-1-6-9-2-8-3-2-27 0-5 1-7-1-13-4-7-5-5-1-4 0-6-2zM521 332l-2 3 1 1 1-1 3-2 0-1zM528 343l-4 5-9 5-20 7 0 2 3-1 3 2 3 0 2 1 3 0 2 1 5 0 5-3 4-5 3-8 0-3 1-3zM449 345l-5 1-2 1 0 1 6 4 1 0 5-1 1-1-3-5zM462 344l-1 2 2 3 8-2 2 0 0-1zM433 348l-8 2-10 3-8 6-24 21-8 5-6 3-14 5-18 4-18 0-35-12-6-1-32 0-15-6-11-8-1 1 3 5 4 4 6 3 5 1 9 4 7 2 9-3 3-1 4 2 5 6 10 2 3 0 9-3 3-1 7 6 2 1 7 0 3 1 4 0 5 1 2 0 7 2 16 0 12-3 5-4 4 0 7-5 24-23 9-6 11-5 18-4 1-1-5-4zM403 356l-7 4-5 6-3 1-8 8-16 9-8 2 0 1 1 0 9-3 17-10 21-18zM217 384l-9 5-8 6-7 7-14 19-6 12-3 10-2 8-1 10 1 2 4 1 1 2-7 13-1 4 6 5 3 1 3 2 2-1 2 2 2-1 4 2-1 3-1-2-3 1-1-1 1-1-1-1-3 2-1-1 1-1-1-1-2 1-3-2-4 0-7-7-1 0 0 3 1 4 10 7 1 2 11 4 35 8 13 2 9 0 3 1 19 0 3-1 12 0 3-1 10 0 3-1 21-1 14-2 21-1 6-3 4 1 3 1 41 0 21-3 4-1 1-1 6-17-4-5 0-3 2-2-5-4-2-4 0-5 2-3 5-7 6-3 7-2 8 6 1 0 1-3 3-2 1 1 0 2-3 2-1 2-4 6-12 21-5 16-3 15 1 7 1 1 20 4 3-2 9-11 30-41 2-3 16-15 8-5 15-5 10 0 13 5 5 3 15 16 1 0-5-12-6-8-7-7-2-4-7-5-11-4-27-5-14 1-12 3-12 6-6 4-3 4-3-2-43 9-16 0-10 0-10 3-5 0-2-2 0-2-2 0-18-1-32-7-1 1-1 3-2 10 1 2 4 1 2 3-2 2-8 6-4-1-14 0-28 5-3-1 0-6-3-2-1 1-2 4-4 5-4 2-6 0-2-2-1-2 2-9 1-2-1-1-18-3-2 1-1 3-3 4-4 2-6 2-4-4 0-4-3-2 3-4 0-2-9-3-5-4-4 1-1-1 4-6 0-5 3-15 4-12 5-6 2-1 8 0 14 3 6 1 7-6-2-2-12-4-7-4-6 0zM263 389l-11 5-8 5-2 3 0 1 2 1 8 1 4 1 16-8 0-1-5-7-2-1zM297 395l-15 7-6 6-1 1 1 1 8 2 4 1 17-9 0-2-3-6-3-1zM212 402l-3 3-2 7-4 19 0 5 1 5 1 1 7 2 5 1 9-10 3-2 2 2-4 1-3 3-5 8-4 12 0 2 5 0 6-2 2-2 2-8 1-14 2 2 1 5-1 5 1 2 12 2 6 0 2-1 0-3 2-2 2 0 2 3 1 5 2 1 11 2 17 1 3 1 12 0 10-2 3-4 2-12 0-8-2-4-8-5-38-11-7-1-41-8-7-1zM255 429l3 2-1 3-1 0-4-4zM192 443l2 0-1 2-3 3-2 0 1-2zM186 449l2 0-1 2-4 4-2 1 0-3zM256 450l-5 18 2 1 7-1 4-2 2-7-1-1-4-2-3-6zM444 450l-1 1 5 4 2 1 1-2-1-3-2-1zM440 452l-2 1-1 2 1 0 1-1 3 1 1-1zM431 458l-2 3 0 4 2 4 4 3 7 0 2-2-1-1-6 0-5-3 0-1 0-5zM176 460l1-1 1 1-3 4-1 1-2-1zM530 471l-9 2-10 7-9 10-6 8-6 12-3 11-3 17 0 21 1 6 3 12 4 8 4 5 8 7 10 3 7 0 9-2 6-4 4-3 9-10 7-10 4-9 4-14 3-17 0-15-1-3 0-5-3-13-4-8-4-5-4-4-5-4-11-3zM530 474l3-1 10 3 9 7 0 2-4 1-1 1-2 8 1 7-4 5-11 11-1-1-1-37-1-4zM435 476l-1 2 1 2 1 1 2 0 0-2zM520 480l1-1 2 2-2 4-1 1-1-2zM510 484l2 0 1 1 0 13 3 24 3 2 5-1 2 5 4 1 1 1 2 6-2 4-2 3-2 1-4-1-4 4-4-3-4 1-6 8-12 23-2 1-2-6-4-16 1-16 2-1 16 3 9 0 2-4-1-4 2-2 1-4-1-3-24-7-1-2 7-16 6-9zM579 494l-1 1 1 2 2-1 1-1 0-1zM160 495l-6 5 8 9 7 2 5 3 5 2 11 1 13 4 27 5 15 1 2-1 22 0 3-1 14-1 1-1 0-2-2-2-10 1-27 0-3-2-6-1-3 0-3 2-4 0-21-3-2-2 0-3-2 0-8-2-3 3-2 0-17-5-2-2 1-2-1-1-1 0-1 3-1 0-6-4-1-2-1-4zM193 495l3-1 2 2 3 0 0 2-1-2-6 2-1-1 2-1zM587 497l-4 4-2 1-1 2 1 7 1 1 1-1 1 2 1-1 1-5 2-1 2-5 0-2zM220 500l1-1 2 1-1 1 0 1-4 0 2-1zM229 500l3 1-2 1 0 1-2 1-3-1 3-1-1-1zM238 501l3-1 6 2-1 2-5 1-7-1 4-1-2-1zM272 501l2-1 2 2 0 2-2 1-3-1-11 0-5 0-1-1 1-1 16 0zM354 507l-3 1-5 7 0 1 4-1 4-1 6-5-1-2zM619 508l-1 2 5 11-1 4 0 3-1 3-1 4-1 1-1 0-1-3-1-1-4 0-2-4-2-1-4 1-2 5 0 4 2 2 12 2 3 2 0 3-3 5-5 6-9 4 2 1 5-1 5-3 5-7 5-11-1-2 1-3-1-2 2-3 0-11-5-11zM232 509l2-1 5 2 0 1-5 1-2-2zM138 510l-1 1 0 2 2 0 1-1 2-1 0-1zM246 510l6-1 21 0 2 1 0 1-16 1-5 1-8-2zM548 513l2 1-4 3-2 0zM326 518l-5 3 0 2 2 2 5 1 11 0 3-1 2-2 0-2-2-2-5-1zM139 519l-3 4-3 0-2 2-3 9-4 3 0 4 2 1-2 3 2 2 1 1 2-2 0-3 0-1 3-1 1-2 0-2-3-2 4-4 1 2 2-5 3-1 0-2 2-2-2-2 4-1 1-1zM489 524l17 6 2 1 0 1-2 1-3-1-14 0-2-2 0-3zM449 526l0 1 4 1 0-1zM548 526l1-1 1 2-1 4 1 4-2 3 0 3-1 4-3 9-1 1-1-1-1-2-7-14 2-3zM456 526l-1 2 2 2 1 0 0-2zM167 528l4 1 3 3 3 6-4 4-5 4-1-1-1-11-1-3zM457 539l1 1 4 0 0-1zM339 550l0 1 1 1 5 0 0-1-1-1zM176 552l1 0 0 2-3 7-2 1-3-5zM522 555l1 0 8 21-6 7-10 5-5 2-2-1-1-2zM535 561l1 0 2 5-1 1-1-1zM366 573l-1 1 1 2 4 3 3 8 0 3 2 3-1 9-1 1-3-3-1 0 1 4-3 3-4-5-2 1-2-1-2-5-3-1-3 2-2 5 0 4 2 2 15 4 2 0 3-3 1 1-2 6-5 6-1 3-7 5-4 1-5 0-2 1-3-2-1 1 3 0 1 2 2 1 7 0 9-5 2-2 1-3 3-3 4-8 2-5 1-10-1-11-5-11-4-4zM501 577l2 0-1 2-2 5-1 1-1-2z",
  shade: "M503 47l5 2 4 4 7 14 3 17-1 7 1 26-1 3-1-1 0-27-4-19-3-9zM514 96l3 5-2 21-1-4zM514 125l1 8-2 20-11 68-2-1 0-5-1-1-18 6-37 9-16 2-14 0-9-2-2-2 1-1 18 0 74-20 6-3 8-41zM297 182l3-1 2 2-3 4-26 10-69 14-13 2-10-2-5 0-2-2 11-1zM519 196l11 6 3 8-1 20-2 7-4 4-4 3-9-14 4-29zM255 244l16 0 5 1 5 0 15 2 13 4 8 7 5 14-1 27-2 2-18 3-42 6-10-3-7-6-5-9 0-28 4-13zM511 251l5 5 5 13-2 5-8 5 7 10 2 9 0 29 1 2 4 0 2 2 1 6-3 8-7 6-12 5-15 5-21 5-3-3-17-32-12-16-2-6-5-2 5-7 2-14 4-8 4-5 9-4 19 1 13 2 4-12 2 12 2-1 2-10 2 11 2 2 3-15 1 15 3 3 1-2 1-16zM355 277l11 12 16 9 19 6 23 1 5 6 0 2-30 1-10-1-15-9-9-9-6-7zM437 321l2 1 4 5 6 10-7 1-7 3-16 4-22 14-8-1-6-2-1-4 4-5 8-5 20-4 18-1 9-1 1-2-5-8zM446 343l6-1 2 2 10 20 0 3-65 13-21 16-13 7-26 5 1 7 9 3 22 3 39-1 15-4 1-6 4-4 0-4 8-1 53 7 46 10 15 6 15 9-2 5 16 20 6 16 1 16-2 3-5 0-4-2-9-23-13-14-14-9-14 3-10 5-12 9-1-1 6-6 17-12 27-8 2-2-12-6-17-4-22-1-16 4-19 10-44 9-28 1-14 3-8-4-18-2-30-5-3 0-2 4 0-10-3-5-9-6-21-7 1-3 14-7 1-5 24 3 23-2 12-3 16-11 33-31 22-10zM221 378l25 10 12 1-1 3-4 1-11-3-14-6zM270 391l4 0 15 4 2 2-3 2-6 2-10-5zM202 440l17 4-3 10-2 3-6-2 3-4 1-4-9-4zM322 442l1 9 9 5-10 9-16-1-31 6-5-2 1-4-2-3-9-6-1-3 1-2 16 4 32 2 10-4zM231 448l21 3 1 2-19 0-4-2zM502 463l2 0-2 3-29 39-1-1 19-28zM430 481l4-1 3 4-7 24-21 8-24 0-10-6-12-1-7-3-5 3-7 6-83 3-34-3-48-11-12-6-3-3 1-1 20 5 42 9 12 1 41 1 100-14z",
};
