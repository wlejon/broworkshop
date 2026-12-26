// tools/mech-builder/controls.js — the pilot's key bindings (two schemes,
// click to rebind), and what each capability a mech is built with lets its
// pilot do.

import { h, clear } from "/lib/kit/dom.js";
import { segmented } from "/lib/kit/ui.js";

const COMMON = {
    forward: 'w', backward: 's', left: 'a', right: 'd',
    climb: ' ', descend: 'c', boost: 'shift',
    camMode: 'b', mouseLock: 'm',
    aimLeft: 'arrowleft', aimRight: 'arrowright', aimUp: 'arrowup', aimDown: 'arrowdown',
};

export const CONTROL_PRESETS = {
    tactical_mouse: {
        id: 'tactical_mouse',
        name: 'Aim with the mouse',
        bindings: { ...COMMON, fire1: 'mouse0', fire2: 'q', fire3: 'e' },
    },
    split_keyboard: {
        id: 'split_keyboard',
        name: 'Aim with the arrow keys',
        bindings: { ...COMMON, fire1: '1', fire2: '2', fire3: '3' },
    },
};

export const ACTION_META = [
    ['forward', 'Forward'],
    ['backward', 'Back'],
    ['left', 'Left'],
    ['right', 'Right'],
    ['climb', 'Jump or climb'],
    ['descend', 'Come down'],
    ['boost', 'Boost'],
    ['fire1', 'Fire'],
    ['fire2', 'Fire the second weapons'],
    ['fire3', 'Fire the third weapons'],
    ['camMode', 'Camera'],
    ['mouseLock', 'Aim without holding a button'],
];

// What the keys above do not say, by scheme.
const FIXED_KEYS = {
    tactical_mouse: [['Look and aim', 'Right-drag'], ['Nearer, farther', 'Wheel']],
    split_keyboard: [['Look and aim', 'Arrow keys'], ['Nearer, farther', 'Wheel']],
};

/** What each capability compile.js finds in a mech means for its pilot. */
export const CAPABILITY_DESCRIPTIONS = {
    walk: { name: 'Walks', how: 'and jumps, higher the less its legs carry.' },
    drive: { name: 'Drives', how: 'its wheels steer.' },
    skid: { name: 'Drives', how: 'turning on the spot, one side against the other.' },
    hover: { name: 'Flies', how: 'and holds its height.' },
    jump: { name: 'Jets', how: 'carry a jump higher while the battery lasts.' },
    boost: { name: 'Boosts', how: 'forward.' },
    aim: { name: 'Aims', how: 'its weapons turn to where you look.' },
};

export function formatBinding(code) {
    if (!code) return '—';
    if (code === ' ') return 'Space';
    if (code === 'mouse0') return 'Left button';
    if (code === 'mouse1') return 'Middle button';
    if (code === 'shift') return 'Shift';
    if (code === 'control') return 'Ctrl';
    if (code.startsWith('arrow')) return 'Arrow ' + code.slice(5).toUpperCase();
    return code.length === 1 ? code.toUpperCase() : code;
}

export function createControlMap(prefs) {
    const saved = prefs.data.controls || {};
    let presetId = CONTROL_PRESETS[saved.preset] ? saved.preset : 'tactical_mouse';
    // (The right button is the look button, never a binding: one saved before it was is dropped.)
    const kept = Object.fromEntries(Object.entries(saved.bindings || {}).filter(([, v]) => v !== 'mouse2'));
    let bindings = { ...CONTROL_PRESETS[presetId].bindings, ...kept };
    let listeningAction = null;

    function persist() {
        prefs.set({ controls: { preset: presetId, bindings: { ...bindings } } });
    }

    return {
        get presetId() { return presetId; },
        get bindings() { return bindings; },
        get listeningAction() { return listeningAction; },

        setPreset(id) {
            if (!CONTROL_PRESETS[id]) return;
            presetId = id;
            bindings = { ...CONTROL_PRESETS[id].bindings };
            listeningAction = null;
            persist();
        },

        setBinding(action, code) {
            if (!(action in bindings)) return;
            bindings[action] = code;
            listeningAction = null;
            persist();
        },

        startRebind(action) {
            listeningAction = action;
        },

        cancelRebind() {
            listeningAction = null;
        },

        isDown(action, keysSet, mouseSet) {
            const b = bindings[action];
            if (!b) return false;
            if (b.startsWith('mouse')) return mouseSet.has(b);
            return keysSet.has(b);
        },

        matchesKey(action, keyLower) {
            return bindings[action] === keyLower;
        },

        /** Whether some action is bound to the key `keyLower`. */
        binds(keyLower) {
            return Object.values(bindings).includes(keyLower);
        },

        /** The keys, each a button that changes it. */
        renderModal(el, onChanged) {
            clear(el);
            const aimed = segmented(h('div', { class: 'k-row' }), Object.values(CONTROL_PRESETS).map((p) => [p.id, p.name]), {
                value: presetId, onChange: (id) => { this.setPreset(id); onChanged(); },
            });
            el.append(aimed.el);
            const grid = h('div', { class: 'mb-bind-grid' });
            for (const [act, label] of ACTION_META) {
                const isWait = listeningAction === act;
                grid.append(h('div', { class: 'mb-bind-row' },
                    h('span', {}, label),
                    h('button', {
                        class: 'mb-bind-btn' + (isWait ? ' active' : ''), title: 'Change it',
                        'data-bind-action': act,
                        onclick: () => { this.startRebind(act); onChanged(); },
                    }, isWait ? 'Press a key' : formatBinding(bindings[act])),
                ));
            }
            for (const [label, what] of FIXED_KEYS[presetId]) grid.append(h('div', { class: 'mb-bind-row' }, h('span', {}, label), h('span', { class: 'dim' }, what)));
            el.append(grid);
        },
    };
}
