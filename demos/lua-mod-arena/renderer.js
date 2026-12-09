// High-DPI 60 fps Canvas2D Renderer for Lua Mod Arena

const PHASE_COLORS = {
    patrol:        { main: '#38bdf8', rgb: '56, 189, 248', glow: 'rgba(56, 189, 248, 0.28)' },
    telegraph:     { main: '#fbbf24', rgb: '251, 191, 36', glow: 'rgba(251, 191, 36, 0.40)' },
    dash:          { main: '#f43f5e', rgb: '244, 63, 94',  glow: 'rgba(244, 63, 94, 0.46)' },
    spiral_burst:  { main: '#c084fc', rgb: '192, 132, 252', glow: 'rgba(192, 132, 252, 0.38)' },
    recharge:      { main: '#34d399', rgb: '52, 211, 153', glow: 'rgba(52, 211, 153, 0.30)' },
    beacon:        { main: '#2dd4bf', rgb: '45, 212, 191', glow: 'rgba(45, 212, 191, 0.30)' },
    aegis_lock:    { main: '#60a5fa', rgb: '96, 165, 250', glow: 'rgba(96, 165, 250, 0.32)' },
    counter_pulse: { main: '#22d3ee', rgb: '34, 211, 238', glow: 'rgba(34, 211, 238, 0.42)' },
    vortex_pull:   { main: '#a855f7', rgb: '168, 85, 247', glow: 'rgba(168, 85, 247, 0.36)' },
    vortex_burst:  { main: '#fb923c', rgb: '251, 146, 60', glow: 'rgba(251, 146, 60, 0.42)' },
};

export function renderArena(canvas, sim) {
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(120, canvas.clientWidth || 720);
    const h = Math.max(120, canvas.clientHeight || 560);

    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
    }
    sim.resize(w, h);

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const arena = sim.arena;
    const boss = arena.boss;
    const pStyle = PHASE_COLORS[boss.phase] || PHASE_COLORS.patrol;

    // 1. Deep tactical arena backdrop
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bg.addColorStop(0, '#10192b');
    bg.addColorStop(1, '#070a10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle tactical grid
    ctx.strokeStyle = 'rgba(100, 130, 175, 0.08)';
    ctx.lineWidth = 1;
    const grid = 48;
    ctx.beginPath();
    for (let x = grid; x < w; x += grid) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = grid; y < h; y += grid) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();

    // Center tactical rings
    ctx.strokeStyle = 'rgba(100, 130, 175, 0.11)';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * 0.22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * 0.38, 0, Math.PI * 2);
    ctx.stroke();

    // 2. Interactive User Pulse Beacon (shared-heap arena.pulse)
    if (arena.pulse && arena.pulse.active === 1) {
        const p = arena.pulse;
        const fade = Math.max(0.15, Math.min(1, p.timer / 2.8));
        const g = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 68);
        g.addColorStop(0, `rgba(251, 191, 36, ${(fade * 0.42).toFixed(3)})`);
        g.addColorStop(0.55, `rgba(52, 211, 153, ${(fade * 0.18).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 68, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(251, 191, 36, ${(fade * 0.92).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = `rgba(52, 211, 153, ${(fade * 0.75).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius + 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    // 3. Hazards (shockwaves, spiral rings, gravity wells, counter-pulses, user beacons)
    for (let k = 0; k < arena.hazardCount; k++) {
        const hz = arena.hazards[k];
        if (hz.active !== 1 || hz.alpha <= 0.01) continue;
        ctx.save();
        if (hz.kind === 'well') {
            const g = ctx.createRadialGradient(hz.x, hz.y, 4, hz.x, hz.y, hz.radius);
            g.addColorStop(0, `rgba(192, 132, 252, ${(hz.alpha * 0.58).toFixed(3)})`);
            g.addColorStop(1, 'rgba(192, 132, 252, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(hz.x, hz.y, hz.radius, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = `rgba(216, 180, 254, ${(hz.alpha * 0.92).toFixed(3)})`;
            ctx.lineWidth = 1.8;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.arc(hz.x, hz.y, hz.radius * 0.72, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
        } else {
            const rgb = hz.kind === 'shockwave' ? '244, 63, 94'
                      : hz.kind === 'spiral' ? '192, 132, 252'
                      : hz.kind === 'beacon' ? '251, 191, 36'
                      : '34, 211, 238';
            ctx.strokeStyle = `rgba(${rgb}, ${(hz.alpha * 0.92).toFixed(3)})`;
            ctx.lineWidth = hz.kind === 'shockwave' || hz.kind === 'beacon' ? 3 : 2;
            ctx.beginPath();
            ctx.arc(hz.x, hz.y, hz.radius, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = `rgba(${rgb}, ${(hz.alpha * 0.10).toFixed(3)})`;
            ctx.fill();
        }
        ctx.restore();
    }

    // 4. Energy crystals (diamond shards with luminous halo)
    for (let c = 0; c < arena.crystalCount; c++) {
        const cr = arena.crystals[c];
        if (cr.active !== 1) continue;
        const superCharged = cr.value >= 25;
        const glowR = (superCharged ? 15 : 11) + Math.sin(cr.pulse) * 3;
        const g = ctx.createRadialGradient(cr.x, cr.y, 1, cr.x, cr.y, glowR * 1.7);
        g.addColorStop(0, superCharged ? 'rgba(251, 191, 36, 0.72)' : 'rgba(52, 211, 153, 0.58)');
        g.addColorStop(1, 'rgba(52, 211, 153, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cr.x, cr.y, glowR * 1.7, 0, Math.PI * 2);
        ctx.fill();

        const sz = (superCharged ? 8.2 : 6.5) + Math.sin(cr.pulse) * 1.2;
        ctx.fillStyle = superCharged ? '#fbbf24' : '#34d399';
        ctx.strokeStyle = superCharged ? '#fef3c7' : '#d1fae5';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cr.x, cr.y - sz);
        ctx.lineTo(cr.x + sz * 0.72, cr.y);
        ctx.lineTo(cr.x, cr.y + sz);
        ctx.lineTo(cr.x - sz * 0.72, cr.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    }

    // 5. 48 Autonomous Drones with smooth glowing tapered motion trails
    for (let i = 0; i < arena.droneCount; i++) {
        const d = arena.drones[i];
        const tr = sim.trails[i];
        const hue = Math.round(d.hue || 195);

        if (tr && tr.length > 1) {
            const len = tr.length;
            const denom = len - 1;
            for (let j = 1; j < len; j++) {
                const frac = denom > 0 ? j / denom : 0;
                ctx.strokeStyle = `hsla(${hue}, 94%, 68%, ${(frac * 0.52).toFixed(3)})`;
                ctx.lineWidth = 0.9 + frac * 2.1;
                ctx.beginPath();
                ctx.moveTo(tr[j - 1].x, tr[j - 1].y);
                ctx.lineTo(tr[j].x, tr[j].y);
                ctx.stroke();
            }
        }

        const ang = Math.atan2(d.vy, d.vx);
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(ang);

        // Subtle engine glow behind chevron
        ctx.fillStyle = `hsla(${hue}, 95%, 70%, 0.34)`;
        ctx.beginPath();
        ctx.arc(-4.5, 0, 4.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `hsl(${hue}, 90%, 66%)`;
        ctx.strokeStyle = `hsla(${hue}, 100%, 90%, 0.65)`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(8.2, 0);
        ctx.lineTo(-5.6, 4.6);
        ctx.lineTo(-2.6, 0);
        ctx.lineTo(-5.6, -4.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }

    // 6. Boss Telegraph Attack Beam & Concentric Target Lock
    if (boss.phase === 'telegraph' || boss.phase === 'dash') {
        ctx.save();
        const isDash = boss.phase === 'dash';
        const beamGrad = ctx.createLinearGradient(boss.x, boss.y, boss.targetX, boss.targetY);
        beamGrad.addColorStop(0, `rgba(${pStyle.rgb}, ${isDash ? 0.36 : 0.24})`);
        beamGrad.addColorStop(1, `rgba(${pStyle.rgb}, 0.06)`);

        // Translucent attack corridor beam
        ctx.strokeStyle = beamGrad;
        ctx.lineWidth = isDash ? 26 : 16 + boss.charge * 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(boss.x, boss.y);
        ctx.lineTo(boss.targetX, boss.targetY);
        ctx.stroke();

        // Crisp dashed targeting centerline
        ctx.strokeStyle = `rgba(${pStyle.rgb}, ${isDash ? 0.92 : 0.85})`;
        ctx.lineWidth = isDash ? 2.6 : 1.8;
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.moveTo(boss.x, boss.y);
        ctx.lineTo(boss.targetX, boss.targetY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Concentric target reticle at lock coordinates
        const rPulse = 15 + Math.sin(boss.pulse * 2.4) * 3.5;
        ctx.strokeStyle = pStyle.main;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(boss.targetX, boss.targetY, rPulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(${pStyle.rgb}, 0.45)`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(boss.targetX, boss.targetY, rPulse + 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }

    // 7. Coroutine Boss Entity
    ctx.save();
    ctx.translate(boss.x, boss.y);

    const auraR = 38 + boss.charge * 22;
    const aura = ctx.createRadialGradient(0, 0, 6, 0, 0, auraR);
    aura.addColorStop(0, pStyle.glow);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();

    // Outer warning ring during active attack phases
    if (boss.phase === 'telegraph' || boss.phase === 'dash' || boss.phase === 'spiral_burst') {
        ctx.strokeStyle = `rgba(${pStyle.rgb}, 0.55)`;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, 34 + Math.sin(boss.pulse * 3) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    // Charge arc ring
    ctx.strokeStyle = pStyle.main;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, 26, -Math.PI / 2, -Math.PI / 2 + Math.max(0.08, Math.min(1, boss.charge)) * Math.PI * 2);
    ctx.stroke();

    // Rotating hexagonal chassis
    ctx.rotate(boss.angle);
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = pStyle.main;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const r = k === 0 ? 22 : 16;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pStyle.main;
    ctx.beginPath();
    ctx.arc(4, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Boss phase tag below chassis
    ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
    const tag = 'LUA CORO: ' + String(boss.phase || 'idle').toUpperCase();
    const tw = ctx.measureText(tag).width + 12;
    const tx = Math.max(8, Math.min(w - tw - 8, boss.x - tw / 2));
    const ty = Math.min(h - 24, boss.y + 34);
    ctx.fillStyle = 'rgba(10, 14, 22, 0.90)';
    ctx.strokeStyle = pStyle.main;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(tx, ty, tw, 17, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pStyle.main;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, tx + tw / 2, ty + 8.5);
}
