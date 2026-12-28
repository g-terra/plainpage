// The page model: a small network trained on open articles that sees all lines of a page at once, with the last lines of the
// page before and the first lines of the page after. For every line it says what kind it is and which line comes next.
// It never writes or changes words. It is made to learn: a new kind of fault becomes an example for training, not a new rule.
// The measures of a line are those of the line model (lines.js), so both can be compared on the same article.
import { KINDS, WIDTH, measure, judge as judgeLines } from './lines.js'; import { loadFast } from './fast.js';
const BEFORE = 20, AFTER = 30, LONGEST = 200, FIRST = 10, LAST = 4, NEAR = 12;
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; }), utf8 = new TextEncoder();
const crc = s => { let c = -1; for (const b of utf8.encode(s)) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };

// The first ten and the last four words of a line as numbers. A number keeps only its length.
export function words(text, size) {
  const w = text.toLowerCase().match(/[\p{L}\p{Nl}\p{No}]+|\p{Nd}+|[^\p{L}\p{N}_\s]/gu) || [], out = new Uint16Array(FIRST + LAST), at = s => 1 + crc(/^[\p{Nd}⁰¹²³⁴-⁹₀-₉①-⑨]+$/u.test(s) ? '#'.repeat(Math.min(6, [...s].length)) : s) % (size - 1);
  w.slice(0, FIRST).forEach((s, i) => { out[i] = at(s); }); const end = w.slice(-LAST); end.forEach((s, i) => { out[FIRST + LAST - end.length + i] = at(s); });
  return out;
}

// The file: a line of JSON (names, shapes, scales) and then the numbers, one byte each.
export function readModel(buffer) {
  const v = new DataView(buffer); if (v.getUint32(0, true) !== 0x314d4750) throw new Error('not a page model');
  const n = v.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n))); let o = 8 + n; const T = {};
  for (const [name, rows, cols] of head.parts) {
    const step = new Float32Array(buffer.slice(o, o + cols * 4)); o += cols * 4; const small = new Int8Array(buffer, o, rows * cols), full = new Float32Array(rows * cols); o += rows * cols;
    for (let r = 0, k = 0; r < rows; r++) for (let c = 0; c < cols; c++, k++) full[k] = small[k] * step[c]; T[name] = full;
  }
  if (head.width !== WIDTH) throw new Error('the page model does not fit this version');
  return { ...head, T };
}

// Four numbers at a time where the browser can do that (fast.wat), one by one where it cannot. Both give the same answers.
let fast = loadFast(); export const useFast = on => { fast = on ? loadFast() : null; return !!fast; };
const room = (...sizes) => { let o = 1024; const at = sizes.map(n => { const p = o; o += (n * 4 + 31) & ~15; return p; }), more = o - fast.memory.buffer.byteLength; if (more > 0) fast.memory.grow(Math.ceil(more / 65536)); return at; };
// Rows of A (n by a) times W (a by b), plus B.
function times(A, n, a, W, b, B = null) {
  const out = new Float32Array(n * b);
  if (fast) {
    if (B) for (let i = 0; i < n; i++) out.set(B, i * b);
    const [pa, pw, po] = room(A.length, W.length, out.length), f = new Float32Array(fast.memory.buffer); f.set(A, pa / 4); f.set(W, pw / 4); f.set(out, po / 4);
    fast.mul(pa, n, a, pw, b, po); out.set(f.subarray(po / 4, po / 4 + out.length)); return out;
  }
  for (let i = 0; i < n; i++) {
    const at = i * b; if (B) for (let j = 0; j < b; j++) out[at + j] = B[j];
    let k = 0; for (const from = i * a; k + 3 < a; k += 4) { // four rows of W at a time: much faster in a browser
      const x = A[from + k], y = A[from + k + 1], z = A[from + k + 2], u = A[from + k + 3]; if (x === 0 && y === 0 && z === 0 && u === 0) continue;
      const p = k * b, q = p + b, r = q + b, s = r + b; for (let j = 0; j < b; j++) out[at + j] += x * W[p + j] + y * W[q + j] + z * W[r + j] + u * W[s + j];
    }
    for (; k < a; k++) { const x = A[i * a + k]; for (let j = 0, w = k * b; j < b; j++, w++) out[at + j] += x * W[w]; }
  }
  return out;
}
// The curve of a unit, read from a table: Math.exp for every pair of lines would be slow.
const CURVE = Float32Array.from({ length: 4097 }, (_, i) => { const x = i / 256 - 8; return 0.5 * x * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (x + 0.044715 * x ** 3))); });
const curve = A => { if (fast) { const [p] = room(A.length + 4), f = new Float32Array(fast.memory.buffer); f.set(A, p / 4); fast.curve(p, A.length); A.set(f.subarray(p / 4, p / 4 + A.length)); return A; } for (let i = 0; i < A.length; i++) { const x = A[i]; if (x >= 8) continue; if (x <= -8) { A[i] = 0; continue; } const at = (x + 8) * 256, k = at | 0; A[i] = CURVE[k] + (at - k) * (CURVE[k + 1] - CURVE[k]); } return A; };
const even = (H, n, d, s) => { const out = new Float32Array(n * d); for (let i = 0; i < n; i++) { let q = 0; for (let j = 0; j < d; j++) q += H[i * d + j] ** 2; q = 1 / Math.sqrt(q / d + 1e-6); for (let j = 0; j < d; j++) out[i * d + j] = H[i * d + j] * s[j] * q; } return out; };

// How each two lines lie to each other: same page, up or down, left or right, same column, size, distance.
function between(g, n) {
  const G = new Float32Array(n * n * NEAR), t = Math.tanh; let o = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++, o += NEAR) {
    const a = i * 6, b = j * 6, dy = g[b + 2] - g[a + 2], dx = g[b] - g[a], k = j - i, near = t(k * 0.5);
    if (g[a + 5] === g[b + 5]) { G[o] = 1; G[o + 1] = t(dy * 60); G[o + 2] = t(dy * 8); G[o + 3] = t(dx * 60); G[o + 4] = t(dx * 4); G[o + 5] = t((g[b + 1] - g[a + 1]) * 30); if (g[a + 4] === g[b + 4]) G[o + 6] = 1; }
    G[o + 7] = t((g[b + 3] - g[a + 3]) * 400); G[o + 8] = t(g[b + 5] - g[a + 5]); G[o + 9] = near; G[o + 10] = t(k * 0.05); G[o + 11] = Math.abs(near);
  }
  return G;
}

// One window of n lines: x their measures, w their words, g where they stand. Gives a score for each kind, and for each pair of lines.
export function run(M, x, w, g, n) {
  const { T, own, d, layers, heads, word } = M, wide = own + 8 + 6 * word, E = T.wd, W = FIRST + LAST, I = new Float32Array(n * wide);
  for (let i = 0; i < n; i++) {
    let o = i * wide; for (let j = 0; j < own; j++) I[o++] = x[i * own + j];
    const q = g.subarray(i * 6, i * 6 + 6); I[o++] = q[0]; I[o++] = q[1]; I[o++] = q[2]; I[o++] = q[3]; I[o++] = Math.sin(q[2] * 6); I[o++] = Math.cos(q[2] * 6); I[o++] = q[4] / 2; I[o++] = q[5];
    for (const k of [0, 1, 2, 13, 12]) { const id = w[i * W + k]; if (id) for (let j = 0; j < word; j++) I[o + j] = E[id * word + j]; o += word; }
    for (let k = 0; k < FIRST; k++) { const id = w[i * W + k]; if (id) for (let j = 0; j < word; j++) I[o + j] += E[id * word + j] / 3; }
  }
  let H = times(curve(times(I, n, wide, T.i1, d * 2, T.i1b)), n, d * 2, T.i2, d); const G = between(g, n), part = d / heads, root = 1 / Math.sqrt(part), row = new Float32Array(n);
  for (let l = 0; l < layers; l++) {
    const L = k => T[`${l}.${k}`], Q = times(even(H, n, d, L('n1')), n, d, L('qkv'), 3 * d), bias = times(curve(times(G, n * n, NEAR, L('g1'), 16, L('g1b'))), n * n, 16, L('g2'), heads), seen = new Float32Array(n * d);
    for (let h = 0; h < heads; h++) {
      const ask = new Float32Array(n * part), keys = new Float32Array(part * n); // turned, so that `times` can do the work
      for (let i = 0; i < n; i++) for (let c = 0; c < part; c++) { ask[i * part + c] = Q[i * 3 * d + h * part + c]; keys[c * n + i] = Q[i * 3 * d + d + h * part + c]; }
      const S = times(ask, n, part, keys, n);
      if (fast) {
        const w = (n + 3) & ~3, [ps, pv, po] = room(n * w, w * part, n * part), f = new Float32Array(fast.memory.buffer, 0); f.fill(-1e9, ps / 4, ps / 4 + n * w); f.fill(0, pv / 4, pv / 4 + w * part); f.fill(0, po / 4, po / 4 + n * part);
        for (let i = 0; i < n; i++) { const o = ps / 4 + i * w; for (let j = 0; j < n; j++) f[o + j] = S[i * n + j] * root + bias[(i * n + j) * heads + h] * 8; const v = i * 3 * d + 2 * d + h * part; f.set(Q.subarray(v, v + part), pv / 4 + i * part); }
        fast.share(ps, n, w); fast.mul(ps, n, w, pv, part, po); for (let i = 0; i < n; i++) seen.set(f.subarray(po / 4 + i * part, po / 4 + (i + 1) * part), i * d + h * part);
        continue;
      }
      for (let i = 0; i < n; i++) {
        let top = -Infinity, sum = 0; for (let j = 0; j < n; j++) { const s = S[i * n + j] * root + bias[(i * n + j) * heads + h] * 8; row[j] = s; if (s > top) top = s; }
        for (let j = 0; j < n; j++) { const s = row[j] - top; sum += row[j] = s < -16 ? 0 : Math.exp(s); }
        const to = i * d + h * part; for (let j = 0; j < n; j++) { if (row[j] === 0) continue; const a = row[j] / sum, v = j * 3 * d + 2 * d + h * part; for (let c = 0; c < part; c++) seen[to + c] += a * Q[v + c]; }
      }
    }
    const add = A => { for (let i = 0; i < A.length; i++) H[i] += A[i]; };
    add(times(seen, n, d, L('o'), d)); add(times(curve(times(even(H, n, d, L('n2')), n, d, L('a'), 2 * d, L('b'))), n, 2 * d, L('c'), d));
  }
  H = even(H, n, d, T.ln); const kind = times(H, n, d, T.kind, KINDS.length, T.kb), A = times(H, n, d, T.q, 64), B = times(H, n, d, T.k, 64), next = times(curve(times(G, n * n, NEAR, T.pg1, 24, T.pg1b)), n * n, 24, T.pg2, 1);
  const turned = new Float32Array(64 * n); for (let j = 0; j < n; j++) for (let c = 0; c < 64; c++) turned[c * n + j] = B[j * 64 + c];
  const fit = times(A, n, 64, turned, n); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) next[i * n + j] = i === j ? -Infinity : fit[i * n + j] / 8 + next[i * n + j] * 8;
  return { kind, next };
}

// The whole article, page by page. `P` holds how likely each kind is for each line of `order`; `next` the line that comes next.
export function weigh(M, order, X, pages) {
  const N = order.length, own = M.own, K = KINDS.length, W = FIRST + LAST, x = new Float32Array(N * own), w = new Uint16Array(N * W), g = new Float32Array(N * 6), P = new Float32Array(N * K), link = new Float32Array(N), next = new Int32Array(N).fill(-1);
  order.forEach((l, i) => {
    for (let j = 0; j < own; j++) { const v = X[i * WIDTH + j]; x[i * own + j] = Math.max(-6, Math.min(6, (Math.sign(v) * Math.log1p(Math.abs(v)) - M.T.mu[j]) / M.T.sd[j])); }
    const p = pages[l.page - 1]; w.set(words(l.text, M.words), i * W); g.set([l.x / p.width, l.x2 / p.width, l.y / p.height, l.size / p.width, l.col ?? -1, l.page], i * 6);
  });
  for (let a = 0; a < N;) {
    let b = a; while (b < N && order[b].page === order[a].page && b - a < LONGEST) b++;
    const from = Math.max(0, a - BEFORE), to = Math.min(N, b + AFTER), n = to - from, h = g.slice(from * 6, to * 6); for (let i = 0; i < n; i++) h[i * 6 + 5] = Math.max(-1, Math.min(1, h[i * 6 + 5] - order[a].page));
    const out = run(M, x.subarray(from * own, to * own), w.subarray(from * W, to * W), h, n);
    for (let i = a; i < b; i++) {
      const r = i - from; let top = -Infinity, sum = 0, best = 0; for (let c = 0; c < K; c++) top = Math.max(top, out.kind[r * K + c]);
      for (let c = 0; c < K; c++) sum += P[i * K + c] = Math.exp(out.kind[r * K + c] - top); for (let c = 0; c < K; c++) P[i * K + c] /= sum;
      for (let j = 1; j < n; j++) if (out.next[r * n + j] > out.next[r * n + best]) best = j; next[i] = from + best;
      let all = 0; for (let j = 0; j < n; j++) all += Math.exp(out.next[r * n + j] - out.next[r * n + best]); link[i] = 1 / all;
    }
    a = b;
  }
  return { P, next, link };
}

// For every line: `sure`, how likely it is running text, `like`, the most likely kind, and `after`, the line that comes next, with `link`, how likely that is.
// Two lines of one sentence are of one kind. Where the model is sure that the sentence goes on from a heading into a line of text, or the
// other way round, both get the kind that fits the two together best.
export function agree(lines, P, next, link) {
  const K = KINDS.length;
  lines.forEach((l, i) => {
    const j = next[i], t = lines[j]; if (!t || j === i || !(link[i] > 0.98) || t.page !== l.page || !/^\p{Ll}/u.test(t.text) && !/\s(?:with|of|and|the|in|for|to|a|an|by|on|or|from|between)$/.test(l.text) || /[.!?:;]['”"’)\]]*$/.test(l.text)) return;
    const p = (n, c) => P[n * K + c] + 0.003, text = n => P[n * K] > 0.5, head = n => P[n * K + 1] > 0.5;
    if (!(head(i) && text(j) || text(i) && head(j))) return;
    const to = p(i, 1) * p(j, 1) > p(i, 0) * p(j, 0) ? 1 : 0, wrong = [i, j].find(n => !(to ? head(n) : text(n)));
    const a = P[wrong * K]; P[wrong * K] = P[wrong * K + 1]; P[wrong * K + 1] = a;
  });
}
export function judge(model, lines, pages, body) {
  if (model.trees) return judgeLines(model, lines, pages, body);
  const { order, X } = measure(lines, pages, body), { P, next, link } = weigh(model, order, X, pages), K = KINDS.length; agree(order, P, next, link);
  order.forEach((l, i) => { let best = 0; for (let c = 1; c < K; c++) if (P[i * K + c] > P[i * K + best]) best = c; l.sure = P[i * K] + P[i * K + 1] + P[i * K + 2]; l.like = KINDS[best]; l.odds = P.subarray(i * K, i * K + K); l.after = order[next[i]]; l.link = link[i]; });
}

let loaded = null; // once for each start of the app
export const pageModel = (url = new URL('./layout/page-model.bin', import.meta.url)) => loaded ||= fetch(url).then(r => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); }).then(readModel).catch(e => { console.warn('The page model did not start; the rules decide alone.', e); loaded = null; return null; });
