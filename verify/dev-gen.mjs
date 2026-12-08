import { parseMachine, machineToText, machineStats, run, mulberry32, randomString } from '../assets/sim.js';

const DC = { '-1,0': '^', '0,1': '>', '1,0': 'v', '0,-1': '<' };
const dirOf = (a, b) => DC[`${b[0] - a[0]},${b[1] - a[1]}`];

/** 生成一台「每种颜色替换成固定词」的机器 */
export function build({ wR = '', wB = '', suffix = null }) {
  const hR = Math.max(1, Math.ceil(wR.length / 2));
  const hB = Math.max(1, Math.ceil(wB.length / 2));
  const rows = hR + hB + 1;
  const tail = suffix ? suffix.length : 0;
  const cols = 4 + tail;
  const g = Array.from({ length: rows }, () => Array(cols).fill(null));
  const r = hR, c = 2;
  const put = (rr, cc, tok) => { if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) throw new Error('越界 ' + rr + ',' + cc); g[rr][cc] = tok; };

  put(r, c, 'RBG>');
  put(r, c - 1, '->');
  put(r, c - 2, 'g>');
  put(r - 1, c - 2, 'Sv');

  // 直行出口：后缀写格 → EE
  for (let i = 0; i < tail; i++) put(r, c + 1 + i, (i === tail - 1 ? suffix[i] : suffix[i]) + (i === tail - 1 ? '>' : '>'));
  put(r, c + 1 + tail, 'EE');

  const path = (h, sign, word) => {
    const pts = [];
    for (let i = 1; i <= h; i++) pts.push([r + sign * i, c]);
    for (let i = h; i >= 1; i--) pts.push([r + sign * i, c - 1]);
    const use = word.length <= 1 ? [pts[0]] : pts;
    use.forEach((p, i) => {
      const next = i + 1 < use.length ? use[i + 1] : (use.length === 1 ? [r, c] : [r, c - 1]);
      const ch = i < word.length ? word[i] : '-';
      put(p[0], p[1], ch + dirOf(p, next));
    });
  };
  path(hR, -1, wR);
  path(hB, 1, wB);

  const text = g.map((row) => row.map((t) => t || '..').join(' ')).join('\n');
  return text;
}

function fnFor(level) {
  const map = { R: level.wR ?? '', B: level.wB ?? '' };
  return (s) => [...s].map((ch) => (map[ch] ?? ch)).join('') + (level.suffix || '');
}

function buildCases(fn, idx) {
  const cases = [];
  const alphabet = ['R', 'B'];
  const gen = (n, prefix = '') => {
    if (prefix.length === n) { cases.push([prefix, fn(prefix)]); return; }
    for (const ch of alphabet) gen(n, prefix + ch);
  };
  for (let n = 1; n <= 5; n++) gen(n);
  cases.push(['', fn('')]);
  const rng = mulberry32(0x9e3779b9 + idx * 7919);
  for (let i = 0; i < 120; i++) {
    const len = 6 + Math.floor(rng() * 5);
    const s = randomString(rng, alphabet, len);
    cases.push([s, fn(s)]);
  }
  return cases;
}

const tests = [
  { id: 'swap', wR: 'B', wB: 'R' },
  { id: 'double', wR: 'RR', wB: 'BB' },
  { id: 'triple', wR: 'RRR', wB: 'BBB' },
  { id: 'dropb', wR: 'R', wB: '' },
  { id: 'stamp', wR: 'R', wB: 'B', suffix: 'G' },
  { id: 'stampRB', wR: 'R', wB: 'B', suffix: 'RB' },
  { id: 'mix3', wR: 'RBR', wB: 'BRB' },
  { id: 'long', wR: 'RRRR', wB: 'BBBB' },
];
for (const [i, t] of tests.entries()) {
  const text = build(t);
  let m;
  try { m = parseMachine(text); } catch (e) { console.log(t.id, 'PARSE FAIL', e.message); console.log(text); continue; }
  const st = machineStats(m);
  const cases = buildCases(fnFor(t), i);
  let pass = 0; const fails = [];
  for (const [inp, want] of cases) {
    const res = run(m, inp, { maxSteps: 60000 });
    if (res.ok && res.output === want) pass++;
    else if (fails.length < 2) fails.push({ inp, want, got: res.ok ? res.output : res.error });
  }
  console.log(t.id, `${pass}/${cases.length}`, `${st.area}(${st.height}x${st.width})`, 'comps', st.components, fails.length ? JSON.stringify(fails) : '');
  if (pass !== cases.length) console.log(text);
}
