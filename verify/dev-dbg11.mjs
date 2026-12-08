import { parseMachine, run, machineToText } from '../assets/sim.js';
const m = parseMachine('S> r> EE');
console.log(machineToText(m));
console.log(JSON.stringify(run(m, 'R')));
console.log(JSON.stringify(run(m, '')));
