// tools/mech-builder/controls.js — the pilot's key bindings (two schemes,
// click to rebind), and what each capability a mech is built with lets its
// pilot do.

import { h, clear } from "/lib/kit/dom.js";

const COMMON = {
    forward: 'w', backward: 's', left: 'a', right: 'd',
    climb: ' ', descend: 'c', boost: 'shift',
    camMode: 'b', mouseLock: 'm',
    aimLeft: 'arrowleft', aimRight: 'arrowright', aimUp: 'arrowup', aimDown: 'arrowdown',
};

export const CONTROL_PRESETS = {
    tactical_mouse: {
        id: 'tactical_mouse',
        name: 'Mouse Aim (Default)',
        desc: 'WASD moves · hold the right button and drag to look and aim (M locks the mouse to look without holding it) · LMB / Q / E fire the groups · Space jumps or climbs · Shift boosts · the wheel zooms.',
        bindings: { ...COMMON, fire1: 'mouse0', fire2: 'q', fire3: 'e' },
    },
    split_keyboard: {
        id: 'split_keyboard',
        name: 'Keyboard Aim',
        desc: 'WASD moves · the arrow keys look and aim · 1/2/3 fire the groups · Space jumps or climbs (for trackpads).',
        bindings: { ...COMMON, fire1: '1', fire2: '2', fire3: '3' },
    },
};

export const ACTION_META = [
    ['forward', 'Forward'],
    ['backward', 'Back'],
    ['left', 'Left (strafe or steer)'],
    ['right', 'Right (strafe or steer)'],
    ['climb', 'Climb / Jump'],
    ['descend', 'Descend'],
    ['boost', 'Boost'],
    ['fire1', 'Fire group 1'],
    ['fire2', 'Fire group 2'],
    ['fire3', 'Fire group 3'],
    ['camMode', 'Cycle camera'],
    ['mouseLock', 'Lock mouse aim'],
];

/** What each capability compile.js finds in a mech means for its pilot. */
export const CAPABILITY_DESCRIPTIONS = {
    walk: { name: 'Walking', how: 'Its legs (joints down to feet) step it along: WASD walks, the body turns to where you look, Space jumps (higher the less the legs carry). Overloaded joints sag and slow it.' },
    drive: { name: 'Steered Wheels', how: 'Swivels above the wheels steer them: W/S drive, A/D steer.' },
    skid: { name: 'Skid Steering', how: 'Wheels without swivels turn by running each side against the other: A/D spin it in place.' },
    hover: { name: 'Hover Flight', how: 'Thrusters lift more than its weight: hold Climb to rise, it holds its height in the air.' },
    jump: { name: 'Jump Jets', how: 'Thrusters lift part of its weight: hold Space through a jump to carry it higher and further, while the battery lasts.' },
    boost: { name: 'Boost', how: 'Thrusters pointing back push it forward: hold Boost.' },
    aim: { name: 'Aimed Weapons', how: 'Joints between the body and its guns turn them onto your aim: watch the pippers converge.' },
};

export function formatBinding(code) {
    if (!code) return '—';
    if (code === ' ') return 'Space';
    if (code === 'mouse0') return 'LMB';
    if (code === 'mouse1') return 'MMB';
    if (code === 'mouse2') return 'RMB';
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

        /** Render the interactive Controls & Vehicle Capabilities drawer content. */
        renderModal(el, compiled, onChanged) {
            clear(el);
            const tel = compiled ? compiled.telemetry : null;
            const caps = tel ? (tel.capabilities || []) : [];

            // 1. Tailored capabilities for the currently constructed vehicle
            el.append(h('div', { class: 'mb-subcap' }, `Active Capabilities — ${compiled ? compiled.blueprint.name : 'Vehicle'}`));
            const capGrid = h('div', { class: 'mb-cap-grid' });
            for (const c of caps) {
                const info = CAPABILITY_DESCRIPTIONS[c];
                if (!info) continue;
                capGrid.append(h('div', { class: 'mb-cap-card' },
                    h('strong', {}, info.name),
                    h('span', {}, info.how),
                ));
            }
            if (!caps.length) capGrid.append(h('div', { class: 'k-note' }, 'Add locomotion or thrusters to unlock active pilot capabilities.'));
            el.append(capGrid);

            // 2. Control Scheme Preset selector
            el.append(h('div', { class: 'mb-subcap' }, 'Pilot Control Scheme'));
            const pRow = h('div', { class: 'k-row mb-preset-row' });
            for (const p of Object.values(CONTROL_PRESETS)) {
                pRow.append(h('button', {
                    class: (presetId === p.id ? 'active' : ''),
                    onclick: () => { this.setPreset(p.id); onChanged(); },
                }, p.name));
            }
            el.append(pRow, h('div', { class: 'k-note mb-preset-desc' }, CONTROL_PRESETS[presetId].desc));

            // 3. Rebindable action grid
            el.append(h('div', { class: 'mb-subcap' }, 'Action Keybindings (Click any binding to rebind)'));
            const grid = h('div', { class: 'mb-bind-grid' });
            for (const [act, label] of ACTION_META) {
                const isWait = listeningAction === act;
                grid.append(h('div', { class: 'mb-bind-row' },
                    h('span', { class: 'mb-bind-lbl' }, label),
                    h('button', {
                        class: 'mb-bind-btn' + (isWait ? ' active' : ''),
                        'data-bind-action': act,
                        onclick: () => { this.startRebind(act); onChanged(); },
                    }, isWait ? 'Press key...' : formatBinding(bindings[act])),
                ));
            }
            el.append(grid);
        },
    };
}
