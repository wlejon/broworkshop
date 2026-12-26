// Opened by somebody who has not yet allowed the network: Talk asks nothing by
// itself. Join asks; refused, it says so and can be pressed again, and allowed,
// one is there. Run: scripts/validate.sh --tests apps/talk

import { check, eq, text, q, clickOn, setValue, shot } from '/lib/kit/test.js';
import { app } from '/app/main.js';
import { finish, pass, person, until, WHERE } from './home.js';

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

// The microphone refused: every further press asks again, on the person or in the message.
audioDevices([{ kind: 'audiooutput', id: 'speakers', name: 'Speakers', isDefault: true }, { kind: 'audioinput', id: 'boom', name: 'Boom', isDefault: true }]);
resize(460, 720);        // as Talk opens
const friend = person('friend', { name: 'Ash' });
finish(friend.mesh.join(), 'the friend joins');
const button = () => q('.person[data-id="friend"] .talk');
until(() => mesh.people.size === 1 && mesh.people.get('friend').connected && button(), 'and is there');
setDialogAnswer(false);
clickOn('.person[data-id="friend"] .talk');
until(() => /not allowed to use the microphone/.test(text('#notice')), 'not allowed: it says so');
check(bro.app.permissions.undecided.includes('mic') && !q('#notice-allow').hidden, 'with a way to allow it');
flush();
shot('refused');
for (let t = 0; t < 16000; t += 100) advanceTime(100);
check(!q('#notice').hidden, 'which stays');
clickOn('#notice-allow');
check(!bro.app.permissions.granted.includes('mic') && !__bro.settingsUI.isVisible(), 'refused there again, it is still refused');
setDialogAnswer(true);
clickOn('.person[data-id="friend"] .talk');
until(() => app.mic.state === 'live' && mesh.target === 'friend', 'allowed at the next press, we talk');
until(() => q('#notice').hidden, 'and the message is gone');
friend.mesh.leave();
friend.mesh.close();
app.leave();
until(() => text('#there') === 'Nobody is here yet', 'after leaving it still looks');
mesh.close();
console.log('PASS');
