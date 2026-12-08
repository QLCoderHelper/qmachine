/**
 * 关卡构建脚本：定义规则 → 生成机器文本 → 跑 183 条测试自证 → 输出 levels.js / bests.json / solutions
 * 运行：node verify/build-levels.mjs
 */
import { parseMachine, machineStats, run, mulberry32, randomString } from '../assets/sim.js';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

/* ── 骨架生成器 ──────────────────────────────────────── */
const DCH = { '-1,0': '^', '0,1': '>', '1,0': 'v', '0,-1': '<' };
const dirOf = (a, b) => DCH[`${b[0] - a[0]},${b[1] - a[1]}`];

function build({ wR = '', wB = '', suffix = '', read2 = false }) {
  const hR = Math.max(1, Math.ceil(wR.length / 2));
  const hB = Math.max(1, Math.ceil(wB.length / 2));
  const rows = hR + hB + 1;
  const cols = 4 + suffix.length;
  const g = Array.from({ length: rows }, () => Array(cols).fill(null));
  const r = hR, c = 2;
  const put = (rr, cc, tok) => {
    if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) throw new Error(`越界 ${rr},${cc}`);
    if (g[rr][cc] && g[rr][cc] !== tok) throw new Error(`重写 ${rr},${cc}`);
    g[rr][cc] = tok;
  };
  put(r, c, read2 ? 'RB>' : 'RBG>');
  put(r, c - 1, '->');
  put(r, c - 2, 'g>');
  put(r - 1, c - 2, 'Sv');
  for (let i = 0; i < suffix.length; i++) put(r, c + 1 + i, suffix[i] + '>');
  put(r, c + 1 + suffix.length, 'EE');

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

  return g.map((row) => row.map((t) => t || '..').join(' ')).join('\n');
}

function fnOf(spec) {
  const map = { R: spec.wR ?? '', B: spec.wB ?? '' };
  if (spec.read2) return (s) => 'G' + [...s].map((ch) => map[ch] ?? ch).join('') + (spec.suffix || '');
  return (s) => [...s].map((ch) => map[ch] ?? ch).join('') + (spec.suffix || '');
}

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

/* ── 关卡表 ─────────────────────────────────────────── */
const L = [];
const add = (o) => L.push(o);

/* ── 输入 / 输出格式说明（每关一句话说清） ─────────────── */
const IN_BASIC = '只含 R 和 B 的串，长度 0–10（空串也算一条）';
const IN_COLOR = '只含 R 和 B 的串，长度 0–10；测试不会喂 G 或 Y';

const IO = {
  pass:        [IN_BASIC, '和输入完全相同'],
  stamp:       [IN_BASIC, '输入后面多一个 R，长度 +1'],
  allred:      [IN_COLOR, '全是 R，长度不变'],
  keepred:     [IN_COLOR, '只留 R，所有 B 被删掉'],
  wipe:        [IN_COLOR, '恒为空串'],
  swap:        [IN_COLOR, 'R 和 B 互换，长度不变'],
  double:      [IN_COLOR, '每个颜色重复 2 次，长度 ×2'],
  triple:      [IN_COLOR, '每个颜色重复 3 次，长度 ×3'],
  wideR:       [IN_COLOR, 'R 变 RR，B 保持不变'],
  wideB:       [IN_COLOR, 'B 变 BB，R 保持不变'],
  tag:         [IN_COLOR, '每个颜色后面跟一个 G，长度 ×2（输出里会有 G）'],
  weave:       [IN_COLOR, 'R 变 RB，B 变 BR，长度 ×2'],
  unweave:     [IN_COLOR, 'R 变 BR，B 变 RB，长度 ×2'],
  tailg:       [IN_COLOR, '输入 + G，长度 +1'],
  tailr:       [IN_COLOR, '输入 + R，长度 +1'],
  tailrb:      [IN_COLOR, '输入 + RB，长度 +2'],
  tailgg:      [IN_COLOR, '输入 + GG，长度 +2'],
  tail3:       [IN_COLOR, '输入 + RBG，长度 +3'],
  prefix:      [IN_COLOR, 'G + 输入，长度 +1（G 在最前面）'],
  r3b1:        [IN_COLOR, 'R 变 RRR，B 保持不变'],
  r1b3:        [IN_COLOR, 'B 变 BBB，R 保持不变'],
  swaptail:    [IN_COLOR, '互换后再加 G'],
  doubletail:  [IN_COLOR, '加倍后再加 G'],
  tagtail:     [IN_COLOR, 'R 变 RG，B 变 BG，末尾再加一个 G'],
  dropbtail:   [IN_COLOR, '只留 R，末尾加 G'],
  weavetail:   [IN_COLOR, '交织后再加 G'],
  allredtail:  [IN_COLOR, '全是 R，末尾加 G'],
  quad:        [IN_COLOR, '每个颜色重复 4 次，长度 ×4'],
  quadasym:    [IN_COLOR, 'R 变 RRRR，B 保持不变'],
  quint:       [IN_COLOR, '每个颜色重复 5 次，长度 ×5'],
  rbrb:        [IN_COLOR, 'R 变 RBRB，B 变 BRBR'],
  rrbr:        [IN_COLOR, 'R 变 RRRB，B 变 BBBR'],
  taggg:       [IN_COLOR, 'R 变 RGG，B 变 BGG（输出里会有 G）'],
  sext:        [IN_COLOR, '每个颜色重复 6 次，长度 ×6'],
  longasym:    [IN_COLOR, 'R 变 6 个 R，B 保持不变'],
  sexttail:    [IN_COLOR, '六倍后再加 G'],
  quinttail:   [IN_COLOR, '五倍后再加 RB'],
  quadtail:    [IN_COLOR, '四倍后再加 RBG'],
  rbrbtail:    [IN_COLOR, 'R 变 RBRB，B 变 BRBR，末尾加 G'],
  dropbtail2:  [IN_COLOR, '只留 R，末尾加 RB'],
  wipetail:    [IN_COLOR, '恒为单个 G'],
  swaptail2:   [IN_COLOR, '互换后再加 RB'],
  tagtail2:    [IN_COLOR, 'R 变 RG，B 变 BG，末尾加 RBG'],
  final1:      [IN_COLOR, '每个颜色重复 7 次，长度 ×7'],
  final2:      [IN_COLOR, '每个颜色重复 8 次，长度 ×8'],
  final3:      [IN_COLOR, '八倍后再加 G'],
  final4:      [IN_COLOR, '八倍后再加 RBG'],
  final5:      [IN_COLOR, 'R 变 RBRBRBR，B 变 BRBRBRB'],
  final6:      [IN_COLOR, 'R 变 RGRGR，B 变 BGBGB，末尾加 G'],
  final7:      [IN_COLOR, '七倍后再加 RBG'],
};

/* 每关展示 3 条样例，长度由短到长 */
const POOL = ['R', 'BB', 'RBR', 'RBBR', 'BRBRB', 'RRBBRB'];
const PICKS = [[0, 2, 5], [1, 3, 4], [2, 5, 3], [0, 3, 4], [1, 2, 5]];

// 第 1 章 · 认识零件
add({ id: 'pass', title: '直通', en: 'Pass Through', tag: '起点与终点', tech: 'S 与 EE',
  blurb: '小车从 S 出发，沿着自己朝向一直开，开进 EE 就算成功。',
  goal: '原样输出输入串。', wR: 'R', wB: 'B', hand: 'S> EE',
  hints: ['起点格里的箭头方向决定小车一开始朝哪开', '这关只需要两格'] });
add({ id: 'stamp', title: '盖章', en: 'Stamp', tag: '写格', tech: '写格入队尾',
  blurb: '写格会把一个颜色塞到队尾。整条流水线上放一个写格，就等于在输出末尾盖一个章。',
  goal: '在输入串末尾追加一个 R。', wR: 'R', wB: 'B', suffix: 'R', hand: 'S> r> EE',
  hints: ['这一关根本不需要读格', '写格只用一次就能盖章'] });
add({ id: 'allred', title: '全红', en: 'All Red', tag: '读三色', tech: '读三色 + 环回',
  blurb: '读三色格按队头颜色分三条路走。把两条出口都接到「写 R」，就得到全红。',
  goal: '把每个字符都变成 R。', wR: 'R', wB: 'R',
  hints: ['读格必须处理三种颜色，第三种留给哨兵 G', '两支路写同一个颜色'] });
add({ id: 'keepred', title: '红筛', en: 'Red Filter', tag: '读三色', tech: '空支路',
  blurb: '支路上什么都不放，那个字符就凭空消失了——这就是「删」。',
  goal: '只保留 R，删掉所有 B。', wR: 'R', wB: '',
  hints: ['B 的支路上不要放写格', '空支路直接汇回入口'] });
add({ id: 'wipe', title: '清空', en: 'Wipe Out', tag: '读三色', tech: '全删',
  blurb: '两条支路都是空的，读一个丢一个。',
  goal: '输出空串。', wR: '', wB: '',
  hints: ['所有支路都空着', '哨兵一到就直接去终点'] });

// 第 2 章 · 写格的花样
add({ id: 'swap', title: '互换', en: 'Swap', tag: '双写格', tech: '两支路写不同色',
  blurb: '左支路写蓝、右支路写红，红蓝就互换了。',
  goal: 'R 变 B，B 变 R。', wR: 'B', wB: 'R',
  hints: ['两条支路各放一个写格', '注意写格自己的朝向'] });
add({ id: 'double', title: '加倍', en: 'Double', tag: '支路串联', tech: '一条支路两格',
  blurb: '一条支路上串联两个写格，一个字符就变成两个。',
  goal: 'R 变 RR，B 变 BB。', wR: 'RR', wB: 'BB',
  hints: ['支路要留出第二格的位置', '两个写格方向可以相同'] });
add({ id: 'triple', title: '三倍', en: 'Triple', tag: '支路串联', tech: '一条支路三格',
  blurb: '三个写格串起来，长度翻三倍。',
  goal: 'R 变 RRR，B 变 BBB。', wR: 'RRR', wB: 'BBB',
  hints: ['支路会往外绕一圈', '最后一格要拐回入口'] });
add({ id: 'wideR', title: '偏红', en: 'Red Bias', tag: '不对称', tech: '两支路不等长',
  blurb: '两条支路不必一样长。',
  goal: 'R 变 RR，B 保持 B。', wR: 'RR', wB: 'B',
  hints: ['蓝支路只要一格'] });
add({ id: 'wideB', title: '偏蓝', en: 'Blue Bias', tag: '不对称', tech: '两支路不等长',
  blurb: '反过来，让蓝变长。',
  goal: 'R 保持 R，B 变 BB。', wR: 'R', wB: 'BB',
  hints: ['红支路只要一格'] });
add({ id: 'tag', title: '贴绿', en: 'Green Tag', tag: '写绿格', tech: '写格可以写哨兵色',
  blurb: '哨兵色 G 也能被写格写出来，它会老老实实排在队尾。',
  goal: '每个字符后面跟一个 G。', wR: 'RG', wB: 'BG',
  hints: ['G 只是颜色，写格照写不误', '写出来的 G 不会被再读一次'] });
add({ id: 'weave', title: '交织', en: 'Weave', tag: '双写格', tech: '两支路交叉写',
  blurb: '红写红蓝、蓝写蓝红，输出会互相穿插。',
  goal: 'R 变 RB，B 变 BR。', wR: 'RB', wB: 'BR',
  hints: ['两条支路都要两格', '注意写格顺序'] });
add({ id: 'unweave', title: '反交织', en: 'Unweave', tag: '双写格', tech: '两支路交叉写',
  blurb: '和上一关相反的顺序。',
  goal: 'R 变 BR，B 变 RB。', wR: 'BR', wB: 'RB',
  hints: ['把两个写格的先后顺序调过来'] });


// 第 3 章 · 哨兵与出口
add({ id: 'tailg', title: '收尾绿', en: 'Tail G', tag: '出口写格', tech: '直行出口盖尾',
  blurb: '哨兵 G 从直行出口被吃掉，在出口后面补写几个颜色，就是「末尾追加」。',
  goal: '输出 = 输入 + G。', wR: 'R', wB: 'B', suffix: 'G',
  hints: ['直行出口通往终点，路上可以放写格', '先吃掉哨兵，再把尾巴补回来'] });
add({ id: 'tailr', title: '收尾红', en: 'Tail R', tag: '出口写格', tech: '直行出口盖尾',
  blurb: '把尾巴换成红色。',
  goal: '输出 = 输入 + R。', wR: 'R', wB: 'B', suffix: 'R',
  hints: ['出口写格只写一个字符'] });
add({ id: 'tailrb', title: '双尾', en: 'Double Tail', tag: '出口写格', tech: '出口串联两格',
  blurb: '出口那条路上串联两个写格，尾巴就有两个字符。',
  goal: '输出 = 输入 + RB。', wR: 'R', wB: 'B', suffix: 'RB',
  hints: ['出口写格按顺序入队'] });
add({ id: 'tailgg', title: '双绿', en: 'Double Green', tag: '出口写格', tech: '出口串联两格',
  blurb: '尾巴是两个哨兵色。',
  goal: '输出 = 输入 + GG。', wR: 'R', wB: 'B', suffix: 'GG',
  hints: ['写两个 G 完全合法'] });
add({ id: 'tail3', title: '三尾', en: 'Triple Tail', tag: '出口写格', tech: '出口串联三格',
  blurb: '尾巴长度继续加。',
  goal: '输出 = 输入 + RBG。', wR: 'R', wB: 'B', suffix: 'RBG',
  hints: ['出口要留三格'] });
add({ id: 'prefix', title: '前置绿', en: 'Prefix Green', tag: '读二色', tech: '读二色不弹队头',
  blurb: '读二色格遇到不认识的 G 不弹队头、直接直行——于是 G 留在队列里，跑到输出的最前面。',
  goal: '输出 = G + 输入。', wR: 'R', wB: 'B', read2: true,
  hints: ['这关的读格只有两个字母', '哨兵不会被吃掉，它留在队里'] });

// 第 4 章 · 不对称与合成
add({ id: 'r3b1', title: '红三蓝一', en: 'R3 B1', tag: '不对称', tech: '两支路不等长',
  blurb: '一条支路三格、一条一格。',
  goal: 'R 变 RRR，B 保持 B。', wR: 'RRR', wB: 'B',
  hints: ['红支路要多绕两格'] });
add({ id: 'r1b3', title: '红一蓝三', en: 'R1 B3', tag: '不对称', tech: '两支路不等长',
  blurb: '对称的另一半。',
  goal: 'R 保持 R，B 变 BBB。', wR: 'R', wB: 'BBB',
  hints: ['蓝支路要多绕两格'] });
add({ id: 'swaptail', title: '互换收尾', en: 'Swap + Tail', tag: '组合', tech: '改写 + 盖尾',
  blurb: '主体做互换，出口再盖一个尾巴。',
  goal: 'R 变 B，B 变 R，末尾加 G。', wR: 'B', wB: 'R', suffix: 'G',
  hints: ['两支路各一格，出口一格'] });
add({ id: 'doubletail', title: '加倍收尾', en: 'Double + Tail', tag: '组合', tech: '改写 + 盖尾',
  blurb: '两支路各两格，出口再补一格。',
  goal: 'R 变 RR，B 变 BB，末尾加 G。', wR: 'RR', wB: 'BB', suffix: 'G',
  hints: ['三条路各管一段'] });
add({ id: 'tagtail', title: '贴绿收尾', en: 'Tag + Tail', tag: '组合', tech: '写绿 + 盖尾',
  blurb: '注意区分支路里写的 G 和出口补的 G。',
  goal: 'R 变 RG，B 变 BG，末尾再加 G。', wR: 'RG', wB: 'BG', suffix: 'G',
  hints: ['支路的 G 和出口的 G 都在队尾，顺序别弄反'] });
add({ id: 'dropbtail', title: '红筛收尾', en: 'Filter + Tail', tag: '组合', tech: '删 + 盖尾',
  blurb: '先筛掉蓝，再收个尾。',
  goal: '只留 R，末尾加 G。', wR: 'R', wB: '', suffix: 'G',
  hints: ['蓝支路留空'] });
add({ id: 'weavetail', title: '交织收尾', en: 'Weave + Tail', tag: '组合', tech: '交叉写 + 盖尾',
  blurb: '穿插改写之后再补尾巴。',
  goal: 'R 变 RB，B 变 BR，末尾加 G。', wR: 'RB', wB: 'BR', suffix: 'G',
  hints: ['两支路各两格'] });
add({ id: 'allredtail', title: '全红收尾', en: 'All Red + Tail', tag: '组合', tech: '同色改写 + 盖尾',
  blurb: '两条支路写同一个颜色，出口再补一格。',
  goal: '全部变 R，末尾加 G。', wR: 'R', wB: 'R', suffix: 'G',
  hints: ['两支路一模一样'] });

// 第 5 章 · 长词
add({ id: 'quad', title: '四倍', en: 'Quadruple', tag: '长支路', tech: '一条支路四格',
  blurb: '支路越串越长，布线开始讲究绕法。',
  goal: 'R 变 RRRR，B 变 BBBB。', wR: 'RRRR', wB: 'BBBB',
  hints: ['支路会绕成一个方环'] });
add({ id: 'quadasym', title: '四倍偏科', en: 'Quad Asym', tag: '长支路', tech: '一长一短',
  blurb: '一条四格、一条一格。',
  goal: 'R 变 RRRR，B 保持 B。', wR: 'RRRR', wB: 'B',
  hints: ['长支路要占满半圈'] });
add({ id: 'quint', title: '五倍', en: 'Quintuple', tag: '长支路', tech: '一条支路五格',
  blurb: '单支路五格，绕行要算好拐点。',
  goal: 'R 变 RRRRR，B 变 BBBBB。', wR: 'RRRRR', wB: 'BBBBB',
  hints: ['五格要绕到第二圈'] });
add({ id: 'rbrb', title: '红蓝红蓝', en: 'RBRB', tag: '长词', tech: '交替写',
  blurb: '输出按红蓝交替展开。',
  goal: 'R 变 RBRB，B 变 BRBR。', wR: 'RBRB', wB: 'BRBR',
  hints: ['注意两支路里字母的先后'] });
add({ id: 'rrbr', title: '三红一蓝', en: 'RRRB', tag: '长词', tech: '不规则词',
  blurb: '同一个字符换成不规则的四字词。',
  goal: 'R 变 RRRB，B 变 BBBR。', wR: 'RRRB', wB: 'BBBR',
  hints: ['最后一个写格换颜色'] });
add({ id: 'taggg', title: '双绿词', en: 'RGG', tag: '长词', tech: '词里含哨兵色',
  blurb: '词里可以出现哨兵色，它们只会静静排在队尾。',
  goal: 'R 变 RGG，B 变 BGG。', wR: 'RGG', wB: 'BGG',
  hints: ['两个 G 都是写格写出来的'] });
add({ id: 'sext', title: '六倍', en: 'Sextuple', tag: '长支路', tech: '一条支路六格',
  blurb: '单支路六格，是骨架能塞下的长词。',
  goal: 'R 变 RRRRRR，B 变 BBBBBB。', wR: 'RRRRRR', wB: 'BBBBBB',
  hints: ['绕两圈，每圈三格'] });
add({ id: 'longasym', title: '六倍偏科', en: 'Long Asym', tag: '长支路', tech: '一长一短',
  blurb: '六格配一格。',
  goal: 'R 变 RRRRRR，B 保持 B。', wR: 'RRRRRR', wB: 'B',
  hints: ['短支路直接回头'] });

// 第 6 章 · 长尾组合
add({ id: 'sexttail', title: '六倍收尾', en: 'Six + Tail', tag: '组合', tech: '长词 + 盖尾',
  blurb: '长的改写 + 尾部追加。',
  goal: 'R 变 RRRRRR，B 变 BBBBBB，末尾加 G。', wR: 'RRRRRR', wB: 'BBBBBB', suffix: 'G',
  hints: ['支路和出口互不干扰'] });
add({ id: 'quinttail', title: '五倍双尾', en: 'Five + Tail', tag: '组合', tech: '长词 + 双尾',
  blurb: '尾部两个字符。',
  goal: 'R 变 RRRRR，B 变 BBBBB，末尾加 RB。', wR: 'RRRRR', wB: 'BBBBB', suffix: 'RB',
  hints: ['出口要两格'] });
add({ id: 'quadtail', title: '四倍三尾', en: 'Four + Tail', tag: '组合', tech: '长词 + 三尾',
  blurb: '尾部三个字符。',
  goal: 'R 变 RRRR，B 变 BBBB，末尾加 RBG。', wR: 'RRRR', wB: 'BBBB', suffix: 'RBG',
  hints: ['出口串三个写格'] });
add({ id: 'rbrbtail', title: '交错收尾', en: 'RBRB + Tail', tag: '组合', tech: '不规则词 + 盖尾',
  blurb: '不规则长词再接尾巴。',
  goal: 'R 变 RBRB，B 变 BRBR，末尾加 G。', wR: 'RBRB', wB: 'BRBR', suffix: 'G',
  hints: ['小心别把支路的 G 和出口的 G 弄混'] });
add({ id: 'dropbtail2', title: '筛蓝双尾', en: 'Filter + Double Tail', tag: '组合', tech: '删 + 双尾',
  blurb: '删掉蓝，再补红蓝。',
  goal: '只留 R，末尾加 RB。', wR: 'R', wB: '', suffix: 'RB',
  hints: ['蓝支路空着'] });
add({ id: 'wipetail', title: '清空收尾', en: 'Wipe + Tail', tag: '组合', tech: '全删 + 盖尾',
  blurb: '所有输入都被吃掉，输出只剩尾巴——一个常量。',
  goal: '输出恒为 G。', wR: '', wB: '', suffix: 'G',
  hints: ['两支路都空，只靠出口那格'] });
add({ id: 'swaptail2', title: '互换双尾', en: 'Swap + Double Tail', tag: '组合', tech: '改写 + 双尾',
  blurb: '互换之后再补红蓝。',
  goal: 'R 变 B，B 变 R，末尾加 RB。', wR: 'B', wB: 'R', suffix: 'RB',
  hints: ['三条路各司其职'] });
add({ id: 'tagtail2', title: '贴绿三尾', en: 'Tag + Triple Tail', tag: '组合', tech: '写绿 + 三尾',
  blurb: '本章最长的一条链。',
  goal: 'R 变 RG，B 变 BG，末尾加 RBG。', wR: 'RG', wB: 'BG', suffix: 'RBG',
  hints: ['支路两格 + 出口三格'] });

// 第 7 章 · 终章
add({ id: 'final1', title: '七倍', en: 'Seven', tag: '终章', tech: '极限长支路',
  blurb: '七格支路，骨架几乎被填满。',
  goal: 'R 变 RRRRRRR，B 变 BBBBBBB。', wR: 'RRRRRRR', wB: 'BBBBBBB',
  hints: ['绕两圈半'] });
add({ id: 'final2', title: '八倍', en: 'Eight', tag: '终章', tech: '极限长支路',
  blurb: '八格，应该是这套骨架的极限。',
  goal: 'R 变 RRRRRRRR，B 变 BBBBBBBB。', wR: 'RRRRRRRR', wB: 'BBBBBBBB',
  hints: ['每圈两格，绕四圈'] });
add({ id: 'final3', title: '八倍收尾', en: 'Eight + Tail', tag: '终章', tech: '极限 + 盖尾',
  blurb: '极限长词再补一个尾巴。',
  goal: 'R 变 RRRRRRRR，B 变 BBBBBBBB，末尾加 G。', wR: 'RRRRRRRR', wB: 'BBBBBBBB', suffix: 'G',
  hints: ['先把支路绕完，出口还有一格'] });
add({ id: 'final4', title: '八倍三尾', en: 'Eight + Triple Tail', tag: '终章', tech: '极限 + 三尾',
  blurb: '最长的一台机器。',
  goal: 'R 变 RRRRRRRR，B 变 BBBBBBBB，末尾加 RBG。', wR: 'RRRRRRRR', wB: 'BBBBBBBB', suffix: 'RBG',
  hints: ['支路 8 格，出口 3 格'] });
add({ id: 'final5', title: '棋盘条纹', en: 'Stripes', tag: '终章', tech: '交替长词',
  blurb: '红蓝交替的长词，考验布线顺序。',
  goal: 'R 变 RBRBRBR，B 变 BRBRBRB。', wR: 'RBRBRBR', wB: 'BRBRBRB',
  hints: ['七个写格交替排'] });
add({ id: 'final6', title: '绿尾巴', en: 'Green Tail', tag: '终章', tech: '含哨兵色的长词 + 尾',
  blurb: '词里带 G，尾巴也带 G。',
  goal: 'R 变 RGRGR，B 变 BGBGB，末尾加 G。', wR: 'RGRGR', wB: 'BGBGB', suffix: 'G',
  hints: ['写格里 G 是合法的'] });
add({ id: 'final7', title: '大结局', en: 'Finale', tag: '终章', tech: '全部技巧',
  blurb: '最长支路 + 最长尾巴。',
  goal: 'R 变 RRRRRRR，B 变 BBBBBBB，末尾加 RBG。', wR: 'RRRRRRR', wB: 'BBBBBBB', suffix: 'RBG',
  hints: ['两条支路 + 一条尾巴，慢慢来'] });

/* ── 生成、自证、输出 ───────────────────────────────── */
function fnSource(spec) {
  if (spec.hand === 'S> EE') return '(s) => s';
  const mapSrc = JSON.stringify({ R: spec.wR ?? '', B: spec.wB ?? '' });
  const suf = JSON.stringify(spec.suffix || '');
  const prefix = spec.read2 ? '"G" + ' : '';
  return `(s) => ${prefix}[...s].map((c) => (${mapSrc})[c] ?? c).join('') + ${suf}`;
}

const CHAPTER_NAMES = {
  1: '认识零件', 2: '写格的花样', 3: '哨兵与出口', 4: '不对称与合成',
  5: '长词', 6: '长尾组合', 7: '终章',
};
function chapterOf(list) {
  const out = [];
  for (const lv of list) {
    const last = out[out.length - 1];
    if (!last || last.id !== lv.chap) out.push({ id: lv.chap, name: CHAPTER_NAMES[lv.chap], from: lv.no, to: lv.no });
    else last.to = lv.no;
  }
  return out;
}

/* 手工/自动精简过的更优解：verify/solutions.json 优先于骨架生成结果 */
const OVERRIDES = (() => {
  const f = path.join(ROOT, 'verify/solutions.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
})();

let bad = 0;
const rows = [];
for (const [i, spec] of L.entries()) {
  let text;
  try { text = OVERRIDES[spec.id] || spec.hand || build(spec); } catch (e) { console.log('BUILD FAIL', spec.id, e.message); bad++; continue; }
  const m = parseMachine(text);
  const fn = fnOf(spec);
  const cases = buildCases(fn, i);
  const fails = cases.filter(([inp, want]) => { const r = run(m, inp, { maxSteps: 60000 }); return !(r.ok && r.output === want); });
  const st = machineStats(m);
  // 步数统一按「样例 2 的输入」量：同一台机器、同一串输入，才可比
  const demo = POOL[PICKS[i % PICKS.length][1]];
  const dr = run(m, demo, { maxSteps: 60000 });
  const steps = dr.ok ? dr.steps : 0;
  if (fails.length) { console.log('TEST FAIL', spec.id, fails.length, JSON.stringify(fails[0])); bad++; }
  rows.push({ spec, i, text, st, steps, ok: !fails.length });
  console.log(String(i + 1).padStart(2), spec.id.padEnd(9), `${st.area}`.padStart(3), st.components, fails.length ? 'FAIL' : 'ok');
}
console.log('合计', L.length, '关，失败', bad);

if (process.argv.includes('--write') && !bad) {
  const CHAP_OF = (i) => (i < 5 ? 1 : i < 13 ? 2 : i < 19 ? 3 : i < 27 ? 4 : i < 35 ? 5 : i < 43 ? 6 : 7);
  const levels = rows.map(({ spec, i, text, st, steps }) => ({
    id: spec.id, no: i + 1, chap: CHAP_OF(i), title: spec.title, en: spec.en, tag: spec.tag, tech: spec.tech,
    size: [12, 12], blurb: spec.blurb, goal: spec.goal,
    io: (() => { const t = IO[spec.id] || [IN_BASIC, '按本关目标']; return { in: t[0], out: t[1] }; })(),
    samples: (() => { const fn = fnOf(spec); return PICKS[i % PICKS.length].map((k) => [POOL[k], fn(POOL[k])]); })(),
    fn: fnSource(spec), best: { area: st.area, components: st.components, steps },
    hints: spec.hints, solution: text,
  }));
  fs.writeFileSync(path.join(ROOT, 'assets/levels.js'), renderLevels(levels));
  // 三个记录分开收录：最小面积 / 最少组件 / 最少步数，可能来自三台不同的机器
  const DIMS = ['area', 'components', 'steps'];
  const keyOf = (dim) => dim;
  const betterIn = (dim, a, b) => {
    if (!a) return false;
    if (!b) return true;
    if (a[keyOf(dim)] !== b[keyOf(dim)]) return a[keyOf(dim)] < b[keyOf(dim)];
    const rest = DIMS.filter((d) => d !== dim);
    for (const d of rest) if (a[d] !== b[d]) return a[d] < b[d];
    return false;
  };
  const prevFile = path.join(ROOT, 'bests.json');
  const prev = fs.existsSync(prevFile) ? JSON.parse(fs.readFileSync(prevFile, 'utf8')) : {};
  const bests = {};
  for (const l of levels) {
    const now = { area: l.best.area, components: l.best.components, steps: l.best.steps };
    const old = prev[l.id];
    const norm = {};
    for (const dim of DIMS) {
      const o = old && old[dim] && typeof old[dim] === 'object' && typeof old[dim].area === 'number' ? old[dim] : null;
      norm[dim] = o || (old && typeof old.area === 'number' ? { area: old.area, components: old.components, steps: now.steps } : null);
    }
    bests[l.id] = {};
    for (const dim of DIMS) bests[l.id][dim] = betterIn(dim, norm[dim], now) ? norm[dim] : { ...now };
  }
  fs.writeFileSync(prevFile, JSON.stringify(bests, null, 2) + '\n');
  fs.mkdirSync(path.join(ROOT, 'solutions'), { recursive: true });
  for (const l of levels) fs.writeFileSync(path.join(ROOT, 'solutions', `${l.id}.txt`), l.solution + '\n');
  console.log('已写入 assets/levels.js、bests.json、solutions/*.txt');
}

function renderLevels(levels) {
  const body = levels.map((l) => `  {
    id: ${JSON.stringify(l.id)},
    no: ${l.no},
    chap: ${l.chap},
    title: ${JSON.stringify(l.title)},
    en: ${JSON.stringify(l.en)},
    tag: ${JSON.stringify(l.tag)},
    tech: ${JSON.stringify(l.tech)},
    size: [${l.size.join(', ')}],
    blurb: ${JSON.stringify(l.blurb)},
    goal: ${JSON.stringify(l.goal)},
    io: { in: ${JSON.stringify(l.io.in)}, out: ${JSON.stringify(l.io.out)} },
    samples: ${JSON.stringify(l.samples)},
    fn: ${l.fn},
    best: { area: ${l.best.area}, components: ${l.best.components}, steps: ${l.best.steps} },
    hints: ${JSON.stringify(l.hints)},
    solution: ${JSON.stringify(l.solution)},
  },`).join('\n');
  return `/* 关卡数据：由 verify/build-levels.mjs 生成，请勿手改 */

export const ALL_SOLVED_KEY = 'qm.progress.v1';
export const LEVELS = [
${body}
];

export const LEVEL_BY_ID = new Map(LEVELS.map((lv) => [lv.id, lv]));

export const CHAPTERS = ${JSON.stringify(chapterOf(levels), null, 2)};
`;
}

