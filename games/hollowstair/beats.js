// beats.js — what a turn comes to. A turn has nine beats; a creature acts on the
// beat of its number, as strongly as the set it stands in. Everything here is a
// plain function of what lies on the table, so the same is shown beforehand as
// happens afterwards.
import { numberOf, colourOf, kindOf } from '/lib/together/table.js';

export const EMBER = 0, TIDE = 1, STONE = 2, DUSK = 3;
export const KINDS = ['Ember', 'Tide', 'Stone', 'Dusk'];

/** What people pick after a floor; it helps everybody at the table. `at` changes a creature's strength, and those with it can be had twice. `two` are for tables of several. `rare` ones come from great keepers only. */
export const CHARMS = {
    longsong: { name: 'Long Song', says: 'Five or more in a row: each +2', at: (q, c) => (c.kind === 'run' && c.size >= 5 ? q + 2 : q) },
    choir: { name: 'Choir', says: 'Three of one number: each +2', at: (q, c) => (c.kind === 'group' && c.size === 3 ? q + 2 : q) },
    dawn: { name: 'Dawn', says: 'Beats 1 to 3: each +2', at: (q, c) => (c.beat <= 3 ? q + 2 : q) },
    midnight: { name: 'Midnight', says: 'Beats 7 to 9: each +2', at: (q, c) => (c.beat >= 7 ? q + 2 : q) },
    quartet: { name: 'Quartet', says: 'All four of one number: each +3', at: (q, c) => (c.kind === 'group' && c.size === 4 ? q + 3 : q) },
    trio: { name: 'Small Company', says: 'Sets of three: each +1', at: (q, c) => (c.size === 3 ? q + 1 : q) },
    flint: { name: 'Flint', says: '▲ Embers: each +1', at: (q, c) => (c.colour === EMBER ? q + 1 : q) },
    hands: { name: 'Many Hands', says: 'Sets that two of you add to in the same turn: each +3', at: (q, c) => (c.many ? q + 3 : q), two: true },
    banner: { name: 'Banner', says: 'Your longest set: each +3', at: (q, c) => (c.longest ? q + 3 : q), rare: true },
    moss: { name: 'Moss', says: '■ Guard left over lasts one beat more' },
    thorns: { name: 'Thorns', says: 'Half of what is guarded strikes back' },
    spring: { name: 'Spring Tide', says: 'Healing beyond full strikes the keeper' },
    needle: { name: 'Needle', says: '◆ Dusk strike too, half as hard' },
    restless: { name: 'Restless', says: 'Each creature that changed its set this turn: +1 on beat 5' },
    pockets: { name: 'Deep Pockets', says: 'One more creature in every hand' },
    lantern: { name: 'Second Lantern', says: 'Twelve more light' },
    wakeful: { name: 'Wakeful', says: 'Your longest set strikes on in its sleep, each turn half as hard', rare: true },
    echo: { name: 'Echo', says: 'The strongest of beats 1 to 5 strikes again on beat 9', rare: true },
    avalanche: { name: 'Avalanche', says: 'Half the ■ guard left over strikes on the next beat, if a ■ there is awake', rare: true },
    undertow: { name: 'Undertow', says: '● Tide strike for what they heal', rare: true },
};

/** How strongly each creature of a set acts, before charms. */
export const strength = (kind, size) => (kind === 'run' ? [3, 3, 3, 3, 4, 5, 6, 6, 7, 7][size] : kind === 'group' && size === 4 ? 5 : 3);
/** What a set is worth at home. */
export const value = (ids) => ids.length * ids.length;

/** The creatures of a table by beat, with the strength each has; `lone` are those who stand alone this turn, `hands` what each at the table has laid in it. */
export function muster(table, charms, lone = [], hands = []) {
    const beats = Array.from({ length: 10 }, () => []), longest = Math.max(3, ...table.map((t) => t.length));
    for (const ids of [...table, ...lone.map((id) => [id])]) {
        const kind = kindOf(ids) || 'lone', size = ids.length, many = hands.filter((h) => h.some((id) => ids.includes(id))).length > 1;
        for (const id of ids) {
            const c = { id, beat: numberOf(id), colour: colourOf(id), kind, size, many, longest: size === longest };
            let q = strength(kind, size);
            for (const name of charms) if (CHARMS[name].at) q = CHARMS[name].at(q, c);
            c.q = q;
            beats[c.beat].push(c);
        }
    }
    for (const b of beats) b.sort((a, c) => a.id - c.id);
    return beats;
}

const most = (list, f) => { let best = 0, at = 0; list.forEach((x, i) => { const v = f(x, i); if (v > best) { best = v; at = i; } }); return at; };

/**
 * The habits keepers have. Each marks on `plan[beat]` what it will do: `strike`,
 * `shell` (nothing gets through), `open` (counts double), `mend`, `snatch`. They see the table as it
 * lies now, so the marks move while people remake it. `k.roll` is drawn once a turn.
 */
export const HABITS = {
    pound: { says: 'Strikes twice, and stands open after', mark(plan, k) { const a = 2 + k.roll[0] % 3, b = 6 + k.roll[1] % 3; plan[a].strike += k.might; plan[b].strike += k.might; plan[a + 1].open = plan[b + 1].open = true; } },
    crowd: { says: 'Strikes the beat with the most creatures', mark(plan, k, beats) { plan[most(beats, (b) => b.length) || 5].strike += k.might * 1.6; } },
    shell: { says: 'Armoured, but for three beats, and strikes at the last of them', mark(plan, k) { const a = 1 + k.roll[2] % 7; for (let b = 1; b <= 9; b++) if (b < a || b > a + 2) plan[b].shell = true; plan[a + 2].strike += k.might * 1.2; } },
    gaps: { says: 'Strikes wherever nobody acts; where all beats have somebody, on the weakest', mark(plan, k, beats) {
        const bare = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((b) => !beats[b].length);
        for (const b of bare) plan[b].strike += k.might * (k.few ? 0.3 : 0.5);
        if (!bare.length) plan[[1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => beats[a].reduce((n, c) => n + c.q, 0) - beats[b].reduce((n, c) => n + c.q, 0) || a - b)[0]].strike += k.might;
    } },
    weigh: { says: 'The longer your longest run, the harder', mark(plan, k, beats) { plan[plan[8].strike ? 5 : 8].strike += k.might * 0.3 * Math.max(3, ...beats.flat().filter((c) => c.kind === 'run').map((c) => c.size)); } },
    swarm: { says: 'Many small strikes', mark(plan, k) { for (let b = 1; b <= 9; b++) if ((b + k.roll[0]) % 2) plan[b].strike += k.might * 0.38; } },
    snatch: { says: 'Sends the end of your longest run home, unless guarded', mark(plan, k) { plan[3 + k.roll[1] % 5].snatch = true; } },
    mend: { says: 'Mends itself on beat 9, unless struck on it', mark(plan, k) { plan[9].mend += Math.ceil(k.full * 0.15); } },
    learn: { says: 'Armours the beat that hurt it most last turn', mark(plan, k) { if (k.sore) plan[k.sore].shell = true; } },
    rage: { says: 'Stronger with every turn', mark(plan, k) { plan[4 + k.roll[2] % 3].strike += k.might * (0.5 + 0.45 * k.turn); } },
    twin: { says: 'Strikes the two beats where you guard least', mark(plan, k, beats) {
        const guard = (b) => beats[b].reduce((n, c) => n + (c.colour === STONE ? c.q : 0), 0);
        const by = [1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => guard(a) - guard(b) || (a * 7 + k.roll[0]) % 9 - (b * 7 + k.roll[0]) % 9);
        for (const b of by.slice(0, 2)) plan[b].strike += k.might * (k.few ? 0.6 : 0.8);
    } },
};

/** So little left of a keeper is pushed over at the end of a turn, for so much light each, if that much light is there. */
export const PUSH = 3, PUSH_COST = 3;

/** A great keeper rears up at half its life: nothing hurts it any more on that turn. On the next all sets are awake and the beats that hurt it most are armoured (`hides`), as many as it takes that the same sets do not bring it down once more; and it strikes so much harder from then on. */
export const REARED_MIGHT = 1.25;
export const rearsAt = (keeper) => (keeper.great && !keeper.reared && keeper.life * 2 > keeper.full ? Math.ceil(keeper.full / 2) : 0);

/** How far the stair has sunk on this floor. */
export const sunk = (keeper) => Math.max(0, keeper.turn - 2);

/** What a keeper will do, on each beat, to the table as it lies. */
export function intent(keeper, beats) {
    const plan = Array.from({ length: 11 }, () => ({ strike: 0, shell: false, open: false, mend: 0, snatch: false }));
    // (Weighing comes last and gives way: two heavy strikes on one beat are more than a hand can hold off.)
    for (const h of [...keeper.habits].sort((a, b) => (a === 'weigh') - (b === 'weigh'))) HABITS[h].mark(plan, keeper, beats);
    if (keeper.reared && keeper.reared === keeper.turn) for (const b of keeper.hides || [keeper.sore]) if (b) { plan[b].shell = true; plan[b].open = false; }
    // The stair sinks: from the fourth turn on a floor whatever keeps it grows bolder.
    for (const p of plan) { p.strike = Math.round(p.strike * (1 + 0.2 * sunk(keeper))); if (p.shell) p.open = false; }
    return plan;
}

/**
 * One whole turn.
 * @param {number[][]} table
 * @param {Object} keeper { life, full, might, habits, roll, turn, sore, fears, few }: `fears` is the kind that strikes it, embers if there is none; `few`: one hand alone cannot be on every beat, and it is easier on them
 * @param {{ light: number, full: number }} us
 * @param {string[]} charms
 * @param {number} [changed] how many creatures changed their set this turn
 * @param {number[]} [lone] who stands alone
 * @param {number[]} [asleep] who has struck already and whose set is as it was: they guard, heal and mark, and strike nothing
 * @param {number[]} [half] who of them strikes on in their sleep, half as hard with every turn: sleep alone never adds up to more than twice its first blow
 * @param {number[][]} [hands] what each at the table has laid this turn
 * @returns {{ beats: Object[], life: number, light: number, dealt: number, taken: number, sore: number, won: boolean, snatched: boolean, pushed: number }}
 */
export function turn(table, keeper, us, charms, changed = 0, lone = [], asleep = [], half_ = [], hands = []) {
    const beats = muster(table, charms, lone, hands), plan = intent(keeper, beats), has = (c) => charms.includes(c);
    let life = keeper.life, light = us.light, mark = 0, over = 0, spare = 0, first = 0, dealt = 0, taken = 0, sore = 0, worst = 0, snatched = false, reared = false;
    const half = rearsAt(keeper);
    const out = [], naps = new Set(asleep), dream = new Set(half_), fade = 2 ** Math.max(1, (keeper.turn || 0) + (keeper.drowsy ? 1 : 0)), soft = (c, n) => (dream.has(c.id) ? (fade > 2 ? Math.floor(n / fade) : Math.ceil(n / 2)) : n), fears = keeper.fears || EMBER;
    const blow = (c) => (c.colour === fears ? c.q + Math.min(c.q, Math.floor(mark / 4)) : c.colour === EMBER ? Math.ceil(c.q / 2) : 1);
    for (let b = 1; b <= 9 && life > 0 && light > 0; b++) {
        const does = plan[b], now = { beat: b, who: beats[b], does, mark: 0, guard: 0, hit: 0, heal: 0, strike: 0, back: 0, mend: 0, snatch: false };
        const of = (kind) => beats[b].filter((c) => c.colour === kind);
        for (const c of of(DUSK)) now.mark += c.q;
        mark += now.mark;
        const own = of(STONE).reduce((n, c) => n + c.q * 2, 0);
        now.guard = own + (has('moss') ? over : 0);
        // The kind it fears is who strikes, embers mostly; everybody else gets one in too, unless they sleep.
        let hit = beats[b].reduce((n, c) => n + (naps.has(c.id) ? 0 : soft(c, blow(c))), 0);
        if (has('needle')) hit += Math.floor(of(DUSK).reduce((n, c) => n + (naps.has(c.id) ? 0 : soft(c, c.q)), 0) / 2);
        if (has('restless') && b === 5) hit += changed;
        for (const c of of(TIDE)) { now.heal += Math.ceil(c.q / 2); if (has('undertow') && !naps.has(c.id)) hit += soft(c, Math.ceil(c.q / 2)); }
        if (has('avalanche')) hit += Math.floor(spare / 2);
        if (has('echo') && b === 9) hit += first;
        if (b <= 5) first = Math.max(first, hit);
        const spill = Math.max(0, light + now.heal - us.full);
        light = Math.min(us.full, light + now.heal);
        if (has('spring')) hit += spill;
        now.hit = does.shell || reared ? 0 : does.open ? hit * 2 : hit;
        life -= now.hit;
        const rears = () => { if (half && !reared && life <= half) { life = half; now.rears = reared = true; } };
        rears();
        if (life > 0) {
            now.strike = Math.max(0, does.strike - now.guard);
            light -= now.strike;
            taken += now.strike;
            if (has('thorns') && does.strike && !reared) { now.back = Math.floor(Math.min(now.guard, does.strike) / 2); life -= now.back; rears(); }
            if (does.mend && !now.hit) { now.mend = Math.min(keeper.full - life, does.mend); life += now.mend; }
            if (does.snatch && !now.guard) now.snatch = snatched = true;
        }
        over = Math.min(own, Math.max(0, now.guard - does.strike));
        spare = of(STONE).some((c) => !naps.has(c.id)) ? over : 0;
        dealt += now.hit + now.back;
        if (now.hit > worst) { worst = now.hit; sore = b; }
        now.life = Math.max(0, life);
        now.light = Math.max(0, light);
        out.push(now);
    }
    let pushed = 0;
    if (life > 0 && life <= PUSH && light > life * PUSH_COST) {
        pushed = life; light -= life * PUSH_COST; life = 0;
        Object.assign(out[out.length - 1], { life, light, pushed });
    }
    return { beats: out, plan, life: Math.max(0, life), light: Math.max(0, light), dealt, taken, sore, won: life <= 0, snatched, pushed, reared };
}
