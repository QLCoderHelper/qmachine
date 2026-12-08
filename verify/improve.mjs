/**
 * 解法精简器：在不改变行为的前提下，把整行/整列塌掉（后面的格子整体前移一格），
 * 再试着直接删掉完全用不到的格子。只要 183 条测试仍然全过就保留。
 * 用来洗掉骨架生成器塞进去的多余传送带和空行空列。
 *
 *   node verify/improve.mjs                 # 只报告
 *   node verify/improve.mjs --write         # 写 verify/solutions.json
 *   node verify/improve.mjs --level=allred  # 只看一关
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseMachine, machineToText, machineStats, run, buildCases } from '../assets/sim.js';
import { LEVELS } from '../assets/levels.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'verify/solutions.json');
const only = (process.argv.find((a) => a.startsWith('--level=')) || '').split('=')[1] || '';
const write = process.argv.includes('--write');

const overrides = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};

const clone = (m) => ({ rows: m.rows, cols: m.cols, cells: m.cells.map((r) => r.slice()) });

function makeCheck(level) {
  const cases = buildCases(level.fn, Math.max(0, level.no - 1));
  return (m) => {
    for (const [input, want] of cases) {
      const res = run(m, input, { maxSteps: 60000 });
      if (!res.ok || res.output !== want) return false;
    }
    return true;
  };
}

/* 删掉第 c 列，右边的格子整体左移一格 */
function collapseCol(m, c) {
  const cells = m.cells.map((row) => row.filter((_, i) => i !== c));
  return { rows: m.rows, cols: m.cols - 1, cells };
}
/* 删掉第 r 行，下面的格子整体上移一格 */
function collapseRow(m, r) {
  const cells = m.cells.filter((_, i) => i !== r).map((row) => row.slice());
  return { rows: m.rows - 1, cols: m.cols, cells };
}
function removeCell(m, r, c) {
  const out = clone(m);
  out.cells[r][c] = null;
  return out;
}

function trim(m) {
  let { rows, cols, cells } = m;
  const rowUsed = (r) => cells[r].some((t) => !!t);
  const colUsed = (c) => cells.some((row) => !!row[c]);
  let top = 0, bot = rows - 1, left = 0, right = cols - 1;
  while (top < bot && !rowUsed(top)) top++;
  while (bot > top && !rowUsed(bot)) bot--;
  while (left < right && !colUsed(left)) left++;
  while (right > left && !colUsed(right)) right--;
  if (top || left || bot < rows - 1 || right < cols - 1) {
    const out = [];
    for (let r = top; r <= bot; r++) out.push(cells[r].slice(left, right + 1));
    return { rows: bot - top + 1, cols: right - left + 1, cells: out };
  }
  return m;
}

const key = (s) => `${s.area}/${s.components}`;
const better = (a, b) => a.area < b.area || (a.area === b.area && a.components < b.components);

const report = [];
for (const lv of LEVELS) {
  if (only && lv.id !== only) continue;
  const src = overrides[lv.id] || fs.readFileSync(path.join(ROOT, 'solutions', `${lv.id}.txt`), 'utf8');
  let m = parseMachine(src);
  const ok = makeCheck(lv);
  if (!ok(m)) { console.log('SKIP', lv.id, '（原解就不通过）'); continue; }

  const before = machineStats(m);
  let moves = [];

  for (let round = 0; round < 12; round++) {
    let changed = false;
    // 1) 先塌空列（多余传送带多半是整列浪费）
    for (let c = 0; c < m.cols && m.cols > 1; c++) {
      const cand = collapseCol(m, c);
      if (ok(cand)) { m = cand; moves.push(`-列${c}`); changed = true; break; }
    }
    if (changed) continue;
    // 2) 再塌空行
    for (let r = 0; r < m.rows && m.rows > 1; r++) {
      const cand = collapseRow(m, r);
      if (ok(cand)) { m = cand; moves.push(`-行${r}`); changed = true; break; }
    }
    if (changed) continue;
    // 3) 最后试删单格（不在任何路径上的废格）
    for (let r = 0; r < m.rows; r++) {
      for (let c = 0; c < m.cols; c++) {
        if (!m.cells[r][c]) continue;
        const cand = removeCell(m, r, c);
        if (ok(cand)) { m = cand; moves.push(`删${r},${c}`); changed = true; break; }
      }
      if (changed) break;
    }
    if (!changed) break;
  }
  m = trim(m);

  const after = machineStats(m);
  const win = better(after, before);
  report.push({ id: lv.id, no: lv.no, before, after, win, moves });
  if (win) overrides[lv.id] = machineToText(m);
  console.log(
    String(lv.no).padStart(2), lv.id.padEnd(10),
    `${key(before)}`.padStart(8), '→', `${key(after)}`.padEnd(8),
    `<${m.rows}×${m.cols}>`, win ? '✔' : '', moves.join(' '),
  );
}

const improved = report.filter((r) => r.win);
console.log(`\n共 ${report.length} 关，${improved.length} 关有改进`);
if (improved.length) {
  const areaGain = improved.reduce((s, r) => s + (r.before.area - r.after.area), 0);
  const compGain = improved.reduce((s, r) => s + (r.before.components - r.after.components), 0);
  console.log(`合计省 ${areaGain} 格面积、${compGain} 个组件`);
}
if (write && improved.length) {
  fs.writeFileSync(OUT, JSON.stringify(overrides, null, 2) + '\n');
  console.log('已写入 verify/solutions.json');
}