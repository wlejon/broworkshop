// People and things of lib/film/animate: the same for the same time, feet that stay, words that are understood or named.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import {
    FEELINGS, GESTURES, breeze, carried, cloth, createCamera, createGait, createPath, createPerformer, createPlay, drawPlay, fluttered, follow, frameOn,
    lag, linesOf, lipsFor, makePerson, nearTurn, paints, paperOver, plainOf, popped, stageWords, swing, thrown, toLayer, track, travel, wash,
} from '/lib/film/animate/index.js';

const W = 640, H = 360, canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext('2d', { willReadFrequently: true });
const painted = (draw) => { ctx.reset(); draw(); return ctx.getImageData(0, 0, W, H).data; };
const apart = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 2) n++; return n; };
const say = (x) => JSON.stringify(x, (_k, v) => (typeof v === 'number' ? +v.toFixed(4) : v));

const SCRIPT = `
    ANN comes in from the left to the stop.
    She sees the ball.
    ANN: Is that *yours*?
    BEN looks at Ann, nods.
    BEN [points at the ball]: It is. [spare] Take it.
    ANN takes the ball, laughs. Meanwhile BEN smiles.
    (0.5)
    ANN gives the ball to Ben.
`;
const CAST = () => ({
    ann: { she: true, person: makePerson({ hair: { kind: 'tail', colour: '#553322' }, top: { kind: 'coat', colour: '#cc8833' }, scarf: '#aa3344' }) },
    ben: { he: true, x: 200, seat: 88, person: makePerson({ hair: { kind: 'curly', colour: '#222233' }, glasses: true }) },
});
const newPlay = (more = {}) => createPlay({ script: SCRIPT, cast: CAST(), places: { stop: { x: -120 } }, things: { ball: { x: 60, y: -90 } }, ...more });

test('a move draws back, goes a little too far and settles', () => {
    const all = Array.from({ length: 200 }, (_, i) => swing(i / 100, { time: 0.5, wind: 0.1, over: 0.1 }));
    eq(swing(0), 0);
    check(Math.min(...all) < -0.03, `back first: ${Math.min(...all)}`);
    check(Math.max(...all) > 1.05 && Math.max(...all) < 1.15, `past it: ${Math.max(...all)}`);
    near(all[199], 1, 0.01, 'there');
    const soft = Array.from({ length: 200 }, (_, i) => swing(i / 100, { time: 0.5, wind: 0, over: 0 }));
    check(soft.every((v, i) => v <= 1 && (!i || v >= soft[i - 1])), 'without either it only goes there');
});

test('a track may be turned round in the middle of a move, and does not jump', () => {
    const at = track([[0, [0, 0]], [1, [100, 0], { arc: [0, -0.2] }], [1.2, [-50, 40]]]);
    eq(at(0.9), [0, 0]);
    near(at(4)[0], -50, 0.5);
    near(at(4)[1], 40, 0.5);
    let most = 0;
    for (let t = 0.9; t < 3; t += 0.005) most = Math.max(most, Math.hypot(at(t + 0.005)[0] - at(t)[0], at(t + 0.005)[1] - at(t)[1]));
    check(most < 12,`${most} in five thousandths of a second`);
    near(nearTurn(3, -3), 2 * Math.PI - 3, 1e-9);
    [0, 0.5, 1].forEach((u) => near(travel(u), u, 1e-9));
});

/** Each foot of a path is where it came down until it is lifted. */
function stays(where, until, jumps) {
    const g = createGait({ where, until, jumps }), on = (f, t) => { const n = g.at(t); return [n.x + n.feet[f].at[0], n.z + n.feet[f].at[2]]; };
    let slid = 0;
    for (const f of ['L', 'R']) {
        const own = g.steps.filter((s) => s.foot === f);
        own.forEach((s, i) => { const end = Math.min(until, own[i + 1] ? own[i + 1].from : until); for (let t = s.to; t < end; t += 0.02) { const [x, z] = on(f, t); slid = Math.max(slid, Math.hypot(x - s.x, z - s.z)); } });
    }
    check(slid < 0.01, `a foot that is down slides by ${slid}`);
    return g;
}
const aloft = (g, until) => { let n = 0; for (let t = 0; t < until; t += 0.01) { const { feet } = g.at(t); if (feet.L.at[1] < -0.5 && feet.R.at[1] < -0.5) n++; } return n; };

test('a walk has always a foot down, and none slides', () => {
    const { where } = createPath({ x: -600 }, [{ do: 'go', at: 0.5, x: 200, time: 5 }]), g = stays(where, 7);
    check(g.steps.length >= 8 && g.steps.length <= 16, `${g.steps.length} steps for 800`);
    check(g.steps.every((s, i) => !i || s.foot !== g.steps[i - 1].foot || s.from - g.steps[i - 1].to > 0.05), 'one after the other');
    eq(aloft(g, 7), 0);
    near(g.at(7).x, 200, 0.01);
    const { L, R } = g.at(7).feet;
    near(Math.hypot(L.at[0] - R.at[0], L.at[2] - R.at[2]), 42, 26, 'they end beside one another');
});

test('a run and a jump leave the ground', () => {
    const { where } = createPath({ x: -900 }, [{ do: 'go', at: 0.3, x: 900, time: 3.6 }]), g = stays(where, 5);
    check(aloft(g, 5) > 20, `${aloft(g, 5)} hundredths in the air`);
    const still = createPath(), j = stays(still.where, 3, [{ at: 1, high: 60 }]);
    let high = 0;
    for (let t = 1; t < 2; t += 0.01) high = Math.max(high, j.at(t).air);
    near(high, 60, 1);
    check(j.at(0.88).squat > 0.3, 'it crouches first');
});

test('what trails is the same however a time is come to', () => {
    const anchor = (t) => [200 * Math.sin(t), 0, 0], make = () => [follow({ anchor, lengths: [20, 20, 20], wind: breeze(300) }), lag({ anchor }), cloth({ cols: 6, rows: 4, wide: 60, tall: 40, anchor: (t, u) => [0, 40 * u, 0], wind: breeze(900) })];
    const [one, two] = [make(), make()];
    for (const t of [0.3, 1.1, 2.4]) one.forEach((f) => f(t));
    two.forEach((f, i) => { f(3.7); eq(say(f(1.1)), say(one[i](1.1))); });
    const string = one[0](2.2);
    for (let i = 1; i < string.length; i++) near(Math.hypot(...string[i].map((v, e) => v - string[i - 1][e])), 20, 3, 'it does not stretch');
    const flag = one[2](2.4);
    eq([flag.length, flag[0].length], [4, 6]);
    near(flag[0][0][0], 0, 1e-4);
    check(flag[0][5].every(Number.isFinite) && Math.hypot(...flag[0][5]) < 80, `its far corner is at ${flag[0][5]}`);
});

test('lips keep to the words', () => {
    eq(plainOf('Is this *yours*, Ben?'), { text: 'Is this yours, Ben?', meant: [2] });
    const words = [['My', 0.1, 0.3], ['big', 0.3, 0.6], ['boat', 0.9, 1.4]].map(([text, from, to]) => ({ text, from, to })), line = lipsFor('My big boat', words, { meant: [1] });
    check(line.sounds.length >= 6, `${line.sounds.length} sounds`);
    for (const s of line.sounds) check(s.from >= 0.1 - 1e-6 && s.to <= 1.4 + 1e-6 && s.to > s.from, JSON.stringify(s));
    check(line.sounds.some((s) => 'MB'.includes(s.phone) && s.from >= 0.85), 'the lips meet again for the last word');
    check(line.words[1].stress > 1 && line.end === 1.4);
});

test('a scene in words becomes acts, and what is not understood is said', () => {
    const cast = { ann: { she: true }, ben: { he: true, x: 200 } }, things = { ball: { x: 60, y: -90 } }, places = { stop: { x: -120 } };
    const p = stageWords(SCRIPT, { cast, things, places });
    eq(p.unknown, []);
    eq(p.lines.map((l) => [l.who, l.text]), [['ann', 'Is that yours?'], ['ben', 'It is. Take it.']]);
    eq(linesOf(SCRIPT, cast).map((l) => [l.who, l.text]), p.lines.map((l) => [l.who, l.text]), 'the lines to record are those');
    const go = p.acts.ann.find((a) => a.do === 'go');
    eq([go.x, p.cast.ann.x], [-120, -1150]);
    check(p.cues.spare > p.lines[1].at && p.cues.spare < p.lines[1].to, `the cue is at ${p.cues.spare}`);
    const laugh = p.acts.ann.find((a) => a.do === 'laugh'), smile = p.acts.ben.filter((a) => a.do === 'feel').pop();
    near(smile.at, laugh.at, 0.01, 'meanwhile');
    eq(p.moves.ball.map((m) => m.by), ['ann', 'ben']);
    const q = stageWords('ANN juggles the ball.\nANN looks at the moon.\nANN is purple.\nZED: Hello.', { cast, things, places });
    eq(q.unknown.map((u) => u.line), [1, 2, 3, 4]);
    throws(() => newPlay({ script: 'ANN dances a jig.' }), /line 1.*no verb/);
    throws(() => stageWords(SCRIPT, { cast, things, places, takes: [] }), /no take/);
});

test('takes give the lines their time', () => {
    const takes = [{ duration: 2, words: [[0, 0.5], [0.5, 1], [1, 1.9]].map(([from, to]) => ({ from, to, text: 'x' })) }, { duration: 1.5, words: [0, 0.3, 0.6, 0.9].map((from) => ({ from, to: from + 0.3, text: 'x' })) }];
    const p = newPlay({ takes });
    near(p.lines[0].to - p.lines[0].at, 2, 1e-9);
    near(p.cues.spare, p.lines[1].at + 0.6, 1e-9);
    throws(() => newPlay({ takes: [takes[1], takes[0]] }), /words are timed/);
});

test('a play at a time is one thing, whatever was asked for before', () => {
    const one = newPlay(), two = newPlay(), t = one.lines[1].at + 0.4;
    one.at(1); one.at(t + 3);
    eq(say(one.at(t)), say(two.at(t)));
    // Each looks at the other as they speak, and neither waits for the other's look to know their own.
    const { ann, ben } = two.at(t).people;
    check(ann.pose.head.yaw + ann.pose.hips.yaw > 0.2 && ben.pose.head.yaw + ben.pose.hips.yaw < -0.1, 'she to the right and he to the left');
    check([0.1, 0.2, 0.3, 0.4, 0.5].some((s) => two.at(two.lines[0].at + s).people.ann.speaking) && !two.at(two.lines[0].at + 0.3).people.ben.speaking, 'who speaks');
    near(ben.sit, 1, 0.05);
    const last = two.at(two.end + 1);
    eq(last.things.ball.by, 'ben');
    check(Math.hypot(last.things.ball.x - 200, last.things.ball.z) < 160, `the ball is at ${last.things.ball.x}`);
});

test('every gesture and feeling can be done, and nothing in it is not a number', () => {
    const person = makePerson({ top: { kind: 'dress' }, hair: { kind: 'long' } });
    for (const kind of Object.keys(GESTURES)) for (const yaw of [0, 1.4]) {
        const p = createPerformer(person, { path: createPath({ yaw }), acts: [{ do: 'gesture', at: 0.2, kind, long: 1, to: GESTURES[kind].points ? () => [300, -200, 0] : null }], until: 3 }), { limbs } = p.at(0.9).pose;
        check(Object.values(limbs).flat(2).every(Number.isFinite), kind);
        const L = p.at(0.9).hands, R = p.at(0).hands;
        // (What dangles is held where the hand hangs anyway.)
        if (kind !== 'dangle') check(['L', 'R'].some((k) => Math.hypot(...L[k].map((v, e) => v - R[k][e])) > 25), `${kind} moves a hand`);
    }
    for (const mood of Object.keys(FEELINGS)) createPerformer(person, { acts: [{ do: 'feel', at: 0, mood }], until: 2 }).at(1);
    throws(() => createPerformer(person, { acts: [{ do: 'feel', at: 0, mood: 'purple' }] }), /no feeling/);
    throws(() => makePerson({ hair: { kind: 'blue' } }), /no hair/);
});

test('who sits leans out from behind what is on their lap, and an open thing is held another way', () => {
    const play = newPlay({
        script: 'BEN takes the ball. (1)\n[out] BEN leans out to the left. (1)\n[back] BEN leans back. (1)\nANN opens the brolly. (1)\n[last] ANN bows. ANN cheers.',
        things: { ball: { x: 160, y: -90, hold: 'cradle', lap: [26, -72, 24] }, brolly: { by: 'ann', hold: 'dangle', opened: 'aloft' } },
    }), { out, back, last: bow } = play.cues, head = (t) => play.at(t).people.ben.eyes[0], ball = play.at(out).things.ball;
    near(head(out), 200, 1);
    check(head(back) < 130, `his head is at ${head(back)}`);
    near(head(back + 1.4), 200, 2, 'and back');
    near(ball.x, 226, 1);
    near(ball.y, -72, 1);
    check(play.at(out).things.brolly.y - play.at(bow).things.brolly.y > 80, 'up when it is open');
    near(play.at(bow).things.brolly.open, 1, 0.01);
    check(play.at(bow + 0.6).people.ann.pose.chest.pitch > play.at(bow).people.ann.pose.chest.pitch + 0.5, 'she bows');
    throws(() => newPlay({ script: 'BEN leans out.' }), /left or to the right/);
});

test('it is painted, the same each time, and moves', () => {
    const play = newPlay(), paint = paints(ctx), t = play.lines[0].at + 0.2;
    const shot = (s) => painted(() => {
        ctx.fillStyle = '#dde4e0'; ctx.fillRect(0, 0, W, H);
        ctx.save(); toLayer(ctx, { width: W, height: H }, frameOn(play, t, ['ann', 'ben'], 'full'));
        drawPlay(ctx, play, s, { paint, things: { ball: (c) => { c.fillStyle = '#ff0000'; c.fillRect(-14, -28, 28, 28); } } });
        ctx.restore(); paperOver(ctx, W, H);
    });
    const a = shot(t), far = shot(t + 1.5), b = shot(t);
    eq(apart(a, b), 0, 'the same again');
    check(apart(a, far) > 1500, 'it moves');
    let red = 0;
    for (let i = 0; i < a.length; i += 4) if (a[i] > 180 && a[i + 1] < 70 && a[i + 2] < 70) red++;
    check(red > 60, `the ball is seen: ${red}`);
    const none = painted(() => {}), stain = painted(() => wash(ctx, [[100, 100], [300, 100], [300, 250], [100, 250]], '#336688', { seed: 2 }));
    check(apart(none, stain) > 60000, 'a wash covers');
});

test('a view frames whom it is asked to', () => {
    const play = newPlay(), t = play.lines[0].at, now = play.at(t).people;
    const wide = frameOn(play, t, ['ann', 'ben'], 'full'), near1 = frameOn(play, t, ['ann'], 'close');
    for (const who of ['ann', 'ben']) check(Math.abs(now[who].x - wide.x) < 960 / wide.zoom - 60, `${who} is in it`);
    check(near1.zoom > wide.zoom && Math.abs(near1.x - now.ann.x) < 200, JSON.stringify(near1));
    check(Math.abs(now.ann.eyes[1] - near1.y) < 540 / near1.zoom, 'with her eyes');
    throws(() => frameOn(play, t, ['ann'], 'huge'), /no size/);
    const eye = createCamera([[0, { x: 0, zoom: 1 }], [1, { x: 100, zoom: 2 }, { time: 1 }]]);
    eq(eye(0.5), { x: 0, y: -300, zoom: 1 });
    near(eye(5).zoom, 2, 0.01);
});

test('things have weight', () => {
    const ball = thrown({ from: [0, -100], to: [300, 0], at: 0.5, high: 120, bounces: 2 });
    eq(ball(0).x, 0);
    let top = 0;
    for (let t = 0.5; t < ball.lands[0]; t += 0.005) top = Math.min(top, ball(t).y);
    near(top, -220, 1);
    near(ball(ball.lands[0]).x, 300, 0.5);
    near(ball(9).y, 0, 1e-6);
    check(ball(ball.lands[0] + 0.045).tall < 0.9, 'flat where it lands');
    for (const f of [ball, carried([[0, [0, 0]], [1, [200, 0]]]), popped({ at: 1 })]) for (const t of [0.7, 1.05, 1.3]) { const o = f(t); check([o.x, o.y, o.turn, o.wide, o.tall].every(Number.isFinite)); }
    near(fluttered({ from: [0, -200] })(60).y, 0, 1e-6);
    near(popped({ at: 1 })(4).tall, 1, 0.01);
});

done('lib/film animate');
