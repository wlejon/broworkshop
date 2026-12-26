// The chosen object: its name, colour, place, turn and size as numbers (turn
// in degrees), and what can be done with it. Each change is one step to undo;
// the panel follows the choice, undo and drags, and is away with nothing chosen.

import { h } from "/lib/kit/dom.js";
import { bindControl } from "/lib/kit/params.js";
import { Mat4Lib } from "../model/mat4.js";
import { captureTransform, applyTransform, transformChanged } from "../model/snapshots.js";
import { COLORS } from "./commands.js";

const DEG = 180 / Math.PI;
const tidy = (v, places) => +v.toFixed(places) || 0;       // never -0
const ROWS = [
    ['Place', 'translation', 0.1],
    ['Turn', 'rotation', 5],
    ['Size', 'scale', 0.1],
];

/** ed: { registry, history, gizmo, highlight, cmd }. el: the panel. */
export function createInspector(ed, el) {
    const reg = ed.registry;
    const title = h('div.insp-title');
    const colors = h('div.insp-colors', null, COLORS.map(([color, name]) =>
        h('button', { title: name, dataset: { color }, style: { background: color }, onclick: () => ed.cmd.setColor(reg.active, color) })));
    const grid = h('div.insp-grid');
    const inputs = {}, sizes = [];     // 'translation0' -> bound control
    const act = (name, label, key, run) => h('button.small', { dataset: { action: name }, title: key, onclick: run }, label);
    const group = act('group', 'Group', 'Ctrl+G', () => ed.cmd.group());
    const ungroup = act('ungroup', 'Ungroup', 'Ctrl+Shift+G', () => ed.cmd.ungroup());
    const inside = act('inside', 'Work inside', 'Double-click', () => reg.enterContext(reg.active));

    // Where the middle of the object is in what holds it, and how large it is
    // along its own axes: what the numbers are about, wherever its origin is.
    const measure = (obj) => {
        const [lo, hi] = obj.localBox() || [[0, 0, 0], [0, 0, 0]];
        const extent = lo.map((v, i) => hi[i] - v), middle = lo.map((v, i) => (v + hi[i]) / 2);
        return { extent, middle, place: Mat4Lib.transformPoint(obj.getLocalMatrix(), middle) };
    };

    // Set one of the numbers of the chosen object. A turn or a size leaves its
    // middle where it is, but a height is changed at the top.
    const edit = (field, axis, value) => {
        const obj = reg.active;
        if (!obj || !isFinite(value)) return;
        const prev = captureTransform(obj), was = measure(obj), foot = ed.viewport.boundsOf(obj);
        const next = captureTransform(obj);
        if (field === 'translation') {
            next.translation[axis] += value - was.place[axis];
        } else if (field === 'rotation') {
            const e = Mat4Lib.quatToEuler(obj.rotation);
            e[axis] = value / DEG;
            next.rotation = Mat4Lib.eulerToQuat(e);
        } else if (value > 0 && was.extent[axis] > 1e-6) {
            next.scale[axis] = value / was.extent[axis];
        }
        applyTransform(obj, next);
        if (field !== 'translation') {
            const now = Mat4Lib.transformPoint(obj.getLocalMatrix(), was.middle);
            for (let i = 0; i < 3; i++) next.translation[i] += was.place[i] - now[i];
            applyTransform(obj, next);
            if (field === 'scale' && axis === 1 && foot && obj.parent === reg.root) {
                next.translation[1] += foot[0][1] - ed.viewport.boundsOf(obj)[0][1];
                applyTransform(obj, next);
            }
        }
        if (transformChanged(prev, obj)) {
            ed.history.record('Transform', () => applyTransform(obj, next), () => applyTransform(obj, prev));
        }
        ed.highlight.follow(obj);
        ed.gizmo.update();
        inspector.refresh();
    };

    grid.append(h('span'), ...['x', 'y', 'z'].map((a) => h('span.insp-label', { style: { textAlign: 'center' } }, a)));
    for (const [label, field, step] of ROWS) {
        grid.appendChild(h('span.insp-label', null, label));
        for (let axis = 0; axis < 3; axis++) {
            const input = h('input', { type: 'number', step: String(step), 'aria-label': label + ' ' + 'xyz'[axis] });
            input.dataset.field = field + axis;
            grid.appendChild(input);
            if (field === 'scale') { input.min = '0.001'; sizes.push(input); }
            inputs[field + axis] = bindControl(input, { onChange: (v) => edit(field, axis, v) });
        }
    }
    el.append(title, colors, grid, h('div.insp-acts', null,
        act('duplicate', 'Duplicate', 'Ctrl+D', () => ed.cmd.duplicate()),
        act('delete', 'Delete', 'Del', () => ed.cmd.deleteChosen()),
        group, ungroup, inside));

    const inspector = {
        refresh() {
            const obj = reg.active;
            el.hidden = !obj;
            if (!obj) return;
            const several = reg.also.size > 0;
            title.textContent = several ? `${reg.also.size + 1} shapes` : obj.name;
            grid.hidden = colors.hidden = several;
            const isGroup = !several && obj.kind === 'group', color = ed.cmd.colorOf(obj);
            for (const b of colors.children) b.classList.toggle('active', b.dataset.color === color);
            group.hidden = isGroup;
            ungroup.hidden = inside.hidden = !isGroup;
            if (several) return;
            const euler = Mat4Lib.quatToEuler(obj.rotation), is = measure(obj);
            for (let i = 0; i < 3; i++) {
                inputs['translation' + i].value = tidy(is.place[i], 2);
                inputs['rotation' + i].value = tidy(euler[i] * DEG, 1);
                inputs['scale' + i].value = tidy(is.extent[i] * Math.abs(obj.scale[i]), 2);
                // A flat shape has no thickness to stretch.
                sizes[i].disabled = is.extent[i] <= 1e-6;
            }
        },
    };
    inspector.refresh();
    return inspector;
}
