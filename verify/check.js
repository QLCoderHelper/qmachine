#!/usr/bin/env node
// 校验一份方案：node verify/check.js --level dropb --file solutions/dropb.txt
// 输出人类可读结果；加 --json 输出机器可读结果。
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { parseMachine, runTests, machineStats, run } from '../assets/sim.js';
import { LEVEL_BY_ID, LEVELS } from '../assets/levels.js';

const DIMS = ['area', 'components', 'steps'];

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

/* 三项记录：最小面积 / 最少组件 / 最少步数，分别收录 */
export function loadRecords() {
  const f = path.resolve(import.meta.dirname, '..', 'bests.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
}

/* 某一维是否严格更优：先比该维，再依次比另外两维 */
export function beats(dim, a, b) {
  if (!a || !b) return false;
  if (a[dim] !== b[dim]) return a[dim] < b[dim];
  for (const d of DIMS) if (d !== dim && a[d] !== b[d]) return a[d] < b[d];
  return false;
}

/* 步数统一按「样例 2 的输入」量，和网页上同一把尺子 */
export function stepsOf(level, machine) {
  const inp = (level.samples && (level.samples[1] || level.samples[0]) || [''])[0];
  const r = run(machine, inp, { maxSteps: 60000 });
  return r.ok ? r.steps : 0;
}

export function checkSolution(levelId, text) {
  const level = LEVEL_BY_ID.get(levelId);
  if (!level) throw new Error(`没有这个关卡：${levelId}`);
  let machine;
  try {
    machine = parseMachine(text);
  } catch (e) {
    return { ok: false, reason: 'parse', message: e.message };
  }
  const stats = machineStats(machine);
  const result = runTests(machine, level, 5);
  if (result.pass !== result.total) {
    return { ok: false, reason: 'tests', ...result, stats };
  }
  const recs = loadRecords()[levelId];
  const mine = { area: stats.area, components: stats.components, steps: stepsOf(level, machine) };
  const cur = {};
  for (const d of DIMS) {
    cur[d] = (recs && recs[d] && typeof recs[d].area === 'number')
      ? recs[d]
      : { area: level.best.area, components: level.best.components, steps: level.best.steps || mine.steps };
  }
  const better = { any: false };
  for (const d of DIMS) {
    better[d] = beats(d, mine, cur[d]);
    better.any = better.any || better[d];
  }
  return { ok: true, ...result, stats, mine, records: cur, better };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const levelId = arg('level');
  if (!levelId) {
    console.log('可用关卡：' + LEVELS.map((l) => l.id).join(', '));
    process.exit(1);
  }
  const file = arg('file');
  const text = file ? readFileSync(file, 'utf8') : arg('text', '');
  const res = checkSolution(levelId, text);
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(res, null, 2));
  } else if (!res.ok) {
    console.log(`✗ ${levelId} 未通过`);
    if (res.reason === 'parse') console.log('  解析失败：' + res.message);
    if (res.reason === 'tests') {
      console.log(`  通过 ${res.pass}/${res.total}`);
      for (const f of res.failed) {
        console.log(`  输入 ${f.input || '(空)'} 期望 ${f.want} 得到 ${f.got ?? '错误:' + f.error}`);
      }
    }
  } else {
    console.log(`✓ ${levelId} 通过 ${res.pass}/${res.total}`);
    console.log(`  面积 ${res.stats.area}（${res.stats.height}×${res.stats.width}） 组件 ${res.stats.components} 步数 ${res.mine.steps}`);
    const nm = { area: '最小面积', components: '最少组件', steps: '最少步数' };
    for (const d of DIMS) {
      const r = res.records[d];
      console.log(`  ${nm[d]} 记录：${r[d]} （面积 ${r.area} / 组件 ${r.components} / 步数 ${r.steps}）` +
        (res.better[d] ? '  ← 你的更好！' : ''));
    }
  }
  process.exit(res.ok ? 0 : 1);
}