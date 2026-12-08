#!/usr/bin/env node
// 校验一份方案：node verify/check.js --level dropb --file solutions/dropb.txt
// 输出人类可读结果；加 --json 输出机器可读结果。
import { readFileSync } from 'node:fs';
import { parseMachine, runTests, machineStats } from '../assets/sim.js';
import { LEVEL_BY_ID, LEVELS } from '../assets/levels.js';

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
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
  const best = level.best;
  const betterArea = stats.area < best.area;
  const betterComps = stats.components < best.components;
  return {
    ok: true,
    ...result,
    stats,
    best,
    better: { area: betterArea, components: betterComps, any: betterArea || betterComps },
  };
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
    console.log(`  面积 ${res.stats.area}（${res.stats.height}×${res.stats.width}） 组件 ${res.stats.components}`);
    console.log(`  已知最佳 面积 ${res.best.area} 组件 ${res.best.components}` +
      (res.better.any ? '  ← 你的更好！' : ''));
  }
  process.exit(res.ok ? 0 : 1);
}