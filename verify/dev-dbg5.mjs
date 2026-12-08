import { compile } from './layout.mjs';
const A = { name: 'a', table: { R: ['', 'b'], B: ['', 'b'], G: ['', 'EE'] } };
const B = { name: 'b', table: { R: ['R', 'b'], B: ['B', 'b'], G: ['', 'EE'] } };
const spec = { rows: 12, cols: 12, ee: [1, 3], start: { cell: [7, 1], word: 'G' }, states: [{ ...A, cell: [5, 3] }, { ...B, cell: [5, 8] }] };
console.log(compile(spec, 1, true));
