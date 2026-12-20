// trial.js — what a thing comes to, before it is let into the world: a day and
// a night of it lived through on a copy, and what it did there told in words
// and numbers, so that whoever made it need not go and look for themselves.
import { kindOf, placesOn } from "/app/make/bodies.js";
import { WINGS } from "/app/make/wings.js";
import { litAt } from "/app/world/hours.js";
import { limbsOf } from "/app/world/limbs.js";
import { RISE, STEP, coveredAt, fullAt, standing, topAt } from "/app/world/solid.js";
import { wheelsOf } from "/app/world/wheels.js";

const DAY = 86400, AT = { noon: 12.5, dusk: 20.8, midnight: 0.5, dawn: 6.5 };
/** s lived through at each of those hours, and with someone close by. */
const LIVES = 40, CLOSE = 20;
/** ms a tenth of a second of it may take, on the whole. */
const SLOW = 2;

/** How far off one stands to see a thing `size` m, [x, y, z]. */
export const offOf = (size) => Math.min(45, Math.max(1.6, 0.95 * Math.max(size[0], size[2], size[1] * 1.4) + 1.2));

const of1 = (v) => Math.round(v * 10) / 10;

/** How a thing stands on the land: [{ wrong } or { note }] in words. */
function footing(p, land) {
    const notes = [], { box, cells } = p.solid, { home } = p;
    if (p.recipe.beast || p.recipe.bird || !p.recipe.makes.length) return notes;
    const [w, h, d] = p.size, biggest = Math.max(w, d);
    if (biggest > 80 || h > 60) notes.push({ wrong: `it is ${of1(w)} x ${of1(h)} x ${of1(d)} m: too big; a thing is at most 80 m across and 60 m high, and 1 is a metre. A hill or a mountain is no thing: it is raised with the tool land` });
    if (biggest < 0.03 && h < 0.03) notes.push({ wrong: `it is only ${(biggest * 100).toFixed(1)} cm across. 1 is a metre` });
    // The gap between the land and its lowest, over the cells it stands in.
    let least = 1e9, buried = 0, n = 0;
    for (const [key, cell] of cells) {
        const [i, k] = key.split(',').map(Number), ground = land.landAt((i + 0.5) * 0.2, (k + 0.5) * 0.2), low = cell.full.indexOf(1), high = cell.full.lastIndexOf(1);
        if (low < 0) continue;
        least = Math.min(least, p.solid.base + low * 0.25 - ground);
        n++;
        if (p.solid.base + (high + 1) * 0.25 < ground) buried++;
    }
    // (What moves is in no cell: a jet stands on its wheels.)
    for (const [x, y, z] of p.feet) least = Math.min(least, y - land.landAt(x, z));
    if (n && least > 0.5 && p.code.stands) notes.push({ wrong: `it hangs in the air: its lowest is ${of1(least)} m above the ground under it. kit.ground(x, z) is how high the ground is` });
    if (n && buried / n > 0.75) notes.push({ wrong: `it is under the ground: its top is at ${of1(box[4] - home.y)} and the ground stands higher there. kit.ground(x, z) is how high the ground is` });
    return notes;
}

/** Whether the stream still gets by it: where the most of it is stopped, from bank to bank. */
function stream(p, land) {
    const { box } = p.solid;
    if (p.code.step && Math.hypot(p.me.x - p.home.x, p.me.z - p.home.z) > 0.2) return [];
    for (let z = box[2]; z <= box[5]; z += 0.2) {
        let wet = 0, open = 0;
        const mid = land.middle(z), half = land.halfWidth(z);
        for (let x = mid - half; x <= mid + half; x += 0.2) {
            const bed = land.landAt(x, z);
            if (bed > -0.08) continue;
            wet++;
            if (!fullAt([p.solid], x, z, Math.max(bed + 0.1, -0.2), 0.25)) open++;
        }
        if (wet > 4 && open < 0.2 * wet) return [{ note: 'it stops the stream from bank to bank, as a dam does: no water can get by it. If it is not to be a dam, leave an opening over most of the stream\'s width, from its bed to at least 1 m over the water (an arch springs from the banks, its curve in the outline of both walls, and nothing is put in under it)' }];
    }
    return [];
}

/** The ways (radians, sixteen round it) from which a thing is seen with nothing in between: an eye `off` m away. */
function clear(p, me, land, solids) {
    if (me.air) return [];
    const off = offOf(p.size), ways = [], others = solids.filter((s) => s !== p.solid), high = me.y + Math.min(p.size[1] * 0.45, 8);
    for (let k = 0; k < 16; k++) {
        const way = k * Math.PI / 8, x = me.x + off * Math.sin(way), z = me.z + off * Math.cos(way), y = Math.max(0, land.landAt(x, z)) + 1.6;
        let free = !fullAt(solids, x, z, y - 0.3, y + 0.3);
        for (let t = 0.05; free && t < 0.8; t += 0.04) {
            const px = x + t * (me.x - x), pz = z + t * (me.z - z), py = y + t * (high - y);
            if (fullAt(others, px, pz, py - 0.1, py + 0.1) || land.landAt(px, pz) > py) free = false;
        }
        if (free) ways.push(way);
    }
    return ways;
}

/**
 * Whether its ways can be walked onto: for each paved way wide enough to walk
 * on, whether one standing on an end of it could walk off it and back. A way
 * over the water must be so at both its ends.
 */
function ways(p, land, solids) {
    const notes = [], { home, recipe } = p;
    if (!p.code.stands) return notes;
    const turned = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - x * Math.sin(a)];
    for (const { make, part, line, wide, at = [0, 0, 0], yaw = 0, tilt, roll } of recipe.makes) {
        if (make !== 'paving' || part || tilt || roll || wide < 0.9) continue;
        const own = ([x, y]) => { const [a, b] = turned(x, 0, yaw); return [a + at[0], y + at[1], b + at[2]]; };
        const there = (q) => { const [a, b] = turned(q[0], q[2], home.yaw); return [home.x + a, home.y + q[1], home.z + b]; };
        const ends = [[line[0], line[1]], [line.at(-1), line.at(-2)]].map(([end, before]) => {
            const o = own(end), [x, y, z] = there(o), [ix, , iz] = there(own(before)), ahead = Math.atan2(x - ix, z - iz), dry = land.landAt(x, z) > 0.05;
            let least = 1e9;
            for (const way of [0, 0.8, -0.8]) {
                // Off it this way, a hand's breadth at a time: the greatest step down there is.
                let feet = y, drop = 0;
                for (let d = -0.3; d < wide / 2 + 3; d += 0.1) {
                    const px = x + d * Math.sin(ahead + way), pz = z + d * Math.cos(ahead + way), to = standing(solids, px, pz, feet, land.landAt(px, pz)).y;
                    drop = Math.max(drop, feet - to);
                    feet = to;
                }
                least = Math.min(least, drop);
            }
            return { o, dry, drop: least };
        });
        const steep = ends.filter((e) => e.drop > STEP + 0.05), mid = there(own(line[line.length >> 1])), a = there(ends[0].o), b = there(ends[1].o);
        const over = ends.every((e) => e.dry) && [0.3, 0.5, 0.7].some((t) => land.landAt(a[0] + t * (b[0] - a[0]), a[2] + t * (b[2] - a[2])) < 0) && land.landAt(mid[0], mid[2]) < 0.6;
        for (const { o, drop } of steep) notes.push({ [over ? 'wrong' : 'note']: `the paved way ends at own ${o.map(of1).join(', ')} with a drop of ${of1(drop)} m: no one can step onto it there. Let its line go on, down to kit.ground there${over ? '' : ', if it is to be walked'}` });
    }
    return notes;
}

/** What of it was put by the valley's places, or that it does not shoot as it is laid, as the mason found; and what is carried by a place of its own and not from the hand or the head that has it. */
const misplaced = ({ strays, recipe: { beast, parts } }) => [...(strays ? [{ wrong: strays }] : []), ...(beast ? Object.entries(parts).filter(([name, { at }]) => !WINGS.includes(name) && kindOf(beast).carries(beast, name) && Math.hypot(...at) > 0.3 * beast.high).map(([name, { at }]) => ({ wrong: `the part '${name}' is ${of1(Math.hypot(...at))} m from its ${name}: its at is measured from there, [0, 0, 0] being in the hand, on the head or the back, and not from the ground` })) : [])];
/** What is driven on wheels and has none that turn. */
const wheelless = ({ does, recipe }) => (does?.drives?.how === 'roll' && !recipe.beast && !wheelsOf(recipe).length ? [{ note: 'it is driven on wheels and has none that turn: make each with kit.wheel({at: [x, r, z], r}), which is a part that turns and steers by itself' }] : []);
/** Which of its lights are shut in, as the mason found. */
const dark = (p) => (p.shut ? [{ note: p.shut }] : []);
/** What of it hangs in the air beside the rest, as the mason found. (What goes about may fly, and a broom or a carpet that is flown may hover.) */
const hanging = (p) => (!p.hangs || (p.does?.drives?.how === 'fly' && !p.recipe.works) || (p.code.step && Math.hypot(p.me.x - p.home.x, p.me.y - p.home.y, p.me.z - p.home.z) > 0.2) ? [] : [{ note: p.hangs }]);

/** Which figures (it, or those it was put before) have their faces hidden from most who stand in front of them, and behind what. */
function hidden(id, placed, land) {
    const notes = [];
    for (const [who, f] of placed) {
        if (!f.recipe.beast?.upright || f.me.shown === false) continue;
        const others = [...placed].filter(([other, p]) => other !== who && !p.recipe.beast && (who === id || other === id)), { x, y, z, yaw = 0 } = f.me, face = y + 0.9 * f.size[1], by = new Map();
        const seen = !others.length || [-0.7, -0.35, 0, 0.35, 0.7].filter((a) => {
            const s = Math.sin(yaw + a), c = Math.cos(yaw + a), eye = Math.max(0, land.landAt(x + 3.5 * s, z + 3.5 * c)) + 1.6;
            for (let t = 0.2; t < 3.2; t += 0.08) {
                const px = x + t * s, pz = z + t * c, py = face + t / 3.5 * (eye - face), what = others.find(([, p]) => fullAt([p.solid], px, pz, py - 0.04, py + 0.04));
                if (what) { by.set(what[0], what[1].name); return false; }
            }
            return true;
        }).length > 2;
        if (!seen) notes.push({ note: `the face of ${f.name} (${who}), ${of1(face - y)} m over where it stands, cannot be seen from in front: it is behind ${[...by].map(([k, name]) => `${name} (${k})`).join(' and ')}. Have it stand higher, or nearer to the open side, or make what is before it lower` });
    }
    return notes;
}

/** Whether a figure sits where there is nothing under it, and the free seat that is nearest to it. */
function seated(id, placed, solids) {
    const { me, recipe } = placed.get(id), high = me.y + me.seat;
    if (!recipe.beast?.upright || !(me.seat > 0.2) || me.riding || me.shown === false || recipe.makes.some((m) => !m.part)) return [];
    if ([[0, 0], [0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]].some(([x, z]) => fullAt(solids, me.x + x, me.z + z, high - 0.3, high + 0.05))) return [];
    const taken = new Set([...placed.values()].map((p) => p.me.riding && `${p.me.riding.on} ${p.me.riding.place}`)), free = [];
    for (const [on, p] of placed) for (const [place, { at: [x, , z], seat }] of Object.entries(placesOn(p.recipe))) {
        if (on === id || p.recipe.beast || seat === undefined || taken.has(`${on} ${place}`)) continue;
        const c = Math.cos(p.me.yaw ?? 0), s = Math.sin(p.me.yaw ?? 0);
        free.push({ on, name: p.name, far: Math.hypot(p.me.x + x * c + z * s - me.x, p.me.z + z * c - x * s - me.z) });
    }
    const near = free.sort((a, b) => a.far - b.far)[0], airy = `it sits ${of1(me.seat)} m up with nothing under it`;
    return near?.far < 8 ? [{ wrong: `${airy}. There are free seats on ${near.name} (${near.on}): call world.ride('${near.on}', 'seat') each step, and set no me.seat` }] : [{ note: `${airy}: put it on a seat, or make it one` }];
}

/** How high over the ground a thing is looked at, m, and the part of that which must be seen. */
const LOW = 2.5, SEEN = 0.2;
/** Whether one who stands at `from`, [x, z], sees next to nothing of what is low of it, and what that is behind. (What is slender, a lantern in a row of them, hides nothing: a step aside and it is seen.) */
function unseen(id, placed, land, from) {
    const p = placed.get(id), { x, y, z } = p.me, away = from ? Math.hypot(from[0] - x, from[1] - z) : 0;
    if (!from || p.me.air || p.me.shown === false || away > 60 || away < 3) return [];
    const points = [], eye = Math.max(0, land.landAt(...from)) + 1.6, others = [...placed].filter(([other, o]) => other !== id && !o.recipe.beast && o.me.shown !== false && Math.max(o.size[0], o.size[2]) > 1);
    if (p.recipe.beast) points.push(...[0.3, 0.6, 0.9].map((t) => [x, y + t * p.size[1], z]));
    else for (const [key, { full }] of p.solid.cells) {
        const [i, k] = key.split(',').map(Number), px = (i + 0.5) * 0.2, pz = (k + 0.5) * 0.2, ground = land.landAt(px, pz);
        for (let h = 0.4; h < LOW; h += 0.7) if (full[Math.floor((ground + h - p.solid.base) / 0.25)]) points.push([px, ground + h, pz]);
    }
    const some = points.filter((_, i) => i % Math.ceil(points.length / 60) === 0), by = new Map();
    if (some.length < 3) return [];
    const seen = some.filter(([px, py, pz]) => {
        const far = Math.hypot(from[0] - px, from[1] - pz);
        for (let d = 0.4; d < far - 0.5; d += 0.15) {
            const qx = px + (from[0] - px) * d / far, qz = pz + (from[1] - pz) * d / far, qy = py + (eye - py) * d / far, what = land.landAt(qx, qz) > qy ? ['', { name: 'a rise of the ground' }] : others.find(([, o]) => fullAt([o.solid], qx, qz, qy - 0.04, qy + 0.04));
            if (what) { by.set(what[0], [what[1].name, (by.get(what[0])?.[1] ?? 0) + 1]); return false; }
        }
        return true;
    }).length;
    if (seen >= SEEN * some.length) return [];
    const [[what, [name]]] = [...by].sort((a, b) => b[1][1] - a[1][1]), tall = !p.recipe.beast && p.size[1] > LOW + 0.5;
    return [{ note: `from where the visitor stands (${from.map(of1).join(', ')}) ${tall ? `what of it is lower than ${LOW} m` : 'it'} can hardly be seen: it is behind ${name}${what ? ` (${what})` : ''}. Unless that is meant, move it to where they see it` }];
}

/** How far up its light is: that of a window or a lantern no one sees to is lit by night (things.js). */
const lightOf = (p, world) => p.me.light ?? (p.recipe.nightly ? (litAt(world.time / 3600 % 24) ? 1 : 0) : 1);

/** How a figure holds itself now, in words; none of what is no figure. */
const posesOf = ({ recipe, me }) => (recipe.beast && !recipe.beast.upright && me.lie && me.shown !== false ? ['lying down'] : !recipe.beast?.upright || me.shown === false ? [] : [...(me.pose === 'sit' || Number.isFinite(me.seat) ? ['sitting'] : []), ...(me.pose && me.pose !== 'sit' ? [`taking the pose ${me.pose}`] : [])]);

/** What is otherwise with it than `before`, when it held itself as `usual`. */
function answers(p, before, usual) {
    const { me } = p, out = [], turn = Math.abs(Math.atan2(Math.sin((me.yaw ?? 0) - (before.yaw ?? 0)), Math.cos((me.yaw ?? 0) - (before.yaw ?? 0))));
    if ((me.shown === false) !== (before.shown === false)) out.push(me.shown === false ? 'it went out of sight' : 'it came in sight');
    if (turn > 0.2) out.push('it turned');
    if (!!me.air !== !!before.air) out.push(me.air ? 'it flew up' : 'it came down');
    for (const pose of posesOf(p)) if (!usual.includes(pose)) out.push(`it was ${pose}`);
    if (Math.abs((me.light ?? 1) - (before.light ?? me.light ?? 1)) > 0.2) out.push(`its light went to ${of1(me.light ?? 1)}`);
    if (Math.abs((me.look ?? 0) - (before.look ?? 0)) > 0.1) out.push('it turned its head');
    for (const [name, part] of Object.entries(me.parts ?? {})) if (Object.entries(part).some(([k, v]) => typeof v === 'number' && Math.abs(v - (before.parts?.[name]?.[k] ?? 0)) > 0.05)) out.push(`it moved its ${name}`);
    return out;
}

/** Whether walls of it, meant to stand round something, all stand through one another at one place. */
function crossed({ recipe }) {
    const at = new Map();
    for (const m of recipe.makes) if ((m.make === 'wall' || m.make === 'plate') && !m.part && !m.round) {
        const key = m.at.map((v) => Math.round(v * 10)).join(), long = Math.max(...m.outline.map(([x]) => x)) - Math.min(...m.outline.map(([x]) => x));
        if (long > 0.8) at.set(key, [...(at.get(key) ?? []), m]);
    }
    const found = [...at.values()].find((all) => new Set(all.map((m) => Math.round(Math.atan2(Math.sin(2 * (m.yaw ?? 0)), Math.cos(2 * (m.yaw ?? 0))) * 10))).size > 2);
    return found ? [{ wrong: `${found.length} ${found[0].make}s of it all stand through one another at own ${found[0].at.join(', ')}: yaw turns a piece about its own at, and does not carry it round the thing's middle. For a ring of them, each r out from the middle: at: [r * Math.sin(a), 0, r * Math.cos(a)], yaw: a (for a tower, kit.tower)` }] : [];
}

/** How many cells of room the solids `a` and `b` (world/solid.js) both fill. */
function shared(a, b) {
    let n = 0;
    for (const [key, { full }] of a.cells) {
        const other = b.cells.get(key);
        if (other) for (let k = 0; k < full.length; k++) { const j = Math.round(k + (a.base - b.base) / RISE); if (full[k] && other.full[j]) n++; }
    }
    return n;
}

/** What it stands in the same place as. */
function crowding(id, placed) {
    const { solid: { box: a } , recipe } = placed.get(id), notes = [];
    if (recipe.beast) return notes;
    for (const [other, p] of placed) {
        if (other === id || p.recipe.beast) continue;
        const b = p.solid.box, over = [0, 1, 2].map((k) => Math.min(a[k + 3], b[k + 3]) - Math.max(a[k], b[k]));
        // (Within each other's bounds, they are in the way of each other only if they fill some of the same room: a wire over a bridge is not.)
        if (over.every((v) => v > 0.15) && shared(placed.get(id).solid, p.solid) > 2) notes.push({ note: `it runs into ${p.name} (${other}) by ${over.map(of1).join(' x ')} m; well enough if it is meant to touch it` });
    }
    return notes;
}

/**
 * The report on a trial, for one who stands at `from` or for nobody (null): `go(s)` lets time go by in this copy, `on(says)`
 * looks over it and throws if anything has gone wrong. Resolves to
 * { notes: [{ wrong } or { note }, and `site` if it is so only of where it stands], told: [words], looks: what it is worth
 * taking pictures of, [{ when, world: as it moves }], size, triangles }. A `brief` one has its first moments, someone by it, and an hour.
 */
export function report({ id, world, about, placed, go, on, from, brief = false }) {
    const p = id ? placed.get(id) : null, { land, solids } = about, told = [], looks = [], tale = world.tale.length;
    /** What is so of it only where it stands, and may be otherwise elsewhere. */
    const site = (found) => found.map((n) => (/too big|cm across/.test(n.wrong ?? '') ? n : { ...n, site: true }));
    const notes = p ? [...misplaced(p), ...wheelless(p), ...site([...footing(p, land), ...ways(p, land, solids)]), ...(p.recipe.makes.length ? [...crossed(p), ...hanging(p), ...dark(p), ...site(stream(p, land))] : []), ...site(crowding(id, placed))] : [];
    const to = (hour) => { const now = world.time / 3600 % 24; go((((hour - now) % 24) + 24) % 24 * 3600 + 0.1); };
    const look = (when) => { const { time, sky, herd, things } = world; looks.push({ when, world: structuredClone({ time, sky, herd, things }), clear: p ? clear(p, p.me, land, solids) : [] }); };
    const where = (m) => {
        const deep = -land.landAt(m.x, m.z), top = topAt(solids, m.x, m.z, land.landAt(m.x, m.z));
        return `${of1(m.x)}, ${of1(m.z)}${deep > 0.02 ? ' in the stream' : ''}${coveredAt(solids, m.x, m.z, m.y) ? ', under cover' : top > land.landAt(m.x, m.z) + 0.4 && m.y > land.landAt(m.x, m.z) + 0.3 ? ', up on something' : ''}`;
    };
    about.visitor = null;
    go(5);
    on('in its first moments');
    if (p) notes.push(...site([...seated(id, placed, solids), ...hidden(id, placed, land), ...unseen(id, placed, land, from)]));
    look('now');
    if (brief) {
        const { x, z } = p?.me ?? world.herd?.each[0] ?? { x: 0, z: 0 };
        about.visitor = from ?? [x + 2.2, z + 1.6];
        go(5);
        on('with someone there');
        if (p?.me.panel) told.push(`its panel: ${JSON.stringify(p.me.panel).slice(0, 300)}`);
        if (p?.me.riding) told.push(`it ${p.me.riding.seat === undefined ? 'is on' : 'sits on'} ${placed.get(p.me.riding.on)?.name}${p.me.riding.place ? `, in its ${p.me.riding.place}` : ''}`);
        about.visitor = null;
        go(3600);
        on('after an hour');
        if (p?.lost) notes.push({ wrong: p.lost, site: true });
        // (Where one that goes about happens to be is nothing to mind.)
        return { notes: p && !p.code.stays ? notes.filter((n) => n.wrong) : notes, told, looks, size: p?.size.map(of1) ?? null, triangles: p?.triangles ?? 0, tale: [] };
    }
    for (const [when, hour] of Object.entries(AT)) {
        to(hour);
        on(`by ${when}`);
        if (!p || p.code.stands) { if (when === 'noon' || when === 'midnight') look(when); continue; }
        const from = { ...p.me }, seen = [];
        let far = 0, last = [p.me.x, p.me.z], shown = 0, light = 0, moved = new Set(), poses = new Set(), up = [];
        for (let t = 0; t < LIVES; t++) {
            go(1);
            far += Math.hypot(p.me.x - last[0], p.me.z - last[1]);
            last = [p.me.x, p.me.z];
            if (p.me.shown !== false) shown++;
            light = Math.max(light, lightOf(p, world));
            if (p.me.air) up.push(p.me.y - Math.max(0, land.landAt(p.me.x, p.me.z)));
            for (const pose of posesOf(p)) poses.add(pose);
            for (const [name, part] of Object.entries(p.me.parts ?? {})) if (Object.values(part).some((v) => typeof v === 'number' && Math.abs(v) > 0.01)) moved.add(name);
            if (t === LIVES >> 1) look(when);
        }
        on(`at ${when}`);
        const { called, each } = world.herd ?? {};
        if (called) {
            const by = each.filter((d) => Math.hypot(d.x - called.x, d.z - called.z) < 9), dry = by.filter((d) => coveredAt(solids, d.x, d.z, land.landAt(d.x, d.z)));
            seen.push(`the deer called to ${of1(called.x)}, ${of1(called.z)}: ${by.length} of ${each.length} have come${dry.length ? `, ${dry.length} of them under cover` : ''}`);
        }
        const has = p.recipe.lights.length || p.recipe.makes.some((m) => m.of === 'glow');
        // (What has no looks is told by what it brings about.)
        if (!p.recipe.makes.length && !p.recipe.beast) { told.push(`at ${when}: ${seen.join('; ') || 'nothing that could be seen'}`); continue; }
        seen.unshift(shown === 0 ? 'out of sight' : shown < LIVES ? `in sight ${shown} of ${LIVES} s` : 'in sight');
        seen.push(far < 0.5 ? `still, at ${where(p.me)}` : `went ${of1(far)} m in ${LIVES} s, from ${where(from)} to ${where(p.me)}`);
        if (has) seen.push(light > 0.05 ? `its light at ${of1(light)}` : 'its light out');
        if (up.length) seen.push(`in the air ${up.length < LIVES ? `${up.length} of ${LIVES} s, ` : ''}${of1(Math.min(...up))} to ${of1(Math.max(...up))} m over the ground`);
        if (p.me.riding) seen.push(`riding on ${placed.get(p.me.riding.on)?.name} (${p.me.riding.on})`);
        if (p.me.dances) seen.push('dancing');
        if (far >= 0.5 && !moved.size && limbsOf(p.recipe)) seen.push('its legs and arms going with it');
        if (poses.size) seen.push([...poses].join(', '));
        if (moved.size) seen.push(`moving ${[...moved].slice(0, 6).join(', ')}`);
        told.push(`at ${when}: ${seen.join('; ')}`);
    }
    // Someone by it, and then a week with nobody there.
    const near = p?.me ?? world.herd?.each[0] ?? { x: 0, z: 0 }, now = () => ({ ...p.me, parts: structuredClone(p.me.parts ?? {}) });
    let before = p ? now() : null;
    const watch = () => {
        const did = new Set(), usual = p ? posesOf(p) : [];
        for (let t = 0; t < CLOSE; t++) {
            go(1);
            if (p?.code.step) for (const what of answers(p, before, usual)) did.add(what);
        }
        return did;
    };
    // (What it does with nobody there is no answer to anyone.)
    const alone = p?.code.step ? watch() : new Set();
    if (p) before = now();
    about.visitor = [near.x + 2.2, near.z + 1.6];
    const did = new Set([...watch()].filter((what) => !alone.has(what)));
    on('with someone close by');
    if (p?.code.step) {
        const off = Math.hypot(p.me.x - before.x, p.me.z - before.z);
        if (off > 1) did.add(`it moved ${of1(off)} m`);
        told.push(`with someone come close in the morning: ${[...did].join(', ') || 'it took no notice'}`);
    }
    if (p?.me.panel) told.push(`its panel, with the visitor there: ${JSON.stringify(p.me.panel).slice(0, 500)}`);
    // (What heeds being struck is struck: by force, by fire and by frost.)
    if (p?.code.minds) for (const spell of ['bolt', 'fire', 'frost']) {
        const was = now(), usual = posesOf(p), did = new Set();
        about.casting.cast(spell, { from: [p.me.x + 3, p.me.y + 1.5, p.me.z + 3], to: id }, 'visitor');
        for (let t = 0; t < 10; t++) { go(1); for (const what of answers(p, was, usual)) did.add(what); }
        on(`struck by ${spell}`);
        told.push(`struck by ${spell}: ${[...did].join(', ') || 'it took no notice'}`);
    }
    if (p?.cast) told.push(`it cast ${Object.entries(p.cast).map(([spell, n]) => `${spell} ${n} times`).join(', ')}`);
    about.visitor = null;
    go(7 * DAY);
    on('after a week');
    if (p) {
        const each = p.steps ? p.spent / p.steps : 0;
        // (What it meant to be on or go round, and was not.)
        if (p.lost) notes.push({ wrong: p.lost, site: true });
        if (each > SLOW) notes.push({ wrong: `its step() takes ${each.toFixed(1)} ms each time, ten times a second; ${SLOW} ms is the most` });
    }
    const said = world.tale.slice(tale).map((t) => t.says), counted = new Map();
    for (const s of said) counted.set(s, (counted.get(s) ?? 0) + 1);
    return { notes, told, looks, size: p?.size.map(of1) ?? null, triangles: p?.triangles ?? 0, tale: [...counted].slice(-12).map(([s, n]) => (n > 1 ? `${s} (${n} times)` : s)) };
}
