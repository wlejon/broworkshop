// creatures.js — the animals of a farm, a street or a park in the round (solid.js), each a thing for gather() (group.js) as
// furniture is, by its kind and what it is doing.
//
//   { called: 'rex', ...creature('dog', { doing: 'sleep' }), at: [0.8, 4.2], face: 0.9 }        // looks go to paintGroup(): it.looks
//   creature('hen', { doing: 'eat' });   creature('horse', { doing: 'run', coat: '#3a2a24' });
//
// In metres, from the ground under its middle, facing us. A dog or a cat is beast() of animals.js. Names of parts are
// 'coat', and as the kind has them 'ear', 'mark', 'head', 'mane', 'hoof', 'horn', 'nose', 'eye', 'wing', 'tail', 'comb', 'beak', 'leg'.
// `seat` is how high its back is, for who rides it.
import { ball, limb, posed, reach } from '/lib/paint/solid.js';
import { beast } from '/lib/paint/animals.js';
import { between } from '/lib/paint/palette.js';
import { chance } from '/lib/draw/line.js';

const both = (make) => [-1, 1].flatMap(make), add = (a, b) => a.map((v, i) => v + b[i]);
export const DOING = ['stand', 'walk', 'run', 'eat', 'sit', 'lie', 'sleep', 'swim', 'fly'];

/**
 * Four-legged kinds: `high` at the shoulder, `long` in the body, `thick` its radius, `leg` that of a foot; `neck` [long, how steeply up], `head` [long, radius],
 * `ears` [long, how far out], `tail` [long, radius], `horns` [long, back]; a dog and a cat have their shape from beast(). `coats` are colours to choose from, dark hoofs unless told.
 */
export const FOUR = {
    dog: { high: 0.56, long: 0.62, thick: 0.13, coats: ['#a8713f', '#5a4030', '#b98a52', '#3b3433'], paw: true },
    cat: { high: 0.27, long: 0.36, thick: 0.075, coats: ['#c98a4c', '#6b655f', '#3a3436', '#dccfb8'], paw: true },
    horse: { high: 1.5, long: 1.5, thick: 0.29, leg: 0.05, neck: [0.72, 0.85], head: [0.5, 0.11], ears: [0.13, 0.12], tail: [0.75, 0.055], mane: true, coats: ['#8a5434', '#5b3a2a', '#b98a5a', '#cfc8bc'], hair: ['#2e2222', '#2a1e1c', '#e6d6b0', '#8b8580'] },
    donkey: { high: 1.05, long: 1.1, thick: 0.23, leg: 0.04, neck: [0.46, 0.7], head: [0.4, 0.095], ears: [0.26, 0.2], tail: [0.45, 0.022], mane: true, coats: ['#8f857c', '#6f625a'], hair: ['#4a403c', '#3a302c'] },
    cow: { high: 1.35, long: 1.65, thick: 0.36, leg: 0.055, neck: [0.5, 0.25], head: [0.42, 0.13], ears: [0.17, 0.95], tail: [0.85, 0.024], horns: [0.2, 0.1], marks: true, udder: true, coats: ['#efe6d6', '#a5623a', '#e8dcc6'], mark: ['#3a2f2e', '#e8dcc6', '#8a4a2e'] },
    sheep: { high: 0.7, long: 0.85, thick: 0.25, leg: 0.03, neck: [0.2, 0.5], head: [0.21, 0.065], ears: [0.1, 0.95], tail: [0.14, 0.03], wool: true, coats: ['#e6dcc6', '#d8cdb8'], face: ['#4a403c', '#cdbda4'] },
    goat: { high: 0.74, long: 0.82, thick: 0.19, leg: 0.028, neck: [0.32, 0.85], head: [0.22, 0.062], ears: [0.12, 0.8], tail: [0.13, 0.025], horns: [0.24, 0.8], beard: true, coats: ['#d9cfbd', '#8d6a4c', '#5c5150'] },
    pig: { high: 0.72, long: 1.05, thick: 0.27, leg: 0.045, neck: [0.12, 0.1], head: [0.26, 0.12], ears: [0.14, 0.5], tail: [0.12, 0.012], coats: ['#dba79a', '#c99384'] },
    rabbit: { high: 0.17, long: 0.24, thick: 0.075, leg: 0.016, neck: [0.05, 0.7], head: [0.06, 0.042], ears: [0.11, 0.15], tail: [0.03, 0.025], coats: ['#a08a70', '#d8cfc0', '#6f625a'], paw: true },
};
/** Birds: `high` to the crown, `body` its radii [wide, high, long], `neck` radius, `up` how much of its height is leg. */
export const BIRDS = {
    hen: { high: 0.42, body: [0.105, 0.115, 0.16], neck: 0.04, up: 0.24, comb: true, tail: 0.15, coats: ['#b5683a', '#e8dcc4', '#4a3b38'] }, rooster: { high: 0.56, body: [0.115, 0.13, 0.17], neck: 0.05, up: 0.26, comb: true, tail: 0.3, coats: ['#a8482c', '#c98336'] },
    duck: { high: 0.36, body: [0.1, 0.09, 0.19], neck: 0.035, up: 0.16, tail: 0.07, bill: true, coats: ['#a89680', '#efe8da'], face: ['#3f6248', '#efe8da'] }, goose: { high: 0.8, body: [0.16, 0.16, 0.29], neck: 0.045, up: 0.18, tail: 0.1, bill: true, coats: ['#efeae0', '#a89f94'] },
    pigeon: { high: 0.27, body: [0.06, 0.065, 0.115], neck: 0.03, up: 0.17, tail: 0.1, coats: ['#8b919c', '#a7a9ae'] }, gull: { high: 0.38, body: [0.075, 0.08, 0.16], neck: 0.035, up: 0.2, tail: 0.1, coats: ['#f0efe9'], wings: ['#a3adb5'] }, bird: { high: 0.15, body: [0.034, 0.036, 0.058], neck: 0.02, up: 0.2, tail: 0.055, coats: ['#7a5c44', '#5f6f84'] },
};
/** The words for them, and for several. */
export const ANIMALS = { ...Object.fromEntries([...Object.keys(FOUR), ...Object.keys(BIRDS)].map((k) => [k, k])), puppy: 'dog', kitten: 'cat', pony: 'horse', foal: 'horse', calf: 'cow', lamb: 'sheep', ewe: 'sheep', chicken: 'hen', cockerel: 'rooster', dove: 'pigeon', seagull: 'gull', sparrow: 'bird', robin: 'bird', piglet: 'pig', gosling: 'goose', duckling: 'duck', chick: 'hen' };
export const HERDS = { puppies: 'puppy', ponies: 'pony', calves: 'calf', geese: 'goose', sheep: 'sheep', cattle: 'cow' };
/** The words for young ones (and a pony), and how large each is beside one grown. */
export const SMALL = { puppy: 0.6, kitten: 0.6, pony: 0.8, foal: 0.66, calf: 0.62, lamb: 0.6, piglet: 0.45, gosling: 0.36, duckling: 0.45, chick: 0.35 }, DOWN = { gosling: '#d6bb68', duckling: '#e0bf58', chick: '#ecca62' };
/** What an animal is doing, from words; 'stand' when they say nothing of it. */
export const animalDoing = (said, otherwise = 'stand') => [['sleep', /\b(a?sleep(s|ing)?|doz(es|ing)|naps?|napping|curled up)\b/], ['lie', /\b(l(ies|ying|ay)|rest(s|ing)?)\b/], ['sit', /\bsit(s|ting)?\b/], ['run', /\b(run(s|ning)?|chas(es|ing)|gallop(s|ing)?|play(s|ing)?|bound(s|ing)?)\b/], ['eat', /\b(eat(s|ing)?|graz(es|ing)|peck(s|ing)?|feed(s|ing)?|drink(s|ing)?|sniff(s|ing)?)\b/], ['swim', /\b(swim(s|ming)?|float(s|ing)?|paddl(es|ing))\b/], ['fly', /\b(fl(y|ies|ying)|soar(s|ing)?|circl(es|ing))\b/], ['walk', /\b(walk(s|ing)?|stroll(s|ing)?|trot(s|ting)?|wander(s|ing)?|follow(s|ing)?)\b/]].find(([, re]) => re.test(said))?.[0] ?? otherwise;
/** Every word animalDoing() knows, and those that say nothing a picture can show of them: what is left of `said` without them. */
export const animalUnread = (said) => said.replace(/\b(a?sleep(s|ing)?|doz(es|ing)|naps?|napping|curled up|l(ies|ying|ay)|rest(s|ing)?|sit(s|ting)?|stand(s|ing)?|run(s|ning)?|chas(es|ing)|gallop(s|ing)?|play(s|ing)?|bound(s|ing)?|eat(s|ing)?|graz(es|ing)|peck(s|ing)?|feed(s|ing)?|drink(s|ing)?|sniff(s|ing)?|swim(s|ming)?|float(s|ing)?|paddl(es|ing)|fl(y|ies|ying)|soar(s|ing)?|circl(es|ing)|walk(s|ing)?|stroll(s|ing)?|trot(s|ting)?|wander(s|ing)?|follow(s|ing)?|wait(s|ing)?|watch(es|ing)?|look(s|ing)?|old|young|little|small|big|up|down|on|at|in|the|a|an|its?|with|of|and|is|are|by|after|out|off|from)\b/g, ' ').split(' ').filter(Boolean);

/**
 * One animal: { thing, looks, kind, doing }. `kind` is a word of ANIMALS; `coat` a colour of its own; `seed` chooses among its kind's; `look` [yaw, pitch] turns its head;
 * `scarf` is the colour of one round its neck, to know it by. What has hoofs does not sit: it lies with its head up, and `doing` says so.
 */
export function creature(word, { doing = 'stand', coat = null, seed = 1, look = [0, 0], scale = 1, scarf = null } = {}) {
    const kind = ANIMALS[word];
    if (!kind) throw new TypeError(`no animal '${word}'; there are ${Object.keys(ANIMALS).join(', ')}`);
    if (!DOING.includes(doing)) throw new TypeError(`an animal does not '${doing}'; it can ${DOING.join(', ')}`);
    const own = FOUR[kind] ?? BIRDS[kind];
    if (doing === 'sit' && FOUR[kind] && !own.paw) doing = 'lie';
    coat ??= DOWN[word] ?? null;
    const k = (SMALL[word] ?? 1) * scale, n = Math.floor(chance(seed, 7) * own.coats.length), body = coat ?? own.coats[n], of = (list, other) => (list ? list[n % list.length] : other);
    let made;
    if (FOUR[kind]) { const pose = doing === 'swim' || doing === 'fly' ? 'stand' : doing; made = kind === 'dog' || kind === 'cat' ? tame(kind, own, pose, look) : fourLegs(own, pose, look); }
    else made = bird(own, doing === 'lie' ? 'sit' : doing, look);
    if (scarf) made.parts.push(band(...made.neck));
    const looks = { coat: body, scarf, ear: between([body, '#2a1e1a'], kind === 'dog' ? 0.38 : 0.12), mark: of(own.mark, '#efe6d6'), head: of(own.face, body), mane: of(own.hair, '#2e2222'), hoof: own.paw ? body : '#3a302c', horn: '#cbb992', nose: kind === 'pig' ? '#c98478' : '#3a2f2e', eye: '#17120f', wing: of(own.wings, coat ?? own.coats[(n + (own.coats.length > 2 ? 0 : 1)) % own.coats.length]), tail: kind === 'rooster' ? '#2f4a44' : body, comb: '#c23a2e', beak: '#d99a3a', leg: '#c98f3a', beard: '#e6dcc8' };
    const names = new Set(made.parts.map((q) => q.name));
    return { kind, doing, thing: { parts: posed(made.parts, { scale: k }), to: (q) => q.slice(0, 3), size: k, ...(made.seat ? { seat: made.seat * k } : {}), ...(made.strokes ? { strokes: made.strokes } : {}), animal: kind }, looks: Object.fromEntries(Object.entries(looks).filter(([name]) => names.has(name))) };
}

/** A band of cloth round a neck that goes from `a` to `b` and is `r` thick there. */
function band(a, b, r) {
    const l = Math.hypot(...b.map((v, i) => v - a[i])) || 1, d = b.map((v, i) => (v - a[i]) / l), h = Math.hypot(d[1], d[2]) || 1, u = [0, d[2] / h, -d[1] / h], v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    return limb(Array.from({ length: 13 }, (_, i) => { const t = i / 12 * Math.PI * 2; return [...a.map((p, e) => p + (b[e] - p) * 0.6 + (u[e] * Math.cos(t) + v[e] * Math.sin(t)) * r * 0.95), r * 0.36]; }), { name: 'scarf', blend: 0.004 });
}

/** beast() of animals.js, in metres and with the names used here. */
function tame(kind, own, doing, look) {
    const b = beast({ kind, pose: doing, look: [look[0], look[1], 0] }), name = { fur: 'coat', 'fur head': 'coat', 'fur ear': 'ear', nose: 'nose' }, eye = { name: 'eye', blend: 0.001 };
    const eyes = doing === 'sleep' ? b.marks.lids.map((l) => limb(l.map((q) => [...q, 0.011]), eye)) : b.marks.eyes.map((e) => ball(e, 0.026 * Math.sqrt(b.eyesBig), eye));
    // A short coat is smooth: finer, longer strokes than wool has, and along the body and the legs, for across them they are stripes.
    return { parts: posed([...b.parts.map((q) => ({ ...q, name: name[q.name] })), ...eyes], { scale: own.high }), neck: [b.marks.chest.map((v) => v * own.high), b.marks.neck.map((v) => v * own.high), 0.135 * own.high], strokes: { coat: { fine: 0.62, length: 4.5, lengthwise: true } } };
}

function fourLegs(k, doing, [yaw, pitch]) {
    const { high: H, thick: r, leg: f } = k, L = k.long / 2, low = doing === 'lie' || doing === 'sleep', sit = doing === 'sit', run = doing === 'run', coat = (blend = r * 0.4) => ({ name: 'coat', blend }), head = (blend = 0.02) => ({ name: k.wool ? 'head' : 'coat', blend });
    // The back: level, or down on the ground, or its hind end down. A galloping one is stretched and off the ground.
    const lift = run ? H * 0.08 : 0, fore = [0, low ? -r * 0.95 : -(H - r) - lift, L * 0.72], hind = [0, low ? -r * 0.95 : sit ? -r * 1.15 : -(H - r * 1.05) - lift * 0.6, sit ? -L * 0.42 : -L * 0.74], mid = fore.map((v, i) => (v + hind[i]) / 2), parts = [];
    parts.push(limb([[...fore, r], [mid[0], mid[1] + (sit || low ? 0 : r * 0.12), mid[2], r * (k.udder && !low ? 1.08 : 0.97)], [...hind, r * 1.02]], coat()));
    if (k.wool) for (let i = 0; i < 22; i++) { const t = chance(i, 1), a = (chance(i, 2) - 0.5) * 4.4, at = fore.map((v, e) => hind[e] + (v - hind[e]) * (t * 1.2 - 0.1)); parts.push(ball([at[0] + Math.sin(a) * r * 0.72, at[1] - Math.cos(a) * r * 0.72, at[2]], r * (0.36 + 0.14 * chance(i, 3)), coat(r * 0.1))); }
    if (k.udder && !low) parts.push(ball([0, hind[1] + r * 0.95, hind[2] + L * 0.18], [r * 0.4, r * 0.32, r * 0.4], { name: 'nose', blend: 0.02 }));
    // Legs: each from its joint to where its foot is; fore legs bend forward at the knee, hind legs back at the hock.
    const stride = { walk: [0.2, -0.16, -0.2, 0.18], run: [0.62, 0.42, -0.5, -0.66] }[doing] ?? [0.03, -0.03, 0.04, -0.05];
    both((e) => {
        const i = e < 0 ? 0 : 1, w = r * 0.58;
        for (const [j, from] of [[0, fore], [2, hind]]) {
            const joint = [e * w, from[1] + r * 0.3, from[2] + (j ? -r * 0.1 : r * 0.1)], back = j > 0;
            if (low) { // The fore knees bent before the chest with the feet back under it; a haunch at the side, and its foot forward along the belly.
                const knee = back ? [e * r * 1.08, -f * 1.8, from[2] + r * 0.05] : [e * r * 0.6, -f * 2, from[2] + r * 1.25], foot = back ? [e * r * 1.3, -f * 1.1, from[2] + r * 1.5] : [e * r * 0.98, -f * 1.1, from[2] + r * 0.25];
                if (back) parts.push(ball([e * r * 0.78, -r * 0.62, from[2] + r * 0.35], [r * 0.42, r * 0.6, r * 0.75], coat(r * 0.08)), limb([[...knee, f * 1.7], [...foot, f]], coat(r * 0.06)));
                else parts.push(limb([[...joint, r * 0.42], [...knee, f * 1.8], [...foot, f]], coat(r * 0.08)));
                parts.push(ball(add(foot, [0, 0, f * (back ? 0.9 : -0.9)]), [f * 1.15, f, f * 1.6], { name: k.paw ? 'coat' : 'hoof', blend: f * 0.3 })); continue;
            }
            if (sit && back) { // Folded under it, the foot forward beside the body.
                const knee = [e * r * 1.02, -f * 2.6 - r * 0.2, from[2] + r * 1.15], foot = [e * r * 1.1, -f, from[2] + r * 1.75];
                parts.push(limb([[...joint, r * 0.62],[...knee, f * 1.7], [...foot, f]], coat(r * 0.25))); continue;
            }
            const swing = stride[j + i] * H, foot = [e * w * (run ? 0.8 : 1), run ? -f - H * 0.1 * (1 + i) : -f, joint[2] + swing], len = Math.hypot(...foot.map((v, q) => v - joint[q])), ok = Math.max(len / 2 * 1.03, (H - r) * 0.5), knee = reach(joint, foot, [ok, ok], [0, 0, back ? -1 : 1]);
            parts.push(limb([[...joint, back ? r * 0.56 : r * 0.42], [...knee, f * 1.5], [...foot, f]], coat(r * 0.3)), ball(add(foot, [0, 0, f * 0.7]), [f * 1.2, f, f * 1.7], { name: k.paw ? 'coat' : 'hoof', blend: f * 0.3 }));
        }
        return [];
    });
    // Neck and head. Eating, the neck goes down until the mouth is at the ground; asleep, the head lies on it.
    const [nl, up] = k.neck, [hl, hr] = k.head, from = [0, fore[1] - r * 0.3, fore[2] + r * 0.55], eats = doing === 'eat', sleeps = doing === 'sleep', a = run ? up * 0.6 : up;
    let end = add(from, [Math.sin(yaw) * nl * 0.3, -Math.sin(a) * nl, Math.cos(a) * nl]), nod = 0.55 + pitch;
    if (eats) { const drop = Math.min(nl * 0.96, Math.max(0, -from[1] - hl * 0.75)); end = add(from, [0, drop, Math.sqrt(Math.max(0, nl * nl - drop * drop))]); nod = 1.15; }
    // (A rabbit crops the grass before it with its head hardly lowered.)
    if (eats && k.paw) { end = add(from, [0, hr * 0.3, nl]); nod = 0.55; }
    // (Asleep the neck stays arched and the head hangs from it, muzzle on the ground: laid out straight, neck and head are one long snout.)
    if (sleeps) { nod = 0.9; end = [nl * 0.12, -(hl * 0.95 * Math.sin(nod) + hr * 0.8), from[2] + Math.max(nl * 0.8, r * 0.75)]; }
    const turn = sleeps ? 0.3 : yaw, go = (v) => { const [x, y, z] = v, c = Math.cos(nod), s = Math.sin(nod), y1 = y * c + z * s, z1 = z * c - y * s; return add(end, [x * Math.cos(turn) + z1 * Math.sin(turn), y1, z1 * Math.cos(turn) - x * Math.sin(turn)]); };
    parts.push(limb([[...from, r * 0.62], [...from.map((v, i) => (v + end[i]) / 2), r * 0.18 + hr * 0.72], [...end, hr * 0.95]], coat(r * 0.35)));
    parts.push(limb([[...go([0, 0, 0]), hr], [...go([0, hr * 0.15, hl * 0.5]), hr * 0.8], [...go([0, hr * 0.25, hl * 0.95]), hr * 0.6]], head(hr * 0.4)), ball(go([0, hr * 0.2, hl * 0.95 + hr * 0.42]), [hr * 0.4, hr * 0.3, hr * 0.26], { name: 'nose', blend: 0.004 }));
    const [el, out] = k.ears; both((e) => { parts.push(limb([[...go([e * hr * 0.6, -hr * 0.6, -hr * 0.1]), hr * 0.3], [...go([e * (hr * 0.6 + el * out * 0.55), -hr * 0.6 - el * (1 - out) * 0.6, -hr * 0.15]), hr * 0.32], [...go([e * (hr * 0.6 + el * out), -hr * 0.6 - el * (1 - out) + el * out * 0.2, -hr * 0.2]), hr * 0.1]], head(0.006)));
        parts.push(sleeps ? limb([[...go([e * hr * 0.93, -hr * 0.05, hl * 0.14]), hr * 0.09], [...go([e * hr * 0.9, hr * 0.06, hl * 0.36]), hr * 0.09]], { name: 'eye', blend: 0.001 }) : ball(go([e * hr * 0.84, -hr * 0.12, hl * 0.26]), hr * 0.21, { name: 'eye', blend: 0.001 }));
        if (k.horns) parts.push(limb([[...go([e * hr * 0.45, -hr * 0.85, 0]), hr * 0.2], [...go([e * (hr * 0.5 + k.horns[0] * 0.5 * (1 - k.horns[1])), -hr * 0.9 - k.horns[0] * 0.5, -k.horns[0] * k.horns[1] * 0.35]), hr * 0.15], [...go([e * (hr * 0.5 + k.horns[0] * 0.45 * (1 - k.horns[1])), -hr - k.horns[0] * 0.85, -k.horns[0] * k.horns[1]]), hr * 0.05]], { name: 'horn', blend: 0.004 })); return []; });
    if (k.beard) parts.push(limb([[...go([0, hr * 0.7, hl * 0.6]), hr * 0.3], [...go([0, hr * 2, hl * 0.6]), hr * 0.08]], { name: 'beard', blend: 0.01 }));
    if (k.mane) { const line = [0, 0.3, 0.6, 0.95].map((t) => [from[0] + (end[0] - from[0]) * t, from[1] + (end[1] - from[1]) * t - (r * 0.62 + (hr * 0.95 - r * 0.62) * t) * 0.72, from[2] + (end[2] - from[2]) * t - r * 0.32 * (1 - t) - hr * 0.6, hr * 0.42]); parts.push(limb(line, { name: 'mane', blend: 0.03 }), limb([[...go([0, -hr * 0.85, -hr * 0.2]), hr * 0.3], [...go([hr * 0.2, -hr * 0.8, hl * 0.3]), hr * 0.16]], { name: 'mane', blend: 0.03 })); }
    // Patches stand a little out of the coat, or none of them would be seen.
    if (k.marks) for (const [e, y, z, s] of [[-1, -0.35, 0.5, 0.62], [1, -0.3, 0.1, 0.74], [-1, -0.2, -0.75, 0.6], [1, -0.4, -0.95, 0.46], [-1, 0.2, 0, 0.4]]) parts.push(ball([e * r * 0.62, mid[1] + y * r, mid[2] + z * L * 0.85], [r * 0.46, r * s, r * s * 1.1], { name: 'mark', blend: 0.05 }));
    const [tl, tr] = k.tail, root = add(hind, [0, -r * 0.5, -r * 0.85]), way = low ? [0.5, 0.9, -0.15] : run ? [0.05, 0.1, -1] : k.paw ? [0.05, -0.55, -0.7] : [0.03, 1, -0.22];
    parts.push(limb([0, 0.5, 1].map((t) => { const at = add(root, way.map((v, i) => v * tl * t * (i === 1 && low ? 0.3 : 1))); return [at[0], Math.min(at[1], -tr), at[2], tr * (k.mane ? 0.7 + 0.8 * Math.sin(t * 2.6) : 1 - 0.3 * t)]; }), { name: k.mane ? 'mane' : 'coat', blend: 0.02 }));
    return { parts, seat: low ? 0 : H + lift, neck: [from, end, r * 0.2 + hr * 0.7] };
}

function bird(k, doing, [yaw]) {
    const { high: H, body: [bw, bh, bl], neck: nr } = k, still = ['sit', 'sleep', 'swim'].includes(doing), fly = doing === 'fly', eats = doing === 'eat', leg = still || fly ? 0 : H * k.up, y = doing === 'swim' ? -bh * 0.45 : -(leg + bh * 0.92), tip = eats ? 0.42 : -0.18, parts = [], coat = (blend = 0.02) => ({ name: 'coat', blend });
    const at = (v) => { const c = Math.cos(tip), s = Math.sin(tip); return [v[0], y + v[1] * c + v[2] * s, v[2] * c - v[1] * s]; };
    parts.push(ball([0, y, 0], [bw, bh, bl], { ...coat(), turn: [0, tip, 0] }), ball(at([0, -bh * 0.05, bl * 0.55]), [bw * 0.8, bh * 0.85, bl * 0.5], coat(0.03)));
    // (Asleep the neck rises from the breast and bends over backward, and the head lies turned about on the back, its bill going into the wing.)
    const sleeps = doing === 'sleep', bend = [0, y - bh * 1.05 - nr * 1.6, bl * 0.6];
    if (sleeps) yaw = 2.7;
    const root = at([0, -bh * 0.45, bl * 0.72]), headAt = eats ? [0, -nr * 1.4, bl * 1.55] : sleeps ? [nr * 0.5, y - bh * 0.98 - nr * 1.05, bl * 0.14] : [Math.sin(yaw) * nr, fly ? y - bh * 0.3 : Math.min(-H + nr * 1.2 + (still ? H * k.up : 0), y - bh * 1.1), bl * (fly ? 1.5 : 0.95)], f = Math.sin(yaw), g = Math.cos(yaw), on = (x, v, z) => add(headAt, [x * g + z * f, v, z * g - x * f]), hn = k.bill && k.coats.length > 1 ? 'head' : 'coat';
    parts.push(limb([[...root, nr * 1.7], ...(sleeps ? [[0, bend[1] + nr * 0.7, bl * 0.8, nr * 1.1], [...bend, nr], [0, bend[1] + nr * 0.1, bl * 0.36, nr]] : [[...root.map((v, i) => (v + headAt[i]) / 2 + (i === 2 ? nr * 0.6 : 0)), nr * 1.02]]), [...headAt, nr * 1.05]], coat(sleeps ? 0.006 : 0.025)), ball(headAt, [nr * 1.05, nr * 1.08, nr * 1.25], { name: hn, blend: 0.005 }));
    const down = eats ? nr * 0.8 : sleeps ? nr * 0.45 : 0; // (Asleep, its eyes are lines.)
    parts.push(k.bill ? limb([[...on(0, nr * 0.2 + down * 0.4, nr * 1), nr * 0.42], [...on(0, nr * 0.4 + down, nr * 2.3), nr * 0.36]], { name: 'beak', blend: 0.004 }) : limb([[...on(0, nr * 0.15 + down * 0.4, nr), nr * 0.34], [...on(0, nr * 0.4 + down, nr * 1.9), nr * 0.06]], { name: 'beak', blend: 0.003 }));
    both((e) => { parts.push(ball(on(e * nr * 0.86, -nr * 0.2, nr * 0.55), doing === 'sleep' ? [nr * 0.2, nr * 0.08, nr * 0.26] : nr * 0.2, { name: 'eye', blend: 0.001 })); return []; });
    if (k.comb) parts.push(...[-0.5, 0.1, 0.7].map((t) => ball(on(0, -nr * 1.25, nr * t), [nr * 0.2, nr * 0.55, nr * 0.38], { name: 'comb', blend: 0.004 })), ball(on(0, nr * 1.15, nr * 0.95), [nr * 0.24, nr * 0.55, nr * 0.3], { name: 'comb', blend: 0.004 }));
    const back = at([0, -bh * 0.3, -bl * 0.8]), rise = k.comb ? 0.85 : 0.1;
    parts.push(limb([[...back, bh * 0.5], [...add(back, [0, -k.tail * rise * 0.7, -k.tail * 0.5]), bh * 0.4], [...add(back, [0, -k.tail * rise, -k.tail]), bh * 0.14]], { name: 'tail', blend: 0.02 }));
    if (fly) both((e) => { parts.push(limb([[e * bw * 0.5, y - bh * 0.5, bl * 0.3, bh * 0.4], [e * bl * 1.7, y - bh * 2.6, bl * 0.35, bh * 0.3], [e * bl * 3.4, y - bh * 1.7, -bl * 0.3, bh * 0.1]], { name: 'wing', blend: 0.01 }), limb([[e * bw * 0.6, y - bh * 0.3, -bl * 0.2, bh * 0.3], [e * bl * 1.6, y - bh * 2.2, -bl * 0.15, bh * 0.2]], { name: 'wing', blend: 0.02 })); return []; });
    else parts.push(...both((e) => ball(at([e * bw * 0.72, -bh * 0.05, -bl * 0.12]), [bw * 0.38, bh * 0.66, bl * 0.72], { name: 'wing', blend: 0.01, turn: [0, tip, 0] })));
    if (leg) both((e) => { const step = doing === 'run' || doing === 'walk' ? e * H * (doing === 'run' ? 0.24 : 0.12) : e * H * 0.03; parts.push(limb([[e * bw * 0.45, y + bh * 0.7, 0, nr * 0.42], [e * bw * 0.45, -leg * 0.5, -H * 0.03 + step * 0.4, nr * 0.2], [e * bw * 0.45, -nr * 0.18, step, nr * 0.2], [e * bw * 0.5, -nr * 0.14, step + nr * 1.3, nr * 0.16]], { name: 'leg', blend: 0.004 })); return []; });
    return { parts, neck: sleeps ? [root, bend, nr * 1.35] : [root, headAt, nr * 1.15] };
}
