import { parseMachine, run, machineStats } from '../assets/sim.js';

const layouts = {
  pass: `S> EE`,
  append: `
..  ..  bv  ..
S>  g>  BRG> gv
..  ..  r^  EE`,
  dropb: `
..  ..  -v  ..
S>  g>  BRG> EE
..  ..  r^  ..`,
  swap: `
..  ..  rv  ..
S>  g>  BRG> EE
..  ..  b^  ..`,
  double: `
S>  ->  gv  ..
..  r>  -v  b<
..  r^  BRGv b^
..  ..  EE  ..`,
  triple: `
S>  g>  -v  b<
r>  ->  -v  b^
r^  r<  BRGv b^
..  ..  EE  ..`,
};

const oracles = {
  pass: (s) => s,
  append: (s) => s + 'G',
  dropb: (s) => s.replace(/B/g, ''),
  swap: (s) => s.replace(/[RB]/g, (c) => (c === 'R' ? 'B' : 'R')),
  double: (s) => [...s].map((c) => c + c).join(''),
  triple: (s) => [...s].map((c) => c.repeat(3)).join(''),
};

const tests = ['', 'R', 'B', 'RB', 'RBB', 'BRB', 'RBRB', 'BBR', 'RRBB', 'BRBRR'];
for (const [id, text] of Object.entries(layouts)) {
  const machine = parseMachine(text);
  const stats = machineStats(machine);
  let ok = true;
  for (const t of tests) {
    const res = run(machine, t, { maxSteps: 5000 });
    const want = oracles[id](t);
    if (!res.ok || res.output !== want) {
      ok = false;
      console.log(`  ${id} 输入 ${t || '(空)'} -> ${res.ok ? res.output : 'ERR:' + res.error} 期望 ${want}`);
    }
  }
  console.log(`${id}: ${ok ? 'PASS' : 'FAIL'}  area=${stats.area} (${stats.height}x${stats.width}) comps=${stats.components}`);
}
