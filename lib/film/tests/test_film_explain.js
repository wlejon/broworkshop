// Explainers: the text, what is on the board, where, when, and that it is drawn from the time alone.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { filmLength, parseScript, silentVoice, takeOf, validate } from '/lib/film/index.js';
import { ROOM, TIME, apply, boardOf, empty, explain, parseCommand, planOf, readExplainer, valuesOf } from '/lib/film/explain/index.js';
import { place } from '/lib/film/explain/place.js';
import { bar, figure } from '/lib/figure/index.js';

const run = (source, s = empty()) => source.split(';').map(parseCommand).reduce((b, c) => apply(b, c), s);
const act = (t, source, line = 0) => ({ t, line, source: 1, commands: source.split(';').map(parseCommand) });
const itemOf = (plan, id) => [...plan.items.values()].find((i) => i.key === [...plan.state.nodes, ...plan.state.draws, ...plan.state.figures].find((n) => n.id === id || n.name === id).key);

const TEXT = `
# How it goes

(1.5) A letter goes in the [post]post box.
    > a "Letter"
    > post: b "Post box" blue; a -> b: in

There are [four]four of them.
    > four: row box 4; b to box.2
`;
const takesOf = (script) => { const voice = silentVoice(); return parseScript(script).map((l, i) => { const { samples, sampleRate, words } = voice.speak(l.text); return takeOf(l, { path: `silent${i}.wav`, duration: samples.length / sampleRate, words: words.map((w) => ({ from: w.start, to: w.end, text: w.text })) }); }); };

test('commands are read', () => {
    eq(parseCommand('ada "Ada" "36" amber pill'), { do: 'put', id: 'ada', label: 'Ada', detail: '36', tone: 'amber', shape: 'pill' });
    eq(parseCommand('a -> b: goes in'), { do: 'join', from: 'a', to: 'b', line: '->', label: 'goes in' });
    eq(parseCommand('row box 8'), { do: 'row', id: 'box', count: 8 });
    eq(parseCommand('row list "a b" "c"').labels, ['a b', 'c']);
    eq(parseCommand('draw sky sun=1 low=-.5 over 2'), { do: 'draw', name: 'sky', values: { sun: 1, low: -0.5 }, over: 2 });
    eq(parseCommand('send a -> b "1"'), { do: 'send', from: 'a', to: 'b', text: '1' });
    eq(parseCommand('v "x" at sky.note').at, 'sky.note');
    throws(() => parseCommand('a "A" orange'), /no tone/);
    throws(() => parseCommand('draw sky sun'), /name=number/);
});

test('a text gives a script and what happens at its cues', () => {
    const x = readExplainer(TEXT);
    eq(x.title, 'How it goes');
    eq(x.script, ['(1.5) [~0]A letter goes in the [post]post box.', 'There are [four]four of them.']);
    eq(x.acts.map((a) => [a.cue, a.line, a.commands.length]), [['~0', 0, 1], ['post', 0, 2], ['four', 1, 2]]);
    eq(parseScript(x.script)[0].pause, 1.5);
    throws(() => readExplainer('Some [one]words.\n> two: a "A"\n> one: a "A" orange'), /line 2.*\n.*line 3.*no tone/s, 'all that is wrong is said at once');
});

test('what a command makes of the board', () => {
    let s = run('a "A"; b "B"; a -> b; row box 4');
    const a = s.nodes[0].key;
    s = run('a to box.1', s);
    eq(s.edges.length, 0, 'what goes into a cell loses its arrows');
    eq(s.nodes.find((n) => n.id === 'a').key, a, 'and is still the same thing');
    s = run('swap box.1 box.3', s);
    eq(s.rows[0].cells[3].key, s.nodes.find((n) => n.id === 'a').host, 'cells take along what is in them');
    s = run('clear but box', s);
    eq(s.nodes.map((n) => n.id), ['a']);
    eq(run('row box 2', s).nodes.length, 0, 'a row that shrinks loses what was in its last cells');
    throws(() => run('x to box.9; a', s), /no "x"/);
    throws(() => run('a to box.9', s), /box\.0 to box\.3/);
});

test('everything has its place in the room there is', () => {
    const s = run('a "A thing"; b "Another" cylinder; c "Third" diamond; a -> b: goes to; b -> c; a -> c; row box 8; d "In"; d to box.6; e "Too"; e to box.6'), at = place(s), boxes = [...at.values()].filter((p) => p.w);
    for (const p of boxes) check(p.x - p.w / 2 >= ROOM.x - 1 && p.x + p.w / 2 <= ROOM.x + ROOM.w + 1 && p.y - p.h / 2 >= ROOM.y - 1 && p.y + p.h / 2 <= ROOM.y + ROOM.h + 1, `in the room: ${JSON.stringify(p)}`);
    const own = s.nodes.map((n) => at.get(n.key));
    own.forEach((p, i) => own.slice(i + 1).forEach((q) => check(Math.abs(p.x - q.x) >= (p.w + q.w) / 2 - 1 || Math.abs(p.y - q.y) >= (p.h + q.h) / 2 - 1, 'nothing lies on another')));
    eq(s.edges.map((e) => at.get(e.key).pts.length), [40, 40, 40]);
});

test('one thing after another', () => {
    const plan = planOf({ title: 'x', acts: [act(1, 'a "Alpha"; b "Beta"; a -> b'), act(1.4, 'c "Gamma"; b -> c'), act(9, 'mark a')], words: [{ t: 2.5, text: 'alpha,', line: 0 }] });
    const a = itemOf(plan, 'a'), b = itemOf(plan, 'b'), c = itemOf(plan, 'c');
    near(a.enter, 1, 1e-9);
    near(a.says[0].at, 2.42, 1e-6, 'its name is written as it is said');
    check(b.enter >= a.moves[0].at + a.moves[0].long - 1e-9, 'room is made first');
    check(c.enter > b.enter + TIME.box);
    eq(plan.late.length, 1, 'what comes too late is said');
    check(plan.late[0].by > 0.5);
    eq(plan.marks[0].keys, [a.key]);
    check(plan.ends > 2.42 && plan.sounds.every((s, i) => !i || s.at >= plan.sounds[i - 1].at));
});

test('a drawing has its numbers at any time, and carries what is on it', () => {
    const board = boardOf({ drawings: { sun: { size: [400, 200], draw() {}, places: { top: (v) => [v.x * 400, 0] } } } });
    const plan = board.plan({ title: '', begins: 0, acts: [act(1, 'draw sun x=1'), act(4, 'n "it" at sun.top; draw sun x=0.5 over 2')], words: [] }), d = itemOf(plan, 'sun');
    eq(valuesOf(d, 0.5).x, 0);
    near(valuesOf(d, 3).x, 1, 1e-9);
    near(valuesOf(d, 30).x, 0.5, 1e-9);
    eq(valuesOf(d, 3).never, 0);
    eq(itemOf(plan, 'n').moves.length, 0);
    throws(() => board.plan({ title: '', begins: 0, acts: [act(1, 'draw moon')], words: [] }), /line 1.*no drawing "moon"/);
});

test('little is drawn large, and what is small is said, in figures too', () => {
    const wide = (source) => { const list = [...place(run(source)).values()].filter((p) => p.w); return Math.max(...list.map((p) => p.x + p.w / 2)) - Math.min(...list.map((p) => p.x - p.w / 2)); };
    check(wide('row list "a" "b" "c" "d" "e"') > 1300, 'a short list goes over seven tenths of the picture');
    check(wide('a "Ada" pill; b "hash"; c "262"; a -> b; b -> c') > 900);
    check(wide('row list "a" "b" "c" "d" "e" "f" "g" "h" "i" "j" "k" "l"') <= ROOM.w + 1);
    const cost = (theme) => figure([{ way: 'one', n: 1 }, { way: 'two', n: 2 }], { x: 'way', y: 'n', marks: [bar({ labels: true })], theme, size: { width: 1400, height: 700, text: 20 } }), large = (theme) => figure([{ way: 'one', n: 1 }], { x: 'way', y: 'n', theme, size: { width: 1400, height: 700, text: 72 } });
    const board = boardOf({ figures: { cost, large } }), of = (source) => board.small({ title: '', begins: 0, acts: [act(1, source)], words: [] });
    eq(of('a "Alpha" "and more"; b "Beta"; a -> b: on; figure large'), []);
    const found = of('figure cost');
    check(found.some((q) => q.text === 'one') && found.every((q) => q.px < 28 && q.at >= 1), JSON.stringify(found));
    check(of(`row many ${Array.from({ length: 24 }, (_, i) => `"word ${i}"`).join(' ')}`).length > 0, 'words that a cell has no room for');
});

test('what lies on a drawing has room for all it says', () => {
    const board = boardOf({ drawings: { sun: { size: [400, 200], draw() {}, places: { top: () => [200, 0] } } } });
    const plan = board.plan({ title: '', begins: 0, acts: [act(1, 'draw sun; n "it" at sun.top'), act(6, 'n "it" "and a good deal more"')], words: [] }), { moves } = itemOf(plan, 'n');
    eq(moves.length, 1);
    check(moves[0].to.w > moves[0].from.w + 100 && moves[0].to.h > moves[0].from.h, 'it grows with its words');
});

test('a film of it, whole, and the same whenever it is asked for', () => {
    const { film, said, late, plan } = explain(TEXT, takesOf(readExplainer(TEXT).script)), { len, params } = film.tracks[0].clips[0];
    eq(validate(film), []);
    eq(late, []);
    check(filmLength(film) === len && len >= said.end);
    eq(JSON.parse(JSON.stringify(params)), params, 'a clip says it all as data');
    const c = new OffscreenCanvas(480, 270), ctx = c.getContext('2d', { willReadFrequently: true }), board = boardOf();
    const shot = (t) => { ctx.reset(); board.draw(ctx, { t, width: 480, height: 270, params }); return ctx.getImageData(0, 0, 480, 270).data; }, differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 24) n++; return n; };
    const before = shot(plan.ends + 0.5), early = shot(0.02), again = shot(plan.ends + 0.5);
    eq(differ(before, again), 0);
    check(differ(before, early) > 400, 'something is drawn');
    // Any moment can be drawn.
    for (let t = 0; t < len / film.fps; t += 0.21) shot(t);
});

done('film explain');
