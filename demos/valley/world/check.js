// check.js — whether a world is whole: looked at after every step the rules
// take, so that no broken one is ever handed on or saved.

const at = (v, where, least, most) => (Number.isFinite(v) && v >= least && v <= most ? null : `${where} is ${v}`);

/** The first number in `v` that is none, by where it is, or null. (Whatever else a rule keeps in the world is its own.) */
function unsound(v, where) {
    if (typeof v === 'number') return Number.isFinite(v) ? null : `${where} is ${v}`;
    if (v === null || typeof v !== 'object' || ArrayBuffer.isView(v)) return null;
    for (const [k, inner] of Object.entries(v)) { const wrong = unsound(inner, `${where}.${k}`); if (wrong) return wrong; }
    return null;
}

/** What is wrong with what a thing has made of itself, in words, or null. */
export function wrongWithMe(me) {
    for (const k of ['x', 'y', 'z', 'yaw']) if (!Number.isFinite(me[k])) return `me.${k} is ${me[k]}; it must stay a number`;
    if (Math.abs(me.x) > 560 || Math.abs(me.z) > 560 || me.y < -20 || me.y > 400) return `it is at [${me.x.toFixed(1)}, ${me.y.toFixed(1)}, ${me.z.toFixed(1)}], out of the valley`;
    if (me.light !== undefined && !(me.light >= 0 && me.light <= 4)) return `me.light is ${me.light}; it goes from 0 to 4`;
    if (me.parts !== undefined && (me.parts === null || typeof me.parts !== 'object')) return 'me.parts must hold an object for each part that moves, { name: { yaw, tilt, roll, x, y, z } }';
    let text;
    try { text = JSON.stringify(me); } catch { return 'what it keeps in me must be plain data: numbers, words, lists and objects'; }
    if (text.length > 20000) return `it keeps ${text.length} characters in me; 20000 are the most`;
    return unsound(me, 'me');
}

/** What is wrong in `world`, in words, or null. `meadow` is core.js's. */
export function wrongIn(world, meadow) {
    const { grass, herd, sky } = world, wild = meadow.can.length > 0;
    // (The chamber has no meadow, and no deer.)
    if (wild && (!(grass instanceof Float32Array) || grass.length !== meadow.can.length)) return 'the meadow has lost its grass';
    if (wild) for (let q = 0; q < grass.length; q++) if (!(grass[q] >= 0 && grass[q] <= 1)) return `the grass of cell ${q} is ${grass[q]}`;
    if (wild && (!Array.isArray(herd?.each) || !herd.each.length)) return 'the deer are gone';
    for (const d of herd?.each ?? []) {
        if (!d || typeof d.name !== 'string') return 'a deer has lost its name';
        const wrong = at(d.x, `${d.name}'s x`, -900, 900) ?? at(d.z, `${d.name}'s z`, -900, 900) ?? at(d.yaw, `${d.name}'s yaw`, -1e6, 1e6) ??
            at(d.going, `how fast ${d.name} goes`, 0, 20) ?? at(d.turn, `how ${d.name} turns`, -20, 20) ?? at(d.down, `how far ${d.name}'s head is down`, 0, 1) ?? at(d.look, `where ${d.name} looks`, -4, 4);
        if (wrong) return wrong;
    }
    if (!sky) return 'the sky is gone';
    for (const k of ['grey', 'rain', 'pour', 'wet', 'snow', 'cold', 'lying']) { const wrong = at(sky[k], `the sky's ${k}`, 0, 1); if (wrong) return wrong; }
    if (!Array.isArray(world.tale)) return 'the tale is gone';
    return unsound(world, 'world');
}
