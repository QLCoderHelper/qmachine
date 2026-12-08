import { compile } from './layout.mjs';
import { parseMachine, machineStats } from '../assets/sim.js';
const A = { name: 'a', table: { R: ['', 'b'], B: ['', 'b'], G: ['', 'EE'] } };
const B = { name: 'b', table: { R: ['R', 'b'], B: ['B', 'b'], G: ['', 'EE'] } };
const plans = [
  { a: [5, 3], b: [5, 8], ee: [1, 3], start: [7, 1] },
  { a: [5, 3], b: [5, 8], ee: [3, 8], start: [7, 1] },
  { a: [4, 3], b: [7, 3], ee: [1, 3], start: [9, 1] },
  { a: [5, 3], b: [3, 7], ee: [1, 5], start: [7, 1] },
  { a: [6, 2], b: [6, 7], ee: [2, 5], start: [8, 0] },
];
for (const [pi, p] of plans.entries()) {
  let ok = 0, best = null;
  for (let s = 1; s <= 60; s++) {
    const spec = { rows: 12, cols: 12, ee: p.ee, start: { cell: p.start, word: 'G' }, states: [{ ...A, cell: p.a }, { ...B, cell: p.b }] };
    const t = compile(spec, s);
    if (!t) continue;
    ok++;
    try { const st = machineStats(parseMachine(t)); if (!best || st.area < best.area) best = { area: st.area, t }; } catch {}
  }
  console.log(`plan${pi} ok=${ok}`, best ? `best area=${best.area}` : '');
  if (best && pi === 0) console.log(best.t);
}
