import { compile } from './layout.mjs';
const A = { name: 'a', table: { R: ['', 'a'], B: ['', 'a'], G: ['', 'b'] } };
const B = { name: 'b', table: { R: ['', 'EE'], B: ['', 'EE'], G: ['', 'EE'] } };
const spec = { rows: 12, cols: 12, ee: [8, 8], start: { cell: [6, 1], word: 'G' }, states: [{ ...A, cell: [3, 4] }, { ...B, cell: [6, 7] }] };
const t = compile(spec, 1, true);
console.log(t);
