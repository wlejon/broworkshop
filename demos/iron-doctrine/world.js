// world.js — Deterministic Frontier Physics: river gorge, destructible bridge,
// 4 strategic anchors, 3 friendly squads, physical supply convoys, engineer
// repairs, adaptive raider waves, and live OOV callsign renaming.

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

// Strictly held-out OOV callsigns (never seen in training data!)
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

const WEATHERS = ['clear', 'overcast', 'rain', 'gusts'];
const AMBIENTS = ['patrol', 'mining', 'sweep', 'radar'];

export function createWorld() {
    const w = {
        time: 0,
        tick: 0,
        speed: 1,
        paused: false,
        doctrine: 'BULWARK',
        oovIdx: -1,
        names: { ...DEFAULT_NAMES },
        squadNames: { ...DEFAULT_SQUADS },
        weather: 'clear',

        // Depot & theater physics
        depotPool: 90,
        reserveMin: 25,
        spanPct: 92,
        prevSpanPct: 92,
        northAmmo: 78,
        quarryAmmo: 74,
        convoyHitFlag: false,
        breakthroughFlag: false,
        lastCrisis: null,
        selectedSector: 'river_span',

        // Sectors with live counts
        sectors: {
            north_pass: { key: 'north_pass', x: 42, y: 9, raiders: 1, prevRaiders: 1, ammo: 78, threat: 0.1 },
            river_span: { key: 'river_span', x: 31, y: 22, raiders: 0, prevRaiders: 0, ammo: 80, threat: 0.05 },
            iron_quarry: { key: 'iron_quarry', x: 47, y: 34, raiders: 0, prevRaiders: 0, ammo: 74, threat: 0.08 },
            citadel: { key: 'citadel', x: 11, y: 22, raiders: 0, prevRaiders: 0, ammo: 100, threat: 0.0 },
        },

        // 3 friendly tactical squads
        squads: [
            { id: 'a', role: 'vanguard', x: 26, y: 17, vx: 0, vy: 0, tx: 31, ty: 22, hp: 100, ammo: 82, order: 'hold_choke', anchorKey: 'river_span', color: '#4fc3f7' },
            { id: 'b', role: 'rangers', x: 24, y: 28, vx: 0, vy: 0, tx: 42, ty: 9, hp: 100, ammo: 80, order: 'hold_choke', anchorKey: 'north_pass', color: '#7bed9f' },
            { id: 'c', role: 'artillery', x: 18, y: 22, vx: 0, vy: 0, tx: 22, ty: 22, hp: 100, ammo: 88, order: 'hold_choke', anchorKey: 'citadel', color: '#f5a623' },
        ],

        // 3 physical supply convoys + 1 engineer detachment
        convoys: [
            { id: 1, x: 11, y: 21, targetKey: 'citadel', state: 'docked', cargo: { ammo: 0, fuel: 0, steel: 0 }, task: 'hold', hp: 100, screened: false, progress: 0 },
            { id: 2, x: 11, y: 23, targetKey: 'citadel', state: 'docked', cargo: { ammo: 0, fuel: 0, steel: 0 }, task: 'hold', hp: 100, screened: false, progress: 0 },
            { id: 3, x: 12, y: 22, targetKey: 'citadel', state: 'docked', cargo: { ammo: 0, fuel: 0, steel: 0 }, task: 'hold', hp: 100, screened: false, progress: 0 },
        ],
        engineer: { x: 23, y: 22, tx: 29, ty: 22, repairing: false, steelCarry: 0 },

        // Raider units & visual combat tracers
        raiders: [],
        tracers: [],

        // Rolling history & chronicle
        history: ['steady', 'steady'],
        chronicle: [],
        stats: {
            convoysDelivered: 0,
            convoysAmbushed: 0,
            repairsCompleted: 0,
            raidersRepelled: 0,
            totalDispatched: 0,
        },
    };
    return w;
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

export function randomizeOovCallsigns(w) {
    w.oovIdx = (w.oovIdx + 1) % OOV_PRESETS.length;
    const p = OOV_PRESETS[w.oovIdx];
    w.names = { ...p.names };
    w.squadNames = { ...p.squads };
    addLog(w, 'OOV', 'Renamed theater to unseen callsigns: ' + w.names.north + ', ' + w.names.span + ', ' + w.squadNames.a, 'accent');
    return { names: { ...w.names }, squads: { ...w.squadNames } };
}

export function resetDefaultCallsigns(w) {
    w.oovIdx = -1;
    w.names = { ...DEFAULT_NAMES };
    w.squadNames = { ...DEFAULT_SQUADS };
}

function spawnRaiderGroup(w, sectorKey, count, xOff, yOff) {
    const a = ANCHOR_COORDS[sectorKey] || ANCHOR_COORDS.river_span;
    for (let i = 0; i < count; i++) {
        const ang = (i / Math.max(1, count)) * Math.PI * 2;
        w.raiders.push({
            id: w.tick * 100 + w.raiders.length + 1,
            sectorKey,
            x: Math.min(MAP_W - 2, Math.max(2, a.x + (xOff || 5) + Math.cos(ang) * 2.4)),
            y: Math.min(MAP_H - 2, Math.max(2, a.y + (yOff || 0) + Math.sin(ang) * 2.4)),
            hp: 40,
            targetKey: sectorKey,
        });
    }
}

export function triggerCrisis(w, kind) {
    w.lastCrisis = kind;
    if (kind === 'ambush_north') {
        spawnRaiderGroup(w, 'north_pass', 8, 6, -1);
        w.sectors.north_pass.raiders = 9;
        w.sectors.north_pass.prevRaiders = 2;
        w.selectedSector = 'north_pass';
        addLog(w, 'CRISIS', 'Raider ambush surging at ' + w.names.north + '!', 'warn');
    } else if (kind === 'sabotage_span') {
        spawnRaiderGroup(w, 'river_span', 6, 4, 0);
        w.prevSpanPct = w.spanPct;
        w.spanPct = 30;
        w.sectors.river_span.raiders = 6;
        w.sectors.river_span.prevRaiders = 0;
        w.selectedSector = 'river_span';
        addLog(w, 'CRISIS', 'Sappers sabotaged ' + w.names.span + ' (integrity 30%, bridge impassable)!', 'err');
    } else if (kind === 'raid_span_intact') {
        spawnRaiderGroup(w, 'river_span', 8, 5, 0);
        w.spanPct = Math.max(78, w.spanPct);
        w.prevSpanPct = w.spanPct + 3;
        w.sectors.river_span.raiders = 8;
        w.sectors.river_span.prevRaiders = 1;
        w.selectedSector = 'river_span';
        addLog(w, 'CRISIS', 'Raider column assaulting intact ' + w.names.span + '!', 'warn');
    } else if (kind === 'starve_quarry') {
        w.quarryAmmo = 14;
        w.sectors.iron_quarry.ammo = 14;
        w.selectedSector = 'iron_quarry';
        addLog(w, 'CRISIS', w.names.quarry + ' garrison ammo critical (14%)!', 'warn');
    } else if (kind === 'convoy_ambush') {
        spawnRaiderGroup(w, 'iron_quarry', 6, -4, -2);
        w.sectors.iron_quarry.raiders = 6;
        w.sectors.iron_quarry.prevRaiders = 1;
        w.convoyHitFlag = true;
        w.stats.convoysAmbushed++;
        const c = w.convoys[0];
        c.state = 'ambushed';
        c.x = 38; c.y = 29;
        c.targetKey = 'iron_quarry';
        w.selectedSector = 'iron_quarry';
        addLog(w, 'FAULT', 'Supply Convoy #1 ambushed en route to ' + w.names.quarry + '!', 'err');
    } else if (kind === 'feint_breakthrough') {
        spawnRaiderGroup(w, 'north_pass', 10, -4, 3);
        w.sectors.north_pass.raiders = 11;
        w.sectors.north_pass.prevRaiders = 3;
        w.breakthroughFlag = true;
        w.selectedSector = 'citadel';
        addLog(w, 'CRISIS', 'Breakthrough column pushing toward ' + w.names.citadel + '!', 'err');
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
            c.x = ANCHOR_COORDS.citadel.x;
            c.y = ANCHOR_COORDS.citadel.y + (c.id - 2) * 1.4;
            c.targetKey = targetKey;
            c.task = order.task || 'resupply_front';
            c.cargo = {
                ammo: Math.round((order.ammo || 0) / want),
                fuel: Math.round((order.fuel || 0) / want),
                steel: Math.round((order.steel || 0) / want),
            };
            c.screened = order.task === 'escort_haul';
            c.progress = 0;
            launched++;
        }
    }
    if (order.task === 'repair_span') {
        w.engineer.tx = ANCHOR_COORDS.river_span.x - 1.5;
        w.engineer.ty = ANCHOR_COORDS.river_span.y;
        w.engineer.repairing = true;
        w.engineer.steelCarry += (order.steel || 15);
    } else {
        w.engineer.repairing = false;
    }
    pushHistory(w, order.task);
}

export function applyVanguardOrder(w, order) {
    const sq = squadByCallsign(w, order.squad);
    const key = sectorKeyFromCallsign(w, order.anchor);
    const a = ANCHOR_COORDS[key] || ANCHOR_COORDS.river_span;
    sq.order = order.order;
    sq.anchorKey = key;
    if (order.order === 'fall_back_lure') {
        sq.tx = Math.max(18, a.x - 8);
        sq.ty = a.y - 3;
    } else if (order.order === 'flank_raid') {
        sq.tx = a.x + 3;
        sq.ty = Math.max(4, a.y - 5);
    } else if (order.order === 'screen_convoy') {
        sq.tx = (ANCHOR_COORDS.citadel.x + a.x) * 0.52;
        sq.ty = (ANCHOR_COORDS.citadel.y + a.y) * 0.52;
        for (const c of w.convoys) if (c.state === 'enroute' || c.state === 'ambushed') c.screened = true;
    } else {
        sq.tx = a.x - 1.5;
        sq.ty = a.y;
    }
    pushHistory(w, order.order);
}

function recountSectorRaiders(w) {
    const cnt = { north_pass: 0, river_span: 0, iron_quarry: 0, citadel: 0 };
    for (const r of w.raiders) {
        if (r.hp > 0 && cnt[r.sectorKey] !== undefined) cnt[r.sectorKey]++;
    }
    for (const k of Object.keys(cnt)) {
        w.sectors[k].raiders = cnt[k];
        w.sectors[k].threat = Math.min(1, cnt[k] / 10);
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
    if (w.tick % 180 === 0) w.weather = WEATHERS[(w.tick / 180) % WEATHERS.length | 0];

    // Passive quarry + depot production
    const quarryHeld = w.sectors.iron_quarry.raiders < 4 && w.spanPct >= BRIDGE_MIN_PASSABLE;
    w.depotPool = Math.min(120, w.depotPool + (quarryHeld ? 2.4 : 0.8) * h);

    // Move friendly squads toward orders & engage nearby raiders
    w.tracers.length = 0;
    for (const sq of w.squads) {
        const dx = sq.tx - sq.x, dy = sq.ty - sq.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.4) {
            const spd = sq.role === 'rangers' ? 7.2 : (sq.role === 'artillery' ? 4.2 : 5.6);
            sq.vx = (dx / dist) * spd;
            sq.vy = (dy / dist) * spd;
            sq.x += sq.vx * h;
            sq.y += sq.vy * h;
        } else {
            sq.vx *= 0.8; sq.vy *= 0.8;
        }
        // Combat engagement
        let target = null, bestD = 12;
        for (const r of w.raiders) {
            if (r.hp <= 0) continue;
            const d = Math.hypot(r.x - sq.x, r.y - sq.y);
            if (d < bestD) { bestD = d; target = r; }
        }
        if (target && sq.ammo > 2) {
            const dps = sq.order === 'flank_raid' || sq.order === 'counter_push' ? 28 : 20;
            target.hp -= dps * h;
            sq.ammo = Math.max(0, sq.ammo - 2.6 * h);
            w.tracers.push({ x0: sq.x, y0: sq.y, x1: target.x, y1: target.y, friendly: true });
            if (target.hp <= 0) w.stats.raidersRepelled++;
        }
    }

    // Move raiders slightly toward anchor; prune dead raiders
    for (const r of w.raiders) {
        if (r.hp <= 0) continue;
        const a = ANCHOR_COORDS[r.targetKey] || ANCHOR_COORDS.river_span;
        const dx = a.x - r.x, dy = a.y - r.y, d = Math.hypot(dx, dy);
        if (d > 1.8) { r.x += (dx / d) * 2.2 * h; r.y += (dy / d) * 2.2 * h; }
        if (r.targetKey === 'river_span' && d < 3.5) {
            w.spanPct = Math.max(10, w.spanPct - 2.2 * h);
        }
        if (r.targetKey === 'north_pass' && d < 4.5) {
            w.sectors.north_pass.ammo = Math.max(5, w.sectors.north_pass.ammo - 1.2 * h);
        }
    }
    w.raiders = w.raiders.filter((r) => r.hp > 0);
    if (w.raiders.length === 0) w.breakthroughFlag = false;

    // Engineer movement & bridge repair
    const edx = w.engineer.tx - w.engineer.x, edy = w.engineer.ty - w.engineer.y;
    const ed = Math.hypot(edx, edy);
    if (ed > 0.5) {
        w.engineer.x += (edx / ed) * 4.8 * h;
        w.engineer.y += (edy / ed) * 4.8 * h;
    } else if (w.engineer.repairing && w.engineer.steelCarry > 0 && w.spanPct < 100) {
        const delta = Math.min(100 - w.spanPct, 14 * h);
        w.spanPct += delta;
        w.engineer.steelCarry = Math.max(0, w.engineer.steelCarry - delta * 0.4);
        if (w.spanPct >= 95) {
            w.engineer.repairing = false;
            w.stats.repairsCompleted++;
            addLog(w, 'ENGINEERS', w.names.span + ' restored to ' + Math.round(w.spanPct) + '% integrity.', 'ok');
        }
    }

    // Move supply convoys (respecting bridge passability!)
    for (const c of w.convoys) {
        if (c.state !== 'enroute') continue;
        const dst = ANCHOR_COORDS[c.targetKey] || ANCHOR_COORDS.north_pass;
        const needsBridge = c.x < RIVER_X - 1 && dst.x > RIVER_X + 1;
        // If bridge is below passable threshold, convoy halts at west span bank until repaired!
        let wx = dst.x, wy = dst.y;
        if (needsBridge && c.x < RIVER_X - 2) {
            wx = RIVER_X - 1.8; wy = SPAN_Y;
        }
        if (needsBridge && Math.abs(c.x - (RIVER_X - 1.8)) < 1.2 && w.spanPct < BRIDGE_MIN_PASSABLE) {
            continue;
        }
        const dx = wx - c.x, dy = wy - c.y, d = Math.hypot(dx, dy);
        if (d > 0.8) {
            c.x += (dx / d) * 6.4 * h;
            c.y += (dy / d) * 6.4 * h;
        } else if (!needsBridge || w.spanPct >= BRIDGE_MIN_PASSABLE) {
            // Reached destination
            if (Math.hypot(dst.x - c.x, dst.y - c.y) < 2.0) {
                const sec = w.sectors[c.targetKey];
                if (sec) sec.ammo = Math.min(100, sec.ammo + c.cargo.ammo + 12);
                for (const sq of w.squads) {
                    if (sq.anchorKey === c.targetKey) sq.ammo = Math.min(100, sq.ammo + c.cargo.ammo + 10);
                }
                if (c.task === 'repair_span') {
                    w.spanPct = Math.min(100, w.spanPct + c.cargo.steel + 18);
                }
                c.state = 'docked';
                c.x = ANCHOR_COORDS.citadel.x;
                c.y = ANCHOR_COORDS.citadel.y + (c.id - 2) * 1.4;
                w.convoyHitFlag = false;
                w.stats.convoysDelivered++;
            }
        }
    }

    recountSectorRaiders(w);
    w.northAmmo = w.sectors.north_pass.ammo;
    w.quarryAmmo = w.sectors.iron_quarry.ammo;
}
