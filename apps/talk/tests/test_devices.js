// Choosing microphones and outputs, on the runtime's silent devices: their
// bars, the one in use, changing it while it is open, unplugging.
// Run: scripts/validate.sh --tests apps/talk

import { check, eq } from '/lib/kit/test.js';
import { Mic } from '/app/sound/mic.js';
import { Setup } from '/app/ui/setup.js';
import settings from '/app/settings.js';
import { until, finish } from './home.js';

const before = { micId: settings.micId, micName: settings.micName, outId: settings.outId, outName: settings.outName };
Object.assign(settings, { micId: '', micName: '', outId: '', outName: '' });

const SPEAKERS = { kind: 'audiooutput', id: 'speakers', name: 'Speakers', isDefault: true };
const HEADSET = { kind: 'audiooutput', id: 'headset', name: 'Headset' };
const WEBCAM = { kind: 'audioinput', id: 'webcam', name: 'Webcam', isDefault: true, tone: 440, gain: 0.1 };
const BOOM = { kind: 'audioinput', id: 'boom', name: 'Boom', tone: 440, gain: 0.5 };
audioDevices([SPEAKERS, HEADSET, WEBCAM, BOOM]);

const log = { level: 0, tracks: [], lost: '', trouble: '' };
const mic = new Mic({
    level(rms) { log.level = rms; },
    voice() {}, gain() {}, change() {},
    lost(message) { log.lost = message; },
    track(track) { log.tracks.push(track); },
    trouble(message) { log.trouble = message; },
});
until(() => { mic.refresh(); return mic.all.length === 2; }, 'both microphones are there');

// --- the settings
const body = document.createElement('div');
document.body.appendChild(body);
const changed = [];
const setup = new Setup(body, { mic, changed: (key) => changed.push(key), rename() {} });
finish(setup.open(), 'the settings open');
eq(mic.state, 'preview');
const rows = () => Array.from(body.querySelectorAll('.pick'));
const row = (name) => rows().find((r) => r.querySelector('span').textContent.startsWith(name));
eq(rows().length, 6, 'two microphones, two outputs, and twice what the computer uses');
const drawn = (id) => setup.bars.find((b) => b.id === id).drawn;
until(() => drawn('webcam') > 0.6 && drawn('boom') > 0.9, 'both bars move, each as far as it hears');
check(drawn('boom') > drawn('webcam'), 'the louder one further');
// (The level is an average that begins at silence.)
until(() => Math.abs(log.level - 0.0707) < 0.01, 'the one in use is the default');
row('Boom').click();
eq([settings.micId, mic.used.id], ['boom', 'boom'], 'another is chosen');
row('Headset').click();
eq([settings.outId, changed], ['headset', ['output']], 'and an output');
setup.close();
eq(mic.state, 'off', 'closed, nothing is listened to');

// --- open, on the one chosen
const track = finish(mic.open(), 'it opens');
eq([mic.state, track.label, track.getSettings().deviceId], ['live', 'Boom', 'boom']);
eq(track.getSettings().echoCancellation, true, 'the echo is taken out');
mic.setEcho(false);
eq(track.getSettings().echoCancellation, false, 'or not');
mic.setEcho(true);

// (From here the boom is the default, so that the webcam is there by choice alone.)
const SECOND = { ...WEBCAM, isDefault: false }, FIRST = { ...BOOM, isDefault: true };
mic.choose(WEBCAM);
until(() => log.tracks.length === 1, 'another one while it is open');
eq([mic.track.label, mic.track.readyState, track.readyState], ['Webcam', 'live', 'ended'], 'takes over');
eq([mic.wrong, log.lost, log.trouble], [false, '', ''], 'without trouble');

// --- unplugged
audioDevices([SPEAKERS, HEADSET, FIRST]);
until(() => log.lost, 'unplugged, it is lost');
eq(mic.state, 'off', 'and no other is opened');
const other = finish(mic.open(), 'it opens again');
eq([other.label, mic.wrong], ['Boom', true], 'on what there is, which is said');
audioDevices([SPEAKERS, HEADSET, SECOND, FIRST]);
until(() => { mic.refresh(); return log.tracks.length === 2; }, 'plugged in again');
eq([mic.track.label, mic.wrong], ['Webcam', false], 'the one chosen is back');
mic.close();
eq(mic.state, 'off');
mic.choose(null);
log.lost = '';
finish(mic.open(), 'the system\'s own opens');
audioDevices([SPEAKERS]);
until(() => { mic.refresh(); return log.lost; }, 'and is lost with the last microphone');
eq(mic.state, 'off', 'nothing says that it is live');

audioDevices(null);
Object.assign(settings, before);
console.log('test_devices: passed');
