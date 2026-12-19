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

/** What is wrong in `world`, in words, or null. `meadow` is core.js's. */
export function wrongIn(world, meadow) {
    const { grass, herd, sky } = world;
    if (!(grass instanceof Float32Array) || grass.length !== meadow.can.length) return 'the meadow has lost its grass';
    for (let q = 0; q < grass.length; q++) if (!(grass[q] >= 0 && grass[q] <= 1)) return `the grass of cell ${q} is ${grass[q]}`;
    if (!Array.isArray(herd?.each) || !herd.each.length) return 'the deer are gone';
    for (const d of herd.each) {
        if (!d || typeof d.name !== 'string') return 'a deer has lost its name';
        const wrong = at(d.x, `${d.name}'s x`, -900, 900) ?? at(d.z, `${d.name}'s z`, -900, 900) ?? at(d.yaw, `${d.name}'s yaw`, -1e6, 1e6) ??
            at(d.going, `how fast ${d.name} goes`, 0, 20) ?? at(d.turn, `how ${d.name} turns`, -20, 20) ?? at(d.down, `how far ${d.name}'s head is down`, 0, 1) ?? at(d.look, `where ${d.name} looks`, -4, 4);
        if (wrong) return wrong;
    }
    if (!sky) return 'the sky is gone';
    for (const k of ['grey', 'rain', 'pour', 'wet']) { const wrong = at(sky[k], `the sky's ${k}`, 0, 1); if (wrong) return wrong; }
    if (!Array.isArray(world.tale)) return 'the tale is gone';
    return unsound(world, 'world');
}
