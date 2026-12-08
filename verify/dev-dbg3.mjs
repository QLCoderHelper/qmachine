import { compile } from './layout.mjs';
import { parseMachine, machineStats } from '../assets/sim.js';
const def = {
  states: [
    { name: 'a', table: { R: ['', 'b'], B: ['', 'b'], G: ['', 'EE'] } },
    { name: 'b', table: { R: ['R', 'b'], B: ['B', 'b'], G: ['', 'EE'] } },
  ],
};
let okCompile = 0, okParse = 0, nullC = 0;
for (let i = 0; i < 3; i++) {
  const spec = {
    rows: 12, cols: 12, ee: [1, 9], start: { cell: [6, 1], word: 'G' },
    states: [{ ...def.states[0], cell: [5, 4] }, { ...def.states[1], cell: [5, 8] }],
  };
  const t = compile(spec, i + 1, i === 0);
  if (!t) { nullC++; continue; }
  okCompile++;
  try { machineStats(parseMachine(t)); okParse++; } catch (e) { if (okCompile === 1) console.log('PARSE', e.message, '\n' + t); }
}
console.log({ okCompile, okParse, nullC });
