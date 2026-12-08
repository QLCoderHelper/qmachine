#!/usr/bin/env node
// GitHub Issue 方案自动验证：
//  - 解析 issue 表单里的「关卡」和「方案」
//  - 跑完该关卡的全部测试
//  - 如果比 bests.json 里的记录更好，就更新记录、提交并回复
// 环境变量：GITHUB_TOKEN / ISSUE_NUMBER / ISSUE_BODY / ISSUE_REPO
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { checkSolution } from './check.js';
import { LEVELS, LEVEL_BY_ID } from '../assets/levels.js';

const TOKEN = process.env.GITHUB_TOKEN;
const ISSUE = process.env.ISSUE_NUMBER;
const BODY = process.env.ISSUE_BODY || '';
const REPO = process.env.ISSUE_REPO || process.env.GITHUB_REPOSITORY || 'QLCoderHelper/qmachine';

function sections(body) {
  const out = {};
  for (const part of body.split(/^###\s+/m).slice(1)) {
    const nl = part.indexOf('\n');
    const title = (nl < 0 ? part : part.slice(0, nl)).trim();
    out[title] = nl < 0 ? '' : part.slice(nl + 1);
  }
  return out;
}

function pick(obj, keys) {
  for (const k of keys) {
    const hit = Object.keys(obj).find((t) => t.includes(k));
    if (hit) return obj[hit];
  }
  return '';
}

function extractCode(section) {
  const fenced = section.match(/```[a-zA-Z]*\n([\s\S]*?)```/);
  return (fenced ? fenced[1] : section).trim();
}

async function comment(md) {
  if (!TOKEN || !ISSUE) {
    console.log('----- 评论内容 -----\n' + md);
    return;
  }
  const res = await fetch(`https://api.github.com/repos/${REPO}/issues/${ISSUE}/comments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'qmachine-verifier',
    },
    body: JSON.stringify({ body: md }),
  });
  if (!res.ok) console.error('评论失败：', res.status, await res.text());
}

async function main() {
  const sec = sections(BODY);
  const rawLevel = pick(sec, ['关卡', 'level']).trim();
  const idHit = rawLevel.match(/[（(]([A-Za-z0-9_-]+)[）)]/);
  const levelId = (idHit ? idHit[1] : rawLevel.split(/\s+/)[0] || '').trim();
  const code = extractCode(pick(sec, ['方案', 'solution']));

  if (!levelId || !LEVEL_BY_ID.get(levelId)) {
    await comment(
      `❌ 没看懂关卡 id：\`${levelId || '(空)'}\`\n\n可用关卡：${LEVELS.map((l) => `\`${l.id}\``).join('、')}。\n请用「提交更优方案」模板重新提交。`
    );
    return;
  }

  const lines = code.split('\n').filter((l) => l.trim());
  if (!lines.length || lines.length > 12 || lines.some((l) => l.trim().split(/\s+/).length > 12)) {
    await comment('❌ 方案格式不对：每关最多 12 行 × 12 列，格子之间用空格分隔。');
    return;
  }

  const res = checkSolution(levelId, code);
  const level = LEVEL_BY_ID.get(levelId);

  if (!res.ok) {
    let md = `❌ **未通过** · 关卡 \`${levelId}\``;
    if (res.reason === 'parse') md += `\n\n解析失败：${res.message}`;
    else {
      md += `\n\n通过 **${res.pass}/${res.total}** 个测试。`;
      if (res.failed?.length) {
        md += '\n\n| 输入 | 期望 | 得到 |\n| --- | --- | --- |\n';
        for (const f of res.failed) {
          md += `| \`${f.input || '(空)'}\` | \`${f.want}\` | ${f.got != null ? `\`${f.got}\`` : `错误：${f.error}`} |\n`;
        }
      }
    }
    await comment(md);
    return;
  }

  // 三项记录分开收录：最小面积 / 最少组件 / 最少步数，可能来自三台不同的机器
  const bests = JSON.parse(readFileSync('bests.json', 'utf8'));
  const mine = res.mine;
  const cur = res.records;
  const better = res.better;
  const DIMS = ['area', 'components', 'steps'];
  const NM = { area: '最小面积', components: '最少组件', steps: '最少步数' };
  const UNIT = { area: '格', components: '件', steps: '步' };
  const tied = !better.any && DIMS.every((d) => mine[d] === cur[d][d]);

  let md = `✅ **通过全部 ${res.total} 个测试** · 关卡 \`${levelId}\`（${level.title}）\n\n`;
  md += '| 指标 | 你的方案 | 当前记录 | 结果 |\n| --- | --- | --- | --- |\n';
  md += `| 面积 | **${mine.area}**（${res.stats.height}×${res.stats.width}） | ${cur.area.area} | ${better.area ? '🏆 新纪录' : mine.area === cur.area.area ? '持平' : '未破'} |\n`;
  md += `| 组件 | **${mine.components}** | ${cur.components.components} | ${better.components ? '🏆 新纪录' : mine.components === cur.components.components ? '持平' : '未破'} |\n`;
  md += `| 步数 | **${mine.steps}** | ${cur.steps.steps} | ${better.steps ? '🏆 新纪录' : mine.steps === cur.steps.steps ? '持平' : '未破'} |\n\n`;
  md += '> 步数按本关「样例 2」的输入计；三项记录互不同步，一台机器可以只破其中一项。\n\n';

  if (better.any) {
    const dir = path.resolve(import.meta.dirname, '..');
    const file = path.join(dir, 'bests.json');
    const store = JSON.parse(readFileSync(file, 'utf8'));
    store[levelId] = store[levelId] || {};
    const won = [];
    for (const d of DIMS) {
      if (!better[d]) continue;
      store[levelId][d] = { area: mine.area, components: mine.components, steps: mine.steps, solution: code };
      won.push(`${NM[d]} ${mine[d]}${UNIT[d]}`);
    }
    writeFileSync(file, JSON.stringify(store, null, 2) + '\n');
    try {
      execSync('git config user.name "github-actions[bot]"');
      execSync('git config user.email "41898282+github-actions[bot]@users.noreply.github.com"');
      execSync('git add bests.json');
      execSync(`git commit -m "record(${levelId}): ${won.join(' / ')}"`);
      execSync('git push origin HEAD:main');
      md += `🎉 **破了 ${won.length} 项记录**（${won.join('、')}），已写入 \`bests.json\`，网页上对应的那条记录会自动更新。`;
    } catch (e) {
      md += `⚠️ 成绩有效，但自动提交失败（${String(e.message).split('\n')[0]}）。维护者可以手动更新 bests.json。`;
    }
  } else if (tied) {
    md += '三项都和现有记录持平，没有更新记录。';
  } else {
    md += '三项都还没破：可以在面积、组件、步数里挑一项专门优化，任意一项更好都算新纪录。';
  }

  await comment(md);
}

main().catch(async (e) => {
  console.error(e);
  await comment(`💥 验证脚本出错了：\`${e.message}\`，请稍后重试或在仓库里反馈。`);
  process.exit(1);
});