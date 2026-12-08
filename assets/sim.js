// 队列机核心：格子解析、机器模拟、成绩统计
// 浏览器与 Node（GitHub Actions 校验）共用这一份实现。

export const DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]]; // 上 右 下 左
export const DIR_CHARS = ['^', '>', 'v', '<'];
export const COLORS = ['R', 'B', 'G', 'Y'];
export const COLOR_HEX = { R: '#ff5f7a', B: '#4f9dff', G: '#3ddc97', Y: '#ffcf4d' };
export const COLOR_NAMES = { R: '红', B: '蓝', G: '绿', Y: '黄' };

export class TileError extends Error {}

/** 解析单个格子文本，返回 null 表示空格 */
export function parseToken(tok) {
  if (!tok || tok === '..' || tok === '.') return null;
  if (tok === 'EE') return { t: 'end', dir: 0 };
  if (tok === '++') return { t: 'cross', dir: 0 };
  const dch = tok[tok.length - 1];
  const dir = DIR_CHARS.indexOf(dch);
  if (dir < 0) throw new TileError(`无法识别的格子：${tok}`);
  const body = tok.slice(0, -1);
  if (body === 'S') return { t: 'start', dir };
  if (body === '-') return { t: 'belt', dir };
  if (body.length === 1 && COLORS.includes(body.toUpperCase())) {
    return { t: 'write', color: body.toUpperCase(), dir };
  }
  if (body.length === 2 && [...body].every((c) => COLORS.includes(c)) && body[0] !== body[1]) {
    return { t: 'read', colors: [...body], dir };
  }
  if (body.length === 3 && new Set(body).size === 3 && [...body].every((c) => COLORS.includes(c))) {
    return { t: 'read3', colors: [...body], dir };
  }
  throw new TileError(`无法识别的格子：${tok}`);
}

export function tileToToken(tile) {
  if (!tile) return '..';
  const d = DIR_CHARS[tile.dir];
  switch (tile.t) {
    case 'end': return 'EE';
    case 'cross': return '++';
    case 'start': return 'S' + d;
    case 'belt': return '-' + d;
    case 'write': return tile.color + d;
    case 'read':
    case 'read3': return tile.colors.join('') + d;
    default: return '..';
  }
}

/** 文本 -> 机器；行内用空格分格，行长度不足自动补空 */
export function parseMachine(text) {
  const lines = String(text).replace(/\r/g, '').split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
  if (!lines.length) throw new TileError('方案是空的');
  const rows = lines.map((l) => l.split(/\s+/));
  const cols = Math.max(...rows.map((r) => r.length));
  const cells = rows.map((r) => {
    const row = [];
    for (let c = 0; c < cols; c++) row.push(parseToken(r[c] || '..'));
    return row;
  });
  return { rows: rows.length, cols, cells };
}

export function machineToText(machine) {
  return machine.cells.map((row) => row.map(tileToToken).join(' ')).join('\n');
}

export function makeEmptyMachine(rows, cols) {
  return { rows, cols, cells: Array.from({ length: rows }, () => Array.from({ length: cols }, () => null)) };
}

/** 有内容的格子的最小外接矩形 */
export function boundingBox(machine) {
  let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1;
  machine.cells.forEach((row, r) => row.forEach((tile, c) => {
    if (tile) { r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
  }));
  if (r1 < 0) return null;
  return { r0, c0, height: r1 - r0 + 1, width: c1 - c0 + 1, area: (r1 - r0 + 1) * (c1 - c0 + 1) };
}

export function countComponents(machine) {
  let n = 0;
  machine.cells.forEach((row) => row.forEach((t) => {
    if (t && (t.t === 'write' || t.t === 'read' || t.t === 'read3')) n++;
  }));
  return n;
}

export function machineStats(machine) {
  const box = boundingBox(machine);
  return {
    area: box ? box.area : 0,
    width: box ? box.width : 0,
    height: box ? box.height : 0,
    components: countComponents(machine),
  };
}

function exitDir(dir, idx) {
  if (idx === 0) return (dir + 3) % 4; // 箭头左手边
  if (idx === 1) return (dir + 1) % 4; // 箭头右手边
  return dir;                          // 顺着箭头
}

export const ERRORS = {
  out: '开出网格了',
  empty: '开到了空格子上',
  'read3-miss': '读三色格遇到了第四种颜色或空队列',
  loop: '机器进入了死循环',
  steps: '步数超限（可能死循环）',
  'no-start': '缺少起点',
  'no-end': '缺少终点',
  'multi-start': '起点只能有一个',
  bad: '机器有问题',
};

/**
 * 跑一台机器。
 * @returns {{ok:boolean, output?:string, steps:number, error?:string, trace?:Array}}
 */
export function run(machine, input, opts = {}) {
  const maxSteps = opts.maxSteps ?? 60000;
  const trace = opts.trace ? [] : null;
  const starts = [];
  let hasEnd = false;
  machine.cells.forEach((row, r) => row.forEach((t, c) => {
    if (t && t.t === 'start') starts.push({ r, c, dir: t.dir });
    if (t && t.t === 'end') hasEnd = true;
  }));
  if (starts.length === 0) return { ok: false, steps: 0, error: 'no-start' };
  if (starts.length > 1) return { ok: false, steps: 0, error: 'multi-start' };
  if (!hasEnd) return { ok: false, steps: 0, error: 'no-end' };

  let { r, c, dir } = starts[0];
  const queue = [...input];
  let steps = 0;
  const seen = new Set();
  if (trace) trace.push({ r, c, dir, q: queue.join(''), ev: 'start' });

  for (;;) {
    const [dr, dc] = DIRS[dir];
    r += dr; c += dc;
    steps++;
    if (steps > maxSteps) return { ok: false, steps, error: 'steps', trace };
    if (r < 0 || r >= machine.rows || c < 0 || c >= machine.cols) {
      return { ok: false, steps, error: 'out', trace };
    }
    const tile = machine.cells[r][c];
    if (!tile) return { ok: false, steps, error: 'empty', trace };

    let ev = '';
    switch (tile.t) {
      case 'belt': dir = tile.dir; break;
      case 'cross': break;
      case 'start': dir = tile.dir; break;
      case 'end':
        if (trace) trace.push({ r, c, dir, q: queue.join(''), ev: 'end' });
        return { ok: true, output: queue.join(''), steps, trace };
      case 'write':
        queue.push(tile.color);
        dir = tile.dir;
        ev = 'write';
        break;
      case 'read':
      case 'read3': {
        if (queue.length === 0) {
          if (tile.t === 'read3') {
            if (trace) trace.push({ r, c, dir, q: '', ev: 'fail' });
            return { ok: false, steps, error: 'read3-miss', trace };
          }
          dir = tile.dir;
          ev = 'miss';
        } else {
          const head = queue[0];
          const idx = tile.colors.indexOf(head);
          if (idx >= 0) {
            queue.shift();
            dir = exitDir(tile.dir, idx);
            ev = 'read';
          } else if (tile.t === 'read3') {
            if (trace) trace.push({ r, c, dir, q: queue.join(''), ev: 'fail' });
            return { ok: false, steps, error: 'read3-miss', trace };
          } else {
            dir = tile.dir;
            ev = 'miss';
          }
        }
        break;
      }
      default:
        return { ok: false, steps, error: 'bad', trace };
    }

    if (trace) trace.push({ r, c, dir, q: queue.join(''), ev });
    const key = `${r},${c},${dir}|${queue.join('')}`;
    if (seen.has(key)) return { ok: false, steps, error: 'loop', trace };
    if (seen.size < 30000) seen.add(key);
  }
}

/** 确定性伪随机，用于生成隐藏测试 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomString(rng, alphabet, len) {
  let s = '';
  for (let i = 0; i < len; i++) s += alphabet[Math.floor(rng() * alphabet.length)];
  return s;
}

/** 跑完整测试集；返回 {pass, total, failed:[{input,want,got,error}]} */
// 183 条隐藏测试：长度 1–5 的 R/B 全穷举 + 空串 + 120 条长度 6–10 的随机串
export function buildCases(fn, idx) {
  const cases = [];
  const gen = (n, p = '') => {
    if (p.length === n) { cases.push([p, fn(p)]); return; }
    for (const ch of ['R', 'B']) gen(n, p + ch);
  };
  for (let n = 1; n <= 5; n++) gen(n);
  cases.push(['', fn('')]);
  const rng = mulberry32(0x9e3779b9 + idx * 7919);
  for (let i = 0; i < 120; i++) {
    const len = 6 + Math.floor(rng() * 5);
    const s = randomString(rng, ['R', 'B'], len);
    cases.push([s, fn(s)]);
  }
  return cases;
}

export function casesFor(level) {
  if (level.cases) return level.cases;
  if (!level._cases) level._cases = buildCases(level.fn, Math.max(0, (level.no || 1) - 1));
  return level._cases;
}

export function runTests(machine, level, limit = 3) {
  const cases = casesFor(level);
  const failed = [];
  let pass = 0;
  for (const [input, want] of cases) {
    const res = run(machine, input, { maxSteps: 60000 });
    const got = res.ok ? res.output : null;
    if (res.ok && got === want) pass++;
    else if (failed.length < limit) failed.push({ input, want, got, error: res.error });
  }
  return { pass, total: cases.length, failed };
}