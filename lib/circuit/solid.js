// lib/circuit/solid.js — a board in the round, as a bro.cad assembly: to look at, to measure a case by, or to
// write as STEP. The parts are their cases as boxes, cans and pins, not the makers' models.
//
//   const a = solid(board);                       // parts: board, then each part by its name
//   bro.cad.write('lamp.step', a);
//   stage(canvas.getContext('scene'), board);     // shown, with lights and a camera
//
// Millimetres, x and y as on the board, z up, the board's underside at 0.

const BLACK = [0.06, 0.06, 0.07], TIN = [0.72, 0.73, 0.75], GOLD = [0.83, 0.68, 0.32], GREEN = [0.05, 0.3, 0.17], BLUE = [0.12, 0.32, 0.62], TAN = [0.72, 0.6, 0.45];
const COLOR = { R: BLACK, C: TAN, L: [0.25, 0.25, 0.27], FB: [0.25, 0.25, 0.27], F: [0.1, 0.35, 0.2], D: BLACK, Y: TIN, SW: BLACK, RV: BLUE };
const hex = (s) => [1, 3, 5].map((i) => (parseInt(s.slice(i, i + 2), 16) / 255) ** 2.2);

/** A part about its own middle on z = 0, turned as its footprint is: [{ solid, color }], the case first. */
function shape(item) {
    const { cad } = bro, { fp, part } = item, [w, h] = fp.body, at = [fp.at[0], fp.at[1], 0], high = Math.max(0.3, fp.high), out = [], box = (a, b, c, p) => cad.box(a, b, c, { at: p }), put = (solid, color) => out.push({ solid, color });
    const leads = (color, r = 0.3, from = -2.6, to = 0.4) => { const list = fp.pads.filter((p) => p.drill).map((p) => cad.cylinder(Math.min(r, p.drill / 2 - 0.05), to - from, { at: [p.x, p.y, from] })); if (list.length) put(list.length > 1 ? cad.union(...list) : list[0], color); };
    const feet = () => { const list = fp.pads.map((p) => box(p.w * 0.8, p.h * 0.8, 0.2, [p.x, p.y, 0])); put(cad.union(...list), TIN); };
    if (/^header/.test(fp.name)) { put(box(w, h, 2.54, at), BLACK); leads(GOLD, 0.32, -3, fp.high); return out; }
    if (/^screw/.test(fp.name)) { put(cad.union(...fp.pads.map((p) => cad.cylinder(1.9, 0.5, { at: [p.x, p.y, high] }))), TIN); out.unshift({ solid: box(w, h, high, at), color: BLUE }); leads(TIN, 0.5); return out; }
    if (/^radial/.test(fp.name)) { put(cad.cylinder(w / 2, high, { at }), [0.08, 0.1, 0.2]); leads(TIN); return out; }
    if (/^(axial|DO-41)$/.test(fp.name)) {
        const z = h / 2 + 0.2, span = fp.pads[1].x - fp.pads[0].x;
        put(cad.cylinder(h / 2, w, { at: [-w / 2, 0, z], axis: 'x' }), fp.name === 'axial' ? TAN : BLACK);
        put(cad.sweep(cad.circle(0.3), [[-span / 2, 0, -2.6], [-span / 2, 0, z], [-w / 2 + 0.2, 0, z]]).add(cad.sweep(cad.circle(0.3), [[span / 2, 0, -2.6], [span / 2, 0, z], [w / 2 - 0.2, 0, z]])), TIN);
        return out;
    }
    if (fp.name === 'TO-92') { put(cad.cylinder(2.4, 4.6, { at: [0, 0, 2] }).subtract(box(8, 4, 8, [0, -3.4, 0])), BLACK); leads(TIN, 0.25, -2.6, 2.2); return out; }
    if (fp.name === 'TO-220') { put(box(10.2, 4.4, 9, [0, 0.6, 3.5]), BLACK); put(box(10.2, 1.3, 6.2, [0, 2.1, 12.6]), TIN); leads(TIN, 0.5, -2.6, 3.7); return out; }
    if (fp.name === 'HC49') { put(cad.extrude(cad.slot(6.3, 2.3), high), TIN); leads(TIN, 0.25); return out; }
    if (fp.name === 'tact-6') { put(box(6, 6, 3.4, [0, 0, 0]), BLACK); put(cad.cylinder(1.7, high - 3.4, { at: [0, 0, 3.4] }), [0.5, 0.1, 0.08]); leads(TIN, 0.4); return out; }
    if (fp.name === 'testpoint') return [];
    if (fp.through) { put(box(w, h, high, at), COLOR[part.kind] || BLACK); leads(TIN); return out; }
    if (fp.pads.length === 2) {
        // A chip part: metal at both ends and the body between.
        const end = w * 0.2;
        put(box(w - 2 * end, h, high, at), part.def.led ? hex(part.def.paint) : COLOR[part.kind] || BLACK);
        put(cad.union(box(end, h, high, [-(w - end) / 2, 0, 0]), box(end, h, high, [(w - end) / 2, 0, 0])), TIN);
        return out;
    }
    put(box(w, h, high - 0.1, [at[0], at[1], 0.1]), COLOR[part.kind] || BLACK); feet();
    return out;
}

/** The board with its parts as a bro.cad assembly. A part of several colors is 'U1', 'U1 metal'. */
export function solid(b) {
    const { cad } = bro, [w, h] = b.size, out = cad.assembly(b.title || 'board'), drills = [...b.holes, ...b.pads.filter((p) => p.drill).map((p) => ({ x: p.x, y: p.y, d: p.drill }))];
    let plate = cad.box(w, h, b.thick, { at: [0, 0, 0], centered: false });
    if (drills.length) plate = plate.subtract(...drills.map((o) => cad.cylinder(o.d / 2, b.thick + 2, { at: [o.x, o.y, -1] })));
    out.add('board', plate, { color: GREEN, density: 1850 });
    // The copper that is seen: the pads, a little proud of the board.
    for (const layer of [0, 1]) {
        const pads = b.pads.filter((p) => p.layers.includes(layer)).map((p) => { const z = layer ? -0.04 : b.thick, s = p.shape === 'round' ? cad.cylinder(p.w / 2, 0.04, { at: [p.x, p.y, z] }) : cad.box(p.w, p.h, 0.04, { at: [p.x, p.y, z] }); return p.drill ? s.subtract(cad.cylinder(p.drill / 2, 1, { at: [p.x, p.y, z - 0.5] })) : s; });
        if (pads.length) out.add(layer ? 'pads below' : 'pads above', pads.length > 1 ? cad.union(...pads) : pads[0], { color: GOLD });
    }
    for (const i of b.items) shape(i).forEach(({ solid: s, color }, k) => {
        // On the lower side it is turned over first, about the board's y, as onBoard() has it for the pads.
        let part = i.side === 'bottom' ? s.rotate('y', 180) : s;
        if (i.turn) part = part.rotate('z', i.turn);
        out.add(k ? `${i.ref} metal${k > 1 ? ` ${k}` : ''}` : i.ref, part, { at: [i.x, i.y, i.side === 'bottom' ? -0.04 : b.thick + 0.04], color });
    });
    return out;
}

/**
 * Shows a board in a scene, one unit a millimetre and z up, with light from above: { assembly, shown, camera }.
 * `from` is where it is seen from: degrees about z, and above the board (below nothing: its underside).
 */
export function stage(scene, b, { from = [-60, 40], fov = 30, aspect = null } = {}) {
    const assembly = solid(b), shown = assembly.show(scene, { roughness: 0.45, edges: false }), [w, h] = b.size, target = [w / 2, h / 2, 2], [turn, up] = from.map((v) => v * Math.PI / 180), far = Math.hypot(w, h) * 0.62 / Math.tan(fov * Math.PI / 360), low = up < 0 ? -1 : 1;
    scene.setAmbient({ color: [0.45, 0.47, 0.5] });
    for (const [direction, intensity] of [[[0.4, 0.5, -low], 2.6], [[-0.7, 0.2, -0.5 * low], 0.9]]) scene.createLight({ type: 'directional', direction, color: [1, 1, 1], intensity, castsShadow: false });
    const camera = { position: [target[0] + far * Math.cos(up) * Math.cos(turn), target[1] + far * Math.cos(up) * Math.sin(turn), target[2] + far * Math.sin(up)], target, up: [0, 0, 1], fov, near: 1, far: 10 * far, ...(aspect ? { aspect } : {}) };
    scene.setCamera(camera);
    return { assembly, shown, camera };
}
