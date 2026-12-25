// What a sentence can say besides who and where (lib/paint: sentence, placing, doing, things, creatures): animals and
// what they do, verbs and what they need, two who do one thing, things by name, and where each is by the others.
// Nothing is painted here: the pictures are made by test_doing_sheets.js.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_doing.js
import { limb, solid } from '/lib/paint/solid.js';
import { person } from '/lib/paint/person.js';
import { postureOf } from '/lib/paint/posture.js';
import { DOINGS, addDoing } from '/lib/paint/doing.js';
import { BIRDS, DOING, FOUR, creature } from '/lib/paint/creatures.js';
import { THINGS, addThing, object } from '/lib/paint/things.js';
import { paintingOf, readScene } from '/lib/paint/scene.js';
import { SENTENCES as SAID } from '/lib/paint/examples/sentences.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const refused = (make) => { try { make(); return ''; } catch (e) { return e.message; } };
const boxed = (s) => { const q = s.outlines().flat(), xs = q.map((v) => v[0]), ys = q.map((v) => v[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };

// ── read ──
{
    const [hens, chess, horse, garden, , , , , , , , rock] = SAID.map(readScene), of = (r, noun) => r.cast.find((u) => u.noun === noun);
    check(of(hens, 'hen').n === 3 && of(hens, 'hen').by === of(hens, 'woman').id && of(hens, 'dog').does === 'asleep' && of(hens, 'dog').rels[0]?.to === 'door', 'hens are fed, and the dog is by the door', hens.cast);
    check(of(chess, 'man').n === 2 && chess.cast[of(chess, 'man').rels[0]?.to]?.noun === 'tree' && of(chess, 'dog').rels[0]?.to === 'them', 'two are under a tree, and a dog beside them', chess.cast);
    check(of(horse, 'horse').by === of(horse, 'girl').id && of(horse, 'dog').by === null, 'who rides, and who runs beside', horse.cast);
    check(garden.cast[of(garden, 'cat').rels[0]?.to]?.noun === 'barrel' && of(garden, 'cat').rels[0].how === 'on', 'a cat on a barrel', garden.cast);
    check(rock.cast[of(rock, 'boy').rels[0]?.to]?.noun === 'rock' && of(rock, 'bucket').rels[0]?.to === 'them', 'a boy on a rock, a bucket beside him', rock.cast);
    const between = readScene('A child stands between a man and a woman in the street.').cast;
    check(between[0].rels.length === 2 && between[0].rels.every((r) => r.how === 'between'), 'between two', between);
    check(/rides/.test(readScene('A girl on a horse in the fields.').people[0].does), 'one on a horse rides', readScene('A girl on a horse in the fields.').cast);
    check(readScene('A man and a dog walk in the park.').people[0].does === 'walk', 'a man and a dog share a verb');
    check(readScene('An old couple sits in the park.').people.length === 2, 'a couple is two');
    check(readScene('A girl swings in the garden.').cast.length === 1, 'a verb is no thing', readScene('A girl swings in the garden.').cast);
    check(readScene('A cat sleeps in the kitchen.').people.length === 0, 'and a picture may have no people in it');
}

// ── every verb, every animal, every thing ──
{
    const wrong = [], legs = ['right', 'left'];
    for (const [name, d] of Object.entries(DOINGS)) { const w = person({ pose: { ...d.pose, ...(d.pose.astride ? { astride: 0.29 } : {}) }, called: 'ana' }), j = w.joints; for (const s of legs) for (const k of ['wrist', 'elbow', 'knee', 'ankle']) if (!j[s][k].every(Number.isFinite)) wrong.push([name, s, k]); }
    check(!wrong.length, 'a body can do every verb', wrong);
    check(postureOf('standing, digging').pose.holds.right === 'spade' && postureOf('playing the violin').pose.holds.left === 'violin', 'and has in its hands what it takes');
    addDoing('fan', { words: 'fan(s|ning)?', pose: { right: 'heart', nod: -0.05 } });
    check(postureOf('fanning').acts.join() === 'fan' && refused(() => addDoing('juggle', { words: 'juggl(es|ing)', pose: { right: 'juggle' } })).includes('pocket'), 'a verb can be added, by arms there are');
    const odd = [];
    for (const kind of [...Object.keys(FOUR), ...Object.keys(BIRDS)]) for (const doing of DOING) { const it = creature(kind, { doing }), s = solid(it.thing.parts, { scale: 100, cells: 70 }), bare = s.names.filter((n) => !it.looks[n]), box = boxed(s), up = doing === 'fly' || doing === 'swim' || (doing === 'run' && FOUR[kind]); if (bare.length || box.some((v) => !Number.isFinite(v))) odd.push([kind, doing, bare]); if (!up && (box[3] > 7 || box[3] < -7)) odd.push([kind, doing, 'its feet are at', box[3]]); }
    check(!odd.length, 'every animal does everything, on the ground and in its colours', odd.slice(0, 6));
    const bad = [];
    for (const name of Object.keys(THINGS)) { const it = object(name), s = solid(it.thing.parts, { scale: 100, cells: 70 }), bare = [...new Set(it.thing.parts.map((q) => q.name))].filter((n) => !it.looks[n]), box = boxed(s); if (bare.length) bad.push([name, bare]); if (!it.hangs && (box[3] > 12 || box[3] < -12)) bad.push([name, 'its foot is at', box[3]]); }
    check(!bad.length && Object.keys(THINGS).length >= 75, `${Object.keys(THINGS).length} things stand on the ground, each in its colours`, bad);
    addThing('birdbath', { words: 'bird ?baths?', wide: 0.6, looks: { stone: '#a9a294' }, make: () => [limb([[0, -0.1, 0, 0.1], [0, -0.7, 0, 0.07]], { name: 'stone' }), limb([[-0.15, -0.74, 0, 0.09], [0.15, -0.74, 0, 0.09]], { name: 'stone' })] });
    check(readScene('A boy waits beside a birdbath in the garden.').cast[1]?.noun === 'birdbath', 'a thing that is added is known in a sentence');
    check(refused(() => addThing('tray', { looks: {}, make: () => [limb([[0, 0, 0, 1]], { name: 'tin' })] })).includes('tin') && refused(() => object('sword')).includes('barrel'), 'one with no colour is refused, and one there is not');
}

// ── placed ──
const all = SAID.map((s) => paintingOf(s));
all.forEach((it, i) => {
    console.log(`  "${it.title}"\n    ${it.compositions[it.chosen].name}; ${it.said.replace(/\n/g, '\n    ')}`);
    check(!it.unread.length, `${i + 1}: every word is understood`, it.unread);
    check(it.group.members.filter((m) => !m.isThing).length === it.scene.people.length, `${i + 1}: everyone is there`);
});
{
    const who = (i, n) => all[i].group.members.find((m) => m.called.startsWith(n)), apart = (a, b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
    check(apart(who(2, 'girl'), who(2, 'horse')) < 0.01 && who(2, 'girl').up > 0.5, 'the girl is on the horse', who(2, 'girl').up);
    check(Math.abs(who(3, 'cat').up - 0.85) < 0.01 && apart(who(3, 'cat'), who(3, 'barrel')) < 0.01, 'the cat is on top of the barrel', [who(3, 'cat').up, who(3, 'cat').at]);
    check(apart(who(0, 'woman'), who(0, 'hen')) < 3 && who(1, 'board')?.up > 0.7, 'the hens are near who feeds them, and the board is on its table');
    const [a, b] = all[7].group.members.filter((m) => !m.isThing), gap = Math.hypot(...a.placed.hands[0].to([0, 0.5, 0]).map((v, k) => v - b.placed.hands[0].to([0, 0.5, 0])[k])) / a.placed.metre;
    check(gap < 0.25, 'the two who shake hands have each other by the hand', gap);
    const lost = paintingOf('A man polishes a trombone beside a giraffe in the street.');
    check(['polishes', 'trombone', 'giraffe'].every((w) => lost.unread.includes(w)) && lost.group.members.filter((m) => m.isThing).length === 0, 'what is not known is told, and painted as nothing', lost.unread);
}

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
