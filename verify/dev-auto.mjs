import { autoLayout, fnOf } from './layout.mjs';
import { parseMachine, machineStats, run, mulberry32, randomString } from '../assets/sim.js';

function cases(fn, idx) {
  const out = [];
  const gen = (n, p = '') => { if (p.length === n) { out.push([p, fn(p)]); return; } for (const ch of 'RB') gen(n, p + ch); };
  for (let n = 1; n <= 5; n++) gen(n);
  out.push(['', fn('')]);
  const rng = mulberry32(0x9e3779b9 + idx * 7919);
  for (let i = 0; i < 120; i++) { const len = 6 + Math.floor(rng() * 5); const s = randomString(rng, ['R', 'B'], len); out.push([s, fn(s)]); }
  return out;
}

const defs = {
  identity: { seed: 1, states: [{ name: 'a', table: { R: ['R', 'a'], B: ['B', 'a'], G: ['', 'EE'] } }] },
  dropFirst: {
    seed: 2,
    states: [
      { name: 'a', table: { R: ['', 'b'], B: ['', 'b'], G: ['', 'EE'] } },
      { name: 'b', table: { R: ['R', 'b'], B: ['B', 'b'], G: ['', 'EE'] } },
    ],
  },
};

for (const [name, def] of Object.entries(defs)) {
  const best = autoLayout(def, { tries: 300 });
  if (!best) { console.log(name, 'NO LAYOUT'); continue; }
  const m = parseMachine(best.text);
  const fn = fnOf(best.spec);
  const cs = cases(fn, 0);
  const bad = cs.filter(([i, w]) => { const r = run(m, i, { maxSteps: 60000 }); return !(r.ok && r.output === w); });
  console.log(name, `area=${best.area} comps=${best.components}`, bad.length ? `FAIL ${bad.length}` : 'OK');
  if (bad.length) console.log(best.text);
}
