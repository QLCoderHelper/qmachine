import { compile } from './layout.mjs';
import { parseMachine, machineStats, run } from '../assets/sim.js';
const A = { name: 'a', table: { R: ['', 'b'], B: ['', 'b'], G: ['', 'EE'] } };
const B = { name: 'b', table: { R: ['R', 'b'], B: ['B', 'b'], G: ['', 'EE'] } };
let ok = 0, best = null;
for (let s = 1; s <= 3; s++) {
  const spec = { rows: 12, cols: 12, eeAdjacent: true, ee: [0, 0], start: { cell: [5, 1], word: 'G' }, states: [{ ...A, cell: [4, 4] }, { ...B, cell: [8, 4] }] };
  const t = compile(spec, s, s === 1);
  if (!t) continue;
  ok++;
  const m = parseMachine(t); const st = machineStats(m);
  if (!best || st.area < best.area) best = { area: st.area, comps: st.components, t };
}
console.log('ok', ok, best && best.area, best && best.comps);
if (best) { console.log(best.t);
  const m = parseMachine(best.t);
  for (const inp of ['', 'R', 'RB', 'RBRB', 'BBRR']) console.log(JSON.stringify(inp), JSON.stringify(run(m, inp).output ?? run(m, inp).error));
}
