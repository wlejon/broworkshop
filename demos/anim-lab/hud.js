// hud.js — the page about the figure: four topics, each a row of controls, the
// view, and one line saying what it is doing. Controls call actions.js; the
// line reads the ENGINE, because during a change-over what was asked for and
// what drives the bones are different.

import { $, $$ } from "/lib/kit/dom.js";
import { segmented } from "/lib/kit/ui.js";
import { bindControl } from "/lib/kit/params.js";
import { menu } from "/lib/kit/float.js";
import { player, machine, motion } from "/app/lab.js";
import * as act from "/app/actions.js";
import { state, LAYER_ROWS } from "/app/actions.js";
import { bindSteer, bindLayers, renderMix } from "/app/hud-blend.js";
import { MOVES, moveName } from "/app/names.js";

const TOPICS = {
    go: { title: 'Go', say: sayGo },
    moves: { title: 'Moves', say: sayMoves, enter: () => act.crossfade('walk'), leave: () => act.steady() },
    any: { title: 'Any direction', say: () => 'Drag the dot: every way between is a mix of these', enter: () => act.selectSpace('directional') },
    two: {
        title: 'Two at once', say: sayTwo,
        enter() { act.handBack(); act.setLayerEnabled(1, true); if (state.stateSpeed < 1) act.setStateSpeed(1.6); },
        leave() { for (const r of LAYER_ROWS) if (r.enabled) act.setLayerEnabled(r.slot, false); },
    },
};

let topic = 'go', choose = null, clipSeg = null, speed = null, crouch = null, pace = null;
let scrubbing = false;   // the playhead must not fight a dragged slider

export function bindHud() {
    choose = segmented('#topics', Object.entries(TOPICS).map(([k, t]) => [k, t.title]), { value: topic, small: false, onChange: showTopic });

    speed = bindControl('#stateSpeed', { onChange: act.setStateSpeed });
    crouch = bindControl('#crouchOn', { onChange: act.setCrouch });
    $('#btnJump').onclick = () => act.trigger('jump');
    $('#btnWave').onclick = () => act.trigger('wave');
    bindControl('#rootMotionOn', {
        onChange: (on) => {
            act.setRootMotion(on);
            $('#btnResetPos').hidden = !on;
            view(on ? 'follow' : 'orbit');
        },
    });
    $('#btnResetPos').onclick = () => act.resetJourney();

    clipSeg = segmented('#clipGrid', MOVES, { value: '', small: false, onChange: (n) => act.crossfade(n) });
    $('#btnPlay').onclick = () => act.togglePlay();
    pace = bindControl('#speed', { onChange: act.setSpeed });
    bindControl('#fade', { onChange: act.setFade });
    const scrub = $('#scrub');
    bindControl(scrub, { onChange: (v) => { scrubbing = true; if (player.playing) act.pause(); act.scrub(v); } });
    scrub.addEventListener('change', () => { scrubbing = false; });

    $('#view').addEventListener('change', (e) => view(e.target.value));
    $('#btnShow').addEventListener('click', (e) => menu(e.currentTarget, [
        { title: 'Skeleton', on: state.showBones, run: () => act.setBones(!state.showBones) },
        { title: 'Body', on: state.showSkin, run: () => act.setSkin(!state.showSkin) },
    ]));

    bindSteer();
    bindLayers();
    act.onSync((what) => {
        if (what === 'machine') { speed.value = state.stateSpeed; crouch.value = state.crouch; }
        if (what === 'transport') pace.value = state.speed;
        if (what === 'camera') $('#view').value = state.cinematic ? 'fly' : state.camera;
    });
    updateReadout();
}

export function showTopic(name) {
    if (name === topic) return;
    if (TOPICS[topic].leave) TOPICS[topic].leave();
    topic = name;
    choose.value = name;
    for (const row of $$('[data-topic]')) row.hidden = row.dataset.topic !== name;
    $('#steer').hidden = name !== 'any';
    if (TOPICS[name].enter) TOPICS[name].enter();
    else act.handBack();
    updateReadout();
}

export const currentTopic = () => topic;

function view(key) {
    if (key === 'fly') { act.setCinematic(true); return; }
    if (state.cinematic) act.setCinematic(false);
    act.selectCamera(key);
}

/** Refresh the live page from the engine. Call a few times a second. */
export function updateReadout() {
    $('#say').textContent = TOPICS[topic].say();
    if (topic === 'moves') {
        clipSeg.value = player.currentClip;
        $('#btnPlay').textContent = player.playing ? 'Pause' : 'Play';
        if (!scrubbing) $('#scrub').value = String(player.normalizedTime);
    }
    if (topic === 'any') renderMix();
}

function sayGo() {
    const v = state.stateSpeed, at = ` at ${v.toFixed(1)} m/s`;
    const doing = {
        idle: 'Standing', jump: 'Jumping', wave: 'Waving',
        move: (v < 3.3 ? 'Walking' : 'Running') + at,
        moveCrouch: v < 0.05 ? 'Crouching' : 'Creeping' + at,
    }[machine.state] || '';
    return doing + (state.rootMotion ? ` · ${motion.distance.toFixed(1)} m along` : '');
}

function sayMoves() {
    if (!player.duration) return '';
    const pace = state.speed === 1 ? '' : state.speed < 0 ? ` · backwards, ${-state.speed}×` : ` · ${state.speed}×`;
    return `${moveName(player.currentClip)} · ${player.currentTime.toFixed(2)} of ${player.duration.toFixed(2)} s${pace}`;
}

function sayTwo() {
    const on = LAYER_ROWS.filter((r) => r.enabled).length;
    return on ? 'The rest of the body goes on walking' : 'Tick one to lay it over the walk';
}
