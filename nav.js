import { contactAt } from "./contacts.js";
import { carriageway, groundHeight, inPool } from "./terrain.js";

// Where people can walk: a one-metre grid of the square, the gardens and the
// avenues, and routes across it that keep a comfortable distance from walls.
const X0 = -222,
  Z0 = -112,
  W = 445,
  H = 420,
  BODY = 0.34;
const cell = (x, z) => Math.round(z - Z0) * W + Math.round(x - X0);
const inside = (x, z) => x > X0 + 1 && x < X0 + W - 2 && z > Z0 + 1 && z < Z0 + H - 2;

export function buildNav(obstacles) {
  const blocked = new Uint8Array(W * H),
    clear = new Float32Array(W * H),
    area = new Int16Array(W * H),
    height = new Float32Array(W * H);
  let counted = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) height[j * W + i] = groundHeight(i + X0, j + Z0);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i, y = height[k];
      const steep = i < W - 1 && j < H - 1 && Math.max(Math.abs(height[k + 1] - y), Math.abs(height[k + W] - y)) > 0.42;
      if (!i || !j || i === W - 1 || j === H - 1 || steep || inPool(i + X0, j + Z0) || carriageway(i + X0, j + Z0)) blocked[k] = 1;
    }
  // Mark what has been added to the world since the last call.
  function refresh() {
    for (; counted < obstacles.length; counted++) {
      const o = obstacles[counted];
      if (o.actor || o.soft || o.vx !== undefined && !o.loose) continue;
      const i0 = Math.max(0, Math.floor(o.x - o.w / 2 - BODY - X0)), i1 = Math.min(W - 1, Math.ceil(o.x + o.w / 2 + BODY - X0)),
        j0 = Math.max(0, Math.floor(o.z - o.d / 2 - BODY - Z0)), j1 = Math.min(H - 1, Math.ceil(o.z + o.d / 2 + BODY - Z0));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const k = j * W + i;
          if (o.h < height[k] + 0.1 || o.minY > height[k] + 1.8) continue;
          if (contactAt(i + X0, j + Z0, BODY + 0.12, o)) blocked[k] = 1;
        }
    }
    measure();
  }
  // Distance to the nearest wall, and which cells connect with each other.
  function measure() {
    for (let k = 0; k < W * H; k++) clear[k] = blocked[k] ? 0 : 9;
    for (let pass = 0; pass < 2; pass++)
      for (let n = W + 1; n < W * H - W - 1; n++) {
        const k = pass ? W * H - 1 - n : n, s = pass ? 1 : -1;
        clear[k] = Math.min(clear[k], clear[k + s] + 1, clear[k + s * W] + 1, clear[k + s * (W + 1)] + 1.41, clear[k + s * (W - 1)] + 1.41);
      }
    area.fill(0);
    let id = 0;
    for (let k = 0; k < W * H; k++) {
      if (blocked[k] || area[k]) continue;
      const stack = [k];
      area[k] = ++id;
      while (stack.length) {
        const c = stack.pop();
        for (const d of [1, -1, W, -W]) if (!blocked[c + d] && !area[c + d]) (area[c + d] = id), stack.push(c + d);
      }
    }
  }
  const free = (x, z) => inside(x, z) && !blocked[cell(x, z)];
  // The closest open spot to a wish.
  function settle(x, z, room = 1) {
    let best = null, near = 1e9;
    for (let r = 0; r < 9; r++) {
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r || !inside(x + i, z + j)) continue;
          if (clear[cell(x + i, z + j)] < room) continue;
          const d = i * i + j * j;
          if (d < near) (near = d), (best = [x + i, z + j]);
        }
      if (best) return best;
    }
    return best;
  }
  function sees(ax, az, bx, bz, room = 1) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) * 2);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (clear[cell(ax + (bx - ax) * t, az + (bz - az) * t)] < room) return false;
    }
    return true;
  }
  // A* with a binary heap, then the corners that matter.
  const cost = new Float32Array(W * H), from = new Int32Array(W * H), mark = new Int32Array(W * H);
  let run = 0;
  function route(ax, az, bx, bz) {
    if (!free(ax, az) || !free(bx, bz)) return null;
    const start = cell(ax, az), goal = cell(bx, bz);
    if (area[start] !== area[goal]) return null;
    if (sees(ax, az, bx, bz, 1.4)) return [[bx, bz]];
    run++;
    const gx = goal % W, gz = Math.floor(goal / W), heap = [], key = [];
    const push = (k, f) => {
      let i = heap.push(k) - 1;
      key.push(f);
      while (i && key[(i - 1) >> 1] > f) {
        const p = (i - 1) >> 1;
        heap[i] = heap[p]; key[i] = key[p]; i = p;
      }
      heap[i] = k; key[i] = f;
    };
    const pop = () => {
      const top = heap[0], k = heap.pop(), f = key.pop(), n = heap.length;
      if (!n) return top;
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && key[c + 1] < key[c]) c++;
        if (key[c] >= f) break;
        heap[i] = heap[c]; key[i] = key[c]; i = c;
      }
      heap[i] = k; key[i] = f;
      return top;
    };
    cost[start] = 0; from[start] = -1; mark[start] = run;
    push(start, 0);
    let found = false, spent = 0;
    while (heap.length && spent++ < 26000) {
      const k = pop();
      if (k === goal) { found = true; break; }
      const g = cost[k];
      for (const [d, l] of [[1, 1], [-1, 1], [W, 1], [-W, 1], [W + 1, 1.41], [W - 1, 1.41], [1 - W, 1.41], [-W - 1, 1.41]]) {
        const n = k + d;
        if (blocked[n]) continue;
        const c = g + l * (1 + 1.6 / (clear[n] * clear[n]));
        if (mark[n] === run && cost[n] <= c) continue;
        mark[n] = run; cost[n] = c; from[n] = k;
        push(n, c + Math.hypot((n % W) - gx, Math.floor(n / W) - gz));
      }
    }
    if (!found) return null;
    const raw = [];
    for (let k = goal; k >= 0; k = from[k]) raw.unshift([(k % W) + X0, Math.floor(k / W) + Z0]);
    raw[0] = [ax, az];
    raw[raw.length - 1] = [bx, bz];
    const out = [];
    for (let i = 0; i < raw.length - 1; ) {
      let j = Math.min(raw.length - 1, i + 24);
      while (j > i + 1 && !sees(...raw[i], ...raw[j], 1.4)) j--;
      out.push(raw[j]);
      i = j;
    }
    return out;
  }
  refresh();
  return { refresh, route, settle, free, area: (x, z) => (inside(x, z) ? area[cell(x, z)] : 0), room: (x, z) => (inside(x, z) ? clear[cell(x, z)] : 0) };
}
