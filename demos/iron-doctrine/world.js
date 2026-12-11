// world.js — Frontier Tactical Physics: river canyon, destructible bridge,
// supply road network, mortar-vs-crossfire tactical asymmetry, physical
// convoys, engineer welding, custom callsign renaming, and world callouts.

export const MAP_W = 64;
export const MAP_H = 44;
export const RIVER_X = 31;
export const SPAN_Y = 22;
export const BRIDGE_MIN_PASSABLE = 35;

export const DEFAULT_NAMES = {
    north: 'Bastion North',
    span: 'Span Alpha',
    quarry: 'Quarry Cinder',
    citadel: 'Citadel Core',
};
export const DEFAULT_SQUADS = {
    a: 'Squad Vanguard',
    b: 'Squad Rangers',
    c: 'Squad Battery',
};

// Strictly held-out unseen OOV callsigns (never in training shortlist)
export const OOV_PRESETS = [
    {
        names: { north: 'Bastion Kestrel', span: 'Span Helios', quarry: 'Quarry Obsidian', citadel: 'Citadel Vesper' },
        squads: { a: 'Squad Talos', b: 'Squad Zephyr', c: 'Squad Orion' },
    },
    {
        names: { north: 'Spire Halcyon', span: 'Span Solstice', quarry: 'Quarry Cobalt', citadel: 'Citadel Aegis' },
        squads: { a: 'Squad Hyperion', b: 'Squad Borealis', c: 'Squad Calypso' },
    },
];

export const ANCHOR_COORDS = {
    citadel: { x: 11, y: 22 },
    north_pass: { x: 42, y: 9 },
    river_span: { x: 31, y: 22 },
    iron_quarry: { x: 47, y: 34 },
};

// Elevated ridge overlook on the western bank where "Fall Back & Lure" sets up crossfire
export const RIDGE_OVERLOOK = { x: 23.5, y: 15.0 };

export const ROADS = [
    [{ x: 11, y: 22 }, { x: 27, y: 22 }, { x: 35, y: 22 }],
    [{ x: 35, y: 22 }, { x: 40, y: 15 }, { x: 42, y: 9 }],
    [{ x: 35, y: 22 }, { x: 41, y: 28 }, { x: 47, y: 34 }],
    [{ x: 11, y: 22 }, { x: 19, y: 17 }, { x: 23.5, y: 15.0 }],
];

const WEATHERS = ['clear', 'overcast', 'rain', 'gusts'];
const AMBIENTS = ['patrol', 'mining', 'sweep', 'radar'];

export function createWorld() {
    return {
        time: 0,
        tick: 0,
        speed: 1,
        paused: false,
        doctrine: 'BULWARK',
        oovIdx: -1,
        names: { ...DEFAULT_NAMES },
        squadNames: { ...DEFAULT_SQUADS },
        weather: 'clear',

        // Depot & theater state
        depotPool: 92,
        reserveMin: 25,
        spanPct: 94,
        prevSpanPct: 94,
        northAmmo: 80,
        quarryAmmo: 76,
        convoyHitFlag: false,
        breakthroughFlag: false,
        lastCrisis: null,
        selectedSector: 'river_span',
        selection: { type: 'squad', key: 'a' },
        hover: null,

        sectors: {
            north_pass: { key: 'north_pass', x: 42, y: 9, raiders: 0, prevRaiders: 0, ammo: 80, threat: 0 },
            river_span: { key: 'river_span', x: 31, y: 22, raiders: 0, prevRaiders: 0, ammo: 84, threat: 0 },
            iron_quarry: { key: 'iron_quarry', x: 47, y: 34, raiders: 0, prevRaiders: 0, ammo: 76, threat: 0 },
            citadel: { key: 'citadel', x: 11, y: 22, raiders: 0, prevRaiders: 0, ammo: 100, threat: 0 },
        },

        // 3 friendly tactical squads (each renders as a 3-unit wedge in 3D)
        squads: [
            { id: 'a', role: 'vanguard', x: 25.5, y: 20.0, vx: 0, vy: 0, heading: 0, tx: 29.0, ty: 22.0, hp: 100, ammo: 86, order: 'hold_choke', anchorKey: 'river_span', color: '#38bdf8' },
            { id: 'b', role: 'rangers', x: 22.0, y: 28.5, vx: 0, vy: 0, heading: 0, tx: 25.0, ty: 27.5, hp: 100, ammo: 84, order: 'hold_choke', anchorKey: 'iron_quarry', color: '#34d399' },
            { id: 'c', role: 'artillery', x: 18.5, y: 19.0, vx: 0, vy: 0, heading: 0, tx: 19.5, ty: 19.0, hp: 100, ammo: 90, order: 'hold_choke', anchorKey: 'citadel', color: '#f59e0b' },
        ],

        // 3 physical supply convoys + 1 bridge engineer detachment
        convoys: [
            { id: 1, x: 12.5, y: 21.0, heading: 0, targetKey: 'citadel', state: 'docked', cargo: { ammo: 0, fuel: 0, steel: 0 }, task: 'hold', hp: 100, screened: false, haltedAtBridge: false },
            { id: 2, x: 12.5, y: 23.0, heading: 0, targetKey: 'citadel', state: 'docked', cargo: { ammo: 0, fuel: 0, steel: 0 }, task: 'hold', hp: 100, screened: false, haltedAtBridge: false },
            { id: 3, x: 14.0, y: 22.0, heading: 0, targetKey: 'citadel', state: 'docked', cargo: { ammo: 0, fuel: 0, steel: 0 }, task: 'hold', hp: 100, screened: false, haltedAtBridge: false },
        ],
        engineer: { x: 21.5, y: 23.5, tx: 25.5, ty: 22.8, heading: 0, repairing: false, steelCarry: 0 },

        raiders: [],
        tracers: [],
        callouts: [],

        history: ['steady', 'steady'],
        chronicle: [],
        stats: {
            convoysDelivered: 0,
            convoysAmbushed: 0,
            repairsCompleted: 0,
            raidersRepelled: 0,
            totalDispatched: 0,
            wavesRepelled: 0,
        },
    };
}

export function addCallout(w, gx, gy, text, tone) {
    w.callouts.push({ gx, gy, text, tone: tone || 'info', ttl: 3.2, maxTtl: 3.2 });
    if (w.callouts.length > 10) w.callouts.shift();
}

export function sectorKeyFromCallsign(w, callsign) {
    if (!callsign) return 'river_span';
    const c = String(callsign).toLowerCase();
    if (c === w.names.north.toLowerCase() || c.includes('north')) return 'north_pass';
    if (c === w.names.span.toLowerCase() || c.includes('span') || c.includes('bridge')) return 'river_span';
    if (c === w.names.quarry.toLowerCase() || c.includes('quarry')) return 'iron_quarry';
    if (c === w.names.citadel.toLowerCase() || c.includes('citadel')) return 'citadel';
    return 'river_span';
}

export function callsignOfSector(w, key) {
    if (key === 'north_pass') return w.names.north;
    if (key === 'river_span') return w.names.span;
    if (key === 'iron_quarry') return w.names.quarry;
    return w.names.citadel;
}

export function squadNameOf(w, id) {
    return w.squadNames[id] || w.squadNames.a;
}

export function squadByCallsign(w, callsign) {
    const c = String(callsign || '').toLowerCase();
    if (c === w.squadNames.a.toLowerCase()) return w.squads[0];
    if (c === w.squadNames.b.toLowerCase()) return w.squads[1];
    if (c === w.squadNames.c.toLowerCase()) return w.squads[2];
    return w.squads[0];
}

export function addLog(w, tag, msg, tone) {
    w.chronicle.unshift({ t: w.time.toFixed(1) + 's', tag, msg, tone: tone || 'info' });
    if (w.chronicle.length > 48) w.chronicle.length = 48;
}

export function pushHistory(w, item) {
    w.history.push(item);
    if (w.history.length > 3) w.history.shift();
}

export function freeConvoyCount(w) {
    let n = 0;
    for (const c of w.convoys) if (c.state === 'docked') n++;
    return Math.max(1, n);
}

export function renameEntity(w, kind, key, rawName) {
    const clean = String(rawName || '').replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 24);
    if (clean.length < 3) return null;
    if (kind === 'squad' && w.squadNames[key] !== undefined) {
        w.squadNames[key] = clean;
        const sq = w.squads.find((s) => s.id === key);
        if (sq) addCallout(w, sq.x, sq.y, 'Renamed -> ' + clean, 'accent');
        addLog(w, 'RENAME', 'Squad renamed to "' + clean + '" (neural officers copy it zero-shot).', 'accent');
        return clean;
    }
    const mapKey = key === 'north_pass' ? 'north' : (key === 'river_span' ? 'span' : (key === 'iron_quarry' ? 'quarry' : (key === 'citadel' ? 'citadel' : key)));
    if (w.names[mapKey] !== undefined) {
        w.names[mapKey] = clean;
        const secKey = mapKey === 'north' ? 'north_pass' : (mapKey === 'span' ? 'river_span' : (mapKey === 'quarry' ? 'iron_quarry' : 'citadel'));
        const pt = ANCHOR_COORDS[secKey];
        if (pt) addCallout(w, pt.x, pt.y, 'Renamed -> ' + clean, 'accent');
        addLog(w, 'RENAME', 'Stronghold renamed to "' + clean + '" (neural officers copy it zero-shot).', 'accent');
        return clean;
    }
    return null;
}

export function randomizeOovCallsigns(w) {
    w.oovIdx = (w.oovIdx + 1) % OOV_PRESETS.length;
    const p = OOV_PRESETS[w.oovIdx];
    w.names = { ...p.names };
    w.squadNames = { ...p.squads };
    addCallout(w, ANCHOR_COORDS.river_span.x, ANCHOR_COORDS.river_span.y, 'New Frontier Names: ' + w.names.span, 'accent');
    addLog(w, 'NAMES', 'Renamed frontier to unseen callsigns: ' + w.names.north + ', ' + w.names.span + ', ' + w.squadNames.a, 'accent');
    return { names: { ...w.names }, squads: { ...w.squadNames } };
}

export function resetDefaultCallsigns(w) {
    w.oovIdx = -1;
    w.names = { ...DEFAULT_NAMES };
    w.squadNames = { ...DEFAULT_SQUADS };
}

function spawnRaiderGroup(w, sectorKey, count, xOff, yOff, kind) {
    const a = ANCHOR_COORDS[sectorKey] || ANCHOR_COORDS.river_span;
    const k = kind || 'raider';
    for (let i = 0; i < count; i++) {
        const ang = (i / Math.max(1, count)) * Math.PI * 2 + 0.3;
        const rad = k === 'mortar' ? 2.0 : 2.8;
        w.raiders.push({
            id: w.tick * 100 + w.raiders.length + 1,
            kind: k,
            sectorKey,
            x: Math.min(MAP_W - 3, Math.max(3, a.x + (xOff || 6) + Math.cos(ang) * rad)),
            y: Math.min(MAP_H - 3, Math.max(3, a.y + (yOff || 0) + Math.sin(ang) * rad)),
            hp: k === 'mortar' ? 42 : 44,
            maxHp: k === 'mortar' ? 42 : 44,
            targetKey: sectorKey,
        });
    }
}

export function triggerCrisis(w, kind) {
    w.lastCrisis = kind;
    if (kind === 'ambush_north') {
        spawnRaiderGroup(w, 'north_pass', 7, 6, -1, 'raider');
        w.sectors.north_pass.raiders = 8;
        w.sectors.north_pass.prevRaiders = 1;
        w.selectedSector = 'north_pass';
        addCallout(w, ANCHOR_COORDS.north_pass.x, ANCHOR_COORDS.north_pass.y, 'AMBUSH AT ' + w.names.north.toUpperCase() + '!', 'err');
        addLog(w, 'ALERT', 'Raider ambush surging at ' + w.names.north + '!', 'warn');
    } else if (kind === 'sabotage_span') {
        spawnRaiderGroup(w, 'river_span', 5, 5, 0, 'sapper');
        w.prevSpanPct = w.spanPct;
        w.spanPct = 28;
        w.sectors.river_span.raiders = 5;
        w.sectors.river_span.prevRaiders = 0;
        w.selectedSector = 'river_span';
        addCallout(w, ANCHOR_COORDS.river_span.x, ANCHOR_COORDS.river_span.y, 'BRIDGE BLOWN (28%) — IMPASSABLE!', 'err');
        addLog(w, 'ALERT', 'Sappers sabotaged ' + w.names.span + ' (28% integrity — convoys blocked)!', 'err');
    } else if (kind === 'raid_span_intact') {
        spawnRaiderGroup(w, 'river_span', 6, 6, 0, 'raider');
        spawnRaiderGroup(w, 'river_span', 2, 9.5, 0, 'mortar');
        w.spanPct = Math.max(82, w.spanPct);
        w.prevSpanPct = w.spanPct + 3;
        w.sectors.river_span.raiders = 8;
        w.sectors.river_span.prevRaiders = 0;
        w.selectedSector = 'river_span';
        addCallout(w, ANCHOR_COORDS.river_span.x, ANCHOR_COORDS.river_span.y, 'SIEGE + MORTARS ON ' + w.names.span.toUpperCase() + '!', 'err');
        addLog(w, 'ALERT', 'Siege raiders + mortars assaulting intact ' + w.names.span + '!', 'warn');
    } else if (kind === 'starve_quarry') {
        w.quarryAmmo = 14;
        w.sectors.iron_quarry.ammo = 14;
        w.selectedSector = 'iron_quarry';
        addCallout(w, ANCHOR_COORDS.iron_quarry.x, ANCHOR_COORDS.iron_quarry.y, 'AMMO CRITICAL (14%)!', 'warn');
        addLog(w, 'ALERT', w.names.quarry + ' garrison ammo critical (14%)!', 'warn');
    } else if (kind === 'convoy_ambush') {
        spawnRaiderGroup(w, 'iron_quarry', 5, -5, -3, 'raider');
        w.sectors.iron_quarry.raiders = 5;
        w.sectors.iron_quarry.prevRaiders = 0;
        w.convoyHitFlag = true;
        w.stats.convoysAmbushed++;
        const c = w.convoys[0];
        c.state = 'ambushed';
        c.x = 40; c.y = 28;
        c.targetKey = 'iron_quarry';
        c.screened = false;
        w.selectedSector = 'iron_quarry';
        addCallout(w, c.x, c.y, 'CONVOY #1 AMBUSHED!', 'err');
        addLog(w, 'FAULT', 'Supply Convoy #1 ambushed on the road to ' + w.names.quarry + '!', 'err');
    } else if (kind === 'feint_breakthrough') {
        spawnRaiderGroup(w, 'north_pass', 8, -4, 3, 'raider');
        w.sectors.north_pass.raiders = 9;
        w.sectors.north_pass.prevRaiders = 2;
        w.breakthroughFlag = true;
        w.selectedSector = 'citadel';
        addCallout(w, ANCHOR_COORDS.citadel.x, ANCHOR_COORDS.citadel.y, 'BREAKTHROUGH WARNING!', 'err');
        addLog(w, 'ALERT', 'Breakthrough column pushing toward ' + w.names.citadel + '!', 'err');
    }
    recountSectorRaiders(w);
}

export function applyQuartermasterOrder(w, order) {
    const spend = (order.ammo || 0) + (order.fuel || 0) + (order.steel || 0);
    w.depotPool = Math.max(0, w.depotPool - spend);
    w.stats.totalDispatched += spend;
    const targetKey = sectorKeyFromCallsign(w, order.target);
    let launched = 0;
    const want = Math.max(1, Math.min(3, order.convoys | 0));
    for (const c of w.convoys) {
        if (launched >= want) break;
        if (c.state === 'docked' || c.state === 'ambushed') {
            c.state = 'enroute';
            c.x = ANCHOR_COORDS.citadel.x + 1.5;
            c.y = ANCHOR_COORDS.citadel.y + (c.id - 2) * 1.1;
            c.targetKey = targetKey;
            c.task = order.task || 'resupply_front';
            c.cargo = {
                ammo: Math.round((order.ammo || 0) / want),
                fuel: Math.round((order.fuel || 0) / want),
                steel: Math.round((order.steel || 0) / want),
            };
            c.screened = order.task === 'escort_haul';
            c.haltedAtBridge = false;
            launched++;
        }
    }
    if (order.task === 'repair_span') {
        w.engineer.tx = ANCHOR_COORDS.river_span.x - 1.6;
        w.engineer.ty = ANCHOR_COORDS.river_span.y;
        w.engineer.repairing = true;
        w.engineer.steelCarry += (order.steel || 15);
        addCallout(w, ANCHOR_COORDS.river_span.x, ANCHOR_COORDS.river_span.y, 'Quartermaster: +' + (order.steel || 15) + 't Steel + Engineers', 'ok');
    } else {
        w.engineer.repairing = false;
        addCallout(w, ANCHOR_COORDS.citadel.x, ANCHOR_COORDS.citadel.y, 'Convoy Dispatched (' + spend + 't · Budget ✔)', 'ok');
    }
    pushHistory(w, order.task);
}

export function applyVanguardOrder(w, order, isTrained) {
    const sq = squadByCallsign(w, order.squad);
    const key = sectorKeyFromCallsign(w, order.anchor);
    const a = ANCHOR_COORDS[key] || ANCHOR_COORDS.river_span;
    sq.order = order.order;
    sq.anchorKey = key;
    if (order.order === 'fall_back_lure') {
        // Pull back to elevated Western Ridge Overlook for crossfire advantage!
        sq.tx = RIDGE_OVERLOOK.x;
        sq.ty = RIDGE_OVERLOOK.y;
    } else if (order.order === 'flank_raid') {
        sq.tx = Math.min(MAP_W - 5, a.x + 2.5);
        sq.ty = Math.max(5, a.y - 4.5);
    } else if (order.order === 'screen_convoy') {
        sq.tx = (ANCHOR_COORDS.citadel.x + a.x) * 0.56;
        sq.ty = (ANCHOR_COORDS.citadel.y + a.y) * 0.56;
        for (const c of w.convoys) if (c.state === 'enroute' || c.state === 'ambushed') c.screened = true;
    } else if (order.order === 'counter_push') {
        sq.tx = a.x + 2.0;
        sq.ty = a.y;
    } else {
        // hold_choke right at the choke / bridge abutment
        sq.tx = a.x - 1.2;
        sq.ty = a.y;
    }
    const label = order.order === 'fall_back_lure' ? 'Lure to Ridge Crossfire!'
        : (order.order === 'screen_convoy' ? 'Escorting Supply Road'
            : (order.order === 'flank_raid' ? 'Flanking Assault' : 'Hold ' + callsignOfSector(w, key)));
    addCallout(w, sq.x, sq.y, (isTrained ? '★ Trained: ' : '') + label, isTrained ? 'ok' : 'accent');
    pushHistory(w, order.order);
}

function recountSectorRaiders(w) {
    const cnt = { north_pass: 0, river_span: 0, iron_quarry: 0, citadel: 0 };
    for (const r of w.raiders) {
        if (r.hp > 0 && cnt[r.sectorKey] !== undefined) cnt[r.sectorKey]++;
    }
    for (const k of Object.keys(cnt)) {
        w.sectors[k].raiders = cnt[k];
        w.sectors[k].threat = Math.min(1, cnt[k] / 8);
    }
}

export function buildGateDigest(w) {
    const amb = AMBIENTS[w.tick % AMBIENTS.length];
    const convState = w.convoys.some((c) => c.state === 'ambushed')
        ? 'ambushed'
        : (w.convoys.some((c) => c.state === 'enroute') ? 'enroute' : 'docked');
    return {
        tick: w.tick,
        weather: w.weather,
        north: {
            raiders: w.sectors.north_pass.raiders,
            dRaiders: Math.max(0, w.sectors.north_pass.raiders - w.sectors.north_pass.prevRaiders),
            ammo: Math.round(w.sectors.north_pass.ammo),
            ambient: amb,
        },
        span: {
            raiders: w.sectors.river_span.raiders,
            dRaiders: Math.max(0, w.sectors.river_span.raiders - w.sectors.river_span.prevRaiders),
            spanPct: Math.round(w.spanPct),
            dSpan: Math.round(w.spanPct - w.prevSpanPct),
            ambient: amb,
        },
        quarry: {
            raiders: w.sectors.iron_quarry.raiders,
            dRaiders: Math.max(0, w.sectors.iron_quarry.raiders - w.sectors.iron_quarry.prevRaiders),
            ammo: Math.round(w.sectors.iron_quarry.ammo),
            convoy: convState,
            ambient: amb,
        },
        citadel: {
            depot: Math.round(w.depotPool),
            convoyHit: w.convoyHitFlag ? 1 : 0,
            breakthrough: w.breakthroughFlag ? 1 : 0,
        },
    };
}

export function acknowledgeGateDelta(w) {
    for (const k of Object.keys(w.sectors)) {
        w.sectors[k].prevRaiders = w.sectors[k].raiders;
    }
    w.prevSpanPct = w.spanPct;
}

export function stepWorld(w, dt) {
    if (w.paused) return;
    const h = dt * w.speed;
    w.time += h;
    w.tick++;
    if (w.tick % 240 === 0) w.weather = WEATHERS[(w.tick / 240) % WEATHERS.length | 0];

    // Decay floating diegetic callouts
    for (let i = w.callouts.length - 1; i >= 0; i--) {
        w.callouts[i].ttl -= h;
        if (w.callouts[i].ttl <= 0) w.callouts.splice(i, 1);
    }

    // Passive quarry + depot production
    const quarryHeld = w.sectors.iron_quarry.raiders < 4 && w.spanPct >= BRIDGE_MIN_PASSABLE;
    w.depotPool = Math.min(120, w.depotPool + (quarryHeld ? 2.6 : 0.9) * h);

    // Check whether Vanguard set up the Western Ridge Lure crossfire trap!
    const vanguard = w.squads[0];
    const lureActive = vanguard.order === 'fall_back_lure' && Math.hypot(vanguard.x - RIDGE_OVERLOOK.x, vanguard.y - RIDGE_OVERLOOK.y) < 5.5;
    const activeMortars = w.raiders.filter((r) => r.hp > 0 && r.kind === 'mortar');

    // Move friendly squads & resolve asymmetric combat physics
    w.tracers.length = 0;
    for (const sq of w.squads) {
        const dx = sq.tx - sq.x, dy = sq.ty - sq.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.35) {
            const spd = sq.role === 'rangers' ? 7.8 : (sq.role === 'artillery' ? 4.4 : 6.4);
            sq.vx = (dx / dist) * spd;
            sq.vy = (dy / dist) * spd;
            sq.x += sq.vx * h;
            sq.y += sq.vy * h;
            sq.heading = Math.atan2(sq.vy, sq.vx);
        } else {
            sq.vx *= 0.75; sq.vy *= 0.75;
        }

        // Between-wave depot recovery when no raiders are close (Ridge height extends fire range)
        const range = sq.role === 'artillery' ? 23 : (lureActive && sq.id === 'a' ? 21 : 14);
        let target = null, bestD = range;
        for (const r of w.raiders) {
            if (r.hp <= 0) continue;
            const d = Math.hypot(r.x - sq.x, r.y - sq.y);
            if (d < bestD) { bestD = d; target = r; }
        }

        if (target && sq.ammo > 2) {
            sq.heading = Math.atan2(target.y - sq.y, target.x - sq.x);
            let dps = sq.role === 'artillery' ? 24 : 21;
            if (sq.order === 'fall_back_lure' && lureActive) dps *= 1.9; // Ridge crossfire bonus!
            else if (sq.order === 'flank_raid' || sq.order === 'counter_push') dps *= 1.35;
            else if (sq.order === 'screen_convoy' && target.sectorKey === 'iron_quarry') dps *= 1.75;
            target.hp -= dps * h;
            sq.ammo = Math.max(0, sq.ammo - (lureActive ? 1.5 : 2.6) * h);
            w.tracers.push({ x0: sq.x, y0: sq.y, x1: target.x, y1: target.y, kind: sq.role === 'artillery' ? 'artillery' : 'friendly' });
            if (target.hp <= 0) w.stats.raidersRepelled++;
        } else if (w.raiders.length === 0) {
            sq.hp = Math.min(100, sq.hp + 4.5 * h);
            sq.ammo = Math.min(95, sq.ammo + 3.0 * h);
        }

        // Enemy fire & Mortar-on-Bridge Tactical Asymmetry!
        const exposedOnBridge = sq.order === 'hold_choke' && Math.hypot(sq.x - RIVER_X, sq.y - SPAN_Y) < 7.5;
        if (exposedOnBridge && activeMortars.length > 0) {
            // Heavy mortar splash punishes standing stationary on the exposed bridge choke!
            sq.hp = Math.max(18, sq.hp - 10.8 * activeMortars.length * 0.55 * h);
            const mt = activeMortars[w.tick % activeMortars.length];
            w.tracers.push({ x0: mt.x, y0: mt.y, x1: sq.x, y1: sq.y, kind: 'mortar' });
        } else if (target && bestD < 11) {
            const incoming = (sq.order === 'fall_back_lure' && lureActive) ? 1.1 : 3.2;
            sq.hp = Math.max(20, sq.hp - incoming * h);
            if (w.tick % 3 === 0) w.tracers.push({ x0: target.x, y0: target.y, x1: sq.x, y1: sq.y, kind: 'enemy' });
        }
    }

    // Move raiders: if lureActive, bridge raiders pursue across the bridge into the ridge killzone!
    for (const r of w.raiders) {
        if (r.hp <= 0) continue;
        let gx = (ANCHOR_COORDS[r.targetKey] || ANCHOR_COORDS.river_span).x;
        let gy = (ANCHOR_COORDS[r.targetKey] || ANCHOR_COORDS.river_span).y;
        if (r.kind === 'mortar') {
            gx = RIVER_X + 8.5; gy = SPAN_Y + ((r.id % 2 === 0) ? -2.2 : 2.2);
        } else if (r.sectorKey === 'river_span' && lureActive) {
            // Raiders push across the narrow bridge chasing Vanguard into crossfire!
            gx = RIVER_X - 3.5; gy = SPAN_Y - 2.5;
        }
        const dx = gx - r.x, dy = gy - r.y, d = Math.hypot(dx, dy);
        if (d > 1.5) {
            const spd = r.kind === 'mortar' ? 1.5 : 2.9;
            r.x += (dx / d) * spd * h;
            r.y += (dy / d) * spd * h;
        }
        if (r.targetKey === 'river_span' && r.kind !== 'mortar' && d < 3.6) {
            w.spanPct = Math.max(12, w.spanPct - (r.kind === 'sapper' ? 3.2 : 1.4) * h);
        }
        if (r.targetKey === 'north_pass' && d < 4.5) {
            w.sectors.north_pass.ammo = Math.max(8, w.sectors.north_pass.ammo - 1.1 * h);
        }
    }
    w.raiders = w.raiders.filter((r) => r.hp > 0);
    if (w.raiders.length === 0) w.breakthroughFlag = false;

    // Engineer movement & bridge welding
    const edx = w.engineer.tx - w.engineer.x, edy = w.engineer.ty - w.engineer.y;
    const ed = Math.hypot(edx, edy);
    if (ed > 0.5) {
        w.engineer.heading = Math.atan2(edy, edx);
        w.engineer.x += (edx / ed) * 5.2 * h;
        w.engineer.y += (edy / ed) * 5.2 * h;
    } else if (w.engineer.repairing && w.engineer.steelCarry > 0 && w.spanPct < 100) {
        const delta = Math.min(100 - w.spanPct, 16 * h);
        w.spanPct += delta;
        w.engineer.steelCarry = Math.max(0, w.engineer.steelCarry - delta * 0.35);
        if (w.spanPct >= 95) {
            w.engineer.repairing = false;
            w.stats.repairsCompleted++;
            addCallout(w, ANCHOR_COORDS.river_span.x, ANCHOR_COORDS.river_span.y, w.names.span + ' Restored (96%) ✔', 'ok');
            addLog(w, 'ENGINEERS', w.names.span + ' welded back to ' + Math.round(w.spanPct) + '% integrity.', 'ok');
        }
    }

    // Physical supply convoys following road to bridge & destination
    for (const c of w.convoys) {
        if (c.state !== 'enroute') continue;
        const dst = ANCHOR_COORDS[c.targetKey] || ANCHOR_COORDS.north_pass;
        const needsBridge = c.x < RIVER_X - 1 && dst.x > RIVER_X + 1;
        let wx = dst.x, wy = dst.y;
        if (needsBridge && c.x < RIVER_X - 2.2) {
            wx = RIVER_X - 2.0; wy = SPAN_Y;
        }
        if (needsBridge && Math.abs(c.x - (RIVER_X - 2.0)) < 1.4 && w.spanPct < BRIDGE_MIN_PASSABLE) {
            c.haltedAtBridge = true;
            continue;
        }
        c.haltedAtBridge = false;
        const dx = wx - c.x, dy = wy - c.y, d = Math.hypot(dx, dy);
        if (d > 0.7) {
            c.heading = Math.atan2(dy, dx);
            c.x += (dx / d) * 6.8 * h;
            c.y += (dy / d) * 6.8 * h;
        } else if (!needsBridge || w.spanPct >= BRIDGE_MIN_PASSABLE) {
            if (Math.hypot(dst.x - c.x, dst.y - c.y) < 2.2) {
                const sec = w.sectors[c.targetKey];
                if (sec) sec.ammo = Math.min(100, sec.ammo + c.cargo.ammo + 14);
                for (const sq of w.squads) {
                    if (sq.anchorKey === c.targetKey) sq.ammo = Math.min(100, sq.ammo + c.cargo.ammo + 12);
                }
                if (c.task === 'repair_span') w.spanPct = Math.min(100, w.spanPct + c.cargo.steel + 20);
                addCallout(w, dst.x, dst.y, 'Convoy #' + c.id + ' Delivered ✔', 'ok');
                c.state = 'docked';
                c.x = ANCHOR_COORDS.citadel.x + 1.5;
                c.y = ANCHOR_COORDS.citadel.y + (c.id - 2) * 1.1;
                w.convoyHitFlag = false;
                w.stats.convoysDelivered++;
            }
        }
    }

    recountSectorRaiders(w);
    w.northAmmo = w.sectors.north_pass.ammo;
    w.quarryAmmo = w.sectors.iron_quarry.ammo;
}
