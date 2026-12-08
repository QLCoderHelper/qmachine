import { compile } from './layout.mjs';
import { parseMachine, machineStats, run } from '../assets/sim.js';
const A = { name: 'a', table: { R: ['', 'b'], B: ['', 'b'], G: ['', 'EE'] } };
const B = { name: 'b', table: { R: ['R', 'b'], B: ['B', 'b'], G: ['', 'EE'] } };
for (const N of [12, 14, 16, 18]) {
  let ok = 0, best = null;
  for (let s = 1; s <= 40; s++) {
    const spec = { rows: N, cols: N, eeAdjacent: true, ee: [0, 0], start: { cell: [N - 5, 1], word: 'G' }, states: [{ ...A, cell: [3, 4] }, { ...B, cell: [N - 6, 4] }] };
    const t = compile(spec, s);
    if (!t) continue;
    ok++;
    const m = parseMachine(t); const st = machineStats(m);
    if (!best || st.area < best.area) best = { area: st.area, t };
  }
  console.log('N=' + N, 'ok=' + ok, best ? 'best=' + best.area : '');
  if (best && N === 16) console.log(best.t);
}
