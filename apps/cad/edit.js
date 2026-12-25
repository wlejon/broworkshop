// edit.js — what a hand does to a part, written into its program: the sizes it declares, and
// a step more (a hole, a boss, a round edge) with sizes of its own before the last `return`.
// Everything here is text in, text out; whether the new program runs is tried by its caller.

const { cad } = bro;
const NUMBER = String.raw`-?\d[\d_]*(?:\.\d+)?`;

/**
 * The sizes a program declares: a line with `const` at its beginning whose names have plain numbers.
 * [{ line, sizes: [{ name, value, from, to }] }], `from` and `to` around the number.
 */
export function sizesOf(code) {
    const out = [];
    let at = 0;
    code.split('\n').forEach((text, line) => {
        if (/^const\s/.test(text)) {
            const sizes = [], each = new RegExp(String.raw`(?:^const\s+|,\s*)([A-Za-z_$][\w$]*)\s*=\s*(${NUMBER})(?=\s*(?:[,;]|$))`, 'g');
            // Names within brackets are a call's or a list's, and no sizes.
            for (let m; (m = each.exec(text));) {
                const before = text.slice(0, m.index), open = (before.match(/[([{]/g) || []).length - (before.match(/[)\]}]/g) || []).length;
                if (open) continue;
                const to = at + m.index + m[0].length;
                sizes.push({ name: m[1], value: Number(m[2].replace(/_/g, '')), from: to - m[2].length, to });
                each.lastIndex = m.index + m[0].length;
            }
            if (sizes.length) out.push({ line, sizes });
        }
        at += text.length + 1;
    });
    return out;
}

/** A name as words: 'holeX' is 'Hole x'. */
export const words = (name) => { const s = name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2').replace(/_/g, ' ').toLowerCase(); return s[0].toUpperCase() + s.slice(1); };

/** A name like `want` that the program does not have. */
function free(code, want) { let name = want; for (let k = 2; new RegExp(String.raw`\b${name}(?![a-z])`).test(code); k++) name = want + k; return name; }

/**
 * The program with one step more. `sizes` is [[ending, value]] of numbers to declare, named `name` and the ending;
 * `make(part, names, name)` gives the expression of the new part. Null where the program does not end by returning one.
 */
export function withStep(code, name, sizes, make) {
    const end = /^return\s+([\s\S]*?);?\s*$/m.exec(code), last = end && /^return\s+([^\n][\s\S]*?);?\s*$/.exec(code.slice(end.index));
    if (!last) return null;
    const head = code.slice(0, end.index).replace(/\s*$/, ''), given = last[1], own = free(code, name), names = sizes.map(([ending]) => own + ending);
    const plain = /^[A-Za-z_$][\w$]*$/.test(given) && new RegExp(String.raw`^let\s+(?:[^\n;]*,\s*)?${given}\s*=`, 'm').test(head), part = plain ? given : free(code, 'part');
    const says = sizes.length ? `const ${sizes.map(([, v], i) => `${names[i]} = ${v}`).join(', ')};\n` : '';
    return { code: `${head}\n${plain ? '' : `let ${part} = ${given};\n`}\n${says}${part} = ${make(part, names, own)};\n\nreturn ${part};\n`, names };
}

const round = (v, step = 1) => +(Math.round(v / step) * step).toFixed(3) || 0;
const list = (p) => `[${p.map((v) => round(v, 0.01)).join(', ')}]`;

/**
 * What names a face at any size of the part, as a pick of bro.cad, or null: its name; or, as a hollowed part's inner walls
 * answer to the outer ones' names too, its name and which way it looks.
 */
function lasting(solid, face) {
    const names = face.tags.filter((t) => !t.startsWith(':')), only = (pick) => { const l = solid.faces(pick); return l.length === 1 && l[0].id === face.id; };
    const plainly = names.find(only);
    if (plainly) return plainly;
    const looks = face.type === 'plane' ? { normal: face.normal.map((v) => +v.toFixed(6) || 0) } : { type: face.type, inward: !!face.inward };
    return names.map((tag) => ({ tag, ...looks })).find(only) || null;
}
const written = (pick) => (typeof pick === 'string' ? `'${pick}'` : `{ ${Object.entries(pick).map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : typeof v === 'string' ? `'${v}'` : v}`).join(', ')} }`);
/** How a program finds a face again: by what lasts, else by its place. */
export function faceBy(solid, face) {
    const pick = lasting(solid, face);
    return pick ? written(pick) : `{ type: '${face.type}', near: ${list(face.center)} }`;
}
export function edgeBy(solid, edge) {
    const between = edge.faces.map((id) => lasting(solid, solid.faces(id)[0]));
    return between.length === 2 && between.every(Boolean) && solid.edges({ between }).length === 1 ? `{ between: [${between.map(written).join(', ')}] }` : `{ near: ${list(edge.mid)} }`;
}

/** A size that suits a part: about a share of its smaller sides, in whole or half millimetres. */
export function fitting(solid, share) {
    const s = [...solid.bounds.size].sort((a, b) => a - b), v = share * Math.sqrt(s[0] * s[1]);
    return v >= 10 ? round(v, 5) : v >= 2 ? round(v) : Math.max(0.1, round(v, v >= 0.5 ? 0.5 : 0.1));
}

/** Where a place on a flat face is, from the face's middle along its plane, in whole millimetres. */
export function placeOn(face, point) {
    const p = cad.plane(face), d = point.map((v, k) => v - p.origin[k]), y = p.y || [0, 1, 2].map((k) => p.normal[(k + 1) % 3] * p.x[(k + 2) % 3] - p.normal[(k + 2) % 3] * p.x[(k + 1) % 3]);
    return [p.x, y].map((a) => round(d[0] * a[0] + d[1] * a[1] + d[2] * a[2]));
}

/**
 * How deep a hole is to go that begins at a place on a flat face: through the wall that is there, and not on through one behind
 * it that nobody looked at. Null where there is no other: such a hole goes through at any size of the part.
 */
export function throughFirst(solid, face, point) {
    const p = cad.plane(face), n = p.normal, r = 0.02, far = 2 * Math.hypot(...solid.bounds.size), from = point.map((v, k) => v - p.origin[k]), y = [0, 1, 2].map((k) => n[(k + 1) % 3] * p.x[(k + 2) % 3] - n[(k + 2) % 3] * p.x[(k + 1) % 3]);
    const at = [p.x, y].map((a) => from[0] * a[0] + from[1] * a[1] + from[2] * a[2]), needle = cad.extrude(cad.circle(r, { at }), { plane: p, from: -far, to: 0 });
    const walls = solid.intersect(needle).lumps().map((s) => { const thick = s.volume / (Math.PI * r * r), c = [...s.center].map((v, k) => v - point[k]); return { thick, at: -(c[0] * n[0] + c[1] * n[1] + c[2] * n[2]) - thick / 2 }; }).sort((a, b) => a.at - b.at);
    if (walls.length < 2) return null;
    const [one, two] = walls, end = one.at + one.thick;
    // As deep again as the wall is thick, so that it goes through a thicker one too, and never near the next.
    return round(end + Math.min(one.thick, (two.at - end) / 3), 0.1);
}

/** What can be done with what is picked: [{ title, name, sizes(k), make }], `k` making the sizes smaller where they are too much. */
export function deeds(solid, item) {
    if (item.kind === 'edge') {
        const by = edgeBy(solid, item.data), size = fitting(solid, 0.1);
        return [
            { title: 'Round', name: 'round', sizes: (k) => [['', round(size * k, 0.1)]], make: (part, [r]) => `${part}.fillet(${by}, ${r})` },
            { title: 'Bevel', name: 'bevel', sizes: (k) => [['', round(size * k, 0.1)]], make: (part, [w]) => `${part}.chamfer(${by}, ${w})` },
        ];
    }
    const by = faceBy(solid, item.data), size = fitting(solid, 0.25);
    const out = [];
    if (item.data.type === 'plane') {
        const [x, y] = placeOn(item.data, item.point), at = [['X', x], ['Y', y]];
        out.push(
            { title: 'Hole', name: 'hole', sizes: (k) => { const deep = throughFirst(solid, item.data, item.point); return [['', round(size * k, 0.1)], ...at, ...(deep ? [['Depth', deep]] : [])]; }, make: (part, [d, u, v, deep], name) => `${part}.hole({ on: ${by}, at: [${u}, ${v}], diameter: ${d}, ${deep ? `depth: ${deep}, flat: true, ` : ''}name: '${name}' })` },
            { title: 'Boss', name: 'boss', sizes: (k) => [['', round(1.5 * size * k, 0.1)], ['Height', round(size * k, 0.1)], ...at], make: (part, [d, high, u, v], name) => `${part}.add(cad.extrude(cad.circle(${d} / 2, { at: [${u}, ${v}] }), ${high}, { plane: ${part}.face(${by}), name: '${name}' }))` },
            { title: 'Pocket', name: 'pocket', sizes: (k) => [['Width', round(2 * size * k, 0.1)], ['Length', round(2 * size * k, 0.1)], ['Depth', round(0.5 * size * k, 0.1)], ...at], make: (part, [w, l, deep, u, v], name) => `${part}.subtract(cad.extrude(cad.rect(${w}, ${l}, { at: [${u}, ${v}] }), { plane: ${part}.face(${by}), from: -${deep}, to: 0.1, name: '${name}' }))` },
            { title: 'Hollow out', name: 'wall', sizes: (k) => [['', round(Math.max(1, 0.4 * size) * k, 0.1)]], make: (part, [t]) => `${part}.shell(${t}, { open: ${by} })` },
        );
    }
    out.push({ title: 'Round its edges', name: 'round', sizes: (k) => [['', round(0.4 * size * k, 0.1)]], make: (part, [r]) => `${part}.fillet({ of: ${by} }, ${r})` });
    return out;
}

/** What a part begins as. */
export const SHAPES = [
    ['Block', "const width = 60, depth = 40, height = 20;\n\nlet part = cad.box(width, depth, height, { name: 'block' });\n\nreturn part;\n"],
    ['Plate', "const width = 80, depth = 50, thick = 5, corner = 6;\n\nlet part = cad.extrude(cad.rect(width, depth, { radius: corner }), thick, { name: 'plate' });\n\nreturn part;\n"],
    ['Cylinder', "const across = 40, height = 30;\n\nlet part = cad.cylinder(across / 2, height, { name: 'cylinder' });\n\nreturn part;\n"],
    ['Tube', "const across = 40, bore = 30, height = 50;\n\nlet part = cad.cylinder(across / 2, height, { name: 'tube' });\npart = part.hole({ on: 'tube:top', diameter: bore, name: 'bore' });\n\nreturn part;\n"],
];
