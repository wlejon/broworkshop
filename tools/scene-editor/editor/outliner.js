// What is in the scene: a row for each object, to choose, hide, rename and
// fold it, the buttons that add a plain shape, and the way back out of a group
// that is being worked inside. Drawn again on every registry change.

import { h, clear, rowKeys } from "/lib/kit/dom.js";

/**
 * ed: { registry, cmd }. els: { list, breadcrumb, add } where `add` holds
 * [data-type] buttons.
 */
export function createOutliner(ed, els) {
    const reg = ed.registry;
    const collapsed = new Set();      // group ids, kept across re-renders
    rowKeys(els.list, '.ol-row');

    for (const b of Array.from(els.add.querySelectorAll('[data-type]'))) {
        b.addEventListener('click', () => ed.cmd.addPrimitive(b.dataset.type));
    }
    els.breadcrumb.addEventListener('click', () => reg.exitContext());

    // Inline rename: Enter / blur commit (one undo entry), Esc reverts.
    const rename = (obj, span) => {
        span.setAttribute('contenteditable', 'true');
        span.focus();
        const range = document.createRange && document.createRange();
        if (range && window.getSelection) {
            range.selectNodeContents(span);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
        }
        let done = false;
        const finish = (save) => {
            if (done) return;
            done = true;
            span.removeAttribute('contenteditable');
            span.removeEventListener('keydown', onKey);
            span.removeEventListener('blur', onBlur);
            const name = (span.textContent || '').trim();
            if (!save || !ed.cmd.rename(obj, name)) outliner.render();
        };
        const onBlur = () => finish(true);
        const onKey = (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); finish(true); }
            else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
        };
        span.addEventListener('blur', onBlur);
        span.addEventListener('keydown', onKey);
    };

    const row = (obj, depth) => {
        const hasKids = obj.kind === 'group' && obj.children.length > 0;
        const name = h('span.ol-name', {
            title: 'Double-click to rename',
            ondblclick: (e) => { e.stopPropagation(); rename(obj, name); },
        }, obj.name);
        const el = h('div.ol-row', {
            dataset: { id: String(obj.id) },
            style: { paddingLeft: (6 + depth * 14) + 'px' },
            onclick: (e) => (e.shiftKey || e.ctrlKey ? reg.chooseAlso(obj.id) : reg.setActive(obj.id)),
        },
            hasKids && h('button.ol-icon.ol-twist', {
                title: collapsed.has(obj.id) ? 'Unfold' : 'Fold',
                onclick: (e) => {
                    e.stopPropagation();
                    if (collapsed.has(obj.id)) collapsed.delete(obj.id); else collapsed.add(obj.id);
                    outliner.render();
                },
            }, collapsed.has(obj.id) ? '▶' : '▼'),
            name,
            h('button.ol-icon.ol-vis', {
                title: obj.visible ? 'Hide' : 'Show',
                onclick: (e) => { e.stopPropagation(); reg.setVisible(obj.id, !obj.visible); },
            }, obj.visible ? '●' : '○'));
        el.classList.toggle('active', obj === reg.active || reg.also.has(obj.id));
        el.classList.toggle('hidden', !obj.visible);
        el.classList.toggle('context', obj === reg.editContext);
        els.list.appendChild(el);
        if (obj.kind === 'group' && !collapsed.has(obj.id)) {
            for (const c of obj.children) row(c, depth + 1);
        }
    };

    const outliner = {
        render() {
            // A row whose name is being typed goes with its neighbours.
            clear(els.list);
            const inside = reg.editContext !== reg.root;
            els.breadcrumb.hidden = !inside;
            if (inside) els.breadcrumb.textContent = `‹ Leave ${reg.editContext.name}`;
            for (const c of reg.root.children) row(c, 0);
        },
    };
    return outliner;
}
