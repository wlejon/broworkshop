// The corner pad: four sounds on the corners of a square, and a puck whose
// position is the mix. Weights are bilinear — the centre is 25% of each,
// halfway along an edge is 50/50 of its two corners, a corner is 100% — so
// what the pad shows is exactly what the stream is told to play.
//
// The pad writes its mix as ordinary Main spots (genre corners to
// genreSpots, instrument corners to instSpots, the genre/instrument split
// to instBalance), so the maps, the Mix panel, saved mixes and both radios
// all see the same thing. The pad's own state lives in `state.pad`:
//   { corners: [{ map: 'genres'|'instruments', name }] × 4  (TL, TR, BL, BR),
//     x, y }  (0..1, x right, y down)

import { h, clear } from "/lib/kit/dom.js";
import { SPOT_PALETTE, projectEmbedToAtlas, pickAtlasForEmbed } from "./genre_atlas.js";
import { GENRE_FAMILIES, INSTRUMENT_FAMILIES } from "./landmarks.js";
import { createJourneyRunner, drawJourney, formatClock, isJourneyStroke, resamplePath } from "./pad_journey.js";

const DEFAULT_CORNERS = [
    { map: 'genres', name: 'ambient' },
    { map: 'genres', name: 'techno' },
    { map: 'genres', name: 'jazz' },
    { map: 'instruments', name: 'acoustic guitar' },
];
const CORNER_COLORS = [SPOT_PALETTE[0], SPOT_PALETTE[1], SPOT_PALETTE[2], SPOT_PALETTE[3]];
const MUTE_BELOW = 0.03;     // a corner under 3% drops out of the mix
const SNAP = 0.04;           // within 4% of a corner, edge or the centre, snap to it
const PAD_INSET = { l: 18, r: 18, t: 50, b: 50 };
const PAD_ID = /^pad-\d$/;
const FIELD = 16;            // the colour field's size before scaling

/** Bilinear corner weights for a puck at (x, y): TL, TR, BL, BR. */
export function padWeights(x, y) {
    return [(1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y];
}

/** The pad state on `st`, created with default corners (the current genre spot first). */
export function ensurePad(st) {
    if (st.pad && Array.isArray(st.pad.corners) && st.pad.corners.length === 4) return st.pad;
    const corners = DEFAULT_CORNERS.map((c) => Object.assign({}, c));
    const first = (st.genreSpots || []).find((s) => s.snapped);
    if (first && !corners.some((c) => c.name === first.snapped)) corners[0] = { map: 'genres', name: first.snapped };
    st.pad = { corners, x: 0.25, y: 0.25 };
    return st.pad;
}

function findPoint(atlases, corner) {
    const atlas = corner.map === 'instruments' ? atlases.instruments : atlases.genres;
    return atlas ? atlas.points.find((p) => p.name === corner.name) || null : null;
}

// Typed sounds' embeddings, by text: a [12, 2048] tensor is too big to save
// with the mix, and the model makes the same one again from the words.
const typedEmbeds = new Map();

/** A typed corner's embedding, made once; null while YuE2 is not loaded. */
export function typedEmbed(text, embedText) {
    if (typedEmbeds.has(text)) return typedEmbeds.get(text);
    const e = embedText ? embedText(text) : null;
    if (e) typedEmbeds.set(text, e);
    return e || null;
}

/** Where a corner sits as a spot: its atlas group, coords, and own embedding if typed. */
function cornerSource(atlases, c, embedText) {
    if (c.map === 'typed') {
        const embed = typedEmbed(c.name, embedText);
        if (!embed) return null;
        const group = c.group === 'instruments' ? 'instruments' : 'genres';
        const atlas = atlases[group];
        const coords = atlas ? Array.from(projectEmbedToAtlas(atlas, embed)).slice(0, 8) : [0, 0, 0, 0, 0, 0, 0, 0];
        return { group, coords, embed };
    }
    const p = findPoint(atlases, c);
    return p ? { group: c.map === 'instruments' ? 'instruments' : 'genres', coords: Array.from(p.coords).slice(0, 8), embed: null } : null;
}

/**
 * Write the pad's mix into the Main genre and instrument spots. A typed
 * corner needs `embedText` (the loaded model); without it that corner sits
 * out until the model is there.
 */
export function applyPad(st, atlases, embedText) {
    const pad = ensurePad(st);
    const w = padWeights(pad.x, pad.y);
    const genreSpots = [], instSpots = [];
    let gW = 0, iW = 0;
    pad.corners.forEach((c, i) => {
        const src = cornerSource(atlases, c, embedText);
        if (!src) return;
        const spot = {
            id: 'pad-' + i,
            coords: src.coords,
            snapped: c.name,
            weight: Math.max(0.005, Math.round(w[i] * 1000) / 1000),
            color: CORNER_COLORS[i],
            muted: w[i] < MUTE_BELOW,
        };
        if (src.embed) spot.embed = src.embed;
        if (src.group === 'instruments') { instSpots.push(spot); if (!spot.muted) iW += w[i]; }
        else { genreSpots.push(spot); if (!spot.muted) gW += w[i]; }
    });
    st.genreSpots = genreSpots;
    st.instSpots = instSpots;
    if (gW > 0 && iW > 0) st.instBalance = Math.round((iW / (gW + iW)) * 100) / 100;
    st.soloAnchor = false;
    pad.live = true;
}

/** True when the Main spots are still the ones the pad last wrote. */
export function padInSync(st) {
    if (!st.pad || !st.pad.live) return false;
    const spots = [...(st.genreSpots || []), ...(st.instSpots || [])];
    if (!spots.length || !spots.every((s) => PAD_ID.test(s.id))) return false;
    // A typed corner waiting for the model has no spot yet; that is still the pad.
    const w = padWeights(st.pad.x, st.pad.y);
    return spots.every((s) => {
        const i = Number(s.id.slice(4));
        const c = st.pad.corners[i];
        return c && c.name === s.snapped && Math.abs((s.weight || 0) - Math.max(0.005, w[i])) < 0.01;
    });
}

/** The pad's corners with their share of the mix (0..1), corner order. */
export function padShares(st) {
    const pad = ensurePad(st);
    const w = padWeights(pad.x, pad.y);
    return pad.corners.map((c, i) => {
        const waiting = c.map === 'typed' && !typedEmbeds.has(c.name);
        return { name: c.name, map: c.map, color: CORNER_COLORS[i], waiting, share: waiting || w[i] < MUTE_BELOW ? 0 : w[i] };
    });
}

/**
 * @param {object} o
 *   o.root       the pad pane element (holds the canvas, corner chips, picker)
 *   o.getState   () => surface state
 *   o.getAtlases () => { genres, instruments }
 *   o.onMix      (final) => void — the pad wrote a new mix into the state
 */
export function createCornerPad(o) {
    const canvas = o.root.querySelector('canvas');
    const chips = Array.from(o.root.querySelectorAll('.pad-corner'));
    const picker = o.root.querySelector('.pad-picker');
    const pickInput = picker.querySelector('input');
    const pickList = picker.querySelector('.pad-pick-list');
    let W = 0, H = 0, dpr = 1, g = null;
    let dragging = false;
    let pickingCorner = -1;
    let eta = null;
    let airXY = null;          // the puck position the stream is playing
    let sentXY = null;         // the position last handed to the stream
    let drawMode = false;      // the next drag draws a journey
    let stroke = null;         // the journey being drawn, raw points
    const jb = {
        draw: o.root.querySelector('.pj-draw'),
        play: o.root.querySelector('.pj-play'),
        min: o.root.querySelector('.pj-min'),
        loop: o.root.querySelector('.pj-loop'),
        time: o.root.querySelector('.pj-time'),
        clear: o.root.querySelector('.pj-clear'),
    };
    let journeyOwns = false;   // the journey has played a step since it started
    const runner = createJourneyRunner({
        journey: () => pad().journey || null,
        move: (x, y) => {
            // The mix was changed somewhere else (a map, a slider): that wins.
            if (journeyOwns && !padInSync(o.getState())) { journeyOwns = false; runner.stop(); return; }
            const p = pad(); p.x = x; p.y = y; commit(true);
            journeyOwns = true;
        },
        changed: () => { draw(); renderJourneyBar(); },
        onStart: () => { journeyOwns = false; },
    });

    const pad = () => ensurePad(o.getState());

    function ensureSize() {
        const r = canvas.getBoundingClientRect();
        if (r.width < 20 || r.height < 20) return false;
        dpr = window.devicePixelRatio || 1;
        const w = Math.round(r.width * dpr), hh = Math.round(r.height * dpr);
        if (w !== W || hh !== H || !g) {
            canvas.width = W = w;
            canvas.height = H = hh;
            g = canvas.getContext('2d');
        }
        return true;
    }

    function rect() {
        const l = PAD_INSET.l * dpr, t = PAD_INSET.t * dpr;
        return { l, t, w: Math.max(1, W - l - PAD_INSET.r * dpr), h: Math.max(1, H - t - PAD_INSET.b * dpr) };
    }
    const toPx = (x, y) => { const r = rect(); return [r.l + x * r.w, r.t + y * r.h]; };

    function snap(v) {
        for (const s of [0, 0.5, 1]) if (Math.abs(v - s) < SNAP) return s;
        return v;
    }
    function fromEvent(e, raw) {
        const b = canvas.getBoundingClientRect();
        const r = rect();
        const px = (e.clientX - b.left) * (W / Math.max(1, b.width));
        const py = (e.clientY - b.top) * (H / Math.max(1, b.height));
        const x = Math.max(0, Math.min(1, (px - r.l) / r.w));
        const y = Math.max(0, Math.min(1, (py - r.t) / r.h));
        return raw ? [x, y] : [snap(x), snap(y)];
    }

    const hexRgb = (hex) => {
        const n = parseInt(hex.slice(1), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    };

    // A small opaque field, mixed over the background once and scaled up smooth.
    let field = null;
    function colorField() {
        if (field) return field;
        field = document.createElement('canvas');
        field.width = FIELD; field.height = FIELD;
        const fg = field.getContext('2d');
        const cols = CORNER_COLORS.map(hexRgb);
        const bg = [9, 11, 16], a = 0.24;
        for (let iy = 0; iy < FIELD; iy++) {
            for (let ix = 0; ix < FIELD; ix++) {
                const w = padWeights(ix / (FIELD - 1), iy / (FIELD - 1));
                const c = [0, 1, 2].map((ch) => {
                    let v = 0;
                    for (let k = 0; k < 4; k++) v += w[k] * cols[k][ch];
                    return Math.round(bg[ch] * (1 - a) + v * a);
                });
                fg.fillStyle = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
                fg.fillRect(ix, iy, 1, 1);
            }
        }
        return field;
    }

    // The music under the puck: a glow in the mix's colour that swells with
    // the level, and a ripple from the puck on a strong kick. The glow follows
    // an envelope (rises over ~0.15 s, falls over ~0.6 s) rather than the raw
    // kick, so it breathes with the beat instead of flashing on it.
    let ripples = [], lastKick = 0, lastPulseMs = 0, glowEnv = 0, sinceRipple = 1;
    function musicPulse() {
        const b = o.pulse && o.pulse();
        return b && b.level > 0.02 ? b : null;
    }
    function mixRgb(w) {
        const cols = CORNER_COLORS.map(hexRgb), c = [0, 0, 0];
        for (let k = 0; k < 4; k++) for (let ch = 0; ch < 3; ch++) c[ch] += w[k] * cols[k][ch];
        return c.map(Math.round).join(', ');
    }
    function drawPulse(b, r) {
        const now = performance.now(), dt = Math.min(0.1, lastPulseMs ? (now - lastPulseMs) / 1000 : 0);
        lastPulseMs = now;
        const p = pad(), [px, py] = toPx(p.x, p.y), rgb = mixRgb(padWeights(p.x, p.y));
        const reach = Math.max(r.w, r.h);
        const target = Math.min(1, b.level + 0.35 * b.kick);
        glowEnv += (target - glowEnv) * Math.min(1, dt / (target > glowEnv ? 0.15 : 0.6));
        const R = (0.3 + 0.3 * glowEnv) * reach;
        const glow = g.createRadialGradient(px, py, 0, px, py, R);
        glow.addColorStop(0, `rgba(${rgb}, ${(0.14 + 0.24 * glowEnv).toFixed(3)})`);
        glow.addColorStop(1, `rgba(${rgb}, 0)`);
        g.fillStyle = glow;
        g.fillRect(r.l, r.t, r.w, r.h);
        // The whole pad breathes in the mix's colour, so a puck in a corner
        // still lights it.
        g.fillStyle = `rgba(${rgb}, ${(0.03 + 0.07 * glowEnv).toFixed(3)})`;
        g.fillRect(r.l, r.t, r.w, r.h);
        sinceRipple += dt;
        if (b.kick > lastKick + 0.4 && sinceRipple > 0.9) { ripples.push({ r: 14 * dpr, a: b.kick }); sinceRipple = 0; }
        lastKick = b.kick;
        g.lineWidth = 1.5 * dpr;
        for (const q of ripples) {
            q.r += dt * reach * 0.5;
            const fade = Math.max(0, 1 - q.r / (reach * 0.8));
            g.strokeStyle = `rgba(${rgb}, ${(q.a * fade * fade * 0.3).toFixed(3)})`;
            g.beginPath(); g.arc(px, py, q.r, 0, Math.PI * 2); g.stroke();
        }
        ripples = ripples.filter((q) => q.r < reach * 0.8);
    }

    function draw() {
        if (!ensureSize()) return;
        const st = o.getState();
        const p = pad();
        const live = padInSync(st);
        const r = rect();
        g.fillStyle = '#090b10';
        g.fillRect(0, 0, W, H);

        // The colour field: each point is the bilinear mix of the corner colours,
        // the same blend the puck makes of the corner sounds.
        g.save();
        g.beginPath();
        g.roundRect(r.l, r.t, r.w, r.h, 10 * dpr);
        g.clip();
        g.imageSmoothingEnabled = true;
        g.drawImage(colorField(), 0, 0, FIELD, FIELD, r.l, r.t, r.w, r.h);
        const beat = live ? musicPulse() : null;
        if (beat) drawPulse(beat, r);
        g.restore();

        // Quarter grid; the centre lines a little brighter.
        g.lineWidth = Math.max(1, dpr);
        for (const f of [0.25, 0.5, 0.75]) {
            g.strokeStyle = f === 0.5 ? 'rgba(255, 255, 255, 0.10)' : 'rgba(255, 255, 255, 0.05)';
            g.beginPath();
            g.moveTo(Math.round(r.l + f * r.w) + 0.5, r.t); g.lineTo(Math.round(r.l + f * r.w) + 0.5, r.t + r.h);
            g.moveTo(r.l, Math.round(r.t + f * r.h) + 0.5); g.lineTo(r.l + r.w, Math.round(r.t + f * r.h) + 0.5);
            g.stroke();
        }
        g.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        g.beginPath();
        g.roundRect(r.l + 0.5, r.t + 0.5, r.w - 1, r.h - 1, 10 * dpr);
        g.stroke();

        // Lines from the puck to each corner, as strong as that corner's share.
        const [px, py] = toPx(p.x, p.y);
        const w = padWeights(p.x, p.y);
        const cornersPx = [toPx(0, 0), toPx(1, 0), toPx(0, 1), toPx(1, 1)];
        for (let k = 0; k < 4; k++) {
            if (w[k] < MUTE_BELOW) continue;
            g.strokeStyle = CORNER_COLORS[k];
            g.globalAlpha = 0.15 + 0.6 * w[k];
            g.lineWidth = (1 + 3 * w[k]) * dpr;
            g.beginPath();
            g.moveTo(px, py); g.lineTo(cornersPx[k][0], cornersPx[k][1]);
            g.stroke();
        }
        g.globalAlpha = 1;

        // The journey, or the stroke being drawn.
        if (stroke) drawJourney(g, { path: stroke, f: 0, minutes: 1 }, toPx, dpr, true);
        else if (p.journey) drawJourney(g, p.journey, toPx, dpr, false);

        // What is on air, while the stream is still moving to the puck.
        if (airXY && (Math.abs(airXY[0] - p.x) > 0.005 || Math.abs(airXY[1] - p.y) > 0.005)) {
            const [ax, ay] = toPx(airXY[0], airXY[1]);
            g.save();
            g.strokeStyle = 'rgba(79, 209, 165, 0.6)';
            g.lineWidth = 1.5 * dpr;
            g.setLineDash([5 * dpr, 4 * dpr]);
            g.beginPath(); g.moveTo(ax, ay); g.lineTo(px, py); g.stroke();
            g.restore();
            g.fillStyle = '#4fd1a5';
            g.beginPath(); g.arc(ax, ay, 4 * dpr, 0, Math.PI * 2); g.fill();
        }

        // The puck: solid when it is the mix, hollow until it takes over.
        const pr = 12 * dpr, kick = beat ? beat.kick : 0;
        g.fillStyle = `rgba(255, 255, 255, ${(0.10 + 0.22 * kick).toFixed(3)})`;
        g.beginPath(); g.arc(px, py, pr + (9 + 9 * kick) * dpr, 0, Math.PI * 2); g.fill();
        g.lineWidth = 3 * dpr;
        g.strokeStyle = '#090b10';
        g.beginPath(); g.arc(px, py, pr + 1.5 * dpr, 0, Math.PI * 2); g.stroke();
        if (live) {
            g.fillStyle = '#f2f4f8';
            g.beginPath(); g.arc(px, py, pr, 0, Math.PI * 2); g.fill();
        } else {
            g.strokeStyle = '#f2f4f8';
            g.lineWidth = 2 * dpr;
            g.setLineDash([4 * dpr, 3 * dpr]);
            g.beginPath(); g.arc(px, py, pr, 0, Math.PI * 2); g.stroke();
            g.setLineDash([]);
        }

        // The stream's progress toward the puck.
        if (eta && eta.active) {
            const frac = eta.totalSec > 0
                ? Math.max(0.06, Math.min(1, 1 - eta.remainingSec / eta.totalSec))
                : ((performance.now() * 0.0012) % 1);
            g.strokeStyle = '#4fd1a5';
            g.lineWidth = 3 * dpr;
            g.beginPath();
            g.arc(px, py, pr + 6 * dpr, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
            g.stroke();
        }

        if (!live) {
            const txt = 'Drag the puck to play this pad';
            g.font = `600 ${Math.round(12 * dpr)}px "Segoe UI", sans-serif`;
            const tw = g.measureText(txt).width + 24 * dpr;
            const bx = Math.round(r.l + r.w / 2 - tw / 2), by = Math.round(r.t + r.h / 2 + 30 * dpr);
            g.fillStyle = 'rgba(14, 17, 24, 0.86)';
            g.strokeStyle = 'rgba(255, 255, 255, 0.16)';
            g.lineWidth = 1 * dpr;
            g.beginPath(); g.roundRect(bx, by, tw, 26 * dpr, 13 * dpr); g.fill(); g.stroke();
            g.fillStyle = '#c9d1e2';
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(txt, Math.round(bx + tw / 2), Math.round(by + 13 * dpr));
        }
        renderChips(w, live);
        renderJourneyBar();
    }

    function renderChips(w, live) {
        const p = pad();
        chips.forEach((chip, k) => {
            const c = p.corners[k];
            chip.style.setProperty('--corner', CORNER_COLORS[k]);
            const name = chip.querySelector('.pc-name');
            const pct = chip.querySelector('.pc-pct');
            const kind = chip.querySelector('.pc-kind');
            if (name.textContent !== c.name) name.textContent = c.name;
            const waiting = c.map === 'typed' && !typedEmbeds.has(c.name);
            const pctTxt = live && !waiting ? Math.round(w[k] * 100) + '%' : '';
            if (pct.textContent !== pctTxt) pct.textContent = pctTxt;
            const kindTxt = c.map === 'typed'
                ? (typedEmbeds.has(c.name) ? 'typed' : 'typed · waits for YuE2')
                : (c.map === 'instruments' ? 'instrument' : 'genre');
            if (kind.textContent !== kindTxt) kind.textContent = kindTxt;
            chip.classList.toggle('lead', live && w[k] >= 0.5);
            chip.classList.toggle('off', live && w[k] < MUTE_BELOW);
            chip.classList.toggle('picking', pickingCorner === k);
        });
    }

    function commit(final) {
        applyPad(o.getState(), o.getAtlases(), o.embedText);
        sentXY = [pad().x, pad().y];
        draw();
        o.onMix(final);
    }

    function moveTo(x, y, final) {
        const p = pad();
        p.x = x; p.y = y;
        commit(final);
    }

    canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        closePicker();
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        if (drawMode) {
            stroke = [fromEvent(e, true)];
            draw();
            return;
        }
        // Taking the puck by hand pauses a journey.
        if (runner.playing) runner.stop();
        dragging = true;
        const [x, y] = fromEvent(e);
        moveTo(x, y, false);
    });
    canvas.addEventListener('pointermove', (e) => {
        if (stroke) {
            const pt = fromEvent(e, true);
            const last = stroke[stroke.length - 1];
            if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) > 0.004) { stroke.push(pt); draw(); }
            return;
        }
        if (!dragging) {
            canvas.style.cursor = drawMode ? 'crosshair' : 'pointer';
            return;
        }
        const [x, y] = fromEvent(e);
        const p = pad();
        if (x !== p.x || y !== p.y) moveTo(x, y, false);
    });
    const end = () => {
        if (stroke) {
            const pts = stroke;
            stroke = null;
            setDrawMode(false);
            if (isJourneyStroke(pts)) {
                const p = pad();
                p.journey = { path: resamplePath(pts), minutes: Number(jb.min.value) || 5, loop: p.journey ? !!p.journey.loop : false, f: 0 };
                runner.start();
            } else {
                draw();
            }
            renderJourneyBar();
            return;
        }
        if (!dragging) return;
        dragging = false;
        commit(true);
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);

    // Arrow keys nudge the puck; Shift moves in quarters.
    canvas.tabIndex = 0;
    canvas.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && drawMode) { stroke = null; setDrawMode(false); draw(); return; }
        const step = e.shiftKey ? 0.25 : 0.05;
        const p = pad();
        let x = p.x, y = p.y;
        if (e.key === 'ArrowLeft') x -= step;
        else if (e.key === 'ArrowRight') x += step;
        else if (e.key === 'ArrowUp') y -= step;
        else if (e.key === 'ArrowDown') y += step;
        else return;
        e.preventDefault();
        moveTo(Math.round(Math.max(0, Math.min(1, x)) * 100) / 100, Math.round(Math.max(0, Math.min(1, y)) * 100) / 100, true);
    });

    // ── Journey bar ────────────────────────────────────────────────────────
    function setDrawMode(on) {
        drawMode = on;
        if (on && runner.playing) runner.stop();
        canvas.style.cursor = on ? 'crosshair' : 'pointer';
        renderJourneyBar();
    }

    function renderJourneyBar() {
        const j = pad().journey;
        const has = !!(j && j.path && j.path.length > 1);
        jb.draw.classList.toggle('on', drawMode);
        jb.draw.textContent = drawMode ? 'Drag across the pad…' : (has ? '✎ Redraw' : '✎ Journey');
        jb.play.hidden = !has || drawMode;
        jb.min.hidden = !has || drawMode;
        jb.loop.hidden = !has || drawMode;
        jb.time.hidden = !has || drawMode;
        jb.clear.hidden = !has || drawMode;
        if (!has) return;
        const icon = jb.play.querySelector('i');
        const cls = 'ic ' + (runner.playing ? 'ic-pause' : 'ic-play');
        if (icon.className !== cls) icon.className = cls;
        jb.play.title = runner.playing ? 'Pause the journey' : 'Play the journey';
        jb.loop.classList.toggle('on', !!j.loop);
        if (jb.min.value !== String(j.minutes)) jb.min.value = String(j.minutes);
        const txt = `${formatClock((j.f || 0) * j.minutes * 60)} / ${formatClock(j.minutes * 60)}`;
        if (jb.time.textContent !== txt) jb.time.textContent = txt;
    }

    jb.draw.addEventListener('click', () => setDrawMode(!drawMode));
    jb.play.addEventListener('click', () => {
        if (runner.playing) runner.stop(); else runner.start();
        renderJourneyBar();
    });
    jb.min.addEventListener('change', () => {
        const j = pad().journey;
        if (!j) return;
        const wasPlaying = runner.playing;
        if (wasPlaying) runner.stop();
        j.minutes = Number(jb.min.value) || 5;
        if (wasPlaying) runner.start();
        renderJourneyBar();
        draw();
    });
    jb.loop.addEventListener('click', () => {
        const j = pad().journey;
        if (!j) return;
        j.loop = !j.loop;
        renderJourneyBar();
    });
    jb.clear.addEventListener('click', () => {
        runner.stop();
        pad().journey = null;
        renderJourneyBar();
        draw();
    });

    // ── Corner picker ──────────────────────────────────────────────────────
    function familyLabel(map, fam) {
        const f = (map === 'instruments' ? INSTRUMENT_FAMILIES : GENRE_FAMILIES)[fam];
        return f ? f.label : fam;
    }

    function renderPickList() {
        const q = pickInput.value.trim().toLowerCase();
        const list = clear(pickList);
        const atlases = o.getAtlases();
        const cur = pickingCorner >= 0 ? pad().corners[pickingCorner] : null;
        let first = null;
        for (const map of ['genres', 'instruments']) {
            const atlas = atlases[map];
            if (!atlas) continue;
            const byFam = new Map();
            for (const pt of atlas.points) {
                if (q && !pt.name.toLowerCase().includes(q) && !familyLabel(map, pt.fam).toLowerCase().includes(q)) continue;
                if (!byFam.has(pt.fam)) byFam.set(pt.fam, []);
                byFam.get(pt.fam).push(pt);
            }
            if (!byFam.size) continue;
            list.appendChild(h('div.pp-section', null, map === 'instruments' ? 'Instruments' : 'Genres'));
            for (const [fam, pts] of byFam) {
                const row = h('div.pp-fam', null, h('span.pp-fam-lbl', { style: 'color:' + pts[0].color }, familyLabel(map, fam)));
                const names = h('div.pp-names');
                for (const pt of pts) {
                    const on = cur && cur.map === map && cur.name === pt.name;
                    const b = h('button.pp-name' + (on ? '.on' : ''), {
                        onclick: () => pickCorner({ map, name: pt.name }),
                    }, pt.name);
                    if (!first) first = { map, name: pt.name };
                    names.appendChild(b);
                }
                row.appendChild(names);
                list.appendChild(row);
            }
        }
        // Any words can be a corner: the model embeds them as it embeds the names.
        const raw = pickInput.value.trim();
        const exact = first && first.name.toLowerCase() === q;
        if (raw && !exact) {
            const typed = { map: 'typed', name: raw.slice(0, 48) };
            list.insertBefore(h('button.pp-typed', { onclick: () => pickCorner(typed) },
                h('span.pp-typed-mark', null, '◆'),
                h('span.pp-typed-text', null, 'Play “', h('b', null, typed.name), '”'),
                h('span.pp-typed-hint', null, o.modelReady && o.modelReady() ? 'your words' : 'once YuE2 loads')), list.firstChild);
            if (!first) first = typed;
        }
        if (!first) list.appendChild(h('div.pp-empty', null, 'Type a genre, an instrument, or any words'));
        pickList.dataset.first = first ? JSON.stringify(first) : '';
    }

    function openPicker(k) {
        pickingCorner = k;
        picker.hidden = false;
        picker.classList.toggle('right', k === 1 || k === 3);
        picker.classList.toggle('bottom', k === 2 || k === 3);
        pickInput.value = '';
        renderPickList();
        pickInput.focus();
        draw();
    }
    function closePicker() {
        if (pickingCorner < 0 && picker.hidden) return;
        pickingCorner = -1;
        picker.hidden = true;
        draw();
    }
    function pickCorner(c) {
        const k = pickingCorner;
        if (k < 0) return;
        if (c.map === 'typed') {
            // Which map it sits on: whichever its embedding is nearer (once embedded).
            const e = typedEmbed(c.name, o.embedText);
            const atl = o.getAtlases();
            c = Object.assign({}, c, { group: e ? pickAtlasForEmbed(atl.genres, atl.instruments, e, c.name) : 'genres' });
        }
        pad().corners[k] = c;
        closePicker();
        // Changing a corner the puck is using changes the sound now.
        if (padInSync(o.getState()) || padWeights(pad().x, pad().y)[k] >= MUTE_BELOW) commit(true);
        else draw();
    }

    chips.forEach((chip, k) => {
        chip.addEventListener('click', () => (pickingCorner === k ? closePicker() : openPicker(k)));
        // Double-click: all of this corner.
        chip.addEventListener('dblclick', () => {
            closePicker();
            moveTo(k === 1 || k === 3 ? 1 : 0, k === 2 || k === 3 ? 1 : 0, true);
        });
    });
    pickInput.addEventListener('input', renderPickList);
    pickInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { closePicker(); canvas.focus(); }
        else if (e.key === 'Enter' && pickList.dataset.first) pickCorner(JSON.parse(pickList.dataset.first));
    });

    return {
        redraw: draw,
        redrawIfResized() {
            const b = canvas.getBoundingClientRect();
            const d = window.devicePixelRatio || 1;
            if (Math.round(b.width * d) !== W || Math.round(b.height * d) !== H) draw();
        },
        /** The stream's state: on air when no retune is pending. */
        setEta(state) {
            const was = eta && eta.active;
            eta = state || null;
            if (!(eta && eta.active) && sentXY) airXY = sentXY.slice();
            if (was || (eta && eta.active)) draw();
        },
        setOnAir(on) {
            if (!on) { airXY = null; return; }
            if (!airXY && sentXY && !(eta && eta.active)) airXY = sentXY.slice();
        },
        closePicker,
        openPicker,
        moveTo(x, y) { moveTo(x, y, true); },
        /** The journey: set one from points (pad units), play, pause. */
        journey: {
            set(points, minutes, loop) {
                runner.stop();
                pad().journey = { path: resamplePath(points), minutes: minutes || 5, loop: !!loop, f: 0 };
                draw();
            },
            start() { runner.start(); },
            stop() { runner.stop(); },
            get playing() { return runner.playing; },
        },
        randomCorners() {
            const atlases = o.getAtlases();
            const pickFrom = (map, fams) => {
                const pts = (atlases[map] ? atlases[map].points : []).filter((pt) => !fams.has(pt.fam));
                const pt = pts[Math.floor(Math.random() * pts.length)];
                if (pt) fams.add(pt.fam);
                return pt ? { map, name: pt.name } : null;
            };
            const fams = new Set();
            const next = [pickFrom('genres', fams), pickFrom('genres', fams), pickFrom('genres', fams), pickFrom('instruments', new Set())];
            if (next.some((c) => !c)) return;
            pad().corners = next;
            commit(true);
        },
    };
}
