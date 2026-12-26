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

// The microphone refused: that is kept, so the message itself leads to where it is allowed after all.
audioDevices([{ kind: 'audiooutput', id: 'speakers', name: 'Speakers', isDefault: true }, { kind: 'audioinput', id: 'boom', name: 'Boom', isDefault: true }]);
resize(460, 720);        // as Talk opens
const friend = person('friend', { name: 'Ash' });
finish(friend.mesh.join(), 'the friend joins');
const button = () => q('.person[data-id="friend"] .talk');
until(() => mesh.people.size === 1 && mesh.people.get('friend').connected && button(), 'and is there');
setDialogAnswer(false);
clickOn('.person[data-id="friend"] .talk');
until(() => /not allowed to use the microphone/.test(text('#notice')), 'not allowed: it says so');
check(bro.app.permissions.denied.includes('mic') && !q('#notice-allow').hidden, 'with a way to allow it');
flush();
shot('refused');
for (let t = 0; t < 16000; t += 100) advanceTime(100);
check(!q('#notice').hidden, 'which stays');
clickOn('#notice-allow');
const pill = () => { try { return /absolute: \(([-\d.]+), ([-\d.]+)\)/.exec(inspectOverlay('settings/privacy', '[data-cap="mic"] .pill')); } catch (_) { return null; } };
until(() => __bro.settingsUI.isVisible() && pill(), 'the preferences open at Privacy');
flush();
pass(200);
shot('privacy');
const [, x, y] = pill();
click(Number(x) + 8, Number(y) + 6);
until(() => bro.app.permissions.granted.includes('mic'), 'allowed there');
until(() => q('#notice').hidden, 'and the message is gone');
__bro.settingsUI.toggle();
clickOn('.person[data-id="friend"] .talk');
until(() => app.mic.state === 'live' && mesh.target === 'friend', 'and we talk');
friend.mesh.leave();
friend.mesh.close();
app.leave();
until(() => text('#there') === 'Nobody is here yet', 'after leaving it still looks');
mesh.close();
console.log('PASS');
