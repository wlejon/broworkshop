// The parts that need no network and no sound: which addresses are at home,
// what an announcement may be, telling a voice from the room, and the key.
// Run: scripts/validate.sh --tests apps/talk

import { check, eq, near, test, done } from '/lib/kit/test.js';
import { isHomeAddress, isHomeCandidate, homeDescription, homeInterfaces, everyoneAtHome, networkSignature } from '/app/net/addresses.js';
import { readBeacon } from '/app/net/discovery.js';
import { Gate, Loudness, barLength } from '/app/sound/gate.js';
import { TalkKey } from '/app/sound/talkkey.js';

test('addresses: only those of a home network', () => {
    for (const a of ['10.0.0.1', '172.16.0.1', '172.31.255.1', '192.168.1.20', '169.254.3.4', '127.0.0.1', '::1', 'fe80::1', 'fd12:3456::1', '::ffff:192.168.0.2']) {
        check(isHomeAddress(a), a + ' is at home');
    }
    for (const a of ['203.0.113.5', '172.32.0.1', '172.15.0.1', '192.169.0.1', '100.64.0.1', '2001:db8::1', '10.0.0', '10.0.0.256', 'example.org', '', null]) {
        check(!isHomeAddress(a), a + ' is not');
    }
});

test('candidates: what lies outside is left out', () => {
    const line = (address) => `candidate:1 1 udp 2113937151 ${address} 50000 typ host generation 0`;
    check(isHomeCandidate(line('192.168.1.5')) && isHomeCandidate(line('4f1c.local')), 'at home');
    check(!isHomeCandidate(line('203.0.113.5')) && !isHomeCandidate(''), 'outside');
    const { type, sdp } = homeDescription({
        type: 'offer', sdp: ['v=0', 'a=' + line('192.168.1.5'), 'a=' + line('203.0.113.5'), 'a=mid:0', ''].join('\r\n'),
    });
    eq([type, sdp], ['offer', ['v=0', 'a=' + line('192.168.1.5'), 'a=mid:0', ''].join('\r\n')], 'the rest stays as it was');
});

test('interfaces: where an announcement goes', () => {
    const all = {
        lo: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', internal: true }],
        one: [{ address: '192.168.4.20', netmask: '255.255.252.0', family: 'IPv4', internal: false },
            { address: 'fe80::1', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', internal: false }],
        far: [{ address: '203.0.113.5', netmask: '255.255.255.0', family: 'IPv4', internal: false }],
    };
    eq(homeInterfaces(all), [{ address: '192.168.4.20', broadcast: '192.168.7.255' }]);
    eq(everyoneAtHome(all), ['255.255.255.255', '127.0.0.1', '192.168.7.255']);
    eq(networkSignature(all), '192.168.4.20');
});

test('announcements: ours, or nothing', () => {
    const bytes = (o) => new TextEncoder().encode(typeof o === 'string' ? o : JSON.stringify(o));
    const good = { mark: 'bro-talk-1', id: 'x', boot: 'y', name: 'Ash', port: 5000 };
    eq(readBeacon(bytes(good)), { id: 'x', boot: 'y', name: 'Ash', port: 5000, bye: false });
    for (const bad of [{ ...good, mark: 'other' }, { ...good, port: 0 }, { ...good, port: '5000x' }, { ...good, name: '' },
        { ...good, name: 'n'.repeat(61) }, { ...good, id: 7 }, '{', 'null', '[]', { ...good, more: 'm'.repeat(1000) }]) {
        eq(readBeacon(bytes(bad)), null, JSON.stringify(bad).slice(0, 60));
    }
});

test('gate: opens for a voice, stays between words, closes in the room', () => {
    const gate = new Gate();
    let now = 0;
    const feed = (rms, ms) => {
        let open = 0;
        for (let t = 0; t < ms; t += 10, now += 10) if (gate.push(rms, now)) open++;
        return open / (ms / 10);
    };
    feed(0.002, 3000);
    eq(feed(0.002, 1000), 0, 'a quiet room');
    eq(feed(0.05, 500), 1, 'a voice, from its first piece');
    eq(feed(0.002, 200), 1, 'a gap between words');
    feed(0.002, 400);
    eq(feed(0.002, 500), 0, 'the end');
});

test('loudness: a quiet voice is turned up, a loud one down', () => {
    const learn = (rms) => {
        const l = new Loudness();
        let gain = 1;
        for (let i = 0; i < 2000; i++) { const g = l.push(rms, true); if (g !== null) gain = g; }
        return gain;
    };
    near(learn(0.0354), 2, 0.05, 'a quiet one');
    near(learn(0.2), 0.5, 0.01, 'a loud one');
    eq(learn(0.07), 1, 'one that is right');
    eq(new Loudness().push(0.5, false), null, 'the room teaches nothing');
});

test('bars: as long as the ear says', () => {
    eq([barLength(0), barLength(1)], [0, 1]);
    check(barLength(0.1) > barLength(0.05) && barLength(0.05) > barLength(0.01), 'louder is longer');
});

test('key: a tap switches, holding talks', () => {
    let on = false;
    const key = new TalkKey(() => on, (v) => { on = v; });
    key.pressed(1000);
    check(on, 'a tap: on');
    advanceTime(3000);
    check(on, 'and it stays');
    key.pressed(5000);
    check(!on, 'another: off');
    for (let t = 5500; t < 6500; t += 30) key.pressed(t);
    check(!on, 'held on, it stays off');
    key.pressed(9000);
    check(on, 'held: on');
    for (let t = 9500; t < 11000; t += 30) { key.pressed(t); advanceTime(30); }
    check(on, 'while it is held');
    advanceTime(400);
    check(!on, 'let go: off');
    key.pressed(11600);
    check(on, 'and at once on again');
});

done('parts');
