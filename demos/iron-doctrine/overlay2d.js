// overlay2d.js — Diegetic World-Space Tactical HUD Overlay drawn onto a
// pointer-events:none 2D canvas stacked directly over the 3D Vulkan theater.
// Projects 3D strongholds, squads, order arrows, HP/ammo/integrity bars,
// convoy cargo tags, selection reticles, and a clean top-right officer toast feed,
// with screen-space collision avoidance so labels never overlap or bleed.

import { ANCHOR_COORDS, RIDGE_OVERLOOK, BRIDGE_MIN_PASSABLE, callsignOfSector, squadNameOf } from '/app/world.js';
import { projectWorld } from '/app/scene3d.js';

const ORDER_LABELS = {
    hold_choke: 'HOLD CHOKE',
    fall_back_lure: 'LURE TO RIDGE',
    flank_raid: 'FLANK RAID',
    screen_convoy: 'ESCORT CONVOY',
    counter_push: 'COUNTER PUSH',
};

function drawPill(ctx, x, y, w, h, bg, border) {
    const r = 5;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fillStyle = bg;
    ctx.fill();
    if (border) {
        ctx.strokeStyle = border;
        ctx.lineWidth = 1.25;
        ctx.stroke();
    }
}

function drawBar(ctx, x, y, w, h, frac, color) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(0, Math.min(w, Math.round(w * frac))), h);
}

function drawReticle(ctx, x, y, rad, color) {
    const c = rad * 0.55;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - rad, y - rad + c); ctx.lineTo(x - rad, y - rad); ctx.lineTo(x - rad + c, y - rad);
    ctx.moveTo(x + rad - c, y - rad); ctx.lineTo(x + rad, y - rad); ctx.lineTo(x + rad, y - rad + c);
    ctx.moveTo(x - rad, y + rad - c); ctx.lineTo(x - rad, y + rad); ctx.lineTo(x - rad + c, y + rad);
    ctx.moveTo(x + rad - c, y + rad); ctx.lineTo(x + rad, y + rad); ctx.lineTo(x + rad, y + rad - c);
    ctx.stroke();
}

function intersectsAny(x, y, w, h, placed, pad) {
    for (let i = 0; i < placed.length; i++) {
        const b = placed[i];
        if (x < b.x + b.w + pad && x + w + pad > b.x && y < b.y + b.h + pad && y + h + pad > b.y) {
            return true;
        }
    }
    return false;
}

function placeBox(anchorX, anchorY, w, h, cw, ch, placed, preferDy) {
    const clampX = (v) => Math.round(Math.max(8, Math.min(cw - w - 8, v)));
    const clampY = (v) => Math.round(Math.max(8, Math.min(ch - h - 8, v)));
    const baseDx = -w * 0.5;
    const baseDy = preferDy != null ? preferDy : (-h - 8);
    const offsets = [
        [0, 0],
        [0, -h - 10],
        [0, h + 14],
        [w * 0.62, 0],
        [-w * 0.62, 0],
        [w * 0.55, -h - 10],
        [-w * 0.55, -h - 10],
        [w * 0.55, h + 14],
        [-w * 0.55, h + 14],
        [0, -(h + 10) * 2],
        [0, (h + 14) * 2],
        [w * 0.9, -h * 0.5],
        [-w * 0.9, -h * 0.5],
    ];
    for (let i = 0; i < offsets.length; i++) {
        const x = clampX(anchorX + baseDx + offsets[i][0]);
        const y = clampY(anchorY + baseDy + offsets[i][1]);
        if (!intersectsAny(x, y, w, h, placed, 5)) {
            placed.push({ x, y, w, h });
            return { x, y, w, h, displaced: i > 0 };
        }
    }
    const fx = clampX(anchorX + baseDx);
    const fy = clampY(anchorY + baseDy);
    placed.push({ x: fx, y: fy, w, h });
    return { x: fx, y: fy, w, h, displaced: false };
}

function drawLeader(ctx, box, ax, ay, color) {
    const cx = box.x + box.w * 0.5;
    const cy = box.y + (ay > box.y + box.h ? box.h : (ay < box.y ? 0 : box.h * 0.5));
    if (Math.hypot(cx - ax, cy - ay) < 16) return;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ax, ay);
    ctx.stroke();
    ctx.globalAlpha = 1.0;
}

export function renderOverlay(overlayCanvas, renderer, world, cog) {
    if (!overlayCanvas) return;
    const cw = Math.max(320, overlayCanvas.clientWidth | 0);
    const ch = Math.max(240, overlayCanvas.clientHeight | 0);
    if (overlayCanvas.width !== cw || overlayCanvas.height !== ch) {
        overlayCanvas.width = cw;
        overlayCanvas.height = ch;
    }
    const ctx = overlayCanvas.getContext('2d');
    ctx.clearRect(0, 0, cw, ch);

    const placed = [];

    // Reserve guide-card region if currently visible so labels never hide beneath it
    const guideEl = document.getElementById('guide-card');
    if (guideEl && !guideEl.hidden) {
        placed.push({ x: 8, y: 8, w: 356, h: 174 });
    }

    // 1. Projected tactical squad order vectors & Ridge Crossfire zone
    for (const sq of world.squads) {
        const p0 = projectWorld(renderer, sq.x, sq.y, 0.3);
        const p1 = projectWorld(renderer, sq.tx, sq.ty, 0.3);
        if (!p0 || !p1) continue;
        const d = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        if (d > 14) {
            const col = sq.order === 'fall_back_lure' ? '#34d399' : sq.color;
            ctx.strokeStyle = col;
            ctx.lineWidth = 2.2;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
            ctx.setLineDash([]);
            const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p1.x - Math.cos(ang - 0.45) * 9, p1.y - Math.sin(ang - 0.45) * 9);
            ctx.lineTo(p1.x - Math.cos(ang + 0.45) * 9, p1.y - Math.sin(ang + 0.45) * 9);
            ctx.closePath();
            ctx.fill();
        }
    }

    const vanguard = world.squads[0];
    if (vanguard.order === 'fall_back_lure') {
        const rp = projectWorld(renderer, RIDGE_OVERLOOK.x, RIDGE_OVERLOOK.y, 0.7);
        if (rp) {
            ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
            ctx.lineWidth = 1.8;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.arc(rp.x, rp.y, 26, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            const lbl = 'RIDGE CROSSFIRE (+90% DPS)';
            ctx.font = 'bold 9.5px monospace';
            const pw = Math.ceil(ctx.measureText(lbl).width) + 14;
            const box = placeBox(rp.x, rp.y, pw, 18, cw, ch, placed, -46);
            drawPill(ctx, box.x, box.y, pw, 18, 'rgba(6, 36, 26, 0.94)', '#34d399');
            ctx.fillStyle = '#6ee7b7';
            ctx.fillText(lbl, box.x + 7, box.y + 12);
        }
    }

    // 2. Outpost & Bridge Nameplates (exact text width measurement + collision avoidance)
    const roleTags = {
        citadel: { sub: 'SUPPLY DEPOT', yOff: 2.8, preferDy: -46, pct: () => Math.min(1, world.depotPool / 110), txt: () => Math.round(world.depotPool) + 't Stock', col: '#38bdf8' },
        river_span: {
            sub: world.spanPct < BRIDGE_MIN_PASSABLE ? 'BRIDGE DOWN!' : 'RIVER BRIDGE',
            yOff: 1.5,
            preferDy: 24, // Keep bridge nameplate cleanly south of the bridge deck
            pct: () => world.spanPct / 100,
            txt: () => Math.round(world.spanPct) + '% Span',
            col: world.spanPct < BRIDGE_MIN_PASSABLE ? '#f43f5e' : '#2dd4bf',
        },
        north_pass: { sub: 'NORTH CHOKE', yOff: 2.4, preferDy: -46, pct: () => world.northAmmo / 100, txt: () => Math.round(world.northAmmo) + '% Ammo', col: world.northAmmo < 30 ? '#f43f5e' : '#f59e0b' },
        iron_quarry: { sub: 'STEEL QUARRY', yOff: 2.3, preferDy: -46, pct: () => world.quarryAmmo / 100, txt: () => Math.round(world.quarryAmmo) + '% Ammo', col: world.quarryAmmo < 30 ? '#f43f5e' : '#fb923c' },
    };

    for (const [key, pt] of Object.entries(ANCHOR_COORDS)) {
        const meta = roleTags[key];
        const p = projectWorld(renderer, pt.x, pt.y, meta.yOff);
        if (!p) continue;
        const name = callsignOfSector(world, key);
        const subLine = meta.sub + ' · ' + meta.txt();
        const sel = world.selection && world.selection.type === 'sector' && world.selection.key === key;
        const hov = world.hover && world.hover.type === 'sector' && world.hover.key === key;
        if (sel || hov) drawReticle(ctx, p.x, p.y + 10, 22, sel ? '#fde047' : '#94a3b8');

        ctx.font = 'bold 11px sans-serif';
        const w1 = ctx.measureText(name).width;
        ctx.font = '9.5px monospace';
        const w2 = ctx.measureText(subLine).width;
        const pw = Math.max(122, Math.ceil(Math.max(w1, w2)) + 16);
        const ph = 38;
        const box = placeBox(p.x, p.y, pw, ph, cw, ch, placed, meta.preferDy);
        if (box.displaced) drawLeader(ctx, box, p.x, p.y, meta.col);

        drawPill(ctx, box.x, box.y, pw, ph, 'rgba(8, 13, 24, 0.92)', sel ? '#fde047' : meta.col);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(name, box.x + 8, box.y + 13);
        ctx.fillStyle = meta.col;
        ctx.font = '9.5px monospace';
        ctx.fillText(subLine, box.x + 8, box.y + 25);
        drawBar(ctx, box.x + 8, box.y + 30, pw - 16, 4, meta.pct(), meta.col);
    }

    // 3. Squad Badges (Name + Order + HP/Ammo bars)
    for (const sq of world.squads) {
        const p = projectWorld(renderer, sq.x, sq.y, 1.35);
        if (!p) continue;
        const sel = world.selection && world.selection.type === 'squad' && world.selection.key === sq.id;
        const hov = world.hover && world.hover.type === 'squad' && world.hover.key === sq.id;
        if (sel || hov) drawReticle(ctx, p.x, p.y + 8, 18, sel ? '#fde047' : '#cbd5e1');

        const trainedBadge = (sq.id === 'a' && cog.plasticity.compiledCount > 0) ? ' ★' : '';
        const titleLine = squadNameOf(world, sq.id) + trainedBadge;
        const ordTxt = (ORDER_LABELS[sq.order] || sq.order) + ' · ' + Math.round(sq.hp) + '%';

        ctx.font = 'bold 10.5px sans-serif';
        const w1 = ctx.measureText(titleLine).width;
        ctx.font = '9px monospace';
        const w2 = ctx.measureText(ordTxt).width;
        const pw = Math.max(114, Math.ceil(Math.max(w1, w2)) + 16);
        const ph = 35;
        const box = placeBox(p.x, p.y, pw, ph, cw, ch, placed, -ph - 10);
        if (box.displaced) drawLeader(ctx, box, p.x, p.y, sq.color);

        const hpCol = sq.hp > 70 ? '#34d399' : (sq.hp > 45 ? '#facc15' : '#f43f5e');
        drawPill(ctx, box.x, box.y, pw, ph, 'rgba(9, 15, 28, 0.93)', sel ? '#fde047' : sq.color);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 10.5px sans-serif';
        ctx.fillText(titleLine, box.x + 8, box.y + 12);
        ctx.fillStyle = sq.order === 'fall_back_lure' ? '#6ee7b7' : '#93c5fd';
        ctx.font = '9px monospace';
        ctx.fillText(ordTxt, box.x + 8, box.y + 23);
        drawBar(ctx, box.x + 8, box.y + 27, (pw - 18) * 0.62, 4, sq.hp / 100, hpCol);
        drawBar(ctx, box.x + 10 + (pw - 18) * 0.62, box.y + 27, (pw - 18) * 0.36, 4, sq.ammo / 100, '#fbbf24');
    }

    // 4. Enemy Mortar Warning Tag (explains visually WHY Hold Choke hurts!)
    const mortar = world.raiders.find((r) => r.hp > 0 && r.kind === 'mortar');
    if (mortar) {
        const mp = projectWorld(renderer, mortar.x, mortar.y, 1.3);
        if (mp) {
            const txt = 'SIEGE MORTARS (Shelling Bridge)';
            ctx.font = 'bold 9.5px monospace';
            const pw = Math.ceil(ctx.measureText(txt).width) + 14;
            const box = placeBox(mp.x, mp.y, pw, 19, cw, ch, placed, -28);
            drawLeader(ctx, box, mp.x, mp.y, '#f43f5e');
            drawPill(ctx, box.x, box.y, pw, 19, 'rgba(42, 10, 16, 0.94)', '#f43f5e');
            ctx.fillStyle = '#fda4af';
            ctx.fillText(txt, box.x + 7, box.y + 13);
        }
    }

    // 5. Active Convoys & Bridge Engineers
    for (const c of world.convoys) {
        if (c.state === 'docked') continue;
        const p = projectWorld(renderer, c.x, c.y, 1.0);
        if (!p) continue;
        const txt = c.state === 'ambushed'
            ? 'AMBUSHED! Convoy #' + c.id
            : (c.haltedAtBridge ? 'HALTED: Bridge Down' : 'Convoy #' + c.id + ' (' + (c.cargo.ammo + c.cargo.steel + c.cargo.fuel) + 't)');
        ctx.font = 'bold 9.5px monospace';
        const pw = Math.ceil(ctx.measureText(txt).width) + 14;
        const col = c.state === 'ambushed' || c.haltedAtBridge ? '#f43f5e' : '#facc15';
        const box = placeBox(p.x, p.y, pw, 18, cw, ch, placed, -24);
        if (box.displaced) drawLeader(ctx, box, p.x, p.y, col);
        drawPill(ctx, box.x, box.y, pw, 18, 'rgba(12, 18, 30, 0.93)', col);
        ctx.fillStyle = col;
        ctx.fillText(txt, box.x + 7, box.y + 12);
    }

    if (world.engineer.repairing) {
        const ep = projectWorld(renderer, world.engineer.x, world.engineer.y, 1.1);
        if (ep) {
            const txt = 'Engineers Welding ' + Math.round(world.spanPct) + '%';
            ctx.font = 'bold 9.5px monospace';
            const pw = Math.ceil(ctx.measureText(txt).width) + 14;
            const box = placeBox(ep.x, ep.y, pw, 18, cw, ch, placed, 14);
            drawPill(ctx, box.x, box.y, pw, 18, 'rgba(8, 28, 36, 0.94)', '#2dd4bf');
            ctx.fillStyle = '#5eead4';
            ctx.fillText(txt, box.x + 7, box.y + 12);
        }
    }

    // 6. Top-Right Tactical Officer Callout Feed (cleanly stacked, zero map clutter)
    const activeCallouts = world.callouts.slice(-3);
    for (let i = 0; i < activeCallouts.length; i++) {
        const co = activeCallouts[i];
        const alpha = Math.max(0.2, Math.min(1, co.ttl * 0.9));
        ctx.font = 'bold 10.5px sans-serif';
        const pw = Math.ceil(ctx.measureText(co.text).width) + 20;
        const px = Math.round(Math.max(10, cw - pw - 12));
        const py = 12 + i * 26;
        const col = co.tone === 'ok' ? '#34d399' : (co.tone === 'err' ? '#f43f5e' : (co.tone === 'warn' ? '#fbbf24' : '#38bdf8'));
        ctx.save();
        ctx.globalAlpha = alpha;
        drawPill(ctx, px, py, pw, 22, 'rgba(6, 11, 22, 0.94)', col);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(co.text, px + 10, py + 15);
        ctx.restore();
    }
}
