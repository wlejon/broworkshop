// commission.js — from a sentence to a painting: what the sentence leaves out is answered first, the plan is
// tried before a stroke is laid, and after painting it is told what to paint again, in order.
//
//   const brief = commission('A dog waiting at a door', { moment: '...', place: '...', ... });   // every one of ASKED
//   const at = plan(), tried = tryPlan(at, { focus: brief.focus });     // tried.said: where the eye will go
//   paint(p);
//   for (const t of repaint(looker(p, { plan: at }), { focus: brief.focus })) console.log(t.said);
//
// The making of it, step by step, is in README.md under "A picture from a sentence".
import { sizeOf } from '/lib/paint/form.js';
import { boxOf } from '/lib/paint/painting.js';

/** What has to be known before a picture can be planned, and is hardly ever in the sentence. */
export const ASKED = {
    moment: 'what has just happened, or is about to',
    place: 'where, and what in it says so, in three things or fewer',
    light: 'the one light: where it comes from, what it falls on, what it leaves dark',
    eye: 'where we stand, how high, how near',
    focus: 'the names of the shapes that are looked at first',
    values: 'the three or four big values, and which is the lightest',
    medium: 'what it is painted in, and why that',
    leave: 'what is left out',
};

/** A sentence with its answers; those missing are asked for by name. */
export function commission(sentence, answers = {}) {
    if (!sentence?.trim()) throw new TypeError('a commission begins with a sentence');
    const missing = Object.keys(ASKED).filter((k) => !answers[k]?.length), odd = Object.keys(answers).filter((k) => !ASKED[k]);
    if (missing.length) throw new Error(`not yet said: ${missing.map((k) => `${k} (${ASKED[k]})`).join('; ')}`);
    if (odd.length) throw new TypeError(`nothing asks for '${odd.join("', '")}'; there are ${Object.keys(ASKED).join(', ')}`);
    return { sentence, ...answers, focus: [answers.focus].flat() };
}

const FIRM = { hard: 1, soft: 0.6, lost: 0.2 };
/**
 * A plan judged as flat shapes, before any painting. `pulls` is how strongly each shape draws the eye (how
 * much its value differs from what is beside it, by how firm its edge is), strongest first; `reads`
 * whether a shape of `focus` is among the first two; `steps` how many values there are a tenth
 * apart; `said` what to change.
 */
export function tryPlan(plan, { focus = [] } = {}) {
    const names = [focus].flat(), pulls = [], notes = [], page = plan.width * plan.height;
    for (const n of names) plan.get(n);
    for (const s of plan.shapes) {
        const way = sizeOf(s.outline) > 0 ? 1 : -1, n = s.outline.length;
        let sum = 0, seen = 0, all = 0;
        // (Long straight sides have few points: places at even steps, not the points themselves.)
        s.outline.forEach(([ax, ay], i) => {
            const [bx, by] = s.outline[(i + 1) % n], l = Math.hypot(bx - ax, by - ay);
            if (l < 1e-6) return;
            const nx = (by - ay) / l * way, ny = -(bx - ax) / l * way, m = Math.max(1, Math.round(l / 12));
            for (let k = 0; k < m; k++) {
                const x = ax + (bx - ax) * (k + 0.5) / m, y = ay + (by - ay) * (k + 0.5) / m, w = l / m;
                all += w;
                if (x < 6 || y < 6 || x > plan.width - 6 || y > plan.height - 6 || plan.at(x - nx * 5, y - ny * 5) !== s) continue;
                const o = plan.at(x + nx * 5, y + ny * 5);
                if (!o || o === s) continue;
                seen += w; sum += w * Math.abs(o.value - s.value);
            }
        });
        if (seen > 30 && Math.abs(sizeOf(s.outline)) > page * 0.0008) pulls.push({ name: s.name, pull: +(sum / seen * FIRM[s.edges]).toFixed(3), shown: +(seen / Math.max(all, 1)).toFixed(2) });
    }
    pulls.sort((a, b) => b.pull - a.pull);
    const reads = !names.length || pulls.slice(0, 2).some((q) => names.includes(q.name)), steps = new Set(plan.shapes.map((s) => Math.round(s.value * 10))).size;
    if (!reads) notes.push(`the eye goes to ${pulls[0]?.name ?? 'nothing'} before ${names.join(' or ')}: put the lightest light beside the darkest dark there, and draw the others together`);
    for (const n of names) { const [x, y, w, h] = boxOf(plan.get(n).outline), u = (x + w / 2) / plan.width, v = (y + h / 2) / plan.height; if (u < 0.12 || u > 0.88 || v < 0.1 || v > 0.9) notes.push(`${n} is at the very edge of the page`); }
    if (steps < 3) notes.push('there are not three values in it: it will be flat however it is painted');
    if (plan.shapes.length > 24) notes.push(`${plan.shapes.length} shapes are more than an eye takes in: join those of one value`);
    return { pulls, reads, steps, said: notes.join('\n') || `it reads: ${pulls.slice(0, 3).map((q) => q.name).join(', then ')}` };
}

/**
 * What to paint again, in the order to do it: pairs of values that are the wrong way about, then shapes too light
 * or too dark (the largest and those of `focus` first), then edges, then what faults() finds. Each { kind, name, at, said }.
 * An empty list says only that nothing measured is wrong.
 */
export function repaint(look, { focus = [], most = 8, off = 0.09 } = {}) {
    const seen = look.compare(), names = [focus].flat(), out = [], v = look.values();
    if (v.range < 0.3) out.push({ kind: 'values', name: null, at: null, said: `dark to light is only ${v.range}: deepen the darkest places before anything else` });
    for (const said of seen.order.slice(0, Math.ceil(most / 2))) out.push({ kind: 'order', name: null, at: null, said });
    const weight = (s) => Math.abs(s.off) * Math.sqrt(s.share) * (names.includes(s.name) ? 3 : 1);
    for (const s of seen.shapes.filter((q) => Math.abs(q.off) > off).sort((a, b) => weight(b) - weight(a))) out.push({ kind: 'value', name: s.name, at: null, said: `${s.name}: ${s.color} than planned${Math.abs(s.off) > 0.12 ? ', block it in again' : ', a glaze or a scumble will do'}` });
    for (const s of seen.shapes) if (/edge/.test(s.said) && (names.includes(s.name) || s.share > 0.03)) out.push({ kind: 'edge', name: s.name, at: null, said: `${s.name}: ${s.said}` });
    for (const f of look.faults()) out.push({ kind: f.kind, name: null, at: f.at, said: f.said });
    return out.slice(0, most);
}
