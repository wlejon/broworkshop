// Interactive Multi-Spot Cartographic Embedding Atlas Canvas.
//
// Works identically for BOTH the Genre Atlas and the Musical Instrument Atlas:
//   - Smooth invertible asinh/sinh display warp + multi-candidate collision-free labels
//   - Multi-spot selection (1..6 directly draggable numbered spots per map!)
//     · Click / drag an existing spot to reposition it live
//     · Click open space or a landmark to move the selected spot (or drop spot #1)
//     · "+ Add Spot" mode OR Shift+click / Ctrl+click / Right-click drops a NEW spot
//     · Alt+click a spot removes it; Shift+scroll over a spot adjusts its weight
//   - Scroll zooms about the pointer, drag on open space (or middle-drag) pans,
//     and − / + / Fit sit top-right (atlas_view.js)
//   - Draws a luminous blend polygon & weighted centroid (✦) when 2+ spots are active
//   - Draws pulsing Mint ON AIR marker + animated ETA countdown arc during live morphs

import { atlasNeighborhood, formatAtlasMix, spotsCentroid, SPOT_PALETTE } from "./genre_atlas.js";
import { createAtlasView } from "./atlas_view.js";

const PAD_X = 28;
const PAD_Y = 24;
const SNAP_PX = 15;
const SPOT_HIT_PX = 16;
const WARP_K = 1.25;
const GLOW_SCALE = 8;
const PAN_SLOP_PX = 4;

const toDisp = (c) => Math.asinh(c * WARP_K);
const fromDisp = (d) => Math.sinh(d) / WARP_K;

export function createAtlasMap(canvas, opts) {
    const o = Object.assign({
        emptyHint: 'Click any landmark or drag to place a spot',
        onSpotsChange: null,   // (spots, { dragging, activeId })
        onSpotsCommit: null,   // (spots, { activeId })
        onClickAnchor: null,   // (anchor)
    }, opts || {});

    let atlas = null;
    let planeAxes = [0, 1];
    let rawMode = false;          // true in "Free Space" (raw unsupervised embed_tokens manifold, no landmark overlay)
    let spots = [];               // [{ id, coords: number[8], snapped: string|null, weight: number, color: string, muted?: boolean }]
    let selectedSpotId = null;
    let addSpotMode = false;
    let onAirCoords = null;
    let anchors = [];
    let filterText = '';
    let etaState = null;

    let dragSpotId = null;
    let hoverPx = null;
    let hoverLandmarkIdx = -1;
    let hoverSpotId = null;
    let hoverAnchorId = null;
    let hoverZoomBtn = null;
    // A press on open space: a click places a spot, a drag pans (zoomed in)
    // or drags the new spot (whole plane in view, nothing to pan).
    let pressOpen = null;   // { x, y, lastX, lastY, wantAdd, panning, pointerId }

    let W = 0, H = 0, dpr = 1, g = null;
    // The family glow, painted once per plane and size at GLOW_SCALE below the
    // canvas and scaled up as each frame's first draw. In bro a fresh offscreen
    // canvas costs its pixel count on the first drawImage (a full-size one
    // ~45 ms), so the glow stays small and the grid is stroked live.
    const glowCache = new Map();

    function ensureSize() {
        const r = canvas.getBoundingClientRect();
        if (r.width < 20 || r.height < 20) return false;
        dpr = window.devicePixelRatio || 1;
        const w = Math.round(r.width * dpr);
        const h = Math.round(r.height * dpr);
        if (w !== W || h !== H || !g) {
            canvas.width = W = w;
            canvas.height = H = h;
            g = canvas.getContext('2d');
            glowCache.clear();
        }
        return true;
    }

    function domain(axis) {
        if (!atlas || !atlas.range[axis]) return [toDisp(-2.2), toDisp(2.2)];
        const [lo, hi] = atlas.range[axis];
        const d0 = toDisp(lo), d1 = toDisp(hi);
        const pad = 0.12 * (d1 - d0 || 2);
        return [d0 - pad, d1 + pad];
    }

    // Zoom and pan (atlas_view.js); a change drops the glow painted for the old view.
    const view = createAtlasView(() => ({ W, H, dpr }), {
        padX: PAD_X, padY: PAD_Y,
        onChange() { glowCache.clear(); draw(); },
    });

    function toPx(c0, c1) {
        const [x0, x1] = domain(planeAxes[0]);
        const [y0, y1] = domain(planeAxes[1]);
        return view.pxOfFrac((toDisp(c0) - x0) / (x1 - x0 || 1), (toDisp(c1) - y0) / (y1 - y0 || 1));
    }

    function fromPx(px, py) {
        const [x0, x1] = domain(planeAxes[0]);
        const [y0, y1] = domain(planeAxes[1]);
        const [u, v] = view.fracOfPx(px, py);
        const d0 = x0 + u * (x1 - x0);
        const d1 = y0 + v * (y1 - y0);
        return [
            fromDisp(Math.max(x0, Math.min(x1, d0))),
            fromDisp(Math.max(y0, Math.min(y1, d1))),
        ];
    }

    function glowFor() {
        const key = `${W}x${H}:${planeAxes[0]},${planeAxes[1]}:${atlas.kind}:${atlas.liveModel ? 1 : 0}:${atlas.points.length}`;
        let glow = glowCache.get(key);
        if (glow) return glow;
        const lw = Math.max(1, Math.ceil(W / GLOW_SCALE)), lh = Math.max(1, Math.ceil(H / GLOW_SCALE));
        const c = document.createElement('canvas');
        c.width = lw; c.height = lh;
        const lg = c.getContext('2d');
        const radius = Math.min(lw, lh) * 0.25 * view.zoom;
        for (const p of atlas.points) {
            const [px, py] = toPx(p.coords[planeAxes[0]], p.coords[planeAxes[1]]);
            const x = px / GLOW_SCALE, y = py / GLOW_SCALE;
            const grad = lg.createRadialGradient(x, y, 0, x, y, radius);
            grad.addColorStop(0, `rgba(${p.rgb}, 0.09)`);
            grad.addColorStop(0.5, `rgba(${p.rgb}, 0.025)`);
            grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            lg.fillStyle = grad;
            lg.fillRect(x - radius, y - radius, radius * 2, radius * 2);
        }
        glow = { canvas: c, w: lw, h: lh };
        glowCache.set(key, glow);
        return glow;
    }

    function drawBackground(bg) {
        bg.fillStyle = '#090b10';
        bg.fillRect(0, 0, W, H);

        if (!rawMode) {
            const glow = glowFor();
            bg.imageSmoothingEnabled = true;
            bg.drawImage(glow.canvas, 0, 0, glow.w, glow.h, 0, 0, glow.w * GLOW_SCALE, glow.h * GLOW_SCALE);
        } else {
            // Crisp open coordinate grid for raw model.embed_tokens exploration
            const padX = PAD_X * dpr, padY = PAD_Y * dpr;
            const iw = W - padX * 2, ih = H - padY * 2;
            bg.strokeStyle = 'rgba(230, 162, 60, 0.075)';
            bg.lineWidth = Math.max(1, dpr);
            bg.beginPath();
            for (let i = 0; i <= 8; i++) {
                const gx = padX + (iw * i) / 8;
                const gy = padY + (ih * i) / 8;
                bg.moveTo(gx, padY); bg.lineTo(gx, H - padY);
                bg.moveTo(padX, gy); bg.lineTo(W - padX, gy);
            }
            bg.stroke();
        }

        const [ox, oy] = toPx(0, 0);
        bg.strokeStyle = 'rgba(255, 255, 255, 0.045)';
        bg.lineWidth = Math.max(1, dpr);
        const maxR = Math.hypot(W, H) * 0.42 * view.zoom;
        for (let k = 1; k <= 4; k++) {
            bg.beginPath();
            bg.arc(ox, oy, (maxR * k) / 4, 0, Math.PI * 2);
            bg.stroke();
        }
        bg.strokeStyle = 'rgba(255, 255, 255, 0.075)';
        bg.beginPath();
        bg.moveTo(ox, PAD_Y * dpr * 0.5); bg.lineTo(ox, H - PAD_Y * dpr * 0.5);
        bg.moveTo(PAD_X * dpr * 0.5, oy); bg.lineTo(W - PAD_X * dpr * 0.5, oy);
        bg.stroke();
    }

    function nearestLandmark(px, py) {
        if (!atlas || rawMode) return -1;
        const lim = (SNAP_PX * dpr) * (SNAP_PX * dpr);
        let best = -1, bd = lim;
        for (let i = 0; i < atlas.points.length; i++) {
            const p = atlas.points[i];
            const [gx, gy] = toPx(p.coords[planeAxes[0]], p.coords[planeAxes[1]]);
            const d = (gx - px) * (gx - px) + (gy - py) * (gy - py);
            if (d < bd) { bd = d; best = i; }
        }
        return best;
    }

    function nearestSpot(px, py) {
        const lim = (SPOT_HIT_PX * dpr) * (SPOT_HIT_PX * dpr);
        let best = null, bd = lim;
        for (const s of spots) {
            const [sx, sy] = toPx((s.coords && s.coords[planeAxes[0]]) || 0, (s.coords && s.coords[planeAxes[1]]) || 0);
            const d = (sx - px) * (sx - px) + (sy - py) * (sy - py);
            if (d < bd) { bd = d; best = s; }
        }
        return best;
    }

    function nearestAnchor(px, py) {
        if (!anchors || !anchors.length) return null;
        const lim = (16 * dpr) * (16 * dpr);
        let best = null, bd = lim;
        for (const a of anchors) {
            if (!a.coords) continue;
            const [ax, ay] = toPx(a.coords[planeAxes[0]] || 0, a.coords[planeAxes[1]] || 0);
            const d = (ax - px) * (ax - px) + (ay - py) * (ay - py);
            if (d < bd) { bd = d; best = a; }
        }
        return best;
    }

    function nextSpotColor() {
        const used = new Set(spots.map((s) => s.color));
        for (const c of SPOT_PALETTE) if (!used.has(c)) return c;
        return SPOT_PALETTE[spots.length % SPOT_PALETTE.length];
    }

    function makeSpot(coords, snapped) {
        return {
            id: 'sp-' + Date.now() + '-' + Math.floor(Math.random() * 9999),
            coords: Array.from(coords).slice(0, 8),
            snapped: snapped || null,
            weight: 1.0,
            color: nextSpotColor(),
        };
    }

    function draw() {
        if (!ensureSize() || !atlas) return;
        drawBackground(g);

        const ax0 = planeAxes[0], ax1 = planeAxes[1];
        const q = filterText.trim().toLowerCase();
        const activeSpots = spots.filter((s) => s && !s.muted && (s.weight == null || s.weight > 0.005));
        let totalW = 0;
        for (const s of activeSpots) totalW += (s.weight == null ? 1 : s.weight);

        // 1. Clear top-left projection mode label + corner axis telemetry
        g.font = `600 ${Math.round(9.5 * dpr)}px Consolas, monospace`;
        g.fillStyle = 'rgba(148, 160, 186, 0.68)';
        const v0 = Math.round((atlas.varExplained[ax0] || 0) * 100);
        const v1 = Math.round((atlas.varExplained[ax1] || 0) * 100);
        const modeTitle = rawMode
            ? 'FREE SPACE · Raw model.embed_tokens (PC1 × PC2)'
            : (ax0 === 0 ? `MAIN MAP · PC1 × PC2` : `DEEP AXES · PC3 × PC4 (orthogonal texture/groove)`);
        g.textAlign = 'left'; g.textBaseline = 'top';
        g.fillText(modeTitle, 10 * dpr, 7 * dpr);
        g.fillStyle = 'rgba(130, 142, 168, 0.55)';
        g.textAlign = 'right'; g.textBaseline = 'bottom';
        g.fillText(rawMode ? 'PC1 + →' : `PC${ax0 + 1} (${v0}%) →`, W - 10 * dpr, H - 6 * dpr);
        g.textAlign = 'left'; g.textBaseline = 'bottom';
        g.fillText(rawMode ? '↑ PC2 +' : `↑ PC${ax1 + 1} (${v1}%)`, 10 * dpr, H - 6 * dpr);
        if (!atlas.liveModel && !rawMode) {
            g.textAlign = 'right'; g.textBaseline = 'top';
            g.fillStyle = 'rgba(230, 162, 60, 0.55)';
            g.fillText('preview layout · exact YuE2 geometry loads on model ready', W - 10 * dpr, 7 * dpr);
        }

        // 2. Compute snapped & neighbor sets for all spots (skipped in Free Space mode)
        const snappedNames = new Set(rawMode ? [] : activeSpots.map((s) => s.snapped).filter(Boolean));
        const nearIndices = new Set();
        if (!rawMode) {
            for (const s of activeSpots) {
                const [sx, sy] = toPx(s.coords[ax0] || 0, s.coords[ax1] || 0);
                const nb = atlasNeighborhood(atlas, s.coords, planeAxes, 3);
                for (const item of nb) {
                    nearIndices.add(item.index);
                    if (item.share < 0.10) continue;
                    const [gx, gy] = toPx(item.point.coords[ax0], item.point.coords[ax1]);
                    g.strokeStyle = `rgba(${item.point.rgb}, ${(0.10 + item.share * 0.30).toFixed(2)})`;
                    g.lineWidth = (0.9 + item.share * 1.1) * dpr;
                    g.beginPath();
                    g.moveTo(sx, sy); g.lineTo(gx, gy);
                    g.stroke();
                }
            }
        }

        // 3. Multi-spot blend polygon & centroid links (when 2+ spots are placed!)
        const centroid = activeSpots.length ? spotsCentroid(activeSpots) : null;
        const centPx = centroid ? toPx(centroid[ax0] || 0, centroid[ax1] || 0) : null;

        if (activeSpots.length >= 2 && centPx) {
            const pts = activeSpots.map((s) => ({
                s,
                px: toPx(s.coords[ax0] || 0, s.coords[ax1] || 0),
            }));
            // Sort around centroid by angle so polygon never self-intersects
            const ordered = pts.slice().sort((a, b) =>
                Math.atan2(a.px[1] - centPx[1], a.px[0] - centPx[0]) -
                Math.atan2(b.px[1] - centPx[1], b.px[0] - centPx[0])
            );
            if (ordered.length >= 3) {
                g.fillStyle = 'rgba(230, 162, 60, 0.055)';
                g.strokeStyle = 'rgba(230, 162, 60, 0.28)';
                g.lineWidth = 1.3 * dpr;
                g.beginPath();
                ordered.forEach((p, idx) => idx === 0 ? g.moveTo(p.px[0], p.px[1]) : g.lineTo(p.px[0], p.px[1]));
                g.closePath();
                g.fill();
                g.stroke();
            } else {
                g.strokeStyle = 'rgba(230, 162, 60, 0.36)';
                g.lineWidth = 1.5 * dpr;
                g.beginPath();
                g.moveTo(ordered[0].px[0], ordered[0].px[1]);
                g.lineTo(ordered[1].px[0], ordered[1].px[1]);
                g.stroke();
            }

            // Spokes from every spot to the weighted Blend Centroid
            for (const p of pts) {
                g.save();
                g.strokeStyle = 'rgba(255, 255, 255, 0.22)';
                g.lineWidth = 1.2 * dpr;
                g.setLineDash([4 * dpr, 3 * dpr]);
                g.beginPath();
                g.moveTo(p.px[0], p.px[1]); g.lineTo(centPx[0], centPx[1]);
                g.stroke();
                g.restore();
            }
        }

        // Labels read over the glow through a dark outline.
        // Whole-pixel positions keep the glyphs crisp.
        const outlinedText = (txt, x, y) => {
            x = Math.round(x); y = Math.round(y);
            g.lineJoin = 'round';
            g.lineWidth = 3 * dpr;
            g.strokeStyle = 'rgba(7, 9, 13, 0.9)';
            g.strokeText(txt, x, y);
            g.fillText(txt, x, y);
        };
        const LABEL_FONT = `500 ${Math.round(11.2 * dpr)}px "Segoe UI", -apple-system, sans-serif`;
        const ANCHOR_FONT = `700 ${Math.round(11.2 * dpr)}px "Segoe UI", -apple-system, sans-serif`;
        const placed = [];
        const lineH = Math.round(13.4 * dpr);
        const margin = 8 * dpr;
        // The map's chip row (spot count, Clear) and the zoom buttons hold the top strip.
        const labelTop = 56 * dpr;

        // Typed sounds (◆) claim their label space first; landmarks fit around them.
        const anchorDraws = [];
        g.font = ANCHOR_FONT;
        for (const a of anchors) {
            if (!a.coords) continue;
            const [ax, ay] = toPx(a.coords[ax0] || 0, a.coords[ax1] || 0);
            const tw = g.measureText(a.label).width;
            const off = 11 * dpr;
            const lx = ax + off + tw > W - margin ? ax - off - tw : ax + off;
            anchorDraws.push({ a, ax, ay, lx, tw });
            placed.push({ x: lx, y: ay, w: tw });
            placed.push({ x: ax - 7 * dpr, y: ay, w: 14 * dpr });
        }

        // 4. Landmark dots & collision-free labels (hidden in Free Space raw mode!)
        if (!rawMode) {
        g.font = LABEL_FONT;
        g.textAlign = 'left';
        g.textBaseline = 'middle';

        // Placement never depends on the pointer: hovering only highlights, so
        // labels hold still while the mouse moves through a crowded area (the
        // hover tooltip names a dot whose label had no room).
        const drawOrder = atlas.points.map((_, i) => i).sort((a, b) => {
            const pa = (snappedNames.has(atlas.points[a].name) ? 3 : 0) + (nearIndices.has(a) ? 1 : 0);
            const pb = (snappedNames.has(atlas.points[b].name) ? 3 : 0) + (nearIndices.has(b) ? 1 : 0);
            return pb - pa;
        });

        for (const i of drawOrder) {
            const p = atlas.points[i];
            const [px, py] = toPx(p.coords[ax0], p.coords[ax1]);
            if (px < -8 * dpr || px > W + 8 * dpr || py < -8 * dpr || py > H + 8 * dpr) continue;
            const matches = !q || p.name.toLowerCase().includes(q) || p.fam.includes(q);
            const isSnapped = snappedNames.has(p.name);
            const isHover = i === hoverLandmarkIdx;
            const isNear = nearIndices.has(i);
            const alpha = matches ? (isSnapped || isHover ? 1.0 : isNear ? 0.92 : 0.72) : 0.14;

            if (isSnapped || isHover || (q && matches)) {
                g.fillStyle = `rgba(${p.rgb}, ${isSnapped ? 0.28 : 0.20})`;
                g.beginPath();
                g.arc(px, py, (isSnapped ? 11 : 8.5) * dpr, 0, Math.PI * 2);
                g.fill();
            }

            const rDot = (isSnapped ? 4.6 : isHover ? 4.4 : isNear ? 3.7 : 3.0) * dpr;
            g.fillStyle = matches ? p.color : 'rgba(130, 140, 160, 0.3)';
            g.globalAlpha = alpha;
            g.beginPath();
            g.arc(px, py, rDot, 0, Math.PI * 2);
            g.fill();

            const tw = g.measureText(p.name).width;
            const padOff = (isSnapped ? 18 : 8) * dpr;
            const cands = [
                [px + padOff, py],
                [px - padOff - tw, py],
                [px + padOff, py - lineH],
                [px + padOff, py + lineH],
                [px - padOff - tw, py - lineH],
                [px - padOff - tw, py + lineH],
                [px - tw * 0.5, py - lineH * 1.15],
                [px - tw * 0.5, py + lineH * 1.15],
                [px + padOff, py - lineH * 2],
                [px + padOff, py + lineH * 2],
                [px - padOff - tw, py - lineH * 2],
                [px - padOff - tw, py + lineH * 2],
            ];
            let lx = cands[0][0], ly = cands[0][1];
            const overlaps = (cx, cy) => {
                if (cx < margin || cx + tw > W - margin || cy < labelTop || cy > H - 16 * dpr) return true;
                for (const r of placed) {
                    if (cx < r.x + r.w + 5 * dpr && r.x < cx + tw + 5 * dpr && Math.abs(cy - r.y) < lineH) return true;
                }
                return false;
            };
            let found = false;
            for (const [cx, cy] of cands) {
                if (!overlaps(cx, cy)) { lx = cx; ly = cy; found = true; break; }
            }
            // With a hundred landmarks a crowded label stays a dot unless it
            // must show: hovered, snapped, or matching the search.
            if (!found && !(isSnapped || (q && matches))) {
                g.globalAlpha = 1;
                continue;
            }
            if (!found) {
                lx = Math.max(margin, Math.min(W - margin - tw, lx));
                ly = Math.max(labelTop, Math.min(H - 16 * dpr, ly));
            }
            placed.push({ x: lx, y: ly, w: tw });

            if (Math.abs(ly - py) > 5 * dpr && alpha > 0.2) {
                g.strokeStyle = `rgba(${p.rgb}, 0.28)`;
                g.lineWidth = 0.9 * dpr;
                g.beginPath();
                g.moveTo(px, py);
                g.lineTo(lx > px ? lx - 2 * dpr : lx + tw + 2 * dpr, ly);
                g.stroke();
            }

            g.fillStyle = isSnapped || isHover ? '#ffffff' : isNear ? '#e8edf8' : '#bdc6d9';
            g.globalAlpha = matches ? (isSnapped || isHover ? 1 : isNear ? 0.96 : 0.86) : 0.18;
            outlinedText(p.name, lx, ly);
            g.globalAlpha = 1;
        }
        } // end !rawMode

        // 5. Typed sounds (◆): a diamond marker with its name beside it, in
        // the landmark label style, mint like the Mix panel's ◆ badge.
        g.font = ANCHOR_FONT;
        g.textAlign = 'left'; g.textBaseline = 'middle';
        for (const { a, ax, ay, lx } of anchorDraws) {
            const active = (a.weight || 0) > 0.01;
            const hov = hoverAnchorId === a.id;
            const ds = (hov ? 7.5 : 6.2) * dpr;
            if (active) {
                g.fillStyle = 'rgba(79, 209, 165, 0.18)';
                g.beginPath();
                g.arc(ax, ay, ds + 6 * dpr, 0, Math.PI * 2);
                g.fill();
            }
            g.fillStyle = active ? '#4fd1a5' : '#58627a';
            g.strokeStyle = '#090b10';
            g.lineWidth = 2 * dpr;
            g.beginPath();
            g.moveTo(ax, ay - ds); g.lineTo(ax + ds, ay); g.lineTo(ax, ay + ds); g.lineTo(ax - ds, ay);
            g.closePath();
            g.fill(); g.stroke();
            g.fillStyle = active ? (hov ? '#ffffff' : '#9ff0d3') : '#8a95ad';
            outlinedText(a.label, lx, ay);
        }

        // 6. ON AIR pulsing ring + dashed trajectory toward Blend Centroid
        if (onAirCoords && centPx) {
            const [ox, oy] = toPx(onAirCoords[ax0] || 0, onAirCoords[ax1] || 0);
            if (Math.hypot(centPx[0] - ox, centPx[1] - oy) > 7 * dpr) {
                g.save();
                g.strokeStyle = 'rgba(79, 209, 165, 0.55)';
                g.lineWidth = 1.8 * dpr;
                g.setLineDash([5 * dpr, 4 * dpr]);
                g.beginPath();
                g.moveTo(ox, oy); g.lineTo(centPx[0], centPx[1]);
                g.stroke();
                g.restore();
            }
            const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.006);
            g.strokeStyle = `rgba(79, 209, 165, ${(0.35 + pulse * 0.35).toFixed(2)})`;
            g.lineWidth = 2.2 * dpr;
            g.beginPath();
            g.arc(ox, oy, (12 + pulse * 4) * dpr, 0, Math.PI * 2);
            g.stroke();
            g.fillStyle = '#4fd1a5';
            g.beginPath();
            g.arc(ox, oy, 3.8 * dpr, 0, Math.PI * 2);
            g.fill();
        }

        // 7. Weighted Blend Centroid (✦) + Morph ETA progress halo
        if (centPx && activeSpots.length >= 2) {
            g.fillStyle = 'rgba(230, 162, 60, 0.25)';
            g.beginPath();
            g.arc(centPx[0], centPx[1], 11 * dpr, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = '#f5bc61';
            g.font = `700 ${Math.round(11 * dpr)}px "Segoe UI", sans-serif`;
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText('✦', centPx[0], centPx[1]);
        }

        if (etaState && etaState.active && centPx) {
            const frac = etaState.totalSec > 0
                ? Math.max(0.06, Math.min(1, 1 - etaState.remainingSec / etaState.totalSec))
                : ((performance.now() * 0.0012) % 1);
            const ringR = (activeSpots.length === 1 ? 16 : 15) * dpr;
            g.strokeStyle = 'rgba(230, 162, 60, 0.25)';
            g.lineWidth = 3 * dpr;
            g.beginPath();
            g.arc(centPx[0], centPx[1], ringR, 0, Math.PI * 2);
            g.stroke();
            g.strokeStyle = '#f5bc61';
            g.beginPath();
            g.arc(centPx[0], centPx[1], ringR, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
            g.stroke();

            const etaText = etaState.remainingSec > 0 ? `${Math.ceil(etaState.remainingSec)}s` : (etaState.label || 'updating…');
            g.font = `700 ${Math.round(9.5 * dpr)}px Consolas, monospace`;
            const ew = g.measureText(etaText).width + 10 * dpr;
            const ex = Math.min(W - ew - 6 * dpr, Math.max(6 * dpr, centPx[0] - ew / 2));
            const ey = Math.max(12 * dpr, centPx[1] - 28 * dpr);
            g.fillStyle = 'rgba(18, 20, 28, 0.92)';
            g.strokeStyle = 'rgba(230, 162, 60, 0.7)';
            g.lineWidth = 1 * dpr;
            g.beginPath();
            g.roundRect(ex, ey - 8 * dpr, ew, 16 * dpr, 8 * dpr);
            g.fill(); g.stroke();
            g.fillStyle = '#f5bc61';
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(etaText, ex + ew / 2, ey);
        }

        // 8. All Spots (active + muted shown dimmed with dashed ring)
        spots.forEach((s, idx) => {
            const [sx, sy] = toPx(s.coords[ax0] || 0, s.coords[ax1] || 0);
            const isMuted = !!s.muted;
            const share = (!isMuted && totalW > 0) ? (s.weight == null ? 1 : s.weight) / totalW : 0;
            const isSel = s.id === selectedSpotId;
            const isDrag = s.id === dragSpotId;
            const isHov = s.id === hoverSpotId;
            const col = s.color || SPOT_PALETTE[idx % SPOT_PALETTE.length];
            const pr = (7.2 + (!isMuted && activeSpots.length > 1 ? share * 3.8 : 0.8) + (isDrag ? 1.5 : isHov ? 0.8 : 0)) * dpr;

            g.save();
            if (isMuted) g.globalAlpha = 0.38;

            // Halo
            g.fillStyle = col;
            g.globalAlpha = isMuted ? 0.08 : (isSel || isDrag ? 0.28 : 0.16);
            g.beginPath();
            g.arc(sx, sy, pr + 8 * dpr, 0, Math.PI * 2);
            g.fill();
            g.globalAlpha = isMuted ? 0.42 : 1;

            // Dark outline + filled puck
            g.strokeStyle = '#090b10';
            g.lineWidth = 3 * dpr;
            g.beginPath();
            g.arc(sx, sy, pr + 1.2 * dpr, 0, Math.PI * 2);
            g.stroke();

            g.fillStyle = isMuted ? '#3b4254' : col;
            g.beginPath();
            g.arc(sx, sy, pr, 0, Math.PI * 2);
            g.fill();

            if (isSel || isMuted) {
                g.strokeStyle = isMuted ? col : '#ffffff';
                g.lineWidth = 1.8 * dpr;
                if (isMuted) g.setLineDash([3 * dpr, 3 * dpr]);
                g.beginPath();
                g.arc(sx, sy, pr + 2.5 * dpr, 0, Math.PI * 2);
                g.stroke();
            }

            // Crisp spot number inside puck
            g.fillStyle = isMuted ? '#eef1f7' : '#090b10';
            g.font = `800 ${Math.round(9.5 * dpr)}px "Segoe UI", sans-serif`;
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(String(idx + 1), sx, sy + 0.5 * dpr);

            // Percentage chip below puck when 2+ spots are present
            if (spots.length >= 2) {
                const pctTxt = isMuted ? 'MUTE' : (Math.round(share * 100) + '%');
                g.font = `700 ${Math.round(8.5 * dpr)}px Consolas, monospace`;
                const pw = g.measureText(pctTxt).width + 8 * dpr;
                const px = sx - pw / 2;
                const py = sy + pr + 10 * dpr;
                g.fillStyle = 'rgba(11, 13, 19, 0.88)';
                g.strokeStyle = col;
                g.lineWidth = 1 * dpr;
                g.setLineDash([]);
                g.beginPath();
                g.roundRect(px, py - 6.5 * dpr, pw, 13 * dpr, 6 * dpr);
                g.fill(); g.stroke();
                g.fillStyle = isMuted ? '#9aa4ba' : '#eef1f7';
                g.fillText(pctTxt, sx, py);
            }
            g.restore();
        });

        // Empty-map subtle invitation (e.g. Instrument Map before first click)
        if (activeSpots.length === 0) {
            g.font = `600 ${Math.round(11 * dpr)}px "Segoe UI", sans-serif`;
            const txt = o.emptyHint;
            const tw = g.measureText(txt).width + 20 * dpr;
            g.fillStyle = 'rgba(14, 17, 24, 0.84)';
            g.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            g.lineWidth = 1 * dpr;
            const hy = H - 40 * dpr;
            g.beginPath();
            g.roundRect(W / 2 - tw / 2, hy, tw, 24 * dpr, 12 * dpr);
            g.fill(); g.stroke();
            g.fillStyle = '#b0b9cc';
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(txt, W / 2, hy + 12 * dpr);
        }

        view.drawButtons(g, hoverZoomBtn);

        // 9. Hover preview tooltip
        if (hoverPx && !dragSpotId && !hoverZoomBtn && !(pressOpen && pressOpen.panning)) {
            const [hx, hy] = hoverPx;
            let label = '';
            if (hoverSpotId) {
                label = 'Drag to move · Shift+scroll weight · Double-click remove';
            } else if (hoverLandmarkIdx >= 0) {
                const nm = atlas.points[hoverLandmarkIdx].name;
                label = addSpotMode ? `+ Add "${nm}"` : `${nm} (click move · dbl-click / right-click add)`;
            } else if (rawMode) {
                const [c0, c1] = fromPx(hx, hy);
                label = `Raw PC1 ${c0 >= 0 ? '+' : ''}${c0.toFixed(1)} · PC2 ${c1 >= 0 ? '+' : ''}${c1.toFixed(1)}`;
            } else {
                const [c0, c1] = fromPx(hx, hy);
                const hc = new Float64Array(8);
                hc[ax0] = c0; hc[ax1] = c1;
                label = (addSpotMode ? '+ Add: ' : '') + formatAtlasMix(atlas, hc, null, planeAxes);
            }
            g.font = `600 ${Math.round(10 * dpr)}px "Segoe UI", sans-serif`;
            const tw = g.measureText(label).width + 14 * dpr;
            let bx = hx + 14 * dpr, by = hy - 22 * dpr;
            if (bx + tw > W - 8 * dpr) bx = hx - tw - 14 * dpr;
            if (by < 14 * dpr) by = hy + 20 * dpr;
            bx = Math.round(bx); by = Math.round(by);
            g.fillStyle = 'rgba(14, 16, 22, 0.90)';
            g.strokeStyle = 'rgba(255, 255, 255, 0.16)';
            g.lineWidth = 1 * dpr;
            g.beginPath();
            g.roundRect(bx, by - 9 * dpr, tw, 18 * dpr, 6 * dpr);
            g.fill(); g.stroke();
            g.fillStyle = '#eef0f6';
            g.textAlign = 'left'; g.textBaseline = 'middle';
            g.fillText(label, bx + 7 * dpr, by);
        }
    }

    function eventPx(e) {
        const r = canvas.getBoundingClientRect();
        return [
            (e.clientX - r.left) * (W / Math.max(1, r.width)),
            (e.clientY - r.top) * (H / Math.max(1, r.height)),
        ];
    }

    function notifyChange(isDragging) {
        draw();
        if (o.onSpotsChange) o.onSpotsChange(spots, { dragging: isDragging, activeId: selectedSpotId });
    }
    function notifyCommit() {
        draw();
        if (o.onSpotsCommit) o.onSpotsCommit(spots, { activeId: selectedSpotId });
    }

    function placeNewOrMove(px, py, wantAdd) {
        const gi = nearestLandmark(px, py);
        let coords, snapped = null;
        if (gi >= 0) {
            coords = Array.from(atlas.points[gi].coords);
            snapped = atlas.points[gi].name;
        } else {
            coords = [0, 0, 0, 0, 0, 0, 0, 0];
            const base = spots.find((s) => s.id === selectedSpotId);
            if (!wantAdd && base && base.coords) coords = base.coords.slice(0, 8);
            const [c0, c1] = fromPx(px, py);
            coords[planeAxes[0]] = c0;
            coords[planeAxes[1]] = c1;
        }

        if (wantAdd || spots.length === 0) {
            // Avoid adding duplicate on exact same snapped landmark
            const dup = snapped ? spots.find((s) => s.snapped === snapped) : null;
            if (dup) {
                selectedSpotId = dup.id;
                notifyCommit();
                return dup;
            }
            const sp = makeSpot(coords, snapped);
            spots.push(sp);
            while (spots.length > 6) spots.shift();
            selectedSpotId = sp.id;
            return sp;
        }
        const target = spots.find((s) => s.id === selectedSpotId) || spots[0];
        target.coords = coords;
        target.snapped = snapped;
        selectedSpotId = target.id;
        return target;
    }

    canvas.addEventListener('pointerdown', (e) => {
        if (!atlas) return;
        const [px, py] = eventPx(e);

        const zb = e.button === 0 ? view.buttonAt(px, py) : null;
        if (zb) { view.press(zb); return; }

        // Middle-drag pans from anywhere.
        if (e.button === 1) {
            e.preventDefault();
            pressOpen = { x: px, y: py, lastX: px, lastY: py, wantAdd: false, panning: true, middle: true };
            try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
            return;
        }

        // Right-click ALWAYS adds a new spot (or removes if right-clicking an existing spot while >1? No: always add!)
        if (e.button === 2) {
            placeNewOrMove(px, py, true);
            notifyChange(false);
            notifyCommit();
            return;
        }

        // Check existing spot first for drag or Alt+click removal
        const hitSpot = nearestSpot(px, py);
        if (hitSpot) {
            if (e.altKey) {
                spots = spots.filter((s) => s.id !== hitSpot.id);
                if (selectedSpotId === hitSpot.id) selectedSpotId = spots.length ? spots[spots.length - 1].id : null;
                notifyChange(false);
                notifyCommit();
                return;
            }
            selectedSpotId = hitSpot.id;
            dragSpotId = hitSpot.id;
            try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
            notifyChange(true);
            return;
        }

        const anc = nearestAnchor(px, py);
        if (anc && o.onClickAnchor) { o.onClickAnchor(anc); return; }

        const wantAdd = addSpotMode || e.shiftKey || e.ctrlKey || e.metaKey;
        if (nearestLandmark(px, py) >= 0) {
            placeNewOrMove(px, py, wantAdd);
            notifyChange(false);
            notifyCommit();
            return;
        }
        // Open space: decided on the first move (drag) or on release (click).
        pressOpen = { x: px, y: py, lastX: px, lastY: py, wantAdd, panning: false };
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    });

    canvas.addEventListener('pointermove', (e) => {
        if (!atlas) return;
        const [px, py] = eventPx(e);
        hoverPx = [px, py];
        if (pressOpen && !dragSpotId) {
            const moved = Math.hypot(px - pressOpen.x, py - pressOpen.y) > PAN_SLOP_PX * dpr;
            if (!pressOpen.panning && moved) {
                if (view.zoomed()) {
                    pressOpen.panning = true;
                } else {
                    // Whole plane in view: drop the spot where the press began and drag it.
                    const sp = placeNewOrMove(pressOpen.x, pressOpen.y, pressOpen.wantAdd);
                    pressOpen = null;
                    dragSpotId = sp.id;
                }
            }
            if (pressOpen && pressOpen.panning) {
                canvas.style.cursor = 'grabbing';
                view.panBy(px - pressOpen.lastX, py - pressOpen.lastY);
                pressOpen.lastX = px; pressOpen.lastY = py;
                return;
            }
            if (pressOpen) return;
        }
        if (dragSpotId) {
            const sp = spots.find((s) => s.id === dragSpotId);
            if (sp) {
                const gi = nearestLandmark(px, py);
                if (gi >= 0) {
                    sp.coords = Array.from(atlas.points[gi].coords);
                    sp.snapped = atlas.points[gi].name;
                } else {
                    const [c0, c1] = fromPx(px, py);
                    sp.coords[planeAxes[0]] = c0;
                    sp.coords[planeAxes[1]] = c1;
                    sp.snapped = null;
                }
                notifyChange(true);
            }
            return;
        }
        const zb = view.buttonAt(px, py);
        hoverZoomBtn = zb ? zb.id : null;
        const hs = zb ? null : nearestSpot(px, py);
        hoverSpotId = hs ? hs.id : null;
        hoverLandmarkIdx = (hs || zb) ? -1 : nearestLandmark(px, py);
        const anc = (hs || zb) ? null : nearestAnchor(px, py);
        hoverAnchorId = anc ? anc.id : null;
        canvas.style.cursor = zb ? 'pointer'
            : hoverSpotId ? 'grab'
            : (hoverLandmarkIdx >= 0 || hoverAnchorId) ? 'pointer'
            : (addSpotMode ? 'copy' : 'crosshair');
        draw();
    });

    const endDrag = (e) => {
        if (pressOpen) {
            const p = pressOpen;
            pressOpen = null;
            if (!p.panning && e && e.type === 'pointerup') {
                // A click on open space: place (or move) a spot there.
                placeNewOrMove(p.x, p.y, p.wantAdd);
                notifyChange(false);
                notifyCommit();
            } else {
                draw();
            }
            return;
        }
        if (!dragSpotId) return;
        dragSpotId = null;
        notifyCommit();
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', () => {
        hoverPx = null; hoverLandmarkIdx = -1; hoverSpotId = null; hoverAnchorId = null; hoverZoomBtn = null;
        draw();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Double-click ergonomics: on an existing spot -> remove it; anywhere else -> add a new spot!
    canvas.addEventListener('dblclick', (e) => {
        if (!atlas) return;
        const [px, py] = eventPx(e);
        const hitSpot = nearestSpot(px, py);
        if (hitSpot) {
            spots = spots.filter((s) => s.id !== hitSpot.id);
            if (selectedSpotId === hitSpot.id) selectedSpotId = spots.length ? spots[spots.length - 1].id : null;
            notifyChange(false);
            notifyCommit();
            return;
        }
        placeNewOrMove(px, py, true);
        notifyChange(false);
        notifyCommit();
    });

    // Scroll zooms about the pointer; Shift/Alt+scroll over a spot sets its weight.
    canvas.addEventListener('wheel', (e) => {
        if (!atlas) return;
        const [px, py] = eventPx(e);
        const dy = e.deltaY || e.deltaX;
        if (!dy) return;
        e.preventDefault();
        const sp = (e.shiftKey || e.altKey) ? nearestSpot(px, py) : null;
        if (!sp) {
            if (e.ctrlKey && e.deltaMode === 0) {
                view.zoomAt(px, py, Math.exp(-dy * 0.01));       // trackpad pinch
            } else {
                view.zoomAt(px, py, dy < 0 ? 1.25 : 1 / 1.25);
            }
            return;
        }
        const delta = dy < 0 ? 0.1 : -0.1;
        sp.weight = Math.max(0.1, Math.min(2.0, Math.round(((sp.weight == null ? 1 : sp.weight) + delta) * 100) / 100));
        notifyChange(false);
        notifyCommit();
    }, { passive: false });

    return {
        setAtlas(nextAtlas) {
            if (!atlas || !nextAtlas || atlas.kind !== nextAtlas.kind) view.reset(true);
            atlas = nextAtlas; glowCache.clear(); draw();
        },
        setPlane(axes, isRaw = false, nextEmptyHint) {
            const next = axes.slice(0, 2);
            if (next[0] !== planeAxes[0] || next[1] !== planeAxes[1] || !!isRaw !== rawMode) {
                view.reset(true); glowCache.clear();
            }
            planeAxes = next;
            rawMode = !!isRaw;
            if (nextEmptyHint != null) o.emptyHint = nextEmptyHint;
            draw();
        },
        getPlane() { return planeAxes.slice(); },
        setSpots(list, activeId) {
            spots = (list || []).map((s, idx) => Object.assign({
                id: s.id || ('sp-' + idx),
                coords: (s.coords || [0, 0, 0, 0, 0, 0, 0, 0]).slice(0, 8),
                snapped: s.snapped || null,
                weight: s.weight == null ? 1.0 : s.weight,
                color: s.color || SPOT_PALETTE[idx % SPOT_PALETTE.length],
            }));
            if (activeId !== undefined) selectedSpotId = activeId;
            else if (!spots.some((s) => s.id === selectedSpotId)) selectedSpotId = spots.length ? spots[0].id : null;
            draw();
        },
        getSpots() { return spots; },
        getSelectedSpotId() { return selectedSpotId; },
        setAddSpotMode(on) { addSpotMode = !!on; draw(); },
        setOnAir(coords) { onAirCoords = coords ? Float64Array.from(coords) : null; },
        setAnchors(list) { anchors = list || []; draw(); },
        setFilter(text) { filterText = text || ''; draw(); },
        setEta(state) { etaState = state || null; },
        snapOrAddLandmark(name, asAdd) {
            if (!atlas) return false;
            const p = atlas.points.find((x) => x.name.toLowerCase() === name.toLowerCase())
                || atlas.points.find((x) => x.name.toLowerCase().includes(name.toLowerCase()));
            if (!p) return false;
            const [px, py] = toPx(p.coords[planeAxes[0]], p.coords[planeAxes[1]]);
            placeNewOrMove(px, py, !!(asAdd || addSpotMode));
            notifyChange(false);
            notifyCommit();
            return true;
        },
        redraw: draw,
        /** Zoom by `factor` about the canvas point (x, y) in CSS px (centre when omitted). */
        zoomBy(factor, x, y) {
            if (!ensureSize()) return;
            view.zoomAt(x == null ? W / 2 : x * dpr, y == null ? H / 2 : y * dpr, factor);
        },
        resetView() { view.reset(); },
        getView() { return { zoom: view.zoom, u: view.u, v: view.v }; },
        /** Redraw when the box or display scale changed (a resize, a maximise,
         *  a move to another monitor): a stale backing would be stretched. */
        redrawIfResized() {
            const r = canvas.getBoundingClientRect();
            const d = window.devicePixelRatio || 1;
            if (Math.round(r.width * d) !== W || Math.round(r.height * d) !== H) draw();
        },
    };
}
