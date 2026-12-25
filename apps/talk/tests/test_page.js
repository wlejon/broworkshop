// The page with one friend at home, who runs in the same process: seeing them
// before joining, joining, being talked to, writing, leaving. The microphone
// stays closed throughout. Run: scripts/validate.sh --tests apps/talk

import { check, eq, text, q, clickOn, setValue, shot } from '/lib/kit/test.js';
import { app } from '/app/main.js';
import settings from '/app/settings.js';
import { person, tone, until, finish } from './home.js';

const before = { name: settings.name, volumes: settings.volumes };
const { mesh, mic } = app;

// This page is to stay on this machine too.
const friend = person('friend', { name: 'Ash' });
mesh.discovery.alone = mesh.links.alone = true;
mesh.discovery.port = friend.mesh.discovery.port;
mesh.discovery.renew();

const card = () => document.querySelector('.person[data-id="friend"]');
const what = () => { const c = card(); return c ? c.querySelector('.what').textContent : ''; };

check(!q('#hello').hidden && q('#home').hidden, 'it begins with the question whether to join');
eq(text('#sign-title'), 'Microphone off');
finish(friend.mesh.join(), 'the friend joins');
until(() => text('.there span') === 'Ash', 'the friend is seen before joining');
eq(friend.mesh.people.size, 0, 'who sees nobody');
flush();
shot('hello');

setValue('#name', '');
clickOn('#join');
until(() => /Type your name/.test(document.body.innerText), 'without a name it says so');
setValue('#name', 'Birch');
clickOn('#join');
until(() => friend.sees(mesh.id) && friend.sees(mesh.id).name === 'Birch', 'the friend sees us');
until(() => what() === 'Here', 'and is there');
check(q('#hello').hidden && !q('#home').hidden, 'the people are shown');
eq([mic.state, text('#sign-title')], ['off', 'Microphone off'], 'joining opens no microphone');
eq(card().querySelector('.talk').textContent, 'Talk');

const context = new AudioContext();
const voice = tone(context, 440);
friend.mesh.setVoice(voice.track);
friend.mesh.talkTo(mesh.id);
until(() => what() === 'Talking to you', 'the friend talks to us');
eq([card().querySelector('.talk').textContent, card().querySelector('.volume').hidden], ['Answer', false], 'and can be answered, and turned down');
until(() => Number(card().querySelector('.face i').style.opacity) > 0.2, 'the mark round the face moves');
eq(mic.state, 'off', 'being talked to opens no microphone');
flush();
shot('talked-to');
friend.mesh.setOpen(false);
until(() => what() === 'Talking to you, muted', 'a muted friend');
friend.mesh.talkTo('');
until(() => what() === 'Here', 'who stops');

eq(q('#words').placeholder, 'Write to Ash');
setValue('#words', 'hello there');
// Somebody comes while one writes: it still goes to the one it was begun for.
const late = person('late', { name: 'Cleo' });
finish(late.mesh.join(), 'a second one joins');
until(() => mesh.people.size === 2 && Array.from(mesh.people.values()).every((p) => p.connected), 'and is there');
eq([q('#to').value, q('#words').placeholder], ['friend', 'Write to Ash'], 'the words keep who gets them');
clickOn('#send');
until(() => friend.log.messages.length === 1, 'a message goes out');
eq([friend.log.messages[0].text, q('#words').value, late.log.messages.length], ['hello there', '', 0]);
late.mesh.leave();
until(() => mesh.people.size === 1, 'the second one leaves');
until(() => /^To Ash {2}/.test(text('.item.mine .head')), 'and is known to have arrived');
friend.mesh.write(mesh.id, 'hello yourself, see https://example.org/soup.');
until(() => document.querySelectorAll('.item').length === 2, 'and one comes in');
eq([text('.item:not(.mine) .body'), q('.item a').getAttribute('href')], ['hello yourself, see https://example.org/soup.', 'https://example.org/soup'], 'an address in it is a link');
friend.mesh.files.offer(mesh.id, new File([new Uint8Array(2048)], 'photo.jpg'));
until(() => document.querySelector('.item .file'), 'a file is offered');
eq([text('.item .file small'), text('.item .file button.main')], ['2.0 KB', 'Save']);
flush();
shot('written');
clickOn('.item .file button:not(.main)');
until(() => text('.item .file small') === 'You said no thanks', 'a file that is turned down says by whom');
until(() => Array.from(friend.mesh.files.all.values())[0].why === 'no', 'and the friend knows');

clickOn('#leave');
until(() => !friend.sees(mesh.id), 'leaving is seen at once');
check(!q('#hello').hidden && q('#home').hidden, 'and the question is back');
friend.mesh.close();
late.mesh.close();
mesh.close();
voice.oscillator.stop();
settings.name = before.name;
settings.volumes = before.volumes;
console.log('test_page: passed');
