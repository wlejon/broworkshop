// net.js — a folding carton: one flat sheet, where each side of the box lies on it and which way up it is read, and the same sheet folded.
//
//   const box = createNet({ wide: 90, tall: 120, deep: 45 });        // mm, outside
//   box.panels.lid                                                   // { x, y, w, h, turn, outline, ... } on the flat sheet
//   box.put('lid', svg)                                              // svg drawn 0, 0 to w, h as somebody reads it, laid on the sheet
//   box.folded({ lid: 0.4 }).front.at(x, y)                          // where a place of the sheet is in space, the lid not quite shut
//
// The lid is hinged at the back and the base at the front, so that what stands on the front goes on under the box without a cut, and what comes over the back goes on over the lid.
// Left and right are the reader's, who has the front before them. Flat, y is down and the printed side is up; folded, y is up, the front's upper left corner is 0, tall, 0 and the box lies behind it.
const f = (v) => +v.toFixed(3);

/** `board` its thickness; `tuck` how far a flap goes in; `glue` the strip nobody sees; `thumb` the radius of the bite in the front to lift the lid by, 0 for none; `bleed` how far colour goes on past a cut. */
export function createNet({ wide: W, tall: H, deep: D, board = 0.4, tuck = 14, glue = 12, thumb = 8, bleed = 3 } = {}) {
    for (const [k, v] of Object.entries({ wide: W, tall: H, deep: D })) if (!(v > 0)) throw new Error(`createNet() needs ${k} in mm, and got ${v}`);
    if (tuck > H / 2) throw new Error(`a tuck of ${tuck} mm is too long for a box ${H} mm tall`); if (thumb * 2 > W * 0.6) throw new Error(`a thumb hole of ${2 * thumb} mm is too wide for a front of ${W} mm`);
    const m = bleed + 5, flap = Math.min(W / 2 - 2, D + tuck - 4), up = m + tuck + D, xB = m + glue, xL = xB + W - board, xF = xL + D, xR = xF + W, panels = {}, down = up + H;
    /** `side`: where its hinge is on its parent; `turn`: how far what is read on it is turned on the sheet; `free`: sides that are cut, and how far colour goes past each, mm. */
    const add = (name, parent, side, x, y, w, h, turn, outline, free) => { panels[name] = { name, parent, side, x, y, w, h, turn, wide: turn % 180 ? h : w, tall: turn % 180 ? w : h, outline: outline.map(([u, v]) => [x + u, y + v]), free }; };
    const rect = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]], b = board, round = (w, h, r, upward) => { const p = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2; p.push([w - 0.5 - r + r * Math.sin(a), r - r * Math.cos(a)]); } const all = [[0.5, h], ...p.map(([x, y]) => [w - x, y]).reverse(), ...p, [w - 0.5, h]]; return upward ? all : all.map(([x, y]) => [x, h - y]).reverse(); };
    // (Dust flaps are set back a little where the lid comes down, and cut slanting so that they go in.)
    const dust = (w, h, upward) => { const s = Math.min(4, w * 0.12), q = [[0, h], [1.5, h - 1.5], [s, 0], [w - s, 0], [w - 1.5, h - 1.5], [w, h]]; return upward ? q : q.map(([x, y]) => [x, h - y]).reverse(); };
    const bite = []; for (let i = 0; i <= 24 && thumb; i++) { const a = Math.PI - i / 24 * Math.PI; bite.push([W / 2 + thumb * Math.cos(a), thumb * 0.8 * Math.sin(a)]); }
    // Colour goes past a cut by `far`, the whole bleed, or by `near` where another flap is cut beside it.
    const far = bleed, near = Math.min(bleed, 1.2);
    add('front', null, null, xF, up, W, H, 0, [[0, 0], ...bite, [W, 0], [W, H], [0, H]], { top: far });
    add('left', 'front', 'left', xL, up, D, H, 0, rect(D, H), {}); 
    // (The back is a board narrower, so that the glued strip lies inside the right side and not in it.)
    const w = W - b; add('back', 'left', 'left', xB, up, w, H, 0, rect(w, H), { bottom: far });
    add('glue', 'back', 'left', xB - glue, up, glue, H, 0, [[0, 6], [glue, 0], [glue, H], [0, H - 6]], {}); add('right', 'front', 'right', xR, up, D - b, H, 0, rect(D - b, H), { right: far });
    // (Lid and base are a board less deep, so that what is tucked in lies behind the side it goes behind.)
    const d1 = D - b; add('lid', 'back', 'top', xB, up - d1, w, d1, 180, rect(w, d1), { left: far, right: near }); add('lidTuck', 'lid', 'top', xB, up - d1 - tuck, w, tuck, 180, round(w, tuck, tuck * 0.7, true), { top: far, left: far, right: near });
    add('base', 'front', 'bottom', xF, down, W, d1, 0, rect(W, d1), { left: near, right: near }); add('baseTuck', 'base', 'bottom', xF, down + d1, W, tuck, 0, round(W, tuck, tuck * 0.7, false), { bottom: far, left: near, right: near });
    add('leftFlap', 'left', 'top', xL, up + b - flap, D, flap, 270, dust(D, flap, true), { top: far }); add('rightFlap', 'right', 'top', xR, up + b - flap, D - b, flap, 90, dust(D - b, flap, true), { top: far });
    add('leftFoot', 'left', 'bottom', xL, down - b, D, flap, 0, dust(D, flap, false), { bottom: far }); add('rightFoot', 'right', 'bottom', xR, down - b, D - b, flap, 0, dust(D - b, flap, false), { bottom: far });
    const sheet = { w: xR + D - b + m, h: down + D + tuck + m };

    // What is cut and what is creased: an edge that lies along the hinge is creased, unless it is one of the free pieces beside it.
    const lines = { cut: [], crease: [] }, same = (a, c) => Math.abs(a - c) < 0.02, hinge = (p) => (p.side === 'left' ? [[p.x + p.w, p.y], [p.x + p.w, p.y + p.h]] : p.side === 'right' ? [[p.x, p.y], [p.x, p.y + p.h]] : p.side === 'top' ? [[p.x, p.y + p.h], [p.x + p.w, p.y + p.h]] : [[p.x, p.y], [p.x + p.w, p.y]]);
    for (const p of Object.values(panels)) if (p.parent) lines.crease.push(hinge(p));
    const creased = (a, c) => lines.crease.some(([s, t]) => (same(s[0], t[0]) ? same(a[0], s[0]) && same(c[0], s[0]) && Math.min(a[1], c[1]) > s[1] - 0.5 && Math.max(a[1], c[1]) < t[1] + 0.5 : Math.abs(a[1] - s[1]) < b + 0.02 && Math.abs(c[1] - s[1]) < b + 0.02 && Math.min(a[0], c[0]) > s[0] - 0.6 && Math.max(a[0], c[0]) < t[0] + 0.6));
    for (const p of Object.values(panels)) p.outline.forEach((a, i) => { const c = p.outline[(i + 1) % p.outline.length]; if (!creased(a, c)) lines.cut.push([a, c]); });

    const of = (name) => panels[name] ?? (() => { throw new Error(`this box has no '${name}'; it has ${Object.keys(panels).join(', ')}`); })();
    /** What colour may cover for this side: a hair over the crease where it is folded, so that no board shows in it, past the cut where it is cut. */
    const room = (name) => { const p = of(name), g = (k) => Math.min(bleed, p.free[k] ?? 0.12); return [p.x - g('left'), p.y - g('top'), p.w + g('left') + g('right'), p.h + g('top') + g('bottom')]; };
    const matrix = (p) => (p.turn === 180 ? `matrix(-1 0 0 -1 ${f(p.x + p.w)} ${f(p.y + p.h)})` : p.turn === 270 ? `matrix(0 -1 1 0 ${f(p.x)} ${f(p.y + p.h)})` : p.turn === 90 ? `matrix(0 1 -1 0 ${f(p.x + p.w)} ${f(p.y)})` : `matrix(1 0 0 1 ${f(p.x)} ${f(p.y)})`);
    /** A drawing of one side, 0, 0 its upper left as it is read, on the sheet and nowhere past its room. */
    const put = (name, svg) => { const [x, y, w, h] = room(name); return `<clipPath id="side-${name}"><path d="M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z"/></clipPath><g clip-path="url(#side-${name})"><g transform="${matrix(of(name))}">${svg}</g></g>`; };
    /** From a place as it is read to a place on the sheet. */
    const flat = (name, x, y) => { const p = of(name); return p.turn === 180 ? [p.x + p.w - x, p.y + p.h - y] : p.turn === 270 ? [p.x + y, p.y + p.h - x] : p.turn === 90 ? [p.x + p.w - y, p.y + x] : [p.x + x, p.y + y]; };

    /** Folded: every side with a frame in space. `open` { side: 0 shut .. 1 flat on } for those that are not shut. */
    const folded = (open = {}) => {
        for (const k of Object.keys(open)) of(k); const out = {}, mul = (a, k) => a.map((v) => v * k), sum = (...l) => l[0].map((_, i) => l.reduce((s, v) => s + v[i], 0));
        for (const p of Object.values(panels)) {
            let O, o, ex, ey, n; if (!p.parent) { o = [p.x, p.y]; O = [0, H, 0]; ex = [1, 0, 0]; ey = [0, -1, 0]; n = [0, 0, 1]; }
            else { const q = out[p.parent]; o = hinge(p)[0]; O = q.at(o[0], o[1]); const a = (1 - (open[p.name] ?? 0)) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), flatwise = p.side === 'left' || p.side === 'right', k = p.side === 'left' || p.side === 'top' ? -1 : 1, U = mul(flatwise ? q.ex : q.ey, k), V = sum(mul(U, c), mul(q.n, -s)); n = sum(mul(q.n, c), mul(U, s)); ex = flatwise ? mul(V, k) : q.ex; ey = flatwise ? q.ey : mul(V, k); }
            out[p.name] = { name: p.name, ex, ey, n, at: (x, y) => sum(O, mul(ex, x - o[0]), mul(ey, y - o[1])) };
        }
        return out;
    };
    const way = (list) => list.map(([a, c]) => `M${f(a[0])} ${f(a[1])}L${f(c[0])} ${f(c[1])}`).join('');
    return { wide: W, tall: H, deep: D, board, bleed, thumb, panels, sheet, lines, room, put, flat, folded, cut: way(lines.cut), crease: way(lines.crease) };
}
