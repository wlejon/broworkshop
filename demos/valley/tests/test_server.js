// A valley at a server: a page joins it, says what it wants, and the keeper
// makes it so, here with a mind that has its lines written for it. What it
// writes wrong it is told of; what it writes right is there for the page.
// Run: scripts/validate.sh demos/valley
import { check, eq, test, done } from "/lib/kit/test.js";
import { made, soon } from "/app/tests/worlds.js";
import { createHub } from "/app/server/hub.js";
import { createKeeper } from "/app/server/keeper.js";
import { lacks } from "/app/server/meant.js";
import { PROMPT } from "/app/server/prompt.js";
import { KINDS } from "/app/make/kinds.js";
import { ALSO, kindsIn, nearLine } from "/app/server/near.js";
import { createSketches, wholeOf } from "/app/server/sketch.js";
import { createLand } from "/app/world/land.js";
import { joinWorld } from "/app/net/far.js";
import { startPainting } from "/app/paint.js";
import { packBytes } from "/app/net/wire.js";

const m = made(), host = await m.open(), log = [], lines = [], asked = [];
const said = (text) => ({ role: 'assistant', content: [{ type: 'text', text }], usage: { input: 100, output: 10 }, stopReason: 'stop', timestamp: 0 });
const does = (name, args) => ({ role: 'assistant', content: [{ type: 'toolCall', id: `c${Math.random()}`, name, arguments: args }], usage: { input: 100, output: 10 }, stopReason: 'toolUse', timestamp: 0 });
const stream = async (context, opts, emit) => { asked.push({ context: structuredClone({ messages: context.messages, keeps: context.keeps }), opts }); await soon(); const line = lines.shift() ?? said('I have no more lines.'); return typeof line === 'function' ? line(emit, opts) : line; };
const ticking = setInterval(() => { m.clock.ms += 100; }, 20);
let keeper = null, voiced = null;
const hub = createHub(host, { port: 0, onVoice: (pcm, visitor) => { voiced = { pcm, visitor }; }, onSay: (text, _, who) => { hub.tell({ heard: text }); keeper.hear(text, who); }, onStop: () => keeper.stop() }), land = createLand([]);
keeper = createKeeper(host, { stream, land: () => createLand(host.course), visitor: hub.visitorOf, become: (who, self) => hub.tellOne(who, { self }), paint: async (shots) => { const p = await hub.paint({ shots, width: 8, height: 4 }); return p?.length ? p : null; }, tell: hub.tell, log: (e) => log.push(e) });

const url = `ws://127.0.0.1:${hub.port}`, page = await joinWorld(url), heard = [];
const until = async (pred, what) => { for (let i = 0; i < 1500; i++) { if (pred()) return; await soon(5); } throw new Error(`waited in vain for ${what}`); };
page.onHear = (x) => heard.push(x);
const says = () => heard.filter((x) => x.says).map((x) => x.says);
const POST = "export function look(kit) {\n  kit.box([0.3, 2, 0.3], { of: 'oak', at: [0, kit.ground(0, 0) + 0.9, 0] });\n}";

await test('a page joins, and the world goes on in it', async () => {
    eq(page.world.herd.each.map((d) => d.name), host.world.herd.each.map((d) => d.name));
    eq(page.world.grass.length, host.world.grass.length);
    const t = page.world.time;
    await until(() => page.world.time > t + 1, 'time to go by in the page');
});

await test('what is asked is answered at once, made, and there for the page', async () => {
    page.here({ at: [12, 20], yaw: -1.5, gaze: [land.middle(18), 0, 18] });
    await until(() => hub.visitor, 'the visitor to be known');
    lines.push(said('I will set a post there.'), does('make', { id: 'post', name: 'the post', x: 9, z: 18, yaw: 0, code: POST.replace('kit.box', 'kit.bax') }), does('edit', { id: 'post', find: 'kit.bax', replace: 'kit.box' }), said('There it stands.'));
    page.say('Put a post here');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    eq(says(), ['I will set a post there.'], 'it is not told again when it is there');
    check(heard.some((x) => /making the post/.test(x.doing ?? '')), 'it was seen at work');
    const [answer, first, second, last] = asked;
    check(answer.opts.think === false && /It is in the stream/.test(answer.context.messages[0].content) && /with yaw/.test(answer.context.messages[0].content), `it was told where: ${answer.context.messages[0].content}`);
    check(/already answered them/.test(first.context.messages[1].content) && first.context.messages[0].content === answer.context.messages[0].content && answer.context.keeps === 1, 'it knows what it has said, and goes on from where it was heard');
    check(/line 2: .*kit has no bax; it has .*box/.test(second.context.messages.at(-1).content[0].text), second.context.messages.at(-1).content[0].text);
    check(/in the valley now: 0.3 x 2 x 0.3 m/.test(last.context.messages.at(-1).content[0].text), last.context.messages.at(-1).content[0].text);
    await until(() => page.things.post && page.recipes.post?.makes.length === 1, 'the post to be there for the page');
    check(page.things.post.text === undefined, 'its code is not for the page');
});

await test('a painter paints what might be, and the keeper sees it', async () => {
    const eyes = await joinWorld(url, { role: 'painter' }), shots = [], parked = [];
    const tJoined = eyes.world.time;
    startPainting({ host: eyes, cam: {}, canvas: { style: {} }, shown: async () => {}, day: { apply() {} }, park: (away) => parked.push(away), scene: { setExposure() {}, setRenderScale() {}, captureFrame: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h).fill(shots.length) }) }, set posed(w) { if (w) shots.push(w); }, get posed() { return null; } }, packBytes);
    eq(parked, [true], 'the painter parks while resting');
    // While resting, the painter is not flooded with tick updates; it catches up right before painting.
    await until(() => host.world.time > tJoined + 1, 'world time to advance past painter join');
    eq(eyes.world.time, tJoined, 'a resting painter gets no tick broadcasts');
    heard.length = asked.length = 0;
    lines.push(said('A lamp for it.'), does('edit', { id: 'post', find: "});", replace: "});\n  kit.ball(0.2, { of: 'glow', at: [0, 2, 0] });\n  kit.light({ at: [0, 2.3, 0] });" }), said('It burns at night.'));
    page.say('Give it a lamp');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    check(eyes.world.time > tJoined + 1, 'the painter caught up to current world time before painting');
    eq(parked, [true, false, true], 'the painter unparked to paint and parked again after');
    const { content } = asked.at(-1).context.messages.at(-1);
    eq(content.map((b) => b.type), ['text', 'image', 'image'], content[0].text);
    eq([content[1].image.width, content[1].image.height, content[1].image.data.length], [8, 4, 128]);
    check(/pictures: 1, by day, from the visitor's side/.test(content[0].text), content[0].text);
    check(Math.abs(shots[0].time / 3600 % 24 - 12.5) < 0.1, 'painted at noon');
    eyes.close();
});

await test('what is said aloud gets there, and the keeper is heard', async () => {
    const tone = Float32Array.from({ length: 1600 }, (_, i) => 0.5 * Math.sin(i / 5)), near = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-3);
    let aloud = null;
    page.onVoice = (pcm, rate) => { aloud = { pcm, rate }; };
    page.speak(tone);
    await until(() => voiced, 'the server to hear it');
    check(near(voiced.pcm, tone) && voiced.visitor?.at?.[0] === 12, 'it heard what was said, and by whom');
    hub.sound(tone, 24000);
    await until(() => aloud, 'the page to hear it');
    check(near(aloud.pcm, tone) && aloud.rate === 24000, 'the page heard it back');
});

await test('snow, time, and one more line', async () => {
    heard.length = asked.length = 0;
    lines.push(said('Snow it is.'), does('weather', { fall: 'snow', hours: 2 }), does('pass_time', { hours: 0.2 }), does('look', { id: 'post' }), said('It lies on the hills.'));
    page.say('Make it snow');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    check(host.world.sky.lying > 0.9, `it lies: ${JSON.stringify(host.world.sky)}`);
    await until(() => page.world.sky.lying > 0.9, 'the page to see it');
    // A day let go by takes the snow with it, as long after as it was asked for.
    lines.push(said('A day on.'), does('pass_time', { hours: 24 }), said('Still it snows.'));
    heard.length = 0;
    page.say('A day later');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    const { asked: still } = host.world.sky;
    check(still?.fall === 'snow' && still.until - host.world.time > 1.5 * 3600 && host.world.sky.lying > 0.9, JSON.stringify(host.world.sky));
    check(!log.some((e) => e.step === 'fell'), 'nothing failed');
});

await test('one that is slow to say who it is hears nothing till it has', async () => {
    const got = [], socket = new WebSocket(url);
    socket.onmessage = ({ data }) => got.push(Object.keys(JSON.parse(data))[0]);
    await until(() => socket.readyState === 1, 'it to be let in');
    const t = host.world.time;
    await until(() => host.world.time > t + 1, 'the world to go on');
    eq(got, [], 'nothing yet');
    socket.send(JSON.stringify({ hello: 'visitor' }));
    await until(() => got.length > 1, 'it to be told');
    eq(got[0], 'world', 'the whole of it first');
    // It did not say which valley it is made for: it is told so, once.
    for (let i = 0; i < 2; i++) socket.send(JSON.stringify({ here: { at: [0, 0], yaw: 0 } }));
    await until(() => got.includes('says'), 'it to be told that it is old');
    await soon(100);
    eq(got.filter((k) => k === 'says').length, 1);
    socket.close();
});

await test('a thing is seen taking shape while it is written', async () => {
    const CODE = "const WIDE = 1;\nexport function look(kit) {\n  // a step; and a rail\n  for (let i = 0; i < 3; i++) {\n    kit.box([WIDE, 0.2, 0.3], { of: 'stone', at: [0, 0.1 + 0.2 * i, 0.3 * i] });\n  }\n  kit.beam([0, 0, 0], [0, 1, 0], { of: 'oak' });\n  kit.ball(0.1, { at: [0, 1.1, 0] });\n}\nexport function step(me) {}";
    const at = (s) => CODE.slice(0, CODE.indexOf(s));
    eq([at('for'), at('kit.box'), at('  }\n'), at('\n  kit.beam')].map(wholeOf), [null, null, null, null], 'nothing is whole yet');
    eq([at("{ of: 'oak'"), at('kit.ball'), CODE].map((c) => (wholeOf(c)?.match(/kit\.\w+/g) ?? []).length), [1, 2, 3]);
    heard.length = 0;
    lines.push(said('Steps.'), async (emit) => {
        const call = { name: 'make', arguments: { id: 'steps', name: 'the steps', x: '14', z: '22', yaw: '0' } };
        for (const s of ["{ of: 'oak'", 'kit.ball']) { emit({ type: 'writing', call: { ...call, arguments: { ...call.arguments, code: at(s) } }, partial: said('') }); const n = heard.filter((x) => x.sketch).length; await until(() => heard.filter((x) => x.sketch).length > n, 'a sketch'); }
        return does('make', { id: 'steps', name: 'the steps', x: 14, z: 22, yaw: 0, code: CODE });
    }, said('There they are.'));
    page.say('Some steps');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    eq(heard.filter((x) => x.sketch).map((x) => [x.sketch.id, x.sketch.x, x.sketch.z, x.sketch.recipe.makes.length]), [['steps', 14, 22, 3], ['steps', 14, 22, 4]]);
    eq(page.recipes.steps.makes.length, 5);
    // What is wrong in it is left out of the sketch, and the rest is seen.
    const seen = [], sketches = createSketches(host, (s) => seen.push(s));
    sketches.write({ id: 'odd', x: '14', z: '22', code: "export function look(kit) {\n  kit.house({ sides: 9 });\n  kit.bax([1, 1, 1]);\n  kit.part('lid', (k) => { k.box([1, 'x', 1]); k.box([1, 0.1, 1]); });\n  kit.ball(0.2);\n  const q" });
    await until(() => seen.length, 'a sketch of what is right');
    eq(seen[0].recipe.makes.map((m) => [m.make, m.part ?? null]), [['box', 'lid'], ['ball', null]]);
    // One that cannot be run at all is told of, and what is written next is seen all the same.
    const missed = [], after = createSketches(host, (s) => seen.push(s), (m) => missed.push(m));
    after.write({ id: 'wrong', x: '14', z: '22', code: "import a from 'b';\nexport function look(kit) {\n  kit.ball(0.2);\n  const q" });
    await until(() => missed.length, 'it to be told that it cannot be drawn');
    check(/imports nothing/.test(missed[0].why), missed[0].why);
    after.write({ id: 'wrong', x: '14', z: '22', code: 'export function look(kit) {\n  kit.ball(0.2);\n  const q' });
    await until(() => seen.length > 1, 'a sketch after one that failed');
    await host.undo();
});

await test('the ready-made kinds that are spoken of are told to the keeper', async () => {
    for (const [says, kinds] of [
        ['a windmill with red sails up there please', ['windmill']], ['now a sleek black fighter jet with two tails', ['jet']], ['a big stag over there', ['stag']],
        ['Two wolves and a racing bike', ['wolf', 'racing bike']], ['put a table here with a potion that makes me a giant', ['table', 'potion of flight', 'potion of haste', 'potion of giants', 'potion of mice', 'potion of leaping']],
        ['a winged horse', ['winged horse']], ['a magic sword that throws lightning when I swing it', ['sword']], ['a swing under the oak', ['swing', 'tree']], ['What a lovely evening', []], ['make it rain', []],
        ['Put a merry-go-round, a big wheel and a zip line here', ['carousel', 'ferris wheel', 'zip wire']], ['a truck with big wheels', ['truck']], ['a cart with a big wheel', ['cart']],
    ]) eq(kindsIn(says), kinds, says);
    for (const k of Object.keys(KINDS)) if (k !== 'panel') check(kindsIn(`a ${k}`).includes(k), k);
    for (const list of Object.values(ALSO)) for (const k of list) check(KINDS[k], k);
    check(/'windmill' \(kit\.mill\)/.test(nearLine('a windmill')) && nearLine('hello') === '', nearLine('a windmill'));
});

await test('what was asked of a thing and it cannot do is told its maker', async () => {
    const of = (said, more) => lacks(said, { id: 'it', does: {}, text: POST, recipe: { makes: [{}] }, ...more }).join();
    check(/how: 'fly'/.test(of('Give me a flying carpet')) && /how: 'roll'/.test(of('make a hoverboard I can ride')), of('make a hoverboard I can ride'));
    check(/bounces/.test(of('Build a trampoline')) && /heeds no touch/.test(of('a music box that plays when I press it')) && /kit\.ladder/.test(of('a lighthouse I can climb')), 'what it lacks is not told');
    eq([of('a flock of flying geese'), of('a red house'), of('make me a horse to ride in the sun', { does: { drives: {} } }), of('a gate that opens when I touch it', { does: { answers: { how: 'opens' } } }), of('a lighthouse I can climb', { recipe: { makes: [{}], ladders: [{}] } }), of('one that hums when I touch it', { text: "if (me.pressed === 'touch') hum();" })], ['', '', '', '', '', '']);
    heard.length = asked.length = 0;
    lines.push(said('A carpet.'), does('make', { id: 'rug', name: 'the rug', x: 20, z: 26, yaw: 0, code: POST }), said('DONE'));
    page.say('Make me a flying carpet from a post');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    check(/nobody can get on it: call put \{id: 'rug', does: \{drives: \{how: 'fly'\}\}\}/.test(JSON.stringify(asked.at(-1).context.messages)), JSON.stringify(asked.at(-1).context.messages.at(-1)).slice(0, 600));
    await host.undo();
});

await test('one is made, and the rest are copies of it', async () => {
    heard.length = asked.length = 0;
    lines.push(said('More posts.'), does('copy', { id: 'post', places: [{ x: 15, z: 20 }, { x: 16, z: 24, yaw: 1 }] }), does('copy', { id: 'past', places: [{ x: 15, z: 20 }] }), said('There.'));
    page.say('More of them');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    const { post, post2, post3 } = host.things;
    eq([post2.text, post3.text, post2.yaw, post3.x, post3.yaw], [post.text, post.text, post.yaw, 16, 1]);
    check(/There now: post2, post3\./.test(asked[2].context.messages.at(-1).content[0].text), asked[2].context.messages.at(-1).content[0].text);
    check(/there is no past/.test(asked[3].context.messages.at(-1).content[0].text));
    // What is changed in one is changed in all that are the same, unless only that one is meant.
    asked.length = heard.length = 0;
    lines.push(said('Iron.'), does('edit', { id: 'post', find: 'export function look(kit) {', replace: 'export function look(kit) { /* iron */' }), does('edit', { id: 'post2', find: '/* iron */', replace: '/* tin */', alone: true }), said('Done.'));
    page.say('Of iron');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    check(/Changed as it is, having had the same code: post2, post3\./.test(asked[2].context.messages.at(-1).content[0].text), asked[2].context.messages.at(-1).content[0].text);
    check(/iron/.test(host.things.post.text) && /iron/.test(host.things.post3.text) && /tin/.test(host.things.post2.text), 'two of iron, one of tin');
    // They are set out in a ring, all in one change, each facing its middle.
    asked.length = heard.length = 0;
    lines.push(said('A ring.'), does('arrange', { ids: ['post', 'post2', 'post3'], shape: 'ring', x: 16, z: 22 }), said('Done.'));
    page.say('In a ring');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    check(/Set out in a ring: post at/.test(asked[2].context.messages.at(-1).content[0].text), asked[2].context.messages.at(-1).content[0].text);
    const ring = ['post', 'post2', 'post3'].map((i) => host.things[i]), apart = ring.map((p) => Math.hypot(p.x - 16, p.z - 22));
    check(apart.every((d) => Math.abs(d - apart[0]) < 0.05 && d > 0.5), JSON.stringify(apart));
    check(ring.every((p) => Math.abs(Math.sin((p.yaw - Math.atan2(16 - p.x, 22 - p.z)) / 2)) < 0.01), 'facing in');
    await host.undo();
    eq(host.things.post3.x, 16, 'and undone at once');
    // (The copies were put there as one change, and are taken back as one.)
    for (let i = 0; i < 4; i++) await host.undo();
    check(host.things.post3, 'the copies are there yet');
    await host.undo();
    check(!host.things.post2 && !host.things.post3, 'both are gone');
    check(!host.things.post2 && !host.things.post3);
});

await test('what is done is not told again, but what went wrong is, and what they must know', async () => {
    const rain = () => does('weather', { fall: 'clear' });
    for (const [steps, want] of [
        [[rain(), said('DONE')], []],
        [[rain(), said('The sky is clear, just as you wanted.')], []],
        [[rain(), said('DONE\nSAY: It bites, so keep off.')], ['It bites, so keep off.']],
        [[rain(), does('look', { id: 'nothing' }), said('I could not find it.')], ['I could not find it.']],
        // Having done nothing of what it said it would, it is sent back to it, once.
        [[does('look', { id: 'post' }), said('DONE'), rain(), said('DONE')], []],
        [[said('DONE'), said('SAY: It is so already.')], ['It is so already.']],
        [[said('DONE'), said('DONE')], []],
    ]) {
        heard.length = 0;
        lines.push(said('DO: I shall see to it.'), ...steps);
        page.say('See to the post');
        await until(() => heard.some((x) => x.idle), 'the keeper to be done');
        eq([says(), lines.length], [['I shall see to it.', ...want], 0], JSON.stringify(want));
    }
});

/** A reply that is being written till `end(reply)`; it rests for talk, as the model does. */
const long = () => {
    const l = { rests: 0, began: false };
    l.line = (emit, opts) => new Promise((yes) => {
        l.began = true;
        l.end = yes;
        opts.signal?.addEventListener('abort', () => yes({ ...said(''), stopReason: 'aborted' }));
        opts.pause.holds(async () => { l.rests++; l.resting = true; await opts.pause.rest(); l.resting = false; });
    });
    return l;
};
const aside = (id) => ({ id, name: `the ${id}`, x: id === 'cairn' ? 14 : 17, z: 22, yaw: 0, code: POST });

await test('mere talk is answered, once, and nothing comes of it', async () => {
    heard.length = asked.length = log.length = 0;
    lines.push(said('TALK: I hear you well.'));
    page.say('Does this work?');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    eq([says(), asked.length, lines.length], [['I hear you well.'], 1, 0]);
});

await test('what was only talked of though it was asked for is done all the same', async () => {
    heard.length = asked.length = 0;
    lines.push(said('TALK: A pole, coming right up.'), said('YES'), does('make', aside('pole')), said('There it stands.'));
    page.say('Have a pole put here.');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    eq([says(), Boolean(host.things.pole)], [['A pole, coming right up.'], true]);
    await host.undo();
    // Nothing having been asked for, nothing is done, whatever was answered.
    heard.length = asked.length = 0;
    lines.push(said('TALK: It is, and I shall make it more so.'), said('NO'));
    page.say('It is beautiful out here.');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    eq([says(), asked.length, lines.length], [['It is, and I shall make it more so.'], 2, 0]);
    check(!/more so/.test(asked[1].context.messages.at(-1).content), 'its own answer is not asked about');
});

await test('spoken to at work, it answers that alone, and goes on with the work', async () => {
    heard.length = asked.length = 0;
    const work = long();
    lines.push(said('DO: A cairn, then.'), work.line);
    page.say('Make a cairn');
    await until(() => work.began, 'it to be at work');
    // Talk: answered while the work rests, which is not begun again.
    lines.push(said('TALK: The stream is called the Wend.'));
    page.say('What is the stream called?');
    await until(() => says().length === 2, 'an answer');
    eq(says(), ['A cairn, then.', 'The stream is called the Wend.']);
    await until(() => !work.resting, 'the work to go on');
    check(work.rests === 1 && !heard.some((x) => x.idle) && !host.things.cairn, 'it rested once, and is still at work');
    const talk = asked.at(-1).context;
    check(/still at work on "Make a cairn"/.test(talk.messages.at(-1).content) && talk.messages[talk.keeps - 1].content.includes('Now do it'), 'it knows what it is at, and keeps its place there');
    // Something more: answered now, made after, and not answered again.
    lines.push(said('DO: And a pole, after.'));
    page.say('And a pole');
    await until(() => says().length === 3, 'an answer to that too');
    lines.push(said('There is your cairn.'), does('make', aside('pole')), said('And there the pole.'));
    work.end(does('make', aside('cairn')));
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    check(host.things.cairn && host.things.pole, 'both are there');
    eq(says(), ['A cairn, then.', 'The stream is called the Wend.', 'And a pole, after.'], 'each is answered once, and what is past is let be');
    eq(asked.at(-1).context.messages.filter((x) => x.role === 'user' && /What is the stream called/.test(x.content)).length, 1, 'what was talked of is remembered, once');
    await host.undo();
    await host.undo();
});

await test('what is taken back is left, and the other thing made', async () => {
    heard.length = asked.length = 0;
    const work = long();
    lines.push(said('DO: A cairn.'), work.line);
    page.say('Make a cairn');
    await until(() => work.began, 'it to be at work');
    lines.push(said('INSTEAD: A pole it is.'), does('make', aside('pole')), said('It stands.'));
    page.say('No, a pole instead');
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    check(host.things.pole && !host.things.cairn, 'the pole alone');
    eq(says(), ['A cairn.', 'A pole it is.']);
    check(heard.some((x) => x.leaves), 'its sketch is let go');
    // Told to stop, and by the key, it does, and waits for nothing more.
    for (const how of ['said', 'key']) {
        heard.length = 0;
        const more = long();
        lines.push(said('DO: More.'), more.line);
        page.say('More');
        await until(() => more.began, 'it to be at work');
        if (how === 'said') { lines.push(said('STOP: I leave it.')); page.say('Stop that'); } else page.stop();
        await until(() => heard.some((x) => x.idle), 'it to stop');
        eq([says(), keeper.busy], [['More.', how === 'said' ? 'I leave it.' : 'I have stopped.'], false]);
    }
    check(!log.some((e) => e.step === 'fell'), JSON.stringify(log.find((e) => e.step === 'fell')));
    await host.undo();
});

/** The keeper's answers to what it did for `text`, by `steps`. */
const served = async (text, ...steps) => {
    heard.length = asked.length = 0;
    lines.push(said('DO: So be it.'), ...steps.map(([name, args]) => does(name, args)), said('There.'));
    page.say(text);
    await until(() => heard.some((x) => x.idle), 'the keeper to be done');
    return asked.at(-1).context.messages.filter((x) => x.role === 'toolResult').slice(-steps.length).map((x) => x.content[0].text);
};

await test('ready-made things are put there, hitched, and changed by what is to be otherwise', async () => {
    page.here({ at: [25, 20], yaw: 0, gaze: [25, 0, 12] });
    await until(() => hub.visitor.at[0] === 25, 'the visitor to be there');
    const [horse, cart, none] = await served('A white horse and a cart', ['put', { id: 'horse', kind: 'horse', options: { tint: [0.9, 0.9, 0.88] } }], ['put', { id: 'cart', kind: 'cart', does: { pulled: { by: 'horse' } } }], ['put', { id: 'sled', kind: 'cart', does: { pulled: { by: 'ox', shaft: 0 } } }]);
    check(/the horse \(horse\) is in the valley now/.test(horse) && /the cart \(cart\) is in the valley now/.test(cart), `${horse} ${cart}`);
    check(/there is no ox in the valley yet/.test(none) && /pulled's shaft was left as usual/.test(none), none);
    await host.change({ thing: 'sled', put: null });
    const { horse: h, cart: c } = host.things;
    eq([h.kind, h.x, h.z, c.does.pulled.by, c.does.drives.how], ['horse', 25, 12, 'horse', 'roll']);
    const [black, hand, bad] = await served('Make it black, and have it follow me', ['put', { id: 'horse', options: { tint: [0.1, 0.1, 0.1] }, does: { follows: {} } }], ['put', { id: 'post', does: { opens: {} } }], ['put', { id: 'post', options: { high: 2 } }]);
    check(/is changed/.test(black) && /is changed/.test(hand) && /written by hand/.test(bad), `${black} ${hand} ${bad}`);
    eq([host.things.horse.options.tint[0], Object.keys(host.things.horse.does), host.things.horse.x], [0.1, ['drives', 'follows'], 25]);
    check(/0\.1,0\.1,0\.1/.test(host.things.horse.text) && /grazes/.test(h.text) === false, 'its look is written anew');
});

await test('who sits round a fire has a seat of their own there, wherever on it they were said to be', async () => {
    const sits = (id, at) => ['put', { id, kind: 'villager', does: { sits: { on: 'camp', ...at } } }];
    const [, ...told] = await served('A fire with three round it', ['put', { id: 'camp', kind: 'campfire' }], sits('ann', { at: [-1.3, 0.5, 0] }), sits('ben', { at: 'by it' }), sits('cat', {}));
    check(told.every((t, i) => new RegExp(`it sits on the campfire, in its seat ${i + 1}`).test(t) && /It is as it should be/.test(t)), told.join(' | '));
    for (const id of ['ann', 'ben', 'cat', 'camp']) await host.change({ thing: id, put: null });
    for (let i = 0; i < 8; i++) await host.undo();
});

await test('the stream is made broader and a mountain raised', async () => {
    const [broad, hill, flat, none] = await served('A mountain, and a river', ['land', { what: 'stream', width: 9 }], ['land', { what: 'hill', high: 40 }], ['land', { what: 'hill', x: 200, z: 10, high: 30 }], ['land', { what: 'stream', width: 90 }]);
    check(/The stream is (8|9)/.test(broad) && /It is there/.test(hill) && /It is there/.test(flat) && /a number from 1 to 18/.test(none), [broad, hill, flat, none].join(' | '));
    eq(host.course.length, 3);
    const { x, z, wide } = host.course[1], { at } = hub.visitor;
    check(Math.hypot(x - at[0], z - at[1]) > wide, `nobody stands on the mountain: ${JSON.stringify([host.course[1], at])}`);
    const [near] = await served('One right there', ['land', { what: 'hill', x: at[0] + 10, z: at[1], high: 60, wide: 80 }]);
    const last = host.course.at(-1);
    check(/It is there/.test(near) && last.x - at[0] > 80 && Math.abs(last.z - at[1]) < 1, `it is farther off, the same way: ${JSON.stringify(last)}`);
    await host.undo();
    await until(() => page.course.length === 3, 'the page to have it');
    for (let i = 0; i < 3; i++) await host.undo();
    eq(host.course.length, 0);
});

await test('a visitor is made something, and drives; only the one who asked', async () => {
    const selves = [], other = await joinWorld(url), others = [];
    page.onSelf = (s) => selves.push(s);
    other.onSelf = (s) => others.push(s);
    other.here({ at: [0, 0], yaw: 0, gaze: null });
    const [wolf, on, self, no] = await served('Make me a wolf', ['player', { as: 'wolf' }], ['player', { on: 'cart', speed: 4, how: 'ride' }], ['player', { as: 'self', how: 'fly' }], ['player', { as: 'unheard' }]);
    check(/They are the wolf now/.test(wolf) && /drive it/.test(on) && /themselves again/.test(self) && /no unheard/.test(no), [wolf, on, self, no].join(' '));
    await until(() => selves.length === 3, 'the page to be told');
    eq([selves.map((s) => [s.as, s.on, s.how, s.speed]), others.length, Boolean(host.things.wolf)], [[['wolf', null, null, null], [null, 'cart', null, 4], [null, null, 'fly', null]], 0, true]);
    page.here({ at: [40, 30], yaw: 0, gaze: null, self: { as: 'wolf' }, driven: { wolf: { x: 40, y: 1, z: 30, yaw: 0, going: 2, turn: 0, air: null }, horse: { x: NaN } } });
    await until(() => host.world.things.wolf.x === 40, 'the world to have it there');
    check(Number.isFinite(host.world.things.horse.x), 'what is no place is not heeded');
    lines.push(said('TALK: A wolf.'));
    heard.length = 0;
    page.say('What am I?');
    await until(() => heard.some((x) => x.idle), 'an answer');
    check(/They are the wolf \(wolf\) now/.test(asked.at(-1).context.messages.at(-2).content), asked.at(-1).context.messages.at(-2).content);
    other.close();
    for (const id of ['wolf', 'cart', 'horse']) await host.change({ thing: id, put: null });
    for (let i = 0; i < 10; i++) await host.undo();
});

await test('what one page casts, the world and every other page have', async () => {
    const other = await joinWorld(url), has = (w) => w.world.casts?.some((c) => c.id === 'k1' && c.spell === 'bolt' && c.met);
    page.cast({ spell: 'bolt', from: [0, 30, 0], to: [4, 30, 0], power: 2, key: 'k1' });
    page.cast({ spell: 'no such', to: [0, 0, 0] });
    await until(() => has(host) && has(page) && has(other), 'the bolt to be everywhere');
    eq([other.world.casts.length, other.world.casts[0].power], [1, 2]);
    other.close();
});

await test('a page undoes it, and one that comes back finds it as it is', async () => {
    eq((await page.undo()).says, 'the post was changed');
    const again = await joinWorld(url);
    eq(again.recipes.post.makes.length, 1);
    again.close();
});
check(PROMPT.length < 36000, `the keeper's instructions are ${PROMPT.length} characters`);
clearInterval(ticking);
page.close();
hub.close();
host.close();
done('valley: at a server');
