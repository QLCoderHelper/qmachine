import { LEVELS, CHAPTERS } from './levels.js?v=20261208g';
import {
  makeEmptyMachine, parseMachine, machineToText, machineStats,
  run, runTests, DIR_CHARS, ERRORS, COLOR_NAMES,
} from './sim.js?v=20261208g';

const $ = (s, el = document) => el.querySelector(s);
const REPO = 'QLCoderHelper/qmachine';
const K_PROGRESS = 'qm.progress.v1';
const K_THEME = 'qm.theme';
const K_DRAFTS = 'qm.drafts.v1';
const K_BOARDS = 'qm.boards.v1';

const readJSON = (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch { return fb; } };
const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

const state = {
  index: 0,
  machine: null,
  tool: { kind: 'belt', dir: 1, color: 'R', colors: ['R', 'B'] },
  progress: readJSON(K_PROGRESS, {}),
  drafts: readJSON(K_DRAFTS, {}),
  boards: readJSON(K_BOARDS, {}),
  bests: {},
  running: false,
  timer: null,
  frames: [],
  frame: -1,
  demoResult: null,
  speed: 1,
  carMs: 90,
  undo: [],
  hintsShown: {},
  cell: 54,
  painting: false,
};

const carEl = $('#car');
const boardEl = $('#board');
const boardWrap = $('#board-wrap');

/* ── 工具 ─────────────────────────────────────────────── */
const TOOLS = [
  { kind: 'belt', label: '传送带' },
  { kind: 'cross', label: '十字' },
  { kind: 'start', label: '起点' },
  { kind: 'end', label: '终点' },
  { kind: 'write', color: 'R', label: '写红' },
  { kind: 'write', color: 'B', label: '写蓝' },
  { kind: 'write', color: 'G', label: '写绿' },
  { kind: 'write', color: 'Y', label: '写黄' },
  { kind: 'read', colors: ['R', 'B'], label: '红蓝' },
  { kind: 'read', colors: ['B', 'R'], label: '蓝红' },
  { kind: 'read', colors: ['G', 'Y'], label: '绿黄' },
  { kind: 'read', colors: ['Y', 'G'], label: '黄绿' },
  { kind: 'read', colors: ['B', 'R', 'G'], label: '蓝红绿' },
  { kind: 'read', colors: ['R', 'B', 'G'], label: '红蓝绿' },
  { kind: 'read', colors: ['B', 'R', 'Y'], label: '蓝红黄' },
  { kind: 'read', colors: ['R', 'B', 'Y'], label: '红蓝黄' },
  { kind: 'erase', label: '橡皮' },
];

function toolToTile(tool) {
  switch (tool.kind) {
    case 'erase': return null;
    case 'belt': return { t: 'belt', dir: tool.dir };
    case 'cross': return { t: 'cross', dir: 0 };
    case 'start': return { t: 'start', dir: tool.dir };
    case 'end': return { t: 'end', dir: 0 };
    case 'write': return { t: 'write', color: tool.color, dir: tool.dir };
    case 'read': return { t: tool.colors.length === 3 ? 'read3' : 'read', colors: [...tool.colors], dir: tool.dir };
    default: return null;
  }
}

function tileKey(tile) {
  if (!tile) return 'empty';
  return [tile.t, tile.color || '', (tile.colors || []).join('')].join(':');
}

/* ── 指令图标：沿用 qlcoder 原版 SVG 造型 ─────────────── */
const ICON_COLOR = { R: '#d9483b', B: '#2f6fdb', G: '#2e9e5b', Y: '#e0a800' };
const ICON_ANGLE = { '^': 0, '>': 90, 'v': 180, '<': 270 };
const ICON_ARROW = 'M20 8 L29 20 H23.5 V32 H16.5 V20 H11 Z';
const ICON_VEC = [[0, -1], [1, 0], [0, 1], [-1, 0]];

const dirChar = (d) => DIR_CHARS[d] || '>';

function tokenOf(tile) {
  const d = dirChar(tile.dir || 0);
  switch (tile.t) {
    case 'belt': return '-' + d;
    case 'cross': return '++';
    case 'start': return 'S' + d;
    case 'end': return 'EE';
    case 'write': return tile.color.toLowerCase() + d;
    default: return tile.colors.join('') + d;
  }
}

function glyphSVG(token) {
  const arrow = (d, fill) => `<path d="${ICON_ARROW}" fill="${fill}" transform="rotate(${ICON_ANGLE[d]} 20 20)"/>`;
  let s = '';
  if (token === '++') {
    s = '<path d="M20 6 V34 M6 20 H34" stroke="#8a9199" stroke-width="5" stroke-linecap="round" fill="none"/>';
  } else if (token === 'EE') {
    s = '<circle cx="20" cy="20" r="14" fill="none" stroke="var(--icon-ink)" stroke-width="3"/>'
      + '<circle cx="20" cy="20" r="7" fill="var(--icon-ink)"/>';
  } else if (token[0] === '-') {
    s = arrow(token[1], '#8a9199');
  } else if (token[0] === 'S') {
    s = `<rect x="4" y="4" width="32" height="32" rx="16" fill="var(--icon-ink)"/>` + arrow(token[1], 'var(--icon-contrast)');
  } else if (token.length === 2) {
    s = `<rect x="4" y="4" width="32" height="32" rx="6" fill="${ICON_COLOR[token[0].toUpperCase()]}"/>` + arrow(token[1], '#ffffff');
  } else {
    // 读格：两个字母各在自己的出口一侧；读三色的画双圈，第三个字母在直行一侧
    const d = token[token.length - 1];
    const di = Math.max(0, DIR_CHARS.indexOf(d));
    const lv = ICON_VEC[(di + 3) % 4];
    const rv = ICON_VEC[(di + 1) % 4];
    const three = token.length === 4;
    const letter = (ch, v) => `<text x="${20 + 8.5 * v[0]}" y="${25 + 8.5 * v[1]}" text-anchor="middle" font-size="14" font-weight="700" font-family="Menlo,Consolas,monospace" fill="${ICON_COLOR[ch]}">${ch}</text>`;
    s = `<circle cx="20" cy="20" r="${three ? 17.5 : 16}" fill="#fff" stroke="#222" stroke-width="${three ? 1.5 : 2}"/>`
      + (three
        ? `<circle cx="20" cy="20" r="14.5" fill="none" stroke="#222" stroke-width="1"/>` + letter(token[2], ICON_VEC[di])
        : `<path d="M20 5.5 L25.5 14 H14.5 Z" fill="#8a9199" transform="rotate(${ICON_ANGLE[d]} 20 20)"/>`)
      + letter(token[0], lv) + letter(token[1], rv);
  }
  return `<svg viewBox="0 0 40 40" aria-hidden="true">${s}</svg>`;
}

function tileHTML(tile) {
  if (!tile) return '';
  return `<div class="tile icon">${glyphSVG(tokenOf(tile))}</div>`;
}

function previewHTML(tool) {
  if (tool.kind === 'erase') return `<div class="pv erase">✕</div>`;
  return `<div class="pv icon">${glyphSVG(tokenOf(toolToTile(tool)))}</div>`;
}

function sampleSeq(seq) {
  if (!seq) return '<span class="seq"><span class="mini empty">∅</span></span>';
  if (seq.length <= 14) return chips(seq);
  const runs = [];
  for (const c of seq) {
    const last = runs[runs.length - 1];
    if (last && last.c === c) last.n++;
    else runs.push({ c, n: 1 });
  }
  return `<span class="seq rle">${runs.map((r) => `<span class="mini" data-c="${r.c}">${r.c}</span>${r.n > 2 ? `<span class="mul">×${r.n}</span>` : r.n === 2 ? `<span class="mini" data-c="${r.c}">${r.c}</span>` : ''}`).join('')}</span>`;
}

function chips(seq) {
  if (!seq) return '<span class="seq"><span class="mini empty">∅</span></span>';
  return `<span class="seq">${[...seq].map((c) => `<span class="mini" data-c="${c}">${c}</span>`).join('')}</span>`;
}

/* ── 渲染 ─────────────────────────────────────────────── */
const current = () => LEVELS[state.index];
/* 演示用第 2 条样例（太短的串看不出过程） */
const demoPair = (lv) => (lv.samples && (lv.samples[1] || lv.samples[0])) || ['', ''];
const bestOf = (lv) => recordsOf(lv).area;
/* 三项记录各自独立收录，可能来自三台不同的机器 */
function recordsOf(lv) {
  const raw = state.bests[lv.id];
  const fallback = { area: lv.best.area, components: lv.best.components, steps: lv.best.steps || 0 };
  const pick = (v) => (v && typeof v === 'object' && typeof v.area === 'number' ? v : null);
  if (raw && (pick(raw.area) || typeof raw.area === 'number')) {
    const one = pick(raw.area) || (typeof raw.area === 'number' ? { ...raw, steps: raw.steps || fallback.steps } : null);
    return {
      area: one || fallback,
      components: pick(raw.components) || one || fallback,
      steps: pick(raw.steps) || one || fallback,
    };
  }
  return { area: fallback, components: fallback, steps: fallback };
}
/* 当前机器在「样例 2」上的步数，和记录用同一把尺子量 */
function stepsOf(lv, m) {
  if (!m || !machineStats(m).area) return 0;
  const [inp] = demoPair(lv);
  const r = run(m, inp, { maxSteps: 60000 });
  return r.ok ? r.steps : 0;
}

function renderLevels() {
  const ol = $('#level-list');
  ol.innerHTML = '';
  let lastChap = null;
  LEVELS.forEach((lv, i) => {
    if (lv.chap !== lastChap) {
      lastChap = lv.chap;
      const head = document.createElement('li');
      head.className = 'chapter-row';
      const ch = CHAPTERS.find((c) => c.id === lv.chap);
      head.innerHTML = `<span>${ch ? ch.name : ''}</span><em>${ch ? `${ch.from}–${ch.to}` : ''}</em>`;
      ol.appendChild(head);
    }
    const unlocked = i === 0 || !!state.progress[LEVELS[i - 1].id];
    const solved = !!state.progress[lv.id];
    const li = document.createElement('li');
    li.className = ['level-item', i === state.index ? 'active' : '', unlocked ? '' : 'locked', solved ? 'solved' : ''].join(' ');
    const rec = state.progress[lv.id];
    li.innerHTML = `
      <div class="level-no">${solved ? '✓' : unlocked ? i + 1 : '<svg class="lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'}</div>
      <div>
        <div class="level-name">${lv.title}</div>
        <div class="level-sub">${lv.tag}</div>
      </div>
      <div class="level-score">${rec ? `${rec.area} 格` : ''}<br>${rec ? `${rec.components} 件` : ''}${rec ? `<span class="lv-stars" title="三块答题板点亮 ${starsOf(lv)} / 3">${'★'.repeat(starsOf(lv))}${'☆'.repeat(3 - starsOf(lv))}</span>` : ''}</div>`;
    li.addEventListener('click', () => {
      if (!unlocked) { toast('先通关上一关，再回来挑战这关。'); return; }
      selectLevel(i);
    });
    ol.appendChild(li);
  });
  $('#progress-text').textContent = `${Object.keys(state.progress).length} / ${LEVELS.length}`;
  $('#stars-text').textContent = `★ ${totalStars()} / ${STAR_TOTAL}`;
}

function renderStage() {
  const lv = current();
  const ch = CHAPTERS.find((c) => c.id === lv.chap);
  $('#level-tag').textContent = ch ? `${ch.name} · ${lv.tag}` : lv.tag;
  $('#level-title').textContent = lv.title;
  $('#level-en').textContent = lv.en;
  $('#level-goal').textContent = lv.goal;

  $('#side-goal').textContent = lv.blurb;
  const io = lv.io || {};
  const samples = lv.samples || (lv.sample ? [lv.sample] : []);
  $('#side-sample').innerHTML = `
    <div class="io-line"><span class="io-k">输入</span><span>${io.in || ''}</span></div>
    <div class="io-line"><span class="io-k">输出</span><span>${io.out || ''}</span></div>
    <div class="sample-head">样例 ${samples.length} 条</div>
    ${samples.map(([a, b]) => `<div class="sample-row">${sampleSeq(a)}<span class="arrow">→</span>${sampleSeq(b)}</div>`).join('')}`;

  const hl = $('#hint-list');
  hl.innerHTML = '';
  const shown = state.hintsShown[lv.id] || 0;
  lv.hints.forEach((h, i) => {
    const b = document.createElement('button');
    const open = i < shown;
    b.className = 'hint-btn' + (open ? ' revealed' : '');
    b.textContent = open ? h : `提示 ${i + 1}：点开看看`;
    b.addEventListener('click', () => {
      if (open) return;
      state.hintsShown[lv.id] = Math.max(state.hintsShown[lv.id] || 0, i + 1);
      renderStage();
    });
    hl.appendChild(b);
  });
}

function renderBoard() {
  const m = state.machine;
  boardEl.style.setProperty('--cols', m.cols);
  boardEl.innerHTML = '';
  for (let r = 0; r < m.rows; r++) {
    for (let c = 0; c < m.cols; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.r = r;
      cell.dataset.c = c;
      cell.innerHTML = tileHTML(m.cells[r][c]);
      boardEl.appendChild(cell);
    }
  }
  boardEl.appendChild(carEl);
  layoutBoard();
}

function layoutBoard() {
  const m = state.machine;
  const availW = boardWrap.clientWidth - 32;
  const top = boardWrap.getBoundingClientRect().top;
  const RESERVE = 300; // 棋盘下方：工具栏 + 调色板 + 文本编辑框
  const size = Math.max(24, Math.min(62, Math.floor(Math.min(
    availW / m.cols,
    (window.innerHeight - top - RESERVE) / m.rows,
  ))));
  state.cell = size;
  boardEl.style.setProperty('--cell', size + 'px');
  boardEl.style.width = size * m.cols + 'px';
  const f = state.frames[state.frame];
  if (f) placeCar(f.r, f.c, f.dir, false);
}

function paintCell(r, c) {
  const cell = boardEl.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);
  if (!cell) return;
  cell.innerHTML = tileHTML(state.machine.cells[r][c]);
}

function placeCar(r, c, dir, animate = true) {
  const size = state.cell;
  carEl.classList.add('on');
  carEl.style.width = size + 'px';
  carEl.style.height = size + 'px';
  carEl.style.transitionDuration = animate ? `${state.carMs || 90}ms` : '0ms';
  carEl.style.transform = `translate(${c * size}px, ${r * size}px) rotate(${dir * 90}deg)`;
}

function renderQueue(q, head = true) {
  const el = $('#queue');
  if (!q && q !== '') { el.innerHTML = ''; return; }
  el.innerHTML = [...q].map((c, i) => `<span class="chip ${head && i === 0 ? 'head' : ''}" data-c="${c}">${c}</span>`).join('');
}

function renderStats() {
  const lv = current();
  const m = state.machine;
  const st = machineStats(m);
  const mine = { area: st.area, components: st.components, steps: stepsOf(lv, m) };
  $('#my-area').textContent = st.area || '—';
  $('#my-comps').textContent = st.area ? st.components : '—';
  $('#my-steps').textContent = st.area ? (mine.steps || '—') : '—';
  const recs = recordsOf(lv);
  $('#records').innerHTML = [
    ['area', '最小面积', '格', (r) => `${r.area} 格`, (r) => `组件 ${r.components} · 步数 ${r.steps}`],
    ['components', '最少组件', '件', (r) => `${r.components} 件`, (r) => (r.components === 0 ? '本关不需要读格/写格' : `面积 ${r.area} · 步数 ${r.steps}`)],
    ['steps', '最少步数', '步', (r) => `${r.steps} 步`, (r) => `面积 ${r.area} · 组件 ${r.components}`],
  ].map(([dim, label, , main, sub]) => {
    const r = recs[dim];
    const beat = beats(dim, mine, r);
    return `<div class="rec${beat ? ' beat' : ''}"><span class="k">${label}</span><b>${main(r)}</b><i>${sub(r)}</i>${beat ? '<em>你已破</em>' : ''}</div>`;
  }).join('');
  renderBoards(lv);
  const url = `https://github.com/${REPO}/issues/new?template=solution.yml&title=${encodeURIComponent(`[方案] ${lv.id} · ${st.area || '?'} 格 / ${st.components} 件 / ${mine.steps || '?'} 步`)}`;
  $('#link-issue').href = url;
  $('#link-issue').textContent = '提交 issue';
}

/* 三块答题板：各存一台机器，各自比最优 */
function renderBoards(lv) {
  const b = boardsOf(lv);
  const recs = recordsOf(lv);
  $('#board-stars').textContent = `${starsOf(lv)} / 3 ★`;
  $('#boards').innerHTML = DIMS.map((d) => {
    const own = b[d];
    const m = DIM_META[d];
    const star = starOf(lv, d);
    const value = own ? `${own[d]} ${m.unit}` : '空';
    const best = d === 'components' && recs[d].components === 0 ? '0 件（无需读/写格）' : `最优 ${recs[d][d]} ${m.unit}`;
    const gap = own && !star ? `<i>差 ${own[d] - recs[d][d]} ${m.unit}，最优 ${recs[d][d]} ${m.unit}</i>` : own ? '<i>已达最优</i>' : `<i>${best}</i>`;
    return `<div class="board-row${star ? ' star' : ''}">
      <span class="k">${m.board}</span>
      <b>${value}</b>
      <span class="st">${star ? '★' : '☆'}</span>
      ${gap}
      <button class="mini-btn" data-board="${d}"${own ? '' : ' disabled'}>载入</button>
    </div>`;
  }).join('');
  $('#boards').querySelectorAll('[data-board]').forEach((btn) => {
    btn.addEventListener('click', () => loadBoard(lv, btn.dataset.board));
  });
}

function loadBoard(lv, dim) {
  const own = boardsOf(lv)[dim];
  if (!own || !own.text) return;
  try {
    const m = parseMachine(own.text);
    pushUndo();
    state.machine = m;
    renderBoard(); renderStats(); saveDraft();
    toast(`已载入${DIM_META[dim].board}：${own[dim]} ${DIM_META[dim].unit}`);
  } catch (e) { toast('这块板上的机器读不出来了：' + e.message); }
}

/* 某一维是否严格更优：先比这一维，再依次比另外两维 */
const DIMS = ['area', 'components', 'steps'];
const DIM_META = {
  area: { board: '面积板', unit: '格', one: '面积' },
  components: { board: '组件板', unit: '件', one: '组件' },
  steps: { board: '步数板', unit: '步', one: '步数' },
};
const STAR_TOTAL = LEVELS.length * 3;
function beats(dim, a, b) {
  if (!b || !a || !a.area) return false;
  if (a[dim] !== b[dim]) return a[dim] < b[dim];
  for (const d of DIMS) if (d !== dim && a[d] !== b[d]) return a[d] < b[d];
  return false;
}

/* ── 答题板与星星 ────────────────────────────────────────
   每个问题三块板：面积 / 组件 / 步数各存一台机器、各记一个成绩。
   板上成绩达到（<=）当前最优记录就点亮一颗星；记录更新后自动重算。 */
function boardsOf(lv) {
  const b = state.boards[lv.id] || {};
  return { area: b.area || null, components: b.components || null, steps: b.steps || null };
}
function starOf(lv, dim) {
  const b = boardsOf(lv)[dim];
  const rec = recordsOf(lv)[dim];
  /* 0 件也是合法成绩（直通关不需要读格/写格），所以不能排除 0 */
  return !!b && typeof b[dim] === 'number' && b[dim] <= rec[dim];
}
function starsOf(lv) { return DIMS.filter((d) => starOf(lv, d)).length; }
function totalStars() { return LEVELS.reduce((n, lv) => n + starsOf(lv), 0); }

function renderRecord() {
  const el = $('#record');
  const done = LEVELS.filter((l) => state.progress[l.id]);
  if (!done.length) { el.textContent = '还没有通关记录。'; return; }
  el.innerHTML = done.map((l) => {
    const r = state.progress[l.id];
    return `<div>${l.no}. ${l.title} — <b>${r.area}</b> 格 / <b>${r.components}</b> 件 / <b>${r.steps || '—'}</b> 步</div>`;
  }).join('');
}

function renderPalette() {
  const el = $('#palette');
  el.innerHTML = '';
  TOOLS.forEach((tool, i) => {
    const b = document.createElement('button');
    const active = tool.kind === state.tool.kind &&
      (tool.kind !== 'write' || tool.color === state.tool.color) &&
      (tool.kind !== 'read' || tool.colors.join('') === state.tool.colors.join(''));
    b.className = 'pal-item' + (active ? ' active' : '');
    b.title = tool.label;
    b.innerHTML = `${previewHTML(tool)}<span class="plabel">${tool.label}</span>`;
    b.addEventListener('click', () => { selectTool(tool); });
    el.appendChild(b);
  });
  const rot = document.createElement('button');
  rot.className = 'rotate-btn';
  rot.title = '旋转当前格子 (R)';
  rot.innerHTML = '<span style="font-size:15px;line-height:1">⟳</span><span class="plabel">旋转</span>';
  rot.addEventListener('click', rotateTool);
  el.appendChild(rot);

  const dirs = document.createElement('div');
  dirs.className = 'pal-item';
  dirs.style.cursor = 'default';
  dirs.innerHTML = `<div class="pv icon">${glyphSVG('-' + DIR_CHARS[state.tool.dir])}</div><span class="plabel">方向 ${DIR_CHARS[state.tool.dir]}</span>`;
  el.appendChild(dirs);
}

function renderText() {
  $('#machine-text').value = machineToText(state.machine);
}

function renderAll() {
  renderStage();
  renderBoard();
  renderPalette();
  renderStats();
  renderRecord();
  renderLevels();
  renderText();
  renderQueue(state.demoResult ? state.demoResult.output ?? '' : '', true);
  $('#step-count').textContent = '0 步';
  $('#run-status').textContent = '待机';
  carEl.classList.remove('on');
}

/* ── 交互 ─────────────────────────────────────────────── */
function selectTool(tool) {
  state.tool = { dir: state.tool.dir, color: 'R', colors: ['R', 'B'], ...tool };
  renderPalette();
}

function rotateTool() {
  state.tool.dir = (state.tool.dir + 1) % 4;
  renderPalette();
}

function pushUndo() {
  state.undo.push(JSON.stringify(state.machine.cells));
  if (state.undo.length > 80) state.undo.shift();
}

function undo() {
  const snap = state.undo.pop();
  if (!snap) { toast('没有可撤销的操作'); return; }
  state.machine.cells = JSON.parse(snap);
  renderBoard(); renderStats(); renderText(); saveDraft();
}

function applyCell(r, c, fromDrag = false) {
  const m = state.machine;
  const cur = m.cells[r][c];
  if (state.tool.kind === 'erase') {
    if (!cur) return;
    pushUndo(); m.cells[r][c] = null;
  } else {
    const nt = toolToTile(state.tool);
    if (!nt) return;
    if (cur && tileKey(cur) === tileKey(nt)) {
      if (fromDrag) return;
      pushUndo(); cur.dir = ((cur.dir || 0) + 1) % 4;
    } else {
      pushUndo(); m.cells[r][c] = { ...nt, dir: nt.dir ?? 0 };
    }
  }
  paintCell(r, c); renderStats(); saveDraft(); renderText();
}

let dragPushed = false;
boardEl.addEventListener('pointerdown', (e) => {
  const cell = e.target.closest('.cell');
  if (!cell || e.button !== 0) return;
  state.painting = true; dragPushed = false;
  applyCell(+cell.dataset.r, +cell.dataset.c);
});
boardEl.addEventListener('pointerover', (e) => {
  if (!state.painting) return;
  if (!['belt', 'cross', 'erase'].includes(state.tool.kind)) return;
  const cell = e.target.closest('.cell');
  if (!cell) return;
  applyCell(+cell.dataset.r, +cell.dataset.c, true);
});
window.addEventListener('pointerup', () => { state.painting = false; });
boardEl.addEventListener('contextmenu', (e) => {
  const cell = e.target.closest('.cell');
  if (!cell) return;
  e.preventDefault();
  pushUndo();
  state.machine.cells[+cell.dataset.r][+cell.dataset.c] = null;
  paintCell(+cell.dataset.r, +cell.dataset.c); renderStats(); saveDraft(); renderText();
});

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
  if (e.key === 'r' || e.key === 'R') rotateTool();
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
});

/* ── 关卡切换 ─────────────────────────────────────────── */
function saveDraft() {
  if (!state.machine) return;
  state.drafts[current().id] = machineToText(state.machine);
  writeJSON(K_DRAFTS, state.drafts);
}

function selectLevel(i) {
  saveDraft();
  stopAnim();
  state.index = i;
  const lv = current();
  const draft = state.drafts[lv.id];
  let m = null;
  if (draft) { try { m = parseMachine(draft); } catch { m = null; } }
  if (!m) {
    const [rows, cols] = lv.size;
    m = makeEmptyMachine(rows, cols);
  }
  state.machine = m;
  state.demoResult = null;
  state.frames = []; state.frame = -1; state.undo = [];
  renderAll();
}

/* ── 运行与判定 ───────────────────────────────────────── */
function stopAnim() {
  if (state.timer) clearTimeout(state.timer);
  state.timer = null;
  state.running = false;
}

function prepareInput(input) {
  const res = run(state.machine, input, { trace: true, maxSteps: 20000 });
  state.demoResult = res;
  state.frames = res.trace || [];
  if (!state.frames.length) {
    const msg = ERRORS[res.error] || '机器还没搭好';
    $('#run-status').textContent = msg;
    toast(msg, true);
    return false;
  }
  return true;
}

function prepare() {
  return prepareInput(demoPair(current())[0]);
}

function showFrame(i) {
  const f = state.frames[i];
  if (!f) return;
  placeCar(f.r, f.c, f.dir);
  renderQueue(f.q);
  $('#step-count').textContent = `${i} 步`;
}

function playFrames(onDone) {
  state.running = true;
  $('#run-status').textContent = '运行中';
  const total = state.frames.length;
  const budget = Math.min(3400, Math.max(640, total * 55)) / state.speed;
  const delay = Math.max(16, Math.min(240, budget / Math.max(1, total)));
  state.carMs = Math.round(Math.min(delay * 0.85, 110));
  let i = 0;
  const tick = () => {
    if (i >= total) {
      state.running = false;
      state.timer = null;
      onDone && onDone();
      return;
    }
    showFrame(i);
    i++;
    state.timer = setTimeout(tick, delay);
  };
  tick();
}

function runDemo() {
  if (state.running) { stopAnim(); $('#run-status').textContent = '暂停'; return; }
  if (!prepare()) return;
  const lv = current();
  const res = state.demoResult;
  playFrames(() => {
    if (!res.ok) {
      $('#run-status').textContent = '失败';
      toast(ERRORS[res.error] || '出错了', true);
      return;
    }
    const want = demoPair(lv)[1];
    if (res.output !== want) {
      $('#run-status').textContent = '输出不对';
      toast(`示例输出是 ${res.output || '(空)'}，应该是 ${want}`, true);
      return;
    }
    $('#run-status').textContent = '示例通过';
    judge();
  });
}

function stepOnce() {
  if (state.running) return;
  if (!state.frames.length || state.frame < 0) {
    if (!prepare()) return;
    state.frame = 0;
    showFrame(0);
    $('#run-status').textContent = `单步 ${1}/${state.frames.length}`;
    return;
  }
  state.frame++;
  if (state.frame >= state.frames.length) {
    state.frame = state.frames.length - 1;
    $('#run-status').textContent = '结束';
    judge();
    return;
  }
  showFrame(state.frame);
  $('#run-status').textContent = `单步 ${state.frame + 1}/${state.frames.length}`;
}

function judge() {
  const lv = current();
  const res = runTests(state.machine, lv, 3);
  if (res.pass === res.total) {
    const st = machineStats(state.machine);
    const steps = state.demoResult?.steps ?? 0;
    win(st, steps);
  } else {
    const f = res.failed[0];
    $('#run-status').textContent = `隐藏测试 ${res.pass}/${res.total}`;
    toast(`还有 ${res.total - res.pass} 个测试不通过。例如输入 ${f.input || '(空)'} 期望 ${f.want}，你的机器给出 ${f.got ?? (ERRORS[f.error] || f.error)}`, true);
  }
}

function win(st, steps) {
  const lv = current();
  const prev = state.progress[lv.id];
  const better = !prev || st.area < prev.area || (st.area === prev.area && st.components < prev.components)
    || (st.area === prev.area && st.components === prev.components && steps < (prev.steps || Infinity));
  if (better) {
    state.progress[lv.id] = { area: st.area, components: st.components, steps, at: Date.now() };
    writeJSON(K_PROGRESS, state.progress);
  }
  const mine = { area: st.area, components: st.components, steps };
  const recs = recordsOf(lv);
  const hit = DIMS.filter((d) => beats(d, mine, recs[d]));
  const next = LEVELS[state.index + 1];
  const sol = machineToText(state.machine);

  /* 三块板分别留档：只有比自己这块板更好才替换 */
  const starBefore = {};
  for (const d of DIMS) starBefore[d] = starOf(lv, d);
  const store = state.boards[lv.id] = state.boards[lv.id] || {};
  const updated = [];
  for (const d of DIMS) {
    const own = store[d];
    if (!own || beats(d, mine, own)) { store[d] = { ...mine, text: sol, at: Date.now() }; updated.push(d); }
  }
  writeJSON(K_BOARDS, state.boards);
  const starAfter = {};
  for (const d of DIMS) starAfter[d] = starOf(lv, d);
  const gained = DIMS.filter((d) => starAfter[d] && !starBefore[d]);
  const noteOf = (d) => {
    const r = recs[d];
    const m = DIM_META[d];
    const star = starAfter[d];
    const own = store[d];
    return `<div class="rec-line${star ? ' good' : ''}"><span>${m.one}</span><b>你 ${own[d]}${star ? ' ★' : ''}</b><i>记录 ${r[d]}</i></div>`;
  };

  openModal(`
    <h2>通关 · ${lv.title}</h2>
    <p class="m-sub">${lv.goal}</p>
    <div class="m-stats">
      <div class="m-stat"><span>矩形面积</span><b>${st.area}</b><small> ${st.height}×${st.width}</small></div>
      <div class="m-stat"><span>组件</span><b>${st.components}</b><small> 读+写</small></div>
      <div class="m-stat"><span>步数</span><b>${steps}</b><small> 样例 2</small></div>
    </div>
    <div class="rec-lines">${DIMS.map(noteOf).join('')}</div>
    <p class="m-note ${gained.length ? 'good' : ''}">
      ${gained.length
        ? `点亮 ${gained.length} 颗星（${gained.map((d) => DIM_META[d].board).join('、')}）· 本关 ${starsOf(lv)} / 3 · 全站 ${totalStars()} / ${STAR_TOTAL}。`
        : `这次没点亮新星——本关 ${starsOf(lv)} / 3。三块板各比各的，把面积、组件、步数分别压到最优就能各拿一颗。`}
      ${hit.length ? `另外你破了代码库的${hit.map((d) => DIM_META[d].one).join('、')}记录，欢迎提交 issue 让记录和星星重新对齐。` : ''}
    </p>
    <div class="m-actions">
      ${next ? '<button class="primary grow" data-act="next">下一关</button>' : '<button class="primary grow" data-act="close">完成</button>'}
      <button class="ghost" data-act="solution">参考解</button>
      <button class="ghost" data-act="copy">复制方案</button>
      <a class="ghost" href="https://github.com/${REPO}/issues/new?template=solution.yml&title=${encodeURIComponent(`[方案] ${lv.id} · ${st.area} 格 / ${st.components} 件 / ${steps} 步`)}" target="_blank" rel="noopener">提交更优解</a>
    </div>
  `, (root) => {
    root.querySelector('[data-act="next"]')?.addEventListener('click', () => { closeModal(); selectLevel(state.index + 1); });
    root.querySelector('[data-act="close"]')?.addEventListener('click', closeModal);
    root.querySelector('[data-act="copy"]')?.addEventListener('click', () => copyText(sol));
    root.querySelector('[data-act="solution"]')?.addEventListener('click', () => {
      const rec = recs.area;
      const ref = (state.bests[lv.id] && state.bests[lv.id].area && state.bests[lv.id].area.solution) || lv.solution;
      openModal(`<h2>参考解 · ${lv.title}</h2><p class="m-sub">面积 ${rec.area} 格 / 组件 ${rec.components} 件 / 步数 ${rec.steps}（样例 2）。这不是唯一解，也不是三项记录共用的解。</p><div class="sol">${ref.replace(/</g, '&lt;')}</div><div class="m-actions" style="margin-top:16px"><button class="primary grow" data-act="close">知道了</button></div>`, (r2) => {
        r2.querySelector('[data-act="close"]').addEventListener('click', closeModal);
      });
    });
  });
  renderLevels(); renderStats(); renderRecord();
}

/* ── 弹窗 / 提示 ──────────────────────────────────────── */
function openModal(html, bind) {
  const modal = $('#modal');
  const card = $('#modal-card');
  card.innerHTML = html;
  modal.hidden = false;
  bind && bind(card);
}
function closeModal() { $('#modal').hidden = true; }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

let toastTimer = null;
function toast(msg, isErr = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast' + (isErr ? ' err' : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, isErr ? 6000 : 2600);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制到剪贴板');
  } catch {
    toast('复制失败，请手动选中文本', true);
  }
}

/* ── 主题 ─────────────────────────────────────────────── */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  localStorage.setItem(K_THEME, t);
  $('#btn-theme').textContent = t === 'dark' ? '☾' : '☀';
}
$('#btn-theme').addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
});

/* ── 规则 ─────────────────────────────────────────────── */
$('#btn-rules').addEventListener('click', () => {
  openModal(`
    <h2>怎么玩</h2>
    <p class="m-sub">小车沿箭头走，读格和写格在队列两端动手脚。</p>
    <div class="m-rules">
      <p>机器拿到一条排好队的颜色，小车从 <b>起点</b> 出发，每开进一格算一步；开到 <b>终点</b> 时队列里剩下的就是输出。</p>
      <ul>
        <li><b>传送带</b>：把小车拧到箭头方向。</li>
        <li><b>十字</b>：保持方向直行，用来让两条路交叉。</li>
        <li><b>写</b>（方块）：往队尾加一个这种颜色，再转向箭头方向。</li>
        <li><b>读</b>（圆圈）：看队头。是第一个字母的颜色，拿走并往箭头左手边走；是第二个字母，拿走并往右手边走；其它颜色或空队列，不拿，顺着箭头直行。</li>
        <li><b>读三色</b>（双圈）：左/右/直行各对应一个字母，都会被拿走；遇到第四种颜色或空队列会卡死。</li>
      </ul>
      <p>开到网格外或空格子上、或者绕不出来，都算失败。</p>
      <p><b>输入只有 R 和 B</b>：每关的测试只会喂只含 R、B 的串（长度 0–10，空串也算一条），所以 G、Y 可以随便拿来做哨兵；只有本关目标要求时，输出里才会出现 G。</p>
      <p>样例里同一种颜色连写很多次时会缩写成 <b>R×8</b>，表示连续 8 个 R。</p>
      <p>机器下面有个<b>自定义输入</b>框：随便敲一串 R/B（也可以塞 G、Y 试试会把哨兵搞成什么样），点「跑这条」就能在你这台机器上试跑，不影响通关判定。</p>
      <h3>成绩怎么算</h3>
      <p><b>面积</b>：所有非空格子的最小外接矩形。 <b>组件</b>：读格与写格的总数，传送带、十字、<b>S</b> 和 <b>EE</b> 都不算。</p>
      <p><b>必备件</b>：任何一台机器都必须有且只有一个起点 <b>S</b>、至少一个终点 <b>EE</b>（小车开进 EE 就结束，此时队列剩下的就是输出）。缺起点或终点直接判无效；这两个格子是必备件，不计入「组件」数。</p>
      <p>每关我们都放了一个自己的解作为参考，并分别记三项成绩：<b>最小面积</b>、<b>最少组件</b>、<b>最少步数</b>（步数按样例 2 的输入算）。三项是三台不同机器的记录，各比各的；任意一项更好，都可以在 GitHub 提 issue，Actions 会自动跑完所有测试并只更新那一项。</p>
      <p>你自己也有三块答题板（面积 / 组件 / 步数），各存一台机器。某块板的成绩达到当前最优的记录，就点亮一颗星，50 关一共 <b>150</b> 颗。记录被人刷新后，你的星星会按新记录重新判定。</p>
    </div>
    <div class="m-actions" style="margin-top:18px"><button class="primary grow" data-act="close">开始玩</button></div>
  `, (root) => root.querySelector('[data-act="close"]').addEventListener('click', closeModal));
});

/* ── 文本编辑 ─────────────────────────────────────────── */
$('#btn-apply').addEventListener('click', () => {
  const txt = $('#machine-text').value;
  try {
    const m = parseMachine(txt);
    pushUndo();
    state.machine = m;
    renderBoard(); renderStats(); saveDraft();
    $('#textbox-msg').textContent = `已应用 ${m.rows}×${m.cols}`;
    setTimeout(() => { $('#textbox-msg').textContent = ''; }, 2000);
  } catch (e) {
    $('#textbox-msg').textContent = e.message;
  }
});
$('#btn-copy').addEventListener('click', () => copyText(machineToText(state.machine)));

/* ── 自定义输入 ───────────────────────────────────────── */
const CUSTOM_KEY = 'qm.custom.v1';

function cleanInput(raw) {
  return String(raw).toUpperCase().replace(/[^RBGY]/g, '').slice(0, 24);
}

function ptOut(seq, err) {
  const el = $('#pt-out');
  if (err) { el.innerHTML = `<span class="pt-err">${err}</span>`; return; }
  el.innerHTML = `输出 ${chips(seq)}`;
}

function runCustom() {
  const input = $('#custom-input').value;
  if (!input) { $('#pt-out').innerHTML = '<span class="pt-err">先写一串颜色，比如 RBBR</span>'; return; }
  if (state.running) stopAnim();
  state.frame = -1;
  if (!prepareInput(input)) { $('#pt-out').innerHTML = '<span class="pt-err">机器没跑起来</span>'; return; }
  playFrames(() => {
    const res = state.demoResult;
    if (res.ok) {
      $('#run-status').textContent = '试跑完成';
      ptOut(res.output);
    } else {
      $('#run-status').textContent = '失败';
      ptOut(null, ERRORS[res.error] || '出错了');
    }
  });
}

$('#custom-input').addEventListener('input', (e) => {
  const v = cleanInput(e.target.value);
  if (v !== e.target.value) e.target.value = v;
  localStorage.setItem(CUSTOM_KEY, v);
  if (!v) { $('#pt-out').textContent = '只试跑，不影响通关判定'; return; }
  $('#pt-out').innerHTML = `输入 ${chips(v)}`;
});
$('#custom-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); runCustom(); }
});
$('#btn-run-custom').addEventListener('click', runCustom);

/* ── 按钮 ─────────────────────────────────────────────── */
$('#btn-run').addEventListener('click', runDemo);
$('#btn-step').addEventListener('click', stepOnce);
$('#btn-undo').addEventListener('click', undo);
$('#btn-reset').addEventListener('click', () => {
  pushUndo();
  const [rows, cols] = current().size;
  state.machine = makeEmptyMachine(rows, cols);
  state.demoResult = null; state.frames = []; state.frame = -1;
  stopAnim();
  renderBoard(); renderStats(); renderText(); renderQueue(''); carEl.classList.remove('on');
  saveDraft();
});
$('#speed').addEventListener('input', (e) => {
  state.speed = +e.target.value;
  $('#speed-label').textContent = state.speed + '×';
});

window.addEventListener('resize', () => { layoutBoard(); });

/* ── 启动 ─────────────────────────────────────────────── */
function boot() {
  applyTheme(localStorage.getItem(K_THEME) || 'dark');
  const saved = localStorage.getItem(CUSTOM_KEY);
  if (saved) { $('#custom-input').value = saved; $('#pt-out').innerHTML = `输入 ${chips(saved)}`; }
  $('#link-github').href = `https://github.com/${REPO}`;
  selectLevel(0);
  fetch('./bests.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => { if (d && typeof d === 'object') { state.bests = d; renderStats(); renderLevels(); } })
    .catch(() => {});
}
window.__qm = { state, renderAll, selectLevel, machineToText, parseMachine, runDemo, judge, openModal, closeModal };
boot();