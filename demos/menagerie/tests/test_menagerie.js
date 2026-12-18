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
    // (One that has bolted from the bear or the leopard, or is on its way home after, may be
    // anywhere: wild.js has it run, as it should.)
    for (const b of herd.each) {
        if ((b.wild?.state ?? 'free') !== 'free') continue;
        check(Math.hypot(b.x - b.home[0], b.z - b.home[1]) < 6, `${b.kind.name} kept to its paddock`);
    }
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
    // (From home, all at rest: a hunt of its own may have come before.)
    for (const b of [leopard, ...deer]) { b.put(...b.home); b.wild = { state: 'free', t: 0, next: 0 }; }
    const seen = new Set(), fastest = new Map();
    let stared = null;
    for (let k = 0; k < 600 && !(seen.has('rush') && deer.some((d) => d.wild?.state === 'watch')); k++) {
        run(0.1);
        seen.add(leopard.wild.state);
        for (const d of deer) fastest.set(d, Math.max(fastest.get(d) ?? 0, d.speed));
        // (Free, stood, its head turned to the stalking leopard.)
        if (!stared && leopard.wild.state === 'stalk') stared = deer.find((d) => d.wild?.state === 'free' && d.speed < 0.2 && Math.abs(Math.atan2(Math.sin(Math.atan2(leopard.x - d.x, leopard.z - d.z) - d.yaw - d.look), Math.cos(Math.atan2(leopard.x - d.x, leopard.z - d.z) - d.yaw - d.look))) < 0.6);
    }
    check(seen.has('stalk') && seen.has('rush'), `it stalked and rushed (${[...seen].join(', ')})`);
    check(stared, `a deer stood and stared at it stalking before it bolted`);
    const fled = deer.filter((d) => fastest.get(d) > 3);
    check(fled.length >= 1, `deer bolted: ${deer.map((d) => `${d.kind.id} ${fastest.get(d).toFixed(1)} m/s`).join(', ')}`);
    screenshot('menagerie_hunt.png');
    for (let k = 0; k < 900 && herd.each.some((b) => b.wild && b.wild.state !== 'free'); k++) run(0.1);
    for (const b of [leopard, ...deer]) check(b.wild.state === 'free' && Math.hypot(b.x - b.home[0], b.z - b.home[1]) < 3, `${b.kind.name} home (${b.wild.state}, ${Math.hypot(b.x - b.home[0], b.z - b.home[1]).toFixed(1)} m from it)`);
});

test('the heron hunts behind the paddocks and goes up as a beast comes near', () => {
    const { heron } = herd, horse = herd.each.find((b) => b.kind.id === 'horse');
    for (let k = 0; k < 300 && heron.aloft; k++) run(0.1);
    const [x, , z] = heron.at;
    check(!heron.aloft && z < -4 && z > -12, `hunting the grass behind them (${heron.doing} at ${x.toFixed(1)}, ${z.toFixed(1)})`);
    horse.put(x + 3, z);
    for (let k = 0; k < 20 && !heron.aloft; k++) run(0.1);
    check(heron.aloft, `up as it came near (${heron.doing})`);
    horse.put(...horse.home);
    for (let k = 0; k < 400 && heron.aloft; k++) run(0.1);
    const [x1, , z1] = heron.at, moved = Math.hypot(x1 - x, z1 - z);
    check(!heron.aloft && moved > 6 && heron.feet.every((f) => Math.abs(f[1]) < 0.05), `down again on the grass elsewhere (${moved.toFixed(1)} m off, ${heron.doing})`);
});

for (const name of ['starlings', 'goldfinches']) test(`the ${name} feed on the ground and go up as a beast comes near`, () => {
    const starlings = herd[name], was = starlings.flushed;
    for (let k = 0; k < 300 && starlings.aloft; k++) run(0.1);
    check(!starlings.aloft && starlings.each.every((s) => s.at[1] < 0.05), 'all down on the grass');
    // (The horse stood a metre from one of them: their middle may be clear of
    // them all, as they hop apart.)
    const horse = herd.each.find((b) => b.kind.id === 'horse'), at = starlings.at, one = starlings.each[0].at;
    horse.put(one[0] - 1, one[2]);
    const nearest = () => Math.min(...starlings.each.map((s) => Math.hypot(s.at[0] - horse.x, s.at[2] - horse.z))).toFixed(2);
    const before = nearest(), ticks = starlings.ticks;
    run(0.2);
    check(starlings.flushed > was, `up as it came near (${starlings.flushed} ${was}, horse ${horse.x.toFixed(1)} ${horse.z.toFixed(1)}, flock ${at.map((v) => v.toFixed(1))}, nearest ${before} then ${nearest()}, updates ${starlings.ticks - ticks}, in herd ${herd.each.includes(horse)}, aloft ${starlings.aloft})`);
    // (Each takes off when it startles, some a moment after the rest: wait for most to be up.)
    const up = () => starlings.each.filter((s) => s.at[1] > 1).length;
    for (let k = 0; k < 40 && up() <= starlings.each.length / 2; k++) run(0.1);
    check(up() > starlings.each.length / 2, `aloft: ${up()} of ${starlings.each.length}`);
    screenshot(`menagerie_${name}.png`);
    for (let k = 0; k < 300 && starlings.aloft; k++) run(0.1);
    check(!starlings.aloft, 'down again');
    // (Each flock keeps to its own grass.)
    const [a, b] = herd.flocks.map((f) => f.place.at), apart = Math.hypot(a[0] - b[0], a[2] - b[2]);
    check(apart > 4, `the flocks feed apart (${apart.toFixed(1)} m)`);
    horse.put(...horse.home);
});

test('a crowd of cows instead, then none', () => {
    herd.add(16);
    run(2);
    check(herd.each.length === 16 && herd.each.every((b) => b.speed > 0.2), 'sixteen walking');
    herd.add(0);
    check(herd.each.length === 0, 'none');
});

done();
