// Somebody whose machine is switched off says no goodbye: a second program is
// killed here in the middle of a call. How long they have been silent counts
// from the last sign of them, not from when the connection was seen to break.
// This machine only. Run: scripts/validate.sh --tests apps/talk

import { check } from '/lib/kit/test.js';
import { person, until, finish, WHERE } from './home.js';

const { spawn } = require('child_process');
const { times } = person('t').mesh;

const called = scriptArgs.find((v) => v.startsWith('port='));
if (called) {
    const b = person('b', { port: Number(called.slice(5)) });
    finish(b.mesh.join(), 'b joins');
    until(() => b.sees('a') && b.sees('a').connected, 'b sees a', 60);
    until(() => false, 'b is killed', 120);
}

const a = person('a');
finish(a.mesh.join(), 'a joins');
const other = spawn(process.execPath, ['--no-gpu', '--grant', 'declared,spawn', 'apps/talk', 'apps/talk/tests/test_silent.js', '--', 'port=' + WHERE],
    { stdio: 'inherit' });
try {
    until(() => a.sees('b') && a.sees('b').connected && a.sees('b').linked, 'they are connected', 60);
    const b = a.sees('b');
    other.kill('SIGKILL');
    const killed = Date.now();
    until(() => !b.connected, 'the connection is seen to break', 30);
    const broke = Date.now();
    until(() => b.away, 'the one who was killed is shown as away', 30);
    const s = (ms) => (ms / 1000).toFixed(1) + ' s';
    console.log(`test_silent: broken after ${s(broke - killed)}, away after ${s(Date.now() - killed)}`);
    check(Date.now() - broke < times.quiet / 2, 'at once, for they had been silent for long by then');
} finally {
    other.kill('SIGKILL');
    a.mesh.leave();
}
console.log('test_silent: passed');
