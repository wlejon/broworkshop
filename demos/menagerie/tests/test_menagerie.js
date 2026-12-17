// Menagerie: every beast stands in its paddock, dressed in its hook; they go
// about by themselves; one looked at is gone to, and walks, trots and gallops
// about its paddock as asked; a crowd of cows replaces them and is gone.
// Run: bro-headless demos/menagerie demos/menagerie/tests/test_menagerie.js
import { check, test, done, waitFor } from "/lib/kit/test.js";

waitFor(() => globalThis.herd?.ready, 'the beasts', 240000);
const { herd } = globalThis;
globalThis.herdHeld = true;
const run = (s) => { for (let i = 0; i < Math.round(30 * s); i++) herd.step(1 / 30); runFrames(2, { stepMs: 1000 / 60 }); };

test('every beast is there, in its paddock', () => {
    check(herd.each.length === herd.KINDS.length, `${herd.each.length} of ${herd.KINDS.length}`);
    run(1);
    for (const b of herd.each) check(Math.hypot(b.x - b.home[0], b.z - b.home[1]) < 1.5, `${b.kind.name} at home`);
    screenshot('menagerie_all.png');
});

test('they go about by themselves', () => {
    const was = herd.each.map((b) => [b.x, b.z, b.head]);
    run(25);
    const moved = herd.each.filter((b, i) => Math.hypot(b.x - was[i][0], b.z - was[i][1]) > 0.1 || Math.abs(b.head - was[i][2]) > 0.2);
    check(moved.length >= herd.each.length - 1, `${moved.map((b) => b.kind.name).join(', ')} moved`);
    for (const b of herd.each) check(Math.hypot(b.x - b.home[0], b.z - b.home[1]) < 6, `${b.kind.name} kept to its paddock`);
});

test('one looked at walks, trots and gallops as asked', () => {
    const i = herd.KINDS.findIndex((k) => k.name === 'Bay horse'), b = herd.each[i];
    herd.focus(i);
    for (const [act, least] of [['walk', 0.6], ['trot', 1.8], ['gallop', 3.2]]) {
        b.act = act;
        run(8);
        let most = 0;
        for (let k = 0; k < 30; k++) { run(0.1); most = Math.max(most, b.speed); }
        check(most > least, `${act}: ${most.toFixed(2)} m/s`);
        check(Math.hypot(b.x - b.home[0], b.z - b.home[1]) < 8, `${act} within its paddock`);
    }
    screenshot('menagerie_horse.png');
    b.act = null;
    check(herd.looked === i, 'the eye on it');
});

test('the leopard stalks and rushes, the deer bolt, and all go home', () => {
    const leopard = herd.each.find((b) => b.kind.id === 'leopard'), deer = herd.each.filter((b) => b.kind.id === 'hind' || b.kind.id === 'stag');
    herd.focus(herd.each.indexOf(leopard));
    leopard.wild.next = 0;
    const seen = new Set(), fastest = new Map();
    for (let k = 0; k < 600 && !(seen.has('rush') && deer.some((d) => d.wild?.state === 'watch')); k++) {
        run(0.1);
        seen.add(leopard.wild.state);
        for (const d of deer) fastest.set(d, Math.max(fastest.get(d) ?? 0, d.speed));
    }
    check(seen.has('stalk') && seen.has('rush'), `it stalked and rushed (${[...seen].join(', ')})`);
    const fled = deer.filter((d) => fastest.get(d) > 3);
    check(fled.length >= 1, `deer bolted: ${deer.map((d) => `${d.kind.id} ${fastest.get(d).toFixed(1)} m/s`).join(', ')}`);
    screenshot('menagerie_hunt.png');
    for (let k = 0; k < 900 && herd.each.some((b) => b.wild && b.wild.state !== 'free'); k++) run(0.1);
    for (const b of [leopard, ...deer]) check(b.wild.state === 'free' && Math.hypot(b.x - b.home[0], b.z - b.home[1]) < 3, `${b.kind.name} home (${b.wild.state})`);
});

test('a crowd of cows instead, then none', () => {
    herd.add(16);
    run(2);
    check(herd.each.length === 16 && herd.each.every((b) => b.speed > 0.2), 'sixteen walking');
    herd.add(0);
    check(herd.each.length === 0, 'none');
});

done();
