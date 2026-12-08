/**
 * 布局编译器：把「有限状态换能器」规格编译成一台可运行的机器文本。
 * 每个状态 = 一个读三色格（朝右）；左手出口朝上、右手出口朝下、直行出口朝右；
 * 入口固定为读格左边那格（所有支路都汇进它，朝右进入读格）。
 * 支路用 BFS 布线，冲突就换随机种子重试。
 */
import { run, parseMachine, machineStats } from '../assets/sim.js';

const DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]];
const DCH = ['^', '>', 'v', '<'];
const dirBetween = (a, b) => DIRS.findIndex(([dr, dc]) => b[0] - a[0] === dr && b[1] - a[1] === dc);

function rngOf(seed) {
  let s = seed >>> 0;
  return () => {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 在 rows×cols 网格上找一条 from→to 的路径，长度（格数）≥ minLen */
function findPath(rows, cols, from, to, minLen, blocked, rng, allow) {
  const key = (r, c, d) => `${r},${c},${d}`;
  const maxDepth = Math.min(minLen + 8, rows * cols);
  const seen = new Map();     // key -> parent key
  const queue = [[from[0], from[1], 0]];
  seen.set(key(from[0], from[1], 0), null);
  let best = null;
  let head = 0;
  while (head < queue.length) {
    const [r, c, d] = queue[head++];
    if (r === to[0] && c === to[1] && d + 1 >= minLen) {
      // 回溯
      const path = [];
      let k = key(r, c, d);
      while (k) { const [rr, cc] = k.split(',').map(Number); path.push([rr, cc]); k = seen.get(k); }
      path.reverse();
      return path;
    }
    if (d >= maxDepth) continue;
    const order = [0, 1, 2, 3].sort(() => rng() - 0.5);
    for (const di of order) {
      const nr = r + DIRS[di][0], nc = c + DIRS[di][1];
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (nr === from[0] && nc === from[1]) continue;
      if (blocked.has(`${nr},${nc}`) && !(nr === to[0] && nc === to[1])) continue;
      if (allow && !allow(nr, nc) && !(nr === to[0] && nc === to[1])) continue;
      const k = key(nr, nc, d + 1);
      if (seen.has(k)) continue;
      seen.set(k, key(r, c, d));
      queue.push([nr, nc, d + 1]);
    }
  }
  return null;
}

export function compile(spec, seed, DEBUG) {
  const dbg = (...a) => { if (DEBUG) console.log('[c]', ...a); };
  const { rows, cols, states, start, ee } = spec;
  const rng = rngOf(seed);
  const grid = Array.from({ length: rows }, () => Array(cols).fill(null));
  const set = (r, c, tok) => { grid[r][c] = tok; };
  const blocked = new Set();
  const byName = new Map(states.map((s) => [s.name, s]));

  for (const s of states) {
    const [r, c] = s.cell;
    const colors = s.colors || 'RBG';
    set(r, c, `${colors}>`);
    blocked.add(`${r},${c}`);
  }
  const eeCells = [];
  if (spec.eeAdjacent) {
    for (const st of states) {
      const er = st.cell[0], ec = st.cell[1] + 1;
      set(er, ec, 'EE');
      blocked.add(`${er},${ec}`);
      eeCells.push([er, ec]);
    }
  } else {
    set(ee[0], ee[1], 'EE');
    blocked.add(`${ee[0]},${ee[1]}`);
  }

  const entryOf = (s) => [s.cell[0], s.cell[1] - 1];
  const exitsOf = (s) => [[s.cell[0] - 1, s.cell[1]], [s.cell[0] + 1, s.cell[1]], [s.cell[0], s.cell[1] + 1]];

  // 收集所有支路
  const jobs = [];
  const reserve = new Map();
  jobs.push({ from: start.cell, to: entryOf(states[0]), word: start.word || '', isStart: true, next: states[0].name });
  // 先布直行出口（最容易被困住），再布左右出口
  for (const sym of ['G', 'R', 'B']) {
    for (const s of states) {
      const rule = s.table[sym];
      if (!rule) throw new Error(`${s.name} 缺少符号 ${sym}`);
      const i = ['R', 'B', 'G'].indexOf(sym);
      const ex = exitsOf(s);
      const [word, next] = rule;
      if (next === 'EE' && spec.eeAdjacent) continue;
      const to = next === 'EE' ? ee : entryOf(byName.get(next));
      jobs.push({ from: ex[i], to, word, next, isStart: false });
    }
  }

  // 越短的支路越容易被堵死，先布
  const dist = (j) => Math.abs(j.from[0] - j.to[0]) + Math.abs(j.from[1] - j.to[1]);
  jobs.sort((a, b) => (a.isStart ? 1 : 0) - (b.isStart ? 1 : 0) || dist(a) - dist(b));
  jobs.forEach((job, i) => reserve.set(`${job.from[0]},${job.from[1]}`, i));
  for (const s of states) reserve.set(`${s.cell[0]},${s.cell[1] - 1}`, 'entry');

  for (const [ji, job] of jobs.entries()) {
    if (job.from[0] < 0 || job.from[0] >= rows || job.from[1] < 0 || job.from[1] >= cols) { dbg('oob', JSON.stringify(job.from)); return null; }
    if (blocked.has(`${job.from[0]},${job.from[1]}`)) { dbg('blocked from', JSON.stringify(job.from)); return null; }
    const need = job.word.length + (job.isStart ? 1 : 0) + (job.next === 'EE' ? 0 : 1);
    const allow = (r, c) => { const v = reserve.get(`${r},${c}`); return v === undefined || v === ji; };
    const path = findPath(rows, cols, job.from, job.to, Math.max(2, need), blocked, rng, allow);
    if (path && job.next === 'EE' && path.length > 1 && path[path.length - 1][0] === ee[0] && path[path.length - 1][1] === ee[1]) path.pop();
    if (!path) { if (DEBUG) console.log(grid.map((row, ri) => ri + ' ' + row.map((t) => t || '..').join(' ')).join('\n')); dbg('no path', JSON.stringify(job.from), '->', JSON.stringify(job.to), 'minLen', Math.max(2, need)); return null; }
    if (DEBUG) console.log('[job]', ji, JSON.stringify(job.from), '->', JSON.stringify(job.to), 'w=' + JSON.stringify(job.word), 'path=' + JSON.stringify(path));
    // 路径不能自我重复
    if (new Set(path.map(([r, c]) => `${r},${c}`)).size !== path.length) { dbg('dup path'); return null; }
    // 落子
    for (let i = 0; i < path.length; i++) {
      const [r, c] = path[i];
      const isLast = i === path.length - 1;
      const nextCell = isLast ? (job.next === 'EE' || !job.next ? job.to : byName.get(job.next).cell) : path[i + 1];
      const dir = dirBetween([r, c], nextCell);
      if (dir < 0) { dbg('dir<0', r, c, JSON.stringify(nextCell)); return null; }
      const off = job.isStart ? 1 : 0;
      let tok;
      if (i < off) tok = 'S' + DCH[dir];
      else if (isLast && job.next !== 'EE') tok = '-' + DCH[dir];
      else if (i - off < job.word.length) tok = job.word[i - off] + DCH[dir];
      else tok = '-' + DCH[dir];
      if (grid[r][c] && grid[r][c] !== tok) { dbg('occupied', r, c, grid[r][c], 'want', tok); return null; }
      set(r, c, tok);
      blocked.add(`${r},${c}`);
    }
  }

  // 裁边
  let r0 = rows, r1 = -1, c0 = cols, c1 = -1;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (grid[r][c]) {
    r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c);
  }
  if (r1 < 0) return null;
  const text = [];
  for (let r = r0; r <= r1; r++) text.push(grid[r].slice(c0, c1 + 1).map((t) => t || '..').join(' '));
  return text.join('\n');
}

/** 用抽象语义算出规格对应的函数 */
export function fnOf(spec) {
  const byName = new Map(spec.states.map((s) => [s.name, s]));
  return (input) => {
    const q = [...input, 'G'];
    let st = spec.states[0].name;
    let guard = 0;
    while (guard++ < 20000) {
      const ch = q.shift();
      const rule = byName.get(st)?.table[ch];
      if (!rule) return null;
      q.push(...rule[0]);
      if (rule[1] === 'EE') return q.join('');
      st = rule[1];
    }
    return null;
  };
}

/** 随机搜索一个尽量小的布局 */
export function autoLayout(def, { rows = 12, cols = 12, tries = 400 } = {}) {
  const rnd = rngOf(def.seed || 12345);
  const byName = new Map();
  const offsets = [];
  // 预生成状态之间的相对偏移
  const n = def.states.length;
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  let best = null;
  for (let t = 0; t < tries; t++) {
    const base = [1 + Math.floor(rnd() * (rows - 2)), 2 + Math.floor(rnd() * (cols - 3))];
    const cells = [base];
    let ok = true;
    for (let i = 1; i < n; i++) {
      let placed = null;
      for (let k = 0; k < 40 && !placed; k++) {
        const dr = Math.floor(rnd() * 9) - 4;
        const dc = Math.floor(rnd() * 9) - 4;
        if (Math.abs(dr) + Math.abs(dc) < 3) continue;
        const cand = [base[0] + dr, base[1] + dc];
        if (cand[0] < 1 || cand[0] > rows - 2 || cand[1] < 2 || cand[1] > cols - 2) continue;
        if (cells.some(([r, c]) => Math.abs(r - cand[0]) + Math.abs(c - cand[1]) < 3)) continue;
        placed = cand;
      }
      if (!placed) { ok = false; break; }
      cells.push(placed);
    }
    if (!ok) continue;
    // 起点：状态 0 入口左侧 2~4 格
    const [r0, c0] = cells[0];
    const startCand = [];
    for (let d = 2; d <= 4; d++) {
      startCand.push([r0, c0 - d]);
      startCand.push([r0 - d, c0]);
      startCand.push([r0 + d, c0]);
    }
    const start = pick(startCand.filter(([r, c]) => r >= 0 && r < rows && c >= 0 && c < cols));
    if (!start) continue;
    const eeCand = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (cells.some(([sr, sc]) => Math.abs(sr - r) + Math.abs(sc - c) < 2)) continue;
      if (Math.abs(start[0] - r) + Math.abs(start[1] - c) < 3) continue;
      eeCand.push([r, c]);
    }
    if (!eeCand.length) continue;
    const ee = pick(eeCand);
    const spec = {
      rows, cols, ee, eeAdjacent: def.eeAdjacent, start: { cell: start, word: def.startWord || 'G' },
      states: def.states.map((s, i) => ({ ...s, cell: cells[i] })),
    };
    const text = compile(spec, 1 + Math.floor(rnd() * 1000));
    if (!text) continue;
    let st;
    try { st = machineStats(parseMachine(text)); } catch { continue; }
    if (!best || st.area < best.area) best = { text, area: st.area, components: st.components, spec };
  }
  return best;
}
