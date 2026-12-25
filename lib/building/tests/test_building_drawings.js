// Drawings, the solid house, the walk and the IFC file. The shots are to be looked at.
//
// Run: bash scripts/validate.sh --tests lib/building
import { check, done, eq, near, shot, test, tier } from '/lib/kit/test.js';
import { bungalow, cabin, family } from '/lib/building/examples/houses.js';
import { drawings, guidOf, localTime, planSheet, sectionLine, solids, Stage, toIFC, toPDF, walkOf } from '/lib/building/index.js';

const out = document.getElementById('out');
if (out) out.hidden = true;
const page = document.createElement('div');
page.style.cssText = 'position:fixed;inset:0;background:#fff;overflow:hidden';
document.body.append(page);
// As large as the window holds it, in its own proportions.
const fitted = (node, w, h) => { const k = Math.min(innerWidth / w, innerHeight / h); node.style.cssText = `display:block;width:${w * k}px;height:${h * k}px`; page.replaceChildren(node); };
const show = (sheet, name) => { fitted(sheet.canvas({ dpi: 110 }), sheet.width, sheet.height); shot(`building-${name}`); };
const houses = { cabin: cabin(), bungalow: bungalow(), family: family({ effort: tier(0.2, 1) }).building };

for (const [name, b] of Object.entries(houses)) test(`the drawings of the ${name}`, () => {
    const set = drawings(b);
    eq(set.length, b.storeys.length + 3);
    for (const s of set) {
        check(s.shapes.every((p) => (p.t === 'text' ? [p.x, p.y] : p.rings.flat(2)).every(Number.isFinite)), `${s.name}: every number is one`);
        const off = s.shapes.filter((p) => p.t === 'path').flatMap((p) => p.rings.flat()).filter(([x, y]) => x < -0.5 || y < -0.5 || x > s.width + 0.5 || y > s.height + 0.5).length;
        eq(off, 0, `${s.name}: all on the paper`);
        show(s, `${name}-${s.name.toLowerCase().replace(/[^a-z]+/g, '-')}`);
    }
    check(set.every((s) => s.shapes.every((p) => p.t !== 'text' || p.size >= 3.5)), 'no letter under 2.5 mm');
    const words = set[0].shapes.filter((p) => p.t === 'text').map((p) => p.text);
    for (const r of b.plan(0).rooms) check(words.includes(r.name) && words.includes(`${r.area.toFixed(1)} m²`), `${r.name} and its area`);
});

test('to scale', () => {
    const s = planSheet(houses.bungalow), k = 1000 / s.scale, [p, q] = [s.view.at([0, 0]), s.view.at([14, 7])];
    near(q[0] - p[0], 14 * k, 1e-9);
    near(p[1] - q[1], 7 * k, 1e-9);
    check(s.shapes.some((d) => d.t === 'text' && d.text === '14370'), 'its whole length, from face to face');
});

test('SVG, PDF and DXF', () => {
    const set = drawings(houses.cabin), svg = set[0].svg();
    page.innerHTML = svg;
    fitted(page.firstElementChild, set[0].width, set[0].height);
    shot('building-svg');
    check(page.querySelectorAll('path').length > 100 && page.querySelectorAll('text').length > 10, 'it is read');
    const pdf = toPDF(set);
    eq(String.fromCharCode(...new Uint8Array(pdf.buffer || pdf).slice(0, 4)), '%PDF');
    const pages = bro.pdf.open(pdf).pageSizes;
    eq(pages.length, set.length);
    for (const [i, p] of pages.entries()) near(p.width / p.height, set[i].width / set[i].height, 0.01, 'a page as wide as its sheet');
    const { layers, open } = bro.cad.readOutlines(set[0].dxf());
    const names = JSON.stringify(layers);
    check(/WALLS/.test(names) && /DOORS/.test(names), names);
    check(open.length > 0, 'lines are read');
});

test('a section goes through no wall along its way', () => {
    for (const b of Object.values(houses)) for (const along of ['long', 'short']) {
        const [a, c] = sectionLine(b, along), k = Math.abs(a[0] - c[0]) < 1e-9 ? 0 : 1;
        for (const e of b.plan(0).net.edges) if (Math.abs(e.dir[1 - k]) > 0.99) check(Math.abs(e.from.p[k] - a[k]) > e.half, `${along} of ${b.name}`);
    }
});

// ---- As solids ----

test('meshes face outward and stand where they should', () => {
    for (const b of Object.values(houses)) {
        const list = solids(b);
        for (const { name, mesh: { positions: p, normals: n, indices } } of list) {
            check(p.every(Number.isFinite), name);
            for (let i = 0; i < indices.length; i += 3) {
                const [a, c, d] = [0, 1, 2].map((k) => indices[i + k] * 3), u = [0, 1, 2].map((k) => p[c + k] - p[a + k]), v = [0, 1, 2].map((k) => p[d + k] - p[a + k]);
                const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
                if (x[0] * n[a] + x[1] * n[a + 1] + x[2] * n[a + 2] < -1e-6) throw new Error(`${name}: a triangle is turned round`);
            }
        }
        let high = 0;
        for (const { mesh } of list) for (let i = 1; i < mesh.positions.length; i += 3) high = Math.max(high, mesh.positions[i]);
        const top = b.storeys.length;
        near(high, b.level(top) + b.cover.top + b.roofDepth + 0.08, 0.05, 'up to the caps of the ridge');
        const cut = solids(b, { upTo: 0, cut: 1.2 }), walls = cut.filter((m) => ['facade', 'plaster', 'cut'].includes(m.material));
        for (const { mesh } of walls) for (let i = 1; i < mesh.positions.length; i += 3) check(mesh.positions[i] < 1.2 + 1e-4, 'cut at 1.2 m');
    }
});

test('a walk through every room', () => {
    for (const b of Object.values(houses)) {
        const w = walkOf(b), rooms = b.rooms.filter((r) => r.use !== 'hall');
        check(w.stops.length >= rooms.length - 1, `${w.stops.map((s) => s.room)} of ${rooms.map((r) => r.name)}`);
        let last = null;
        for (let t = 0; t <= w.seconds; t += 0.1) {
            const { eye } = w.pose(t);
            check(eye.every(Number.isFinite), `at ${t}`);
            if (last) check(Math.hypot(...eye.map((v, k) => v - last[k])) < 0.35, `no leap at ${t.toFixed(1)} s`);
            last = eye;
        }
        check(w.pose(w.seconds).inside && !w.pose(0).inside, 'it comes in from outside');
    }
});

test('IFC', () => {
    for (const b of Object.values(houses)) {
        const text = toIFC(b, { when: 0 }), lines = text.split('\n').filter((l) => l.startsWith('#')), count = (kind) => lines.filter((l) => l.includes(`=${kind}(`)).length, last = lines.length;
        check(text.startsWith('ISO-10303-21;') && text.endsWith('END-ISO-10303-21;\n'), 'its frame');
        for (const l of lines) {
            const plain = l.replace(/'(?:[^']|'')*'/g, "''");
            for (const m of plain.slice(plain.indexOf('=')).matchAll(/#(\d+)/g)) check(Number(m[1]) <= last, l);
            eq((plain.match(/\(/g) || []).length, (plain.match(/\)/g) || []).length, l);
            check(!/undefined|NaN|null|Infinity/.test(plain), l);
        }
        const ids = lines.map((l) => /=IFC\w+\('([0-3][0-9A-Za-z_$]{21})',/.exec(l)?.[1]).filter(Boolean);
        eq(new Set(ids).size, ids.length, 'no identity twice');
        eq(count('IFCSPACE'), b.rooms.length);
        eq(count('IFCBUILDINGSTOREY'), b.storeys.length);
        eq(count('IFCWINDOW') + count('IFCDOOR'), b.storeys.reduce((n, _, i) => n + b.plan(i).openings.filter((o) => o.kind !== 'opening').length, 0));
        eq(count('IFCWALL'), b.storeys.reduce((n, _, i) => n + b.plan(i).net.edges.length, 0));
        eq(count('IFCROOF'), 1);
        eq(toIFC(b, { when: 0 }), text, 'the same each time');
    }
    eq(guidOf('a').length, 22);
});

// ---- In a scene ----

const canvas = document.createElement('canvas');
canvas.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%';
document.body.insertBefore(canvas, page);   // under the page, which shows its pictures
const scene = canvas.getContext('scene');
for (const [name, b] of Object.entries(houses)) test(`the ${name} in the light`, () => {
    const [lon] = b.site.place, stage = new Stage(scene, b, { when: localTime('2026-06-21', 16, lon) });
    const look = (camera, what) => {
        const picture = stage.picture(camera, { width: 1280, height: 800 }), c = document.createElement('canvas');
        [c.width, c.height] = [picture.width, picture.height];
        c.getContext('2d').putImageData(picture, 0, 0);
        fitted(c, c.width, c.height);
        shot(`building-3d-${name}-${what}`);
        let sum = 0, n = 0;
        for (let i = 0; i < picture.data.length; i += 4 * 101) { sum += picture.data[i] + picture.data[i + 1] + picture.data[i + 2]; n += 3; }
        check(sum / n > 25 && sum / n < 235, `${what}: ${(sum / n).toFixed(0)} of 255`);
        return picture;
    };
    // Indoors: little burnt or black, and the ceiling pale and even.
    const indoors = ({ data, width, height }, what) => {
        let burnt = 0, black = 0, n = 0;
        for (let i = 0; i < data.length; i += 4 * 101) { const v = (data[i] + data[i + 1] + data[i + 2]) / 3; n++; if (v > 250) burnt++; if (v < 12) black++; }
        check(burnt / n < 0.12, `${what}: ${(100 * burnt / n).toFixed(0)} % burnt out`);
        check(black / n < 0.12, `${what}: ${(100 * black / n).toFixed(0)} % black`);
        let top = 0, steps = 0, m = 0;
        for (let y = 2; y < height * 0.06; y += 3) for (let x = 0; x + 2 < width; x += 7) { const g = data[(y * width + x) * 4 + 1], h = data[(y * width + x + 2) * 4 + 1]; top += g; steps += Math.abs(g - h); m++; }
        check(top / m > 80, `${what}: the ceiling at ${(top / m).toFixed(0)} of 255`);
        check(steps / m < 6, `${what}: the ceiling is speckled, ${(steps / m).toFixed(1)} from point to point`);
    };
    look(stage.outside(225, 14), 'outside');
    indoors(look(stage.inRoom(b.rooms.find((r) => r.use === 'living').name), 'living'), 'living');
    const walk = stage.walk();
    look(walk.pose(walk.stops[0].t + 0.6), 'walk');
    for (const n of b.storeys.keys()) { stage.cutAt(n); look(stage.above(n), `open-${n}`); }
    stage.close();
});

done('lib/building drawings');
