// 关卡骨架生成器：把「每种颜色替换成固定词」编译成一台机器。
//
// 拓扑（读格朝右，r/c 为读格坐标）：
//
//        S   .        <- 起点在左上，往下拐进哨兵
//        g   ->  RBG>  suffix... EE
//        .   .   .     <- B 的支路绕在下方
//
//  - 读格 RBG> 的三个出口：R 走上、B 走下、G 直行。
//  - 每个支路从读格的上下口出去，绕一个 U 形，从左侧的汇合格回到读格。
//  - 哨兵 G 在起点后面写一次，读到它就从直行口出去。
//
// 这样「读一次、写一个词」就是一台机器，词长决定 U 形要绕多高。

const DIR_CHAR = { '-1,0': '^', '0,1': '>', '1,0': 'v', '0,-1': '<' };

function dirBetween(from, to) {
  const dr = to[0] - from[0];
  const dc = to[1] - from[1];
  const ch = DIR_CHAR[`${dr},${dc}`];
  if (!ch) throw new Error(`无法从 ${from} 指向 ${to}`);
  return ch;
}

/**
 * @param {{wR?:string, wB?:string, suffix?:string}} spec
 *   wR / wB : R、B 各自被替换成的词（空串表示删掉）
 *   suffix  : 读到哨兵之后追加在末尾的字符串
 * @returns {string} 机器文本（每行用空格分格）
 */
export function buildMachine({ wR = '', wB = '', suffix = '' } = {}) {
  const hR = Math.max(1, Math.ceil(wR.length / 2));
  const hB = Math.max(1, Math.ceil(wB.length / 2));
  const rows = hR + hB + 1;
  const cols = 4 + suffix.length;
  const grid = Array.from({ length: rows }, () => Array(cols).fill(null));
  const r = hR;
  const c = 2;

  const put = (rr, cc, tok) => {
    if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) throw new Error(`越界：${rr},${cc}`);
    if (grid[rr][cc]) throw new Error(`格子重叠：${rr},${cc}`);
    grid[rr][cc] = tok;
  };

  // 读格 + 左侧汇合格 + 哨兵 + 起点
  put(r, c, 'RBG>');
  put(r, c - 1, '->');
  put(r, c - 2, 'g>');
  put(r - 1, c - 2, 'Sv');

  // 直行出口：补写后缀，再进终点
  for (let i = 0; i < suffix.length; i++) put(r, c + 1 + i, `${suffix[i]}>`);
  put(r, c + 1 + suffix.length, 'EE');

  // 一条支路：从读格竖向出去，绕 U 形，回到左侧汇合格
  const branch = (h, sign, word) => {
    const points = [];
    for (let i = 1; i <= h; i++) points.push([r + sign * i, c]);
    for (let i = h; i >= 1; i--) points.push([r + sign * i, c - 1]);
    const cells = word.length <= 1 ? [points[0]] : points;
    cells.forEach((p, i) => {
      const next = i + 1 < cells.length ? cells[i + 1] : (cells.length === 1 ? [r, c] : [r, c - 1]);
      const body = i < word.length ? word[i] : '-';
      put(p[0], p[1], body + dirBetween(p, next));
    });
  };

  branch(hR, -1, wR);
  branch(hB, 1, wB);

  return grid.map((row) => row.map((t) => t || '..').join(' ')).join('\n');
}

/** 该关卡的「标准答案」：把输入按词表替换，再加上后缀 */
export function wordFn(map, suffix = '') {
  return (s) => [...s].map((ch) => (map[ch] ?? ch)).join('') + suffix;
}