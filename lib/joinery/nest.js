// lib/joinery/nest.js — a cut list, and its pieces laid on boards and sheets as they are bought:
// straight saw cuts from edge to edge, the kerf between them, the grain along the board.

const mm = (v) => String(+v.toFixed(1));

/** Pieces alike counted together: [{ names, count, length, width, thickness, wood, joints, sheet, turns }], the thickest and longest first. */
export function cutList(work) {
    const out = [];
    for (const b of work.boards.values()) {
        const c = b.cut, old = out.find((r) => r.wood === b.wood.name && ['length', 'width', 'thickness'].every((k) => Math.abs(r[k] - c[k]) < 0.05));
        if (old) { old.count++; old.names.push(b.name); } else out.push({ names: [b.name], count: 1, ...c, wood: b.wood.name, sheet: !!b.wood.sheet, turns: !!b.wood.turns });
    }
    return out.sort((a, b) => b.thickness - a.thickness || b.length - a.length || b.width - a.width);
}

/** What is bought unless `stock` says: [length, width]. A board of wood is `width` wide at the most; wider pieces are glued up. */
export const USUAL = { board: [2400, 200], sheet: [2440, 1220] };

// Strips that a wide piece is glued up from, with 3 mm each for jointing the edges.
function strips(piece, width) {
    const n = Math.ceil((piece.width + 1e-6) / (width - 3)) || 1;
    return n > 1 ? { n, width: piece.width / n + 3 } : { n: 1, width: piece.width };
}

/**
 * The pieces laid out: { sheets, missing, used }. A sheet is { stock, length, width, thickness, wood,
 * parts: [{ name, x, y, length, width, turned }], used } with x along the grain. `kerf` is what the saw
 * takes (3), `trim` what is cut off all round first (5; 0 for the width of sheets that come clean),
 * `spare` how much longer a piece is sawn than it ends up (0). `stock` is a list of
 * { wood, thickness, length, width, count }.
 */
export function nest(list, { stock = [], kerf = 3, trim = 5, spare = 0 } = {}) {
    const sheets = [], missing = [], glued = [], groups = new Map();
    for (const r of list) { const k = `${r.wood} ${r.thickness}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    for (const rows of groups.values()) {
        const [{ wood, thickness, sheet }] = rows, own = stock.filter((s) => (s.wood === undefined || s.wood === wood) && Math.abs(s.thickness - thickness) < 0.05).map((s) => ({ ...s, left: s.count === undefined ? Infinity : s.count }));
        const [l, w] = USUAL[sheet ? 'sheet' : 'board'], widest = rows.reduce((n, r) => Math.max(n, r.length), 0) + spare + 2 * trim;
        // Boards come in steps of 600 mm, and are as long as the longest piece wants.
        const kinds = own.length ? own : [{ length: sheet ? l : Math.max(l, Math.ceil(widest / 600) * 600), width: sheet ? w : Math.max(w, 2 * trim + Math.min(w, thickness)), left: Infinity }], room = Math.max(...kinds.map((k) => k.width)) - 2 * trim;
        const pieces = [];
        for (const r of rows) {
            const s = sheet ? { n: 1, width: r.width } : strips(r, room);
            if (s.n > 1) glued.push({ names: r.names, strips: s.n, width: s.width });
            for (const name of r.names) for (let i = 0; i < s.n; i++) pieces.push({ name: s.n > 1 ? `${name} ${i + 1}/${s.n}` : name, length: r.length + spare, width: s.width, turns: r.turns });
        }
        pieces.sort((a, b) => b.length * b.width - a.length * a.width || b.length - a.length);
        const open = [], fits = (free, p, turned) => { const a = turned ? p.width : p.length, b = turned ? p.length : p.width; return a <= free.a + 1e-6 && b <= free.b + 1e-6 ? { a, b, rest: Math.min(free.a - a, free.b - b) } : null; };
        for (const p of pieces) {
            const place = (list) => { let best = null; for (const s of list) for (const f of s.free) for (const turned of p.turns ? [false, true] : [false]) { const q = fits(f, p, turned); if (q && (!best || q.rest < best.rest)) best = { ...q, s, f, turned }; } return best; };
            let at = place(open);
            if (!at) {
                const fresh = kinds.filter((k) => k.left > 0).map((k) => ({ kind: k, free: [{ x: trim, y: trim, a: k.length - 2 * trim, b: k.width - 2 * trim }] }));
                at = place(fresh);
                if (!at) { missing.push(p.name); continue; }
                at.s.kind.left--;
                Object.assign(at.s, { stock: `${wood} ${mm(at.s.kind.length)} × ${mm(at.s.kind.width)} × ${mm(thickness)}`, length: at.s.kind.length, width: at.s.kind.width, thickness, wood, parts: [] });
                open.push(at.s);
            }
            const { s, f, a, b, turned } = at;
            s.parts.push({ name: p.name, x: f.x, y: f.y, length: a, width: b, turned });
            // What is left is cut in two from edge to edge, so that the larger rest stays as large as it can.
            s.free.splice(s.free.indexOf(f), 1);
            const ra = f.a - a - kerf, rb = f.b - b - kerf, across = Math.max(ra * f.b, a * rb) >= Math.max(ra * b, f.a * rb);
            const right = { x: f.x + a + kerf, y: f.y, a: ra, b: across ? f.b : b }, above = { x: f.x, y: f.y + b + kerf, a: across ? a : f.a, b: rb };
            for (const r of [right, above]) if (r.a > 20 && r.b > 10) s.free.push(r);
        }
        for (const { kind, free, ...s } of open) sheets.push({ ...s, used: s.parts.reduce((n, p) => n + p.length * p.width, 0) / (s.length * s.width) });
    }
    const all = sheets.reduce((n, s) => n + s.length * s.width, 0);
    return { sheets, missing, glued, used: all ? sheets.reduce((n, s) => n + s.used * s.length * s.width, 0) / all : 0 };
}

const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** The boards and sheets drawn under each other, as SVG in millimetres; lines show the way of the grain. */
export function nestSvg({ sheets }, { gap = 90 } = {}) {
    const wide = Math.max(1, ...sheets.map((s) => s.length)) + 40;
    let y = 0;
    const body = sheets.map((s, i) => {
        y += 60;
        const top = y, out = [`<text x="20" y="${top - 15}" font-size="32" fill="#333">${i + 1}. ${safe(s.stock)}, ${Math.round(s.used * 100)} % used</text>`, `<rect x="20" y="${top}" width="${s.length}" height="${s.width}" fill="#eee7da" stroke="#8a7a60" stroke-width="2"/>`];
        for (const p of s.parts) {
            const x = 20 + p.x, v = top + p.y, size = Math.min(30, p.width * 0.45, p.length / 7);
            out.push(`<rect x="${mm(x)}" y="${mm(v)}" width="${mm(p.length)}" height="${mm(p.width)}" fill="#d9b98a" stroke="#4d3b20" stroke-width="2"/>`);
            for (let k = 1; k < 4; k++) if (!p.turned) out.push(`<path d="M${mm(x + 8)} ${mm(v + p.width * k / 4)}H${mm(x + p.length - 8)}" stroke="#c4a070" stroke-width="1"/>`);
            out.push(`<text x="${mm(x + p.length / 2)}" y="${mm(v + p.width / 2 + size * 0.35)}" font-size="${mm(size)}" text-anchor="middle" fill="#2c2110">${safe(p.name)}  ${mm(p.length)} × ${mm(p.width)}</text>`);
        }
        y += s.width + gap - 60;
        return out.join('');
    }).join('\n');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${y + 20}" width="${wide / 4}" height="${(y + 20) / 4}" font-family="sans-serif">\n<rect width="100%" height="100%" fill="#fff"/>\n${body}\n</svg>`;
}
