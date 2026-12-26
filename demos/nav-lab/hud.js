// hud.js — the building's page: one topic at a time, each a row of things to
// do, and one line saying what came of it. Every button runs the same lab /
// module entry points the tests call.

import { $, $$, h } from "/lib/kit/dom.js";
import { segmented } from "/lib/kit/ui.js";
import { bindControl } from "/lib/kit/params.js";
import { marks, linkMarks } from "/app/level.js";
import { bakeParams, navState, setOverlayVisible } from "/app/navmesh.js";
import { setSpeed } from "/app/agents.js";
import { obstacleState, blockCorridor, clearObstacles } from "/app/obstacles.js";
import { crowdState, setAvoidance, clearCrowd, scenarioFunnel, scenarioVip, scenarioFactions, scenarioStacked } from "/app/crowd.js";
import { linkState, sendLinkWalkers, resetLinkWalkers, setSealed, comparePartial } from "/app/links.js";
import { gridState, setGridOverlayVisible, walkTheRamp, resetFollowers, setFollowersVisible } from "/app/grid.js";
import { steerState, KERNELS, setSteeringVisible, setLead } from "/app/steering.js";
import { lab, state, on, refreshPath, rebake, applyMode, afterObstacleChange, sendWalkers, showRoute, setRoute, setShellVisible, WHOLE } from "/app/lab.js";

const m = (v) => v.toFixed(1) + ' m';
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const TOPICS = {
    walk: { title: 'Walk', how: 'Click where they should go', say: sayWalk, route: true },
    jump: { title: 'Jump', how: '', say: sayJump, view: [[9, 0, -2], 34, { yaw: 0.35, pitch: -0.62 }] },
    crates: {
        title: 'Crates', route: true, how: 'Click to put a crate down or take it away', say: sayCrates,
        enter() { applyMode(true); state.click = 'crate'; },
        leave() { applyMode(false); state.click = 'walk'; },
    },
    crowd: { title: 'Crowd', how: '', say: sayCrowd, leave: clearCrowd },
    chase: {
        title: 'Chase', how: '', say: sayChase, view: [[-2, 0, -16], 23, { yaw: 0.2, pitch: -0.75 }],
        enter: () => setSteeringVisible(true), leave: () => setSteeringVisible(false),
    },
    size: { title: 'Size', route: true, how: 'Blue is where someone that size can stand', say: saySize },
    slope: {
        title: 'Slope', how: '', say: saySlope, view: [[7, 1, -4.5], 15, { yaw: 0.9, pitch: -0.45 }],
        enter() { setFollowersVisible(true); resetFollowers(); }, leave: () => setFollowersVisible(false),
    },
};

let topic = 'walk', choose = null;

export function wireHud() {
    choose = segmented('#topics', Object.entries(TOPICS).map(([k, t]) => [k, t.title]), { value: topic, small: false, onChange: showTopic });
    setFollowersVisible(false);
    wireWalk();
    wireJump();
    wireCrates();
    wireCrowd();
    wireChase();
    wireSize();
    $('#btnWalkRamp').addEventListener('click', () => { resetFollowers(); walkTheRamp(); });
    $('#btnFollowReset').addEventListener('click', resetFollowers);
    for (const ev of ['bake', 'path', 'obstacles', 'tick']) on(ev, say);
    $('#how').textContent = TOPICS[topic].how;
    say();
}

/** Turn to a topic: its row, its people in the building, its view of it. */
export function showTopic(name) {
    if (name === topic) return;
    const from = TOPICS[topic], to = TOPICS[name];
    if (from.leave) from.leave();
    topic = name;
    choose.value = name;
    for (const row of $$('[data-topic]')) row.hidden = row.dataset.topic !== name;
    showRoute(!!to.route);
    if (to.enter) to.enter();
    if (from.view || to.view) lab.vp.reframe(...(to.view || WHOLE));
    $('#how').textContent = to.how;
    say();
}

/** What the Show menu holds for the building. */
export const showing = () => [
    { title: 'Where they can walk', on: navState.overlayVisible, run: () => setOverlayVisible(!navState.overlayVisible) },
    { title: 'The building', on: state.showShell, run: () => setShellVisible(!state.showShell) },
    { title: 'The flat map', on: gridState.visible, run: () => setGridOverlayVisible(!gridState.visible) },
];

function say() { $('#say').textContent = TOPICS[topic].say(); }

// --- walk ------------------------------------------------------------------------------

function wireWalk() {
    $('#btnSameFloor').addEventListener('click', () => sendWalkers(marks.eastRoom));
    $('#btnCrossFloor').addEventListener('click', () => sendWalkers(marks.mezzanine));
    $('#btnToRoof').addEventListener('click', () => sendWalkers(marks.roof));
    bindControl('#aSpeed', { onChange: setSpeed });
    bindControl('#gridOn', { onChange: (v) => { state.showGrid = v; refreshPath(); } });
}

function sayWalk() {
    const p = state.path;
    if (!p) return 'No way there';
    const climbs = p.rise > 0.75;
    if (state.showGrid) {
        const g = state.gridPath;
        if (!g) return 'The flat map finds no way (pink)';
        return climbs ? `The flat map (pink) stops underneath, ${m(p.rise)} too low` : `Both find it: ${m(p.length)}, and ${m(g.length)} on the flat map (pink)`;
    }
    if (p.partial) return 'They cannot get there; this is as near as they come';
    return `${m(p.length)}${climbs ? `, climbing ${m(p.rise)}` : ''}`;
}

// --- jump ------------------------------------------------------------------------------

let jump = '';

function wireJump() {
    const send = (to, did) => { jump = sendLinkWalkers(to) ? did : 'No way there'; say(); };
    $('#btnLinkJump').addEventListener('click', () => (linkState.sealed ? tryTheGap() : send(linkMarks.padEast, 'The jump is the only way over')));
    $('#btnLinkDrop').addEventListener('click', () => send(linkMarks.hallBelow, 'Dropping down is shorter than the ramp'));
    $('#btnLinkLadder').addEventListener('click', () => send(linkMarks.ladderTop, 'Up by the ladder'));
    $('#btnLinkHome').addEventListener('click', () => { resetLinkWalkers(); jump = ''; say(); });
    bindControl('#sealOn', {
        onChange: (v) => {
            setSealed(v);
            rebake();
            tryTheGap();
        },
    });
}

/** Ask for the far side of the gap, and send them as near to it as there is a way. */
function tryTheGap() {
    const to = { ...linkMarks.padEast }, r = comparePartial(marks.eastRoom, to);
    setRoute(marks.eastRoom, to);
    sendLinkWalkers(to);
    jump = r.loosePartial ? `They cannot get across: the nearest they come is ${m(r.shortfall)} away` : 'The jump is the only way over';
    say();
}

function sayJump() {
    return linkState.onLinkNow ? { jump: 'Jumping', drop: 'Dropping', ladder: 'Climbing' }[linkState.lastLink] || 'Crossing' : jump;
}

// --- crates ----------------------------------------------------------------------------

function wireCrates() {
    $('#btnThrough').addEventListener('click', () => sendWalkers(marks.eastRoom));
    $('#btnBlock').addEventListener('click', () => { blockCorridor(); afterObstacleChange(); });
    $('#btnClearObs').addEventListener('click', () => { clearObstacles(); afterObstacleChange(); });
}

function sayCrates() {
    const shut = obstacleState.placed.some((r) => r.kind === 'corridor');
    $('#btnBlock').textContent = shut ? 'Open the doorway' : 'Shut the doorway';
    if (obstacleState.lastError) return 'There is no room for another';
    const p = state.path, n = obstacleState.placed.length - (shut ? 1 : 0);
    const cut = p && p.partial ? 'They cannot get through' : n || shut ? 'They go round' : '';
    return [n ? count(n, 'crate', 'crates') : '', cut].filter(Boolean).join(' · ');
}

// --- crowd -----------------------------------------------------------------------------

const CROWDS = { btnFunnel: scenarioFunnel, btnVip: scenarioVip, btnFactions: scenarioFactions, btnStacked: scenarioStacked };
const CROWD_SAYS = { btnFunnel: '', btnVip: 'Everyone makes way for gold, not for grey', btnFactions: 'Each minds only its own colour', btnStacked: 'Neither floor minds the other' };
let crowd = 'btnFunnel';

function wireCrowd() {
    const start = (id) => { crowd = id; CROWDS[id](crowdState.count); setAvoidance($('#avoidOn').checked); say(); };
    for (const id in CROWDS) $('#' + id).addEventListener('click', () => start(id));
    $('#btnClearCrowd').addEventListener('click', () => { clearCrowd(); say(); });
    bindControl('#avoidOn', { onChange: (v) => { setAvoidance(v); say(); } });
    crowdState.count = +$('#cCount').value;
    bindControl('#cCount', { out: '#cCountV', fmt: (v) => v.toFixed(0), onChange: (v) => { crowdState.count = v | 0; if (crowdState.agents.length) start(crowd); } });
}

function sayCrowd() {
    if (!crowdState.agents.length) return '';
    const n = crowdState.overlapNow;
    return [CROWD_SAYS[crowd], n ? `${count(n, 'pair', 'pairs')} walking through each other` : 'Nobody walks through anyone'].filter(Boolean).join(' · ');
}

// --- chase -----------------------------------------------------------------------------

function wireChase() {
    $('#steerLegend').append(...KERNELS.map((k) => h('span', null, h('i', { style: { background: k.color } }), k.label)));
    bindControl('#leadOn', { onChange: (v) => { setLead(v); say(); } });
}

function sayChase() {
    return steerState.fired ? `The gun: ${count(steerState.hits, 'hit', 'hits')}, ${count(steerState.misses, 'miss', 'misses')}` : '';
}

// --- size ------------------------------------------------------------------------------

function wireSize() {
    const param = (id, key, fmt) => {
        bindControl('#' + id, { out: '#' + id + 'V', fmt, onChange: (v) => { bakeParams[key] = v; } });
        $('#' + id).addEventListener('change', () => { rebake(); });
    };
    param('pRadius', 'agentRadius', (v) => (v * 2).toFixed(1) + ' m');
    param('pHeight', 'agentHeight', m);
    param('pSlope', 'agentMaxSlopeDeg', (v) => v.toFixed(0) + '°');
    param('pClimb', 'agentMaxClimb', (v) => (v * 100).toFixed(0) + ' cm');
}

function saySize() {
    if (navState.lastError) return 'Someone that size fits nowhere here';
    const area = (navState.walkableSamples * navState.probeStep ** 2).toFixed(0);
    return `${(+area).toLocaleString('en')} m² to walk on${state.path && !state.path.partial ? '' : ', and no way to the far room'}`;
}

// --- slope -----------------------------------------------------------------------------

function saySlope() { return 'Green feels for the ground under it; grey does not'; }
