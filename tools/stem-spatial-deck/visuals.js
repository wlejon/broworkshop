// visuals.js — Interactive 3D-style Top-Down Spatial Soundstage (with Auto-Orbit
// trail arcs) + 4-Stem Synchronized Waveform Lanes (with active FX highlight).

import { STEM_META, STEM_NAMES } from '/app/tracks.js';

const STAGE_MAX_METERS = 5.6;
const TRAIL_LEN = 26;

export function formatAzimuth(x, z) {
    // 0° is straight ahead (-Z), +90° is right (+X), -90° is left (-X)
    const deg = Math.round(Math.atan2(x, -z) * 180 / Math.PI);
    return (deg > 0 ? '+' : '') + deg + '°';
}

export function createSpatialStageCanvas(canvas, engine, hooks) {
    const ctx = canvas.getContext('2d');
    let draggingStem = null;
    let hoveredStem = null;

    const trails = {};
    for (const name of STEM_NAMES) trails[name] = [];

    function metrics() {
        const w = canvas.clientWidth || 640;
        const h = canvas.clientHeight || 340;
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        const cx = w * 0.5;
        const cy = h * 0.52;
        const radius = Math.max(80, Math.min(w * 0.43, h * 0.42));
        return { w, h, cx, cy, radius };
    }

    function worldToPx(x, z, m) {
        const scale = m.radius / STAGE_MAX_METERS;
        return { px: m.cx + x * scale, py: m.cy + z * scale };
    }

    function pxToWorld(px, py, m) {
        const safeRad = Math.max(1, m.radius);
        const scale = STAGE_MAX_METERS / safeRad;
        let x = (px - m.cx) * scale;
        let z = (py - m.cy) * scale;
        const dist = Math.hypot(x, z);
        if (dist > STAGE_MAX_METERS) {
            x = (x / dist) * STAGE_MAX_METERS;
            z = (z / dist) * STAGE_MAX_METERS;
        }
        return { x, z };
    }

    function hitTest(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        const lx = clientX - rect.left;
        const ly = clientY - rect.top;
        const m = metrics();
        let best = null;
        let bestDist = 28;
        for (const name of STEM_NAMES) {
            const ch = engine.channels[name];
            const p = worldToPx(ch.x, ch.z, m);
            const d = Math.hypot(lx - p.px, ly - p.py);
            if (d < bestDist) {
                bestDist = d;
                best = name;
            }
        }
        return { stem: best, lx, ly, m };
    }

    canvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        const hit = hitTest(e.clientX, e.clientY);
        if (hit.stem) {
            draggingStem = hit.stem;
            if (hooks.onSelectStem) hooks.onSelectStem(hit.stem);
            if (hooks.onDragStart) hooks.onDragStart(hit.stem);
            e.preventDefault();
        }
    });

    document.addEventListener('mousemove', (e) => {
        if (draggingStem) {
            const rect = canvas.getBoundingClientRect();
            const m = metrics();
            const wpos = pxToWorld(e.clientX - rect.left, e.clientY - rect.top, m);
            engine.setStemPos(draggingStem, wpos.x, wpos.z);
            if (hooks.onMoveStem) hooks.onMoveStem(draggingStem, wpos.x, wpos.z);
            return;
        }
        const rect = canvas.getBoundingClientRect();
        if (e.clientX >= rect.left && e.clientX <= rect.right &&
            e.clientY >= rect.top && e.clientY <= rect.bottom) {
            const hit = hitTest(e.clientX, e.clientY);
            hoveredStem = hit.stem;
            canvas.style.cursor = hit.stem ? 'grab' : 'default';
        } else {
            hoveredStem = null;
        }
    });

    document.addEventListener('mouseup', () => {
        if (draggingStem) {
            draggingStem = null;
            canvas.style.cursor = hoveredStem ? 'grab' : 'default';
        }
    });

    function clearTrails() {
        for (const name of STEM_NAMES) trails[name].length = 0;
    }

    function draw(selectedStem, autoOrbit, tSec, track) {
        const m = metrics();
        const { w, h, cx, cy, radius } = m;

        // Deep studio radial background
        const bg = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, Math.max(w, h) * 0.72);
        bg.addColorStop(0, '#141d2e');
        bg.addColorStop(0.55, '#0d121d');
        bg.addColorStop(1, '#080b12');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Subtle forward listening cone (-40° to +40°)
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, -Math.PI * 0.5 - 0.68, -Math.PI * 0.5 + 0.68);
        ctx.closePath();
        const coneGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, radius);
        coneGrad.addColorStop(0, 'rgba(92, 157, 255, 0.14)');
        coneGrad.addColorStop(1, 'rgba(92, 157, 255, 0.01)');
        ctx.fillStyle = coneGrad;
        ctx.fill();
        ctx.restore();

        // Concentric distance rings (1.4m, 2.8m, 4.2m, 5.6m)
        const rings = [1.4, 2.8, 4.2, 5.6];
        ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
        ctx.textAlign = 'left';
        for (let i = 0; i < rings.length; i++) {
            const rPx = (rings[i] / STAGE_MAX_METERS) * radius;
            ctx.beginPath();
            ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
            ctx.strokeStyle = i === rings.length - 1 ? 'rgba(110, 145, 200, 0.28)' : 'rgba(90, 118, 165, 0.16)';
            ctx.lineWidth = i === rings.length - 1 ? 1.5 : 1;
            ctx.setLineDash(i === 1 ? [4, 4] : []);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(155, 174, 204, 0.58)';
            const lx = cx + rPx * 0.707 + 4;
            const ly = cy + rPx * 0.707 + 3;
            ctx.fillText(rings[i].toFixed(1) + 'm', lx, ly);
        }

        // Azimuth spokes every 45°
        for (let a = 0; a < 8; a++) {
            const ang = -Math.PI * 0.5 + a * (Math.PI / 4);
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + Math.cos(ang) * radius, cy + Math.sin(ang) * radius);
            ctx.strokeStyle = 'rgba(90, 118, 165, 0.12)';
            ctx.lineWidth = 1;
            ctx.stroke();
        }

        // Cardinal labels around perimeter
        const cardinals = [
            { txt: 'FRONT 0°', x: cx, y: cy - radius - 10, align: 'center' },
            { txt: 'REAR 180°', x: cx, y: cy + radius + 16, align: 'center' },
            { txt: 'L -90°', x: cx - radius - 8, y: cy + 4, align: 'right' },
            { txt: 'R +90°', x: cx + radius + 8, y: cy + 4, align: 'left' },
        ];
        ctx.fillStyle = 'rgba(155, 174, 204, 0.72)';
        for (const c of cardinals) {
            ctx.textAlign = c.align;
            ctx.fillText(c.txt, c.x, c.y);
        }

        // Update / render glowing Auto-Orbit trail arcs behind moving orbs
        if (autoOrbit) {
            for (const name of STEM_NAMES) {
                const ch = engine.channels[name];
                const meta = STEM_META[name];
                const tr = trails[name];
                tr.push({ x: ch.x, z: ch.z });
                if (tr.length > TRAIL_LEN) tr.shift();

                // Orbit guide ring
                const orbitR = Math.hypot(ch.x, ch.z) * (radius / STAGE_MAX_METERS);
                ctx.beginPath();
                ctx.arc(cx, cy, Math.max(12, orbitR), 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(130, 185, 255, 0.10)';
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 6]);
                ctx.stroke();
                ctx.setLineDash([]);

                // Fading comet arc segments
                if (tr.length >= 2) {
                    const denom = Math.max(1, tr.length - 1);
                    for (let k = 1; k < tr.length; k++) {
                        const p0 = worldToPx(tr[k - 1].x, tr[k - 1].z, m);
                        const p1 = worldToPx(tr[k].x, tr[k].z, m);
                        const frac = k / denom;
                        ctx.beginPath();
                        ctx.moveTo(p0.px, p0.py);
                        ctx.lineTo(p1.px, p1.py);
                        ctx.strokeStyle = meta.color;
                        ctx.globalAlpha = frac * frac * 0.65;
                        ctx.lineWidth = 1.5 + frac * 4.5;
                        ctx.lineCap = 'round';
                        ctx.stroke();
                    }
                    ctx.globalAlpha = 1;
                }
            }
        } else {
            for (const name of STEM_NAMES) {
                if (trails[name].length > 0) trails[name].shift();
            }
        }

        // Listener head at center
        ctx.save();
        ctx.translate(cx, cy);
        ctx.fillStyle = '#3c4e6b';
        ctx.beginPath();
        ctx.ellipse(-13, 0, 3.5, 6, 0, 0, Math.PI * 2);
        ctx.ellipse(13, 0, 3.5, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-4, -10);
        ctx.lineTo(0, -17);
        ctx.lineTo(4, -10);
        ctx.closePath();
        ctx.fillStyle = '#8cc2ff';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fillStyle = '#1b273b';
        ctx.strokeStyle = '#6b8ec4';
        ctx.lineWidth = 1.8;
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        const anySolo = STEM_NAMES.some((n) => engine.channels[n].solo);

        // Draw rays and glowing orbs for each stem
        for (const name of STEM_NAMES) {
            const ch = engine.channels[name];
            const meta = STEM_META[name];
            const st = track && track.stems ? track.stems[name] : null;
            const hasFx = !!(st && st.timbre);
            const pos = worldToPx(ch.x, ch.z, m);
            const audible = !ch.muted && (!anySolo || ch.solo);
            const isSel = selectedStem === name;
            const isHov = hoveredStem === name || draggingStem === name;

            // Spatial ray from listener to orb
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(pos.px, pos.py);
            ctx.strokeStyle = audible ? meta.glow : 'rgba(110, 120, 140, 0.18)';
            ctx.lineWidth = isSel ? 2.0 : 1.25;
            ctx.setLineDash(audible ? [] : [3, 4]);
            ctx.stroke();
            ctx.setLineDash([]);

            // Audio-reactive pulsing RMS halo
            const haloR = 20 + ch.rms * 36 + (hasFx ? 5 + 3 * Math.sin(tSec * 6) : 0);
            if (audible) {
                const halo = ctx.createRadialGradient(pos.px, pos.py, 6, pos.px, pos.py, haloR);
                halo.addColorStop(0, hasFx ? 'rgba(255, 214, 102, 0.52)' : meta.glow);
                halo.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = halo;
                ctx.beginPath();
                ctx.arc(pos.px, pos.py, haloR, 0, Math.PI * 2);
                ctx.fill();
            }

            // Orb body
            const orbR = (isHov ? 18 : 16) + (audible ? ch.rms * 3.5 : 0);
            ctx.beginPath();
            ctx.arc(pos.px, pos.py, orbR, 0, Math.PI * 2);
            ctx.fillStyle = audible ? meta.color : '#2e3646';
            ctx.globalAlpha = audible ? 0.92 : 0.45;
            ctx.fill();
            ctx.globalAlpha = 1;

            // Highlight rim / selection ring
            ctx.lineWidth = isSel ? 2.5 : 1.5;
            ctx.strokeStyle = isSel ? '#ffffff' : (audible ? '#e8f1ff' : '#556275');
            ctx.stroke();

            // Active RAVE / FX outer animated ring
            if (hasFx) {
                ctx.beginPath();
                ctx.arc(pos.px, pos.py, orbR + 6, tSec * 1.8, tSec * 1.8 + Math.PI * 1.45);
                ctx.strokeStyle = '#ffd666';
                ctx.lineWidth = 2;
                ctx.stroke();
            } else if (ch.solo) {
                ctx.beginPath();
                ctx.arc(pos.px, pos.py, orbR + 5, 0, Math.PI * 2);
                ctx.strokeStyle = '#ffd666';
                ctx.lineWidth = 1.6;
                ctx.stroke();
            }

            // Inner 3-letter stem tag
            ctx.fillStyle = audible ? '#090d14' : '#9aa6ba';
            ctx.font = 'bold 10px ui-monospace, Menlo, Consolas, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(meta.short, pos.px, pos.py + 0.5);

            // Azimuth & distance readout pill below orb
            const distM = Math.hypot(ch.x, ch.z);
            const tag = meta.label + ' ' + formatAzimuth(ch.x, ch.z) + ' · ' + distM.toFixed(1) + 'm';
            ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
            ctx.textBaseline = 'alphabetic';
            const tw = ctx.measureText(tag).width + 10;
            const ty = pos.py + orbR + 14;
            ctx.fillStyle = 'rgba(10, 14, 22, 0.86)';
            ctx.fillRect(pos.px - tw * 0.5, ty - 10, tw, 14);
            ctx.strokeStyle = hasFx ? '#ffd666' : (isSel ? meta.color : 'rgba(65, 84, 115, 0.5)');
            ctx.lineWidth = 1;
            ctx.strokeRect(pos.px - tw * 0.5, ty - 10, tw, 14);
            ctx.fillStyle = audible ? '#dce6f7' : '#7b879a';
            ctx.fillText(tag, pos.px, ty);
        }
    }

    return { draw, clearTrails };
}

export function createWaveformLanesCanvas(canvas, engine, hooks) {
    const ctx = canvas.getContext('2d');
    let scrubbing = false;

    function seekFromEvent(e) {
        const track = hooks.getTrack();
        if (!track) return;
        const rect = canvas.getBoundingClientRect();
        const frac = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / Math.max(1, rect.width)));
        engine.seek(frac * track.duration);
        const lane = Math.min(3, Math.max(0, Math.floor(((e.clientY - rect.top) / Math.max(1, rect.height)) * 4)));
        if (hooks.onSelectStem) hooks.onSelectStem(STEM_NAMES[lane]);
    }

    canvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        scrubbing = true;
        seekFromEvent(e);
    });
    document.addEventListener('mousemove', (e) => {
        if (scrubbing) seekFromEvent(e);
    });
    document.addEventListener('mouseup', () => {
        scrubbing = false;
    });

    function draw(track, selectedStem) {
        const w = canvas.clientWidth || 600;
        const h = canvas.clientHeight || 260;
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }

        ctx.fillStyle = '#0c1018';
        ctx.fillRect(0, 0, w, h);
        if (!track) return;

        const laneH = h / 4;
        const anySolo = STEM_NAMES.some((n) => engine.channels[n].solo);

        // Bar grid lines (4 bars = 16 beats)
        for (let b = 1; b < 16; b++) {
            const gx = (b / 16) * w;
            ctx.beginPath();
            ctx.moveTo(gx, 0);
            ctx.lineTo(gx, h);
            ctx.strokeStyle = (b % 4 === 0) ? 'rgba(110, 140, 185, 0.22)' : 'rgba(80, 100, 135, 0.08)';
            ctx.lineWidth = 1;
            ctx.stroke();
        }

        for (let idx = 0; idx < STEM_NAMES.length; idx++) {
            const name = STEM_NAMES[idx];
            const st = track.stems[name];
            const ch = engine.channels[name];
            const meta = STEM_META[name];
            const y0 = idx * laneH;
            const midY = y0 + laneH * 0.5;
            const audible = !ch.muted && (!anySolo || ch.solo);
            const hasFx = !!(st && st.timbre);

            if (hasFx) {
                const fxBg = ctx.createLinearGradient(0, y0, w, y0);
                fxBg.addColorStop(0, 'rgba(255, 214, 102, 0.14)');
                fxBg.addColorStop(0.5, 'rgba(182, 140, 255, 0.09)');
                fxBg.addColorStop(1, 'rgba(255, 214, 102, 0.16)');
                ctx.fillStyle = fxBg;
                ctx.fillRect(0, y0, w, laneH);
                // Left glowing accent strip
                ctx.fillStyle = '#ffd666';
                ctx.fillRect(0, y0 + 1, 3, laneH - 2);
            } else if (selectedStem === name) {
                ctx.fillStyle = 'rgba(92, 157, 255, 0.07)';
                ctx.fillRect(0, y0, w, laneH);
            }

            // Lane divider
            if (idx > 0) {
                ctx.beginPath();
                ctx.moveTo(0, y0);
                ctx.lineTo(w, y0);
                ctx.strokeStyle = '#1d2534';
                ctx.lineWidth = 1;
                ctx.stroke();
            }

            // Center zero line
            ctx.beginPath();
            ctx.moveTo(0, midY);
            ctx.lineTo(w, midY);
            ctx.strokeStyle = 'rgba(130, 150, 185, 0.14)';
            ctx.lineWidth = 1;
            ctx.stroke();

            // Waveform peaks
            if (st && st.bins && st.bins.numBins > 0) {
                const { mins, maxs } = st.bins;
                const safeBins = Math.max(1, st.bins.numBins);
                const barW = w / safeBins;
                const ampScale = (laneH * 0.43) * Math.min(1.25, Math.max(0.25, ch.gain));
                ctx.fillStyle = audible ? meta.color : '#3f4a5c';
                ctx.globalAlpha = audible ? 0.88 : 0.35;
                for (let b = 0; b < safeBins; b++) {
                    const top = midY - maxs[b] * ampScale;
                    const bot = midY - mins[b] * ampScale;
                    const bh = Math.max(1.5, bot - top);
                    ctx.fillRect(b * barW, top, Math.max(1, barW - 0.8), bh);
                }
                ctx.globalAlpha = 1;
            }

            // High-visibility source / FX badge in top-right of lane
            const badgeText = hasFx
                ? 'FX: ' + st.timbre
                : (st && st.source === 'htdemucs'
                    ? 'HTDemucs'
                    : (st && st.source === 'spectral-demo'
                        ? 'Spectral Demo'
                        : (track.isCustomWav ? 'Band Split' : 'Studio Stem')));
            ctx.font = (hasFx ? 'bold ' : '') + '10px ui-monospace, Menlo, Consolas, monospace';
            const bw = ctx.measureText(badgeText).width + 12;
            ctx.fillStyle = hasFx ? 'rgba(66, 48, 14, 0.94)' : 'rgba(12, 16, 24, 0.82)';
            ctx.fillRect(w - bw - 8, y0 + 5, bw, 16);
            if (hasFx) {
                ctx.strokeStyle = '#ffd666';
                ctx.lineWidth = 1;
                ctx.strokeRect(w - bw - 8, y0 + 5, bw, 16);
            }
            ctx.fillStyle = hasFx ? '#ffe89e' : '#a7b8d4';
            ctx.textAlign = 'right';
            ctx.fillText(badgeText, w - 14, y0 + 16);
            ctx.textAlign = 'left';
        }

        // Playhead scrubber
        const norm = track.duration > 0 ? (engine.playheadSec / track.duration) : 0;
        const px = Math.max(1, Math.min(w - 1, norm * w));
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, h);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Playhead top cap triangle
        ctx.beginPath();
        ctx.moveTo(px - 5, 0);
        ctx.lineTo(px + 5, 0);
        ctx.lineTo(px, 7);
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();
    }

    return { draw };
}
