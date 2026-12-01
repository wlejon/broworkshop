// tools/mech-builder/controls.js — Customizable Pilot & Designer control bindings,
// 3 control scheme presets (Tactical Mouse, Split Hull/Keyboard Turret, Interceptor Stick),
// click-to-rebind support, and construction-aware capability explanations.

import { h, clear } from "/lib/kit/dom.js";

export const CONTROL_PRESETS = {
    tactical_mouse: {
        id: 'tactical_mouse',
        name: 'Tactical Mouse-Aim (Default)',
        desc: 'WASD moves/steers hull · Click viewport or move mouse to aim turrets/heading · LMB/RMB/E fire groups · Q Quick-Dash.',
        bindings: {
            forward: 'w', backward: 's', left: 'a', right: 'd',
            climb: ' ', descend: 'c', boost: 'shift', dash: 'q',
            fire1: 'mouse0', fire2: 'mouse2', fire3: 'e',
            flightMode: 'v', siege: 'x', camMode: 'b', mouseLock: 'm',
            aimLeft: 'arrowleft', aimRight: 'arrowright', aimUp: 'arrowup', aimDown: 'arrowdown',
        },
    },
    split_keyboard: {
        id: 'split_keyboard',
        name: 'Split Hull & Keyboard Turret',
        desc: 'WASD drives/strafes hull · Arrow keys or IJKL slew & elevate turret independently · 1/2/3 fire groups (great on trackpads).',
        bindings: {
            forward: 'w', backward: 's', left: 'a', right: 'd',
            climb: ' ', descend: 'c', boost: 'shift', dash: 'q',
            fire1: '1', fire2: '2', fire3: '3',
            flightMode: 'v', siege: 'x', camMode: 'b', mouseLock: 'm',
            aimLeft: 'arrowleft', aimRight: 'arrowright', aimUp: 'arrowup', aimDown: 'arrowdown',
        },
    },
    interceptor_stick: {
        id: 'interceptor_stick',
        name: 'Interceptor Flight Focus',
        desc: 'W/S forward/brake · A/D roll-bank · Space/C altitude · Shift full afterburner · Q evasive air-dash · LMB/RMB/E fire.',
        bindings: {
            forward: 'w', backward: 's', left: 'a', right: 'd',
            climb: ' ', descend: 'c', boost: 'shift', dash: 'q',
            fire1: 'mouse0', fire2: 'mouse2', fire3: 'e',
            flightMode: 'v', siege: 'x', camMode: 'b', mouseLock: 'm',
            aimLeft: 'arrowleft', aimRight: 'arrowright', aimUp: 'arrowup', aimDown: 'arrowdown',
        },
    },
};

export const ACTION_META = [
    ['forward', 'Move / Throttle Forward'],
    ['backward', 'Reverse / Air Brake'],
    ['left', 'Steer Left / Strafe Left'],
    ['right', 'Steer Right / Strafe Right'],
    ['climb', 'VTOL Climb / Jump-Jets'],
    ['descend', 'Descend / Crouch'],
    ['boost', 'Afterburner / Jet-Skate'],
    ['dash', 'Quick Boost-Dash'],
    ['fire1', 'Fire Group 1 (Primary)'],
    ['fire2', 'Fire Group 2 (Secondary)'],
    ['fire3', 'Fire Group 3 (Auxiliary)'],
    ['flightMode', 'Toggle Hover / Interceptor'],
    ['siege', 'Toggle Siege Stabilizers'],
    ['camMode', 'Cycle Camera Mode'],
    ['mouseLock', 'Toggle Mouse-Aim Lock'],
];

export const CAPABILITY_DESCRIPTIONS = {
    vtol: { name: 'Sustained VTOL Flight', how: 'Hold Climb to lift off & hover. WASD translates smoothly in 3D.' },
    interceptor: { name: 'High-Speed Winged Cruise', how: 'Press [V] for Interceptor mode: tilt-fans pitch forward for 350+ km/h banked flight.' },
    wheeled: { name: 'Decoupled 8x8 / Wheeled Drive', how: 'A/D steers Ackermann axles independently while Mouse / Arrows aim your 360° turret.' },
    tracked: { name: 'Tracked Differential Skid-Steer', how: 'High-torque neutral-turn hull steering over rubble and ramps.' },
    biped: { name: 'Articulated Bipedal Stride', how: 'Terrain-adapting 2-bone IK stride with explosive Jump-Jet burst.' },
    quad_omni: { name: 'Gyro-Stabilized Quad Omni-Strafe', how: 'Zero-sway omnidirectional crab walking for accurate artillery/railgun fire on the move.' },
    hover_skim: { name: 'Ground-Effect Repulsor Skim', how: 'Frictionless hovering street-glide with banked high-speed corners.' },
    jump_jets: { name: 'Heavy Burst Jump-Jets', how: 'Hold Climb to rocket over city blocks or launch into rooftops.' },
    ground_slam: { name: 'Seismic Ground-Slam', how: 'Drop from >8 m height to trigger a building-denting landing shockwave.' },
    jet_skate: { name: 'High-Speed Street Jet-Skate', how: 'Hold Boost while grounded to glide down avenues at 140+ km/h.' },
    siege_artillery: { name: 'Siege Lock & Ballistic Sight', how: 'Press [X] to plant hydraulic spades: -85% recoil rock, +35% reload/cooling, 3D arc sight.' },
    turret_decoupled: { name: '360° Turret Convergence', how: 'Watch G1/G2/G3 HUD pippers slew onto your reticle as turrets track your aim.' },
    quick_dash: { name: 'Directional Quick-Dash', how: 'Tap [Q] with WASD to fire an evasive directional thruster impulse.' },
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
    let bindings = { ...CONTROL_PRESETS[presetId].bindings, ...(saved.bindings || {}) };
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
