// lib/geometry/prove.js: whether a relation holds in every placement of a figure.
//
// First it is held against placements at random: one where it fails is a counterexample, and ends the matter. If
// it holds in all of them, it is put into coordinates (exact.js) and has to reduce to 0 there. With something
// `given`, it has to follow from that by a Groebner basis. What is neither is "not decided".

import { sym } from '/lib/algebra/core.js';
import { basisOf } from '/lib/algebra/groebner.js';
import { fromPolynomial, normal } from '/lib/algebra/normal.js';
import { Poly, factorPoly, grevlex } from '/lib/algebra/poly.js';
import { toTex } from '/lib/algebra/print.js';
import { Construction, GeometryError } from './construction.js';
import { Exact, NotExact } from './exact.js';
import * as G from './plane.js';
import { measure, readRelation, sizeOf } from './relations.js';

const TRIES = 48, WRONG = 1e-6;

/** Numbers that look like chance and are the same every time. */
function chance(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** A figure from its text, its claims, givens and measures read; `values` are numbers that its names may stand for. */
export function geometry(text, values = {}) { const g = Construction.read(text, values); g.source = text; return prepare(g); }

/** Reads what is said of a figure, and moves its free points to where what is given holds. */
export function prepare(g) {
    const read = (list) => list.map((c) => { try { return c.relation ? c : { ...c, relation: readRelation(g, c.text) }; } catch (error) { if (error instanceof GeometryError && !error.line) throw new GeometryError(error.reason, c.line); throw error; } });
    g.given = read(g.given);
    g.claims = read(g.claims);
    g.shows = g.shows.map((s) => { const named = /^(\p{L}[\p{L}\p{N}_]*)\s*=\s*(.+)$/u.exec(s.text); try { return s.measure ? s : { ...s, name: named ? named[1] : '', measure: measure(g, named ? named[2] : s.text) }; } catch (error) { throw error instanceof GeometryError && !error.line ? new GeometryError(error.reason, s.line) : error; } });
    g.residuals = !g.given.length ? null : (numbers) => {
        const at = g.place(numbers), out = [];
        for (const { relation } of g.given) { const f = relation.off(at); if (!f) return null; out.push(...f); }
        return out;
    };
    if (g.given.length && !g.settle()) throw new GeometryError('no placement near this one was found where all that is given holds', g.given[0].line);
    return g;
}

/** Placements at random, whole numbers for free points where nothing is given: { numbers, at }. */
export function* placements(g, how, seed = 7) {
    const next = chance(seed);
    for (let k = 0, tried = 0; k < how && tried < how * 6; tried++) {
        let numbers = g.free.flatMap((i) => (i.kind === 'point' ? [Math.floor(next() * 19) - 9, Math.floor(next() * 19) - 9] : [i.types[0] === 'circle' ? Math.floor(next() * 72) * 5 : i.rule.free && (Math.floor(next() * 80) - 28) / 20]));
        if (g.given.length) { numbers = g.solve(numbers); if (!numbers) continue; }
        const at = g.place(numbers), free = g.free.map((i) => at.get(i.name)).filter(Boolean), size = sizeOf(at);
        // Points on top of each other, or things very far off, say nothing.
        if (size > 1e5 || free.some((p, i) => free.slice(0, i).some((q) => G.dist(p, q) < 1e-3 * size))) continue;
        k++;
        yield { numbers, at };
    }
}
const failure = (relation, at) => { const f = relation.off(at); return f && Math.max(...f.map(Math.abs)); };

/**
 * Whether a relation (or its text) holds: { verdict: 'true' | 'false' | 'not decided', how, says, counterexample, steps }.
 * A counterexample is { numbers, points, off }: numbers for `place`, and where every free point stands.
 */
export function prove(g, claim) {
    const relation = typeof claim === 'string' ? readRelation(g, claim) : claim.relation || claim, base = { text: relation.text, says: relation.says };
    const counter = (numbers, at, off) => ({ ...base, verdict: 'false', off, how: `it fails where ${g.free.filter((i) => at.get(i.name)).map((i) => `${i.name} = (${at.get(i.name).map(short).join(', ')})`).join(', ')}`, counterexample: { numbers, off, points: Object.fromEntries(g.free.map((i) => [i.name, at.get(i.name)])) } });
    const turns = new Map();
    let held = 0;
    const own = g.place(), now = failure(relation, own);
    if (now !== null && now > WRONG && Number.isFinite(now)) {
        // It fails as the figure stands; a placement in whole numbers is easier to read.
        for (const { numbers, at } of placements(g, 12)) { const f = failure(relation, at); if (f > 1e-3) return counter(numbers, at, f); }
        return counter(g.numbers(), own, now);
    }
    for (const { numbers, at } of placements(g, TRIES)) {
        const f = failure(relation, at);
        if (f === null || !Number.isFinite(f)) continue;
        if (f > WRONG) return counter(numbers, at, f);
        held++;
        if (relation.sides) { const s = relation.sides(at); turns.set(s.join(), s); }
    }
    const undecided = (why) => ({ ...base, verdict: 'not decided', held, how: `${held ? `it held in ${held} placements at random` : 'no placement was found where all of it exists'}, but it was not proved: ${why}` });
    if (!held) return undecided('there was nothing to hold it against');
    try {
        const absolute = relation.absolute || g.given.some((c) => c.relation.absolute);
        let ways = 1, X = null, given = false;
        for (const side of turns.size ? turns.values() : [undefined]) for (let m = 0; m < ways; m++) {
            const signs = Array.from({ length: 6 }, (_, i) => (m >> i & 1 ? -1 : 1));
            X = new Exact(g, { signs, absolute });
            // Angles are measured without a sense, so the figure may lie either way round: which one it is, the placements that were tried say.
            const forms = (side ? [side, side.map((s) => -s)] : [undefined]).map((s) => relation.exact(X, s).map((p) => X.reduce(p))), polys = forms.find((f) => f.every((p) => p.isZero())) || forms[0];
            if (X.choices > 5) return undecided('it has too many square roots whose sign changes from place to place');
            ways = 1 << X.choices;
            if (polys.every((p) => p.isZero())) continue;
            if (!g.given.length) return undecided(ways > 1 ? 'it may hold in parts of the plane only' : 'its exact form does not reduce to 0');
            if (!forms.some((f) => follows(g, X, f))) return undecided('it was not found to follow from what is given');
            given = true;
        }
        const how = given ? 'it follows from what is given, by a Groebner basis, wherever everything exists and the free points are apart' : `in coordinates it reduces to 0${X.squares.length ? ', whatever the signs of the square roots' : ''}, wherever everything in it exists${relation.sides ? ' (as an angle between lines)' : ''}`;
        return { ...base, verdict: 'true', held, how, steps: () => written(g, X, relation, how) };
    } catch (error) {
        if (error instanceof NotExact) return undecided(error.message);
        throw error;
    }
}
const short = (x) => String(Number(x.toFixed(Math.abs(x) < 100 ? 3 : 1)));

/** Whether polynomials vanish wherever the given ones do and nothing on the way is degenerate: 1 is then in the ideal. */
function follows(g, X, polys) {
    const [T, U] = [X.params + 8, X.params + 9].map((i) => Poly.variable(X.nv, i)), one = X.n(1), apart = new Map();
    const keep = (p) => { for (const [f] of factorPoly(X.reduce(p)).factors) apart.set(f.t.map((t) => `${t.c}:${t.e}`).join(), f); };
    for (const [name, v] of X.at) if (g.get(name).type === 'point') keep(v[2]);
    const free = g.free.map((i) => X.at.get(i.name));
    free.forEach((p, i) => free.slice(0, i).forEach((q) => keep(X.quadrance(p, q)[0])));
    const least = [...apart.values()].sort((a, b) => a.t.length - b.t.length).slice(0, 7).reduce((a, f) => X.mul(a, f), one);
    const hypotheses = [...g.given.flatMap((c) => c.relation.exact(X, c.relation.sides?.(g.place()))), ...X.squares.map((S, i) => Poly.variable(X.nv, X.params + i, 2).minus(S)), T.times(least).minus(one)].filter((p) => !p.isZero());
    return polys.every((p) => {
        if (p.isZero()) return true;
        const basis = basisOf([...hypotheses, U.times(p).minus(one)].map((q) => q.inOrder(grevlex)), 500);
        return !!basis && basis.some((q) => q.isConstant() && !q.isZero());
    });
}

/** The proof as lines of { tex, why, check }. */
function written(g, X, relation, how) {
    const vars = X.variables.map((n) => sym(n.replace(/[^\w]/g, '_'))), E = (p) => fromPolynomial(p, vars), proved = { status: 'proved', how: 'exact, with fractions and whole numbers' }, out = [];
    const name = (n) => (n.length === 1 ? n : `\\mathrm{${n.replace(/_/g, '\\_')}}`);
    out.push({ tex: g.items.filter((i) => i.kind === 'point').map((i) => { const [x, y] = X.at.get(i.name); return `${name(i.name)} = \\left(${toTex(E(x))}, ${toTex(E(y))}\\right)`; }).join(', \\quad '),
        why: X.absolute ? 'The axes can be laid through the first two points; the other letters stand for any numbers' : 'Turning, moving and enlarging changes nothing of it, so the first two points can stand here; the other letters stand for any numbers', check: null });
    for (const [i, S] of X.squares.entries()) out.push({ tex: `${toTex(vars[X.params + i])} = \\sqrt{${toTex(E(S))}}`, why: 'A square root that comes up on the way, as a letter of its own', check: null });
    for (const item of g.items) {
        if (item.type !== 'point' || item.kind === 'point' || g.hidden.has(item.name) || out.length > 14) continue;
        const [x, y, z] = X.at.get(item.name).map(E), tex = [x, y].map((v) => toTex(normal(v.div(z))));
        out.push({ tex: tex.join('').length < 260 ? `${name(item.name)} = \\left(${tex.join(', \\; ')}\\right)` : `${name(item.name)} = \\ldots`, why: `${item.name}, ${item.kind}(${item.args.join(', ')})${tex.join('').length < 260 ? '' : ', too long to be written here'}`, check: proved });
    }
    out.push({ tex: '0 = 0', why: `${relation.says}: the condition for it, with these put in, and every term cancels or is a consequence`, check: { status: 'proved', how } });
    return out;
}

/** The claims of a figure, each with its verdict. */
export const proveAll = (g) => g.claims.map((c) => ({ ...prove(g, c), line: c.line }));

// ---- Found, then proved ----

/**
 * Relations nobody put in: found in three placements in doubles, what follows from the construction at once left out, and
 * then each proved (or not). A list like that of `proveAll`, at most `most` long.
 */
export function discover(g, { most = 12 } = {}) {
    const seen = [...placements(g, 3, 99)].map((p) => p.at), items = g.items.filter((i) => !g.hidden.has(i.name)), points = g.items.filter((i) => i.type === 'point' && !g.hidden.has(i.name)).map((i) => i.name).slice(0, 16);
    if (seen.length < 3) return [];
    const found = [], holds = (text) => { let r; try { r = readRelation(g, text); } catch (error) { if (error instanceof GeometryError) return null; throw error; } return seen.every((at) => { const f = failure(r, at); return f !== null && f < 1e-8; }) ? r : null; };
    const offer = (text) => { if (found.length < most * 2 && !found.some((r) => r.text === text)) { const r = holds(text); if (r) { found.push(r); return true; } } return false; };
    const twins = new Set();
    points.forEach((p, i) => points.slice(0, i).forEach((q) => { if (offer(`same(${q}, ${p})`)) twins.add(p); }));
    const own = points.filter((p) => !twins.has(p)), held = (type) => [...g.holds].filter(([k]) => g.get(k).type === type).map(([, s]) => s);
    /** The largest sets of points that `few` of them say belong together. */
    const sets = (kind, few, known) => {
        const done = [];
        const go = (chosen, from) => {
            if (chosen.length === few) {
                if (done.some((s) => chosen.every((p) => s.includes(p)))) return;
                const all = [...chosen];
                for (const p of own) if (!chosen.includes(p) && holds(`${kind}(${[...chosen, p].join(', ')})`)) all.push(p);
                if (all.length <= few) return;
                all.sort((a, b) => own.indexOf(a) - own.indexOf(b));
                done.push(all);
                if (!known.some((s) => all.every((p) => s.has(p)))) offer(`${kind}(${all.join(', ')})`);
                return;
            }
            for (let i = from; i < own.length; i++) go([...chosen, own[i]], i + 1);
        };
        go([], 0);
        return done;
    };
    const rows = sets('collinear', 2, held('line'));
    if (own.length <= 12) sets('concyclic', 3, held('circle'));
    for (const k of items.filter((i) => i.type === 'circle' || i.type === 'line')) for (const p of own) {
        const on = g.holding(k.name);
        if (on.has(p) || (k.type === 'line' && rows.some((r) => r.includes(p) && [...on].filter((q) => r.includes(q)).length > 1)) || (k.type === 'circle' && [...on].filter((q) => own.includes(q)).length > 2)) continue;
        offer(`on(${p}, ${k.name})`);
    }
    const lines = items.filter((i) => i.type === 'line').map((i) => i.name).slice(0, 14), circles = items.filter((i) => i.type === 'circle').map((i) => i.name), way = directions(g);
    for (let i = 0; i < lines.length; i++) for (let j = 0; j < i; j++) for (let k = 0; k < j; k++) {
        const three = [lines[k], lines[j], lines[i]];
        if ([...g.holding(three[0])].some((p) => three.every((l) => g.holding(l).has(p))) || holds(`parallel(${three[0]}, ${three[1]})`)) continue;
        offer(`concurrent(${three.join(', ')})`);
    }
    for (let i = 0; i < lines.length; i++) for (let j = 0; j < i; j++) { if (way(lines[i], lines[j])) continue; if (!offer(`perpendicular(${lines[j]}, ${lines[i]})`)) offer(`parallel(${lines[j]}, ${lines[i]})`); }
    for (const k of circles) for (const l of [...lines, ...circles.slice(0, circles.indexOf(k))]) if (g.get(l).kind !== 'tangent' && g.get(l).kind !== 'tangents') offer(`tangent(${k}, ${l})`);
    // Lengths, between points that are joined in the figure (or all of a small one).
    const joined = own.length <= 6 ? own.flatMap((p, i) => own.slice(0, i).map((q) => [q, p])) : items.filter((i) => i.kind === 'segment').map((i) => i.args);
    const radius = (p, q) => g.items.filter((i) => i.type === 'circle' && [[p, q], [q, p]].some(([o, a]) => g.holding(i.name).has(a) && centreIs(g, i, o))).map((i) => i.name);
    joined.forEach(([p, q], i) => joined.slice(0, i).forEach(([r, s]) => {
        const halves = g.items.some((m) => m.kind === 'midpoint' && [p, q, r, s].filter((n) => n === m.name).length === 2 && m.args.every((a) => [p, q, r, s].includes(a)));
        if (!halves && !radius(p, q).some((k) => radius(r, s).includes(k))) offer(`|${r} ${s}| = |${p} ${q}|`);
    }));
    return found.slice(0, most).map((r) => prove(g, r));
}
const centreIs = (g, k, o) => (k.kind === 'circle' && k.args.length < 3 && k.args[0] === o) || (g.get(o).kind === 'center' && g.get(o).args[0] === k.name) || (g.get(o).kind === 'circumcenter' && k.args.length === 3 && k.args.every((a) => g.get(o).args.includes(a)));
/** Whether the directions of two lines are bound to each other by how they were made. */
function directions(g) {
    const root = (n) => { const i = g.get(n); if (i.kind === 'perpendicular' || i.kind === 'parallel') return root(i.args[1]); if (i.kind === 'mediator') { const l = [...g.holds].find(([k, s]) => g.get(k).type === 'line' && i.args.every((p) => s.has(p))); return l ? root(l[0]) : n; } return n; };
    return (a, b) => root(a) === root(b);
}
