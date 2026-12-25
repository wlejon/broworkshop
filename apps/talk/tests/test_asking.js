// Opened by somebody who has not yet allowed the network: Talk asks nothing by
// itself. Join asks; refused, it says so and can be pressed again, and allowed,
// one is there. Run: scripts/validate.sh --tests apps/talk

import { check, eq, text, q, clickOn, setValue } from '/lib/kit/test.js';
import { app } from '/app/main.js';
import { pass, until, WHERE } from './home.js';

const { mesh } = app, stands = () => { const { granted, denied } = bro.app.permissions; return granted.includes('net') ? 'allowed' : denied.includes('net') ? 'refused' : 'open'; };
mesh.discovery.alone = mesh.links.alone = true;
mesh.discovery.port = WHERE;

eq(stands(), 'open', 'nothing is decided');
pass(1000);
eq(text('#there'), 'Join to see who is here');
check(!mesh.timer && !mesh.discovery.wanted, 'opened, it leaves the network alone');

setValue('#name', 'Birch');
clickOn('#join');
until(() => /may not use the network/.test(text('#notice')), 'not allowed: it says so');
check(!mesh.joined && !q('#join').disabled && !q('#hello').hidden, 'and Join can be pressed again');

setDialogAnswer(true);
clickOn('#join');
until(() => mesh.joined && mesh.discovery.listening && mesh.links.port, 'allowed: one is there');
eq([stands(), q('#hello').hidden], ['allowed', true]);
app.leave();
until(() => text('#there') === 'Nobody is here yet', 'after leaving it still looks');
mesh.close();
console.log('PASS');
