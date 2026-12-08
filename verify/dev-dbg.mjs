import { compile, fnOf } from './layout.mjs';
import { parseMachine, run } from '../assets/sim.js';
const spec = {
  rows: 12, cols: 12, ee: [2, 9], start: { cell: [10, 1], word: 'G' },
  states: [{ name: 'a', cell: [5, 4], table: { R: ['R', 'a'], B: ['B', 'a'], G: ['', 'EE'] } }],
};
const text = compile(spec, 1, true);
console.log(text);
const m = parseMachine(text);
const fn = fnOf(spec);
for (const inp of ['R', 'B', 'RB', '']) {
  const r = run(m, inp, { maxSteps: 5000 });
  console.log(JSON.stringify(inp), 'want', JSON.stringify(fn(inp)), 'got', r.ok ? JSON.stringify(r.output) : r.error);
}
