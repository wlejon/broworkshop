// lib/sheetmetal/sheets.js — the drawing for the workshop: the sheet laid flat with its
// bend lines and sizes, the table of bends, and the part as it is when folded.

const SCALES = [10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01];
const n = (v, digits = 2) => String(+v.toFixed(digits));
const escaped = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const COLUMNS = [['', 0], ['bend', 6], ['way', 40], ['angle', 54], ['radius', 68], ['length', 82], ['k', 98], ['deduction', 110], ['gauge', 130]];

/** One sheet for a SheetPart: a CadDrawing. */
export function patternSheet(part, { sheet = 'A3', title = {} } = {}) {
    const { cad } = bro, flat = part.flat(), t = part.thickness, rows = part.table();
    const d = cad.drawing(cad.extrude(flat.outline, t), { sheet, title: { name: part.name, material: `${part.material.name}, ${n(t)} mm`, ...title }, scale: 1 }), [w, h] = d.size;
    const room = [w - 200, h - 95], v = d.view('top', { scale: 1, hidden: false });
    v.scale = d.scale = SCALES.find((s) => flat.size[0] * s <= room[0] && flat.size[1] * s <= room[1]) || Math.min(room[0] / flat.size[0], room[1] / flat.size[1]);
    v.at = [28 + room[0] / 2, 28 + room[1] / 2];
    const { min: a, max: b } = flat;
    d.dimension(v, [a[0], a[1], t], [b[0], a[1], t], { along: 'x', offset: 10 });
    d.dimension(v, [b[0], a[1], t], [b[0], b[1], t], { along: 'y', offset: 10 });
    // Folded, in the free corner over the title.
    const plane = cad.plane({ normal: [1, -1, 0.8], x: [1, 1, 0] }), iso = new cad.CadView(d, 'folded', part.solid, plane, { hidden: false, scale: 1, at: [w - 85, h - 105] });
    iso.scale = SCALES.find((s) => s <= Math.min(130 / iso.size[0], 70 / iso.size[1])) || 0.01;
    d.views.push(iso);
    const left = w - 162, top = 24;
    for (const [name, x] of COLUMNS) d.note(name, [left + x, top]);
    rows.forEach((r, i) => [r.n, r.name, r.way, `${n(r.angle, 1)}°`, n(r.radius), n(r.length), n(r.k, 3), n(r.deduction), n(r.gauge)].forEach((text, k) => d.note(k === 1 && String(text).length > 17 ? `${String(text).slice(0, 16)}…` : text, [left + COLUMNS[k][1], top + 6 * (i + 1)])));
    d.note(`Flat ${n(flat.size[0])} × ${n(flat.size[1])} mm, ${n(part.mass, 1)} g, cut ${n(flat.cut, 0)} mm with ${flat.holes + 1} ${flat.holes ? 'starts' : 'start'}`, [left, top + 6 * (rows.length + 2)]);
    // The bend lines are on the sheet alone, not on the part.
    const plain = d.svg.bind(d);
    d.svg = () => {
        const more = rows.map((r) => {
            const [p, q] = r.line.map((c) => v.place([c[0], c[1], t])), mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
            let turn = Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI;
            if (turn > 90.01) turn -= 180; else if (turn <= -89.99) turn += 180;
            return `<path d="M${n(p[0], 3)} ${n(p[1], 3)} L${n(q[0], 3)} ${n(q[1], 3)}" fill="none" stroke="#000" stroke-width="0.25" stroke-dasharray="${r.way === 'up' ? '6 1.5 1 1.5' : '3 1.5'}"/>`
                + `<text x="${n(mid[0], 3)}" y="${n(mid[1], 3)}" dy="-1" transform="rotate(${n(turn, 3)} ${n(mid[0], 3)} ${n(mid[1], 3)})" font-family="sans-serif" font-size="2.8" text-anchor="middle" fill="#000">${escaped(`${r.n}: ${r.way} ${n(r.angle, 1)}° R${n(r.radius)}`)}</text>`;
        });
        return plain().replace(/<\/svg>\s*$/, `${more.join('')}</svg>`);
    };
    return d;
}
