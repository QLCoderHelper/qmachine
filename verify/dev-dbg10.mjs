import { compile } from './layout.mjs';
const A = { name: 'a', table: { R: ['', 'b'], B: ['', 'b'], G: ['', 'EE'] } };
const B = { name: 'b', table: { R: ['R', 'b'], B: ['B', 'b'], G: ['', 'EE'] } };
const spec = { rows: 16, cols: 16, eeAdjacent: true, ee: [0, 0], start: { cell: [11, 1], word: 'G' }, states: [{ ...A, cell: [3, 4] }, { ...B, cell: [10, 4] }] };
console.log(compile(spec, 1, true));
