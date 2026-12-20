// select.js — one's own hands on the valley: what the cursor points at, the
// things one has taken in hand by touching them, and what is done with them,
// on the card beside them or by a key. All of it is an act (world/acts.js),
// and none of it waits for the keeper.
import { COLOURS, colourable, measuresOf } from "/app/make/props.js";
import { pick } from "/app/pick.js";
import { PICK, VALUE, copiesOf } from "/app/world/acts.js";
import { KINDS, roomOf } from "/app/make/kinds.js";

/** How many CSS px the cursor may go between down and up for a touch, rather than a look round. */
const STILL = 5;
/** ms between looks at what is under a cursor that has moved; and that a thing stays where it was put down till the world has it there. */
const LOOKS = 110, KEPT = 6000;
/** A ring's corners round, and how broad it is, m. */
const ROUND = 72, BROAD = 0.07;
/** How bright the rings are in the sun and in the dark. */
const BRIGHT = [26, 0.5];
/** What takes a moment, as it is tried first, and what is said meanwhile. */
const SLOW = { keep: 'It is put through its trial.', fetch: 'It is brought to the chamber.', place: 'It is tried where it is to stand.', renew: 'It is tried where it stands in the valley.' };
const named = (name) => name.replace(/^the /, '').replace(/^./, (c) => c.toUpperCase());

/** A ring that lies on the land, seen in `color`. */
export function createRing(scene, land, color) {
    let node = null, lies = '';
    const meshAt = (x, z, r, broad) => {
        const positions = [], indices = [], normals = [];
        for (let i = 0; i <= ROUND; i++) for (const q of [r, r + broad]) {
            const a = 2 * Math.PI * i / ROUND, px = x + q * Math.sin(a), pz = z + q * Math.cos(a);
            positions.push(px, Math.max(0, land.landAt(px, pz)) + 0.07, pz);
            normals.push(0, 1, 0);
            if (i < ROUND && q === r) { const k = 2 * i; indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
        }
        return new Mesh({ positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) });
    };
    return {
        /** It lies round (x, z), `r` m from it, as `broad` as that asks for or as is said; null, it is gone. */
        lie(at, dark = 0) {
            if (!at) { if (node) node.visible = false; return; }
            const { x, z, r, broad = BROAD * Math.max(1, r / 4) } = at, now = [x, z, r].map((v) => v.toFixed(2)).join();
            if (!node) node = scene.createMesh({ name: 'ring', data: meshAt(x, z, r, broad), color, emissive: BRIGHT[0], emissiveColor: color, castsShadow: false, doubleSided: true });
            else if (now !== lies) node.updateMesh(meshAt(x, z, r, broad));
            lies = now;
            node.emissive = BRIGHT[0] * (BRIGHT[1] / BRIGHT[0]) ** dark;
            node.visible = true;
        },
        destroy() { node?.destroy(); node = null; },
    };
}

/** One's hands in `place`, over its `canvas`; `self` is who one is (self.js), `panels` where the card is shown (panels.js), `say` has a line read. */
export function createHand(place, canvas, { self, panels, say }) {
    const { host, land, things, scene } = place, hand = new Set(), rings = new Map();
    const over = createRing(scene, land, [0.95, 0.95, 1]), spot = createRing(scene, land, [0.35, 1, 0.55]);
    let cursor = null, down = null, under = null, looked = 0, seen = '', placing = null, dark = 0, wereOlder = 0;
    const put = new Map();

    const there = (id) => Boolean(host.things[id] && host.recipes[id]);
    const here = (id) => put.get(id) ?? host.world.things[id];
    const radius = (id) => { const b = things.shown.get(id)?.body?.box; return b ? Math.max(0.25, 0.5 * Math.hypot(b[3] - b[0], b[5] - b[2])) + 0.1 : 0.5; };
    /** The ray under the cursor, or with none over the valley out of the middle of one's view. */
    const ray = () => scene.unprojectLocal(...(cursor ?? [canvas.clientWidth / 2, canvas.clientHeight / 2]));
    const look = () => { const r = ray(); under = r && pick(things.shown, land, r, (id) => id === self.self.as || id === self.self.on || id === self.carries || Boolean(placing?.id === id) || !there(id)); return under; };

    /** Do `a`: a page's own acts here, all others in the world; and say what came of it, unless it is `quiet`. */
    async function run(a, quiet = false) {
        if (!a) return null;
        if (a.ids?.includes('in hand')) { const ids = a.ids.flatMap((id) => (id === 'in hand' ? [...hand] : [id])); if (!ids.length) { say('Nothing is in hand: touch a thing first.'); return null; } a = { ...a, ids }; }
        if (a.do === 'room') { await place.rooms?.go(a.to); return null; }
        // (What is in the satchel is put in the valley: one goes there with it.)
        if (a.do === 'place' && place.chamber) { const valley = await place.rooms?.go('valley'); return valley && !valley.chamber ? valley.hands.hand.run(a) : null; }
        if (a.at === PICK) { const { at, ...rest } = a; choose(rest); return null; }
        if (a.do === 'select') { if (there(a.id)) take(a.id); return null; }
        if (a.do === 'ready') { place.hands.craft.choose(a.spell); return null; }
        if (a.do === 'cast') { const { yaw, ...c } = a; a = c; quiet = true; }
        if (a.do === 'player') { self.become({ as: a.as ?? null, on: a.on ?? null, seat: null, how: null, speed: null, run: null, eye: null }); return null; }
        if (SLOW[a.do]) say(SLOW[a.do], 20);
        try {
            const got = await host.act(a);
            if (got?.fetched) { const chamber = await place.rooms?.go('chamber'); if (chamber?.chamber) { const at = chamber.host.things[got.fetched]; if (at) { chamber.look([at.x + 5, 2.2, at.z + 8], [at.x, 0.9, at.z]); chamber.hands.hand.take(got.fetched); } chamber.hands.say(`${named(got.says)}.`, 4); } return got; }
            if (!quiet || !got) say(got ? `${got.says[0].toUpperCase()}${got.says.slice(1)}${got.undone || got.again || !got.ids.length ? '.' : '. Ctrl+Z undoes it.'}` : 'There is nothing to undo.', 4);
            // (What was put down new is in hand, to be turned or moved on.)
            if (got && ((a.do === 'put' && !a.id?.length) || a.do === 'copy' || a.do === 'place')) take(got.ids[0]);
            return got;
        } catch (e) { say(`It stayed as it is: ${e.message}.`, 8); put.delete(a.id); return null; }
    }
    /** Take `id` in hand: alone, or `more` to what is in it; and let go of one that is, then. */
    function take(id, more = false) {
        if (more && hand.has(id)) hand.delete(id); else { if (!more) hand.clear(); if (id) hand.add(id); }
        card();
    }
    /** Have the place for the act `a` touched: what it moves goes with the cursor till then. */
    function choose(a) {
        const moves = a.do === 'move', item = a.item && host.satchel?.find((i) => i.id === a.item), t = item ?? host.things[a.id];
        placing = { a, id: moves ? a.id : null, yaw: moves ? here(a.id)?.yaw ?? t.yaw : null, r: item?.size ? Math.max(0.3, 0.5 * Math.hypot(item.size[0], item.size[2])) : a.id && there(a.id) ? radius(a.id) : a.kind ? 0.35 * roomOf(a.kind) : 1, at: null };
        say(`Touch the place for ${t?.name ?? (a.kind ? KINDS[a.kind].name : 'it')}. The wheel turns it; Esc leaves it.`, 8);
    }
    function settle() {
        const p = placing, at = under?.at;
        if (!at) return;
        placing = null;
        const x = at[0], z = at[2], yaw = p.yaw ?? undefined;
        // (It stays where it was put down till the world has it there.)
        if (p.id) put.set(p.id, { x, z, yaw: p.yaw, made: host.things[p.id]?.made, until: performance.now() + KEPT });
        run({ ...p.a, x, z, ...(yaw === undefined ? {} : { yaw }) }, Boolean(p.id));
    }

    /** How many that stand in the valley are older than the one thing in hand: of it, in the chamber; itself, if the satchel has it as it was made since. */
    function older() {
        const [id] = hand, t = hand.size === 1 && place.rooms ? host.things[id] : null, all = place.rooms?.valley.host.things;
        if (!t) return 0;
        const it = host.satchel?.find((i) => i.id === (place.chamber ? id : t.item));
        return place.chamber ? copiesOf(all, id, t.item).filter((v) => it?.made !== t.made || all[v].version !== it.version).length : Number((it?.version ?? 0) > (t.version ?? 0));
    }
    /** What is in hand, and what can be done with it, as a panel. */
    function card() {
        wereOlder = older();
        const ids = [...hand].filter(there);
        if (ids.length !== hand.size) { hand.clear(); for (const id of ids) hand.add(id); }
        if (!ids.length) { panels.own('in hand', null); return; }
        if (ids.length > 1) {
            panels.own('in hand', { title: `${ids.length} things in hand`, rows: ids.slice(0, 8).map((id) => [named(host.things[id].name), '']), buttons: [['Delete them all', { do: 'remove', ids }], ['Undo', { do: 'undo' }]] });
            return;
        }
        const [id] = ids, t = host.things[id], { drives } = t.does ?? {}, living = host.recipes[id].beast || host.recipes[id].bird;
        panels.own('in hand', {
            title: named(t.name), rows: t.kind ? [] : [['Made by the keeper', '']],
            sliders: t.kind ? measuresOf(t.kind, t.options).map(({ key, label, value, least, most, whole }) => [label, value, least, most, { do: 'put', id, options: { [key]: VALUE } }, whole]) : [],
            colours: t.kind && colourable(t.kind) ? COLOURS.map((tint) => [tint, { do: 'put', id, options: { tint } }]) : [],
            buttons: [
                ...(drives ? [[living ? 'Ride' : 'Drive', { do: 'player', on: id }]] : []), ...(living ? [['Be it', { do: 'player', as: id }]] : []),
                ['Move', { do: 'move', id, at: PICK }], ['Copy', { do: 'copy', id, at: PICK }], ['Turn left', { do: 'turn', id, by: Math.PI / 12 }], ['Turn right', { do: 'turn', id, by: -Math.PI / 12 }],
                ...(t.kind ? [['Smaller', { do: 'size', id, by: 0.8 }], ['Larger', { do: 'size', id, by: 1.25 }]] : []),
                ...(!place.rooms ? [] : [place.chamber ? ['Into the satchel', { do: 'keep', id }] : ['To the chamber', { do: 'fetch', id }]]),
                ...(wereOlder ? [[!place.chamber ? 'Bring up to date' : wereOlder === 1 ? 'Change the one in the valley' : `Change the ${wereOlder} in the valley`, { do: 'renew', id }]] : []),
                ['Delete', { do: 'remove', ids: [id] }], ['Undo', { do: 'undo' }],
            ],
        });
    }

    addEventListener('mousemove', (e) => { if (e.target !== canvas) return; const r = canvas.getBoundingClientRect(); cursor = [e.clientX - r.left, e.clientY - r.top]; });
    canvas.addEventListener('mousedown', (e) => { if (e.button === 0) down = [e.clientX, e.clientY]; else if (placing) { placing = null; say('It is left as it is.', 3); } });
    addEventListener('mouseup', (e) => {
        const from = down;
        down = null;
        if (!from || e.button !== 0 || e.target !== canvas || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > STILL) return;
        const r = canvas.getBoundingClientRect();
        cursor = [e.clientX - r.left, e.clientY - r.top];
        look();
        if (placing) settle(); else if (under?.id) take(under.id, e.shiftKey); else if (!e.shiftKey) take(null);
    });
    canvas.addEventListener('wheel', (e) => { if (placing) { e.preventDefault(); placing.yaw = (placing.yaw ?? 0) + Math.sign(e.deltaY) * Math.PI / 12; } });

    return {
        hand, run, take,
        /** What one points at just now: { id, at }; into the sky, the place `far` m off. */
        aim(far) { const r = ray(), met = look(); return met ?? { id: null, at: r ? r.origin.map((v, i) => v + far * r.dir[i]) : [0, 0, 0] }; },
        /** What one points at, or last did: { id, at }, or null for the sky. */
        get under() { return under; },
        get placing() { return Boolean(placing); },
        /** A key that is for the hands: true if it was. */
        key(e) {
            const own = !e.ctrlKey && !e.metaKey, ids = [...hand];
            if (e.key === 'Escape' && placing) { placing = null; say('It is left as it is.', 3); return true; }
            if (e.key === 'Escape' && ids.length) { take(null); return true; }
            if (!ids.length || !own) return false;
            if (e.key === 'Delete' || e.key === 'Backspace') { run({ do: 'remove', ids }); return true; }
            if (e.key.toLowerCase() === 'g' && ids.length === 1) { choose({ do: 'move', id: ids[0] }); return true; }
            return false;
        },
        /** The world is another: so is what is in hand. */
        renew() { for (const [id, p] of put) if (host.things[id]?.made !== p.made) put.delete(id); card(); },
        /** `states`, of the things of the world, with what one is moving where one has it. */
        among(states) {
            const t = performance.now();
            for (const [id, p] of put) if (t > p.until) put.delete(id);
            if (!put.size && !(placing?.id && placing.at)) return states;
            const all = { ...states }, has = (id, { x, z, yaw }) => { if (all[id]) all[id] = { ...all[id], x, z, yaw: yaw ?? all[id].yaw, y: Math.max(0, land.landAt(x, z)), now: true }; };
            for (const [id, p] of put) has(id, p);
            if (placing?.id && placing.at) has(placing.id, { x: placing.at[0], z: placing.at[2], yaw: placing.yaw });
            return all;
        },
        /** The cursor is where it is, and it is `night`, 0..1: what it is over, and what is in hand, are ringed. `asks`: one is speaking, and "here" is shown. */
        update(night, asks = false) {
            dark = night;
            const t = performance.now(), { eye, yaw, pitch } = place.cam, now = [...(cursor ?? []), ...eye.map((v) => v.toFixed(1)), yaw.toFixed(3), pitch.toFixed(3)].join();
            if (t - looked > LOOKS && (now !== seen || t - looked > 600)) { looked = t; seen = now; look(); if (older() !== wereOlder) card(); }
            if (placing) placing.at = under?.at ?? placing.at;
            const at = placing?.at ?? (asks ? under?.at : null);
            spot.lie(at ? { x: at[0], z: at[2], r: placing?.r ?? 0.5 } : null, dark);
            const id = !placing && cursor && under?.id && !hand.has(under.id) ? under.id : null, round = (i) => { const me = here(i); return me ? { x: me.x, z: me.z, r: radius(i) } : null; };
            over.lie(id ? round(id) : null, dark);
            for (const [i, ring] of rings) if (!hand.has(i)) { ring.destroy(); rings.delete(i); }
            for (const i of hand) { if (!rings.has(i)) rings.set(i, createRing(scene, land, [1, 0.72, 0.2])); rings.get(i).lie(placing?.id === i ? null : round(i), dark); }
        },
        /** What the cursor is over, in a line, or ''. */
        get hint() { const id = !placing && !hand.size && cursor && under?.id; return id && there(id) ? `Click to take ${host.things[id].name} in hand` : hand.size && !placing ? `Delete takes ${hand.size > 1 ? 'them' : 'it'} away${hand.size === 1 ? '   G moves it' : ''}   Esc lets go` : ''; },
    };
}
