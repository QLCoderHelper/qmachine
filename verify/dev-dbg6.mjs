import { compile } from './layout.mjs';
import { parseMachine, machineStats } from '../assets/sim.js';
const A = { name: 'a', table: { R: ['', 'b'], B: ['', 'b'], G: ['', 'EE'] } };
const B = { name: 'b', table: { R: ['R', 'b'], B: ['B', 'b'], G: ['', 'EE'] } };
const out = [];
for (let er = 0; er < 12; er++) for (let ec = 0; ec < 12; ec++) {
  let ok = 0, best = null;
  for (let s = 1; s <= 12; s++) {
    const spec = { rows: 12, cols: 12, ee: [er, ec], start: { cell: [7, 1], word: 'G' }, states: [{ ...A, cell: [5, 3] }, { ...B, cell: [5, 8] }] };
    const t = compile(spec, s);
    if (!t) continue;
    ok++;
    try { const st = machineStats(parseMachine(t)); if (!best || st.area < best) best = st.area; } catch {}
  }
  if (ok) out.push({ ee: [er, ec], ok, area: best });
}
out.sort((x, y) => y.ok - x.ok || x.area - y.area);
console.log(out.slice(0, 12));
