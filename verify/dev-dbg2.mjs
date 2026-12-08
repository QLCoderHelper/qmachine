import { parseMachine, run, machineToText } from '../assets/sim.js';
const text = `.. -v R< .. ..
S> -> RBG> -> -v
.. -^ B< .. EE`;
const m = parseMachine(text);
console.log(machineToText(m));
console.log(JSON.stringify(run(m, 'R', { maxSteps: 200 })));
console.log(JSON.stringify(run(m, 'RB', { maxSteps: 200 })));
