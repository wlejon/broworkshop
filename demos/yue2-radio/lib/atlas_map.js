// Interactive Cartographic Genre Embedding Atlas Canvas.
//
// Hero control surface over YuE2-3B's musical embedding space:
//   - Atmospheric neighborhood glow field (cached offscreen for effortless 60fps)
//   - Collision-free genre landmark labels with thin leader lines
//   - Live gravity tethers from cursor/target to the 3 closest genres
//   - Dual markers: pulsing Mint "ON AIR" ring + Amber "TARGET" puck + morph ETA arc
//   - Breadcrumb history trail + Pinned Track/Text Anchor diamond beacons on the map
//   - Click dot to snap faithfully; drag anywhere to morph; Shift-click dot to pin anchor

import { atlasNeighborhood, formatAtlasMix, FAMILY_COLORS } from "./genre_atlas.js";

const PAD_X = 28;
const PAD_Y = 24;
const SNAP_PX = 15;
const WARP_K = 1.25; // Smooth invertible asinh/sinh radial expansion so dense central genres breathe!

const toDisp = (c) => Math.asinh(c * WARP_K);
const fromDisp = (d) => Math.sinh(d) / WARP_K;

export function createAtlasMap(canvas, opts) {
    const o = Object.assign({
        onChange: null,        // ({ coords, snappedGenre, mix, label, dragging })
        onCommit: null,        // ({ coords, snappedGenre, mix, label })
        onPinGenre: null,      // (genrePoint)
        onClickAnchor: null,   // (anchor)
    }, opts || {});

    let atlas = null;
    let planeAxes = [0, 1];
    let targetCoords = new Float64Array(8);
    let onAirCoords = null;       // Float64Array(8) | null
    let snappedGenre = null;      // string | null
    let anchors = [];             // [{ id, label, kind, weight, coords }]
    let trail = [];               // recent [{ c0, c1 }] on current plane
    let filterText = '';
    let etaState = null;          // { active, remainingSec, totalSec, label }

    let dragging = false;
    let hoverPx = null;           // [px, py] CSS px or null
    let hoverGenreIdx = -1;
    let hoverAnchorId = null;

    let W = 0, H = 0, dpr = 1, g = null;
    let bgCanvas = null, bgKey = '';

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
            bgKey = '';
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

    function toPx(c0, c1) {
        const [x0, x1] = domain(planeAxes[0]);
        const [y0, y1] = domain(planeAxes[1]);
        const px = PAD_X * dpr + ((toDisp(c0) - x0) / (x1 - x0 || 1)) * (W - 2 * PAD_X * dpr);
        const py = H - PAD_Y * dpr - ((toDisp(c1) - y0) / (y1 - y0 || 1)) * (H - 2 * PAD_Y * dpr);
        return [px, py];
    }

    function fromPx(px, py) {
        const [x0, x1] = domain(planeAxes[0]);
        const [y0, y1] = domain(planeAxes[1]);
        const d0 = x0 + ((px - PAD_X * dpr) / Math.max(1, W - 2 * PAD_X * dpr)) * (x1 - x0);
        const d1 = y0 + ((H - PAD_Y * dpr - py) / Math.max(1, H - 2 * PAD_Y * dpr)) * (y1 - y0);
        return [
            fromDisp(Math.max(x0, Math.min(x1, d0))),
            fromDisp(Math.max(y0, Math.min(y1, d1))),
        ];
    }

    function rebuildBackground() {
        if (!atlas || !W || !H) return;
        const key = `${W}x${H}:${planeAxes[0]},${planeAxes[1]}:${atlas.liveModel ? 1 : 0}`;
        if (key === bgKey && bgCanvas) return;
        bgKey = key;

        if (!bgCanvas) bgCanvas = document.createElement('canvas');
        bgCanvas.width = W;
        bgCanvas.height = H;
        const bg = bgCanvas.getContext('2d');

        // Deep obsidian studio base
        bg.fillStyle = '#090b10';
        bg.fillRect(0, 0, W, H);

        // Soft atmospheric neighborhood wash around each genre landmark
        const radius = Math.min(W, H) * 0.24;
        for (const p of atlas.points) {
            const [px, py] = toPx(p.coords[planeAxes[0]], p.coords[planeAxes[1]]);
            const grad = bg.createRadialGradient(px, py, 2 * dpr, px, py, radius);
            grad.addColorStop(0, `rgba(${p.rgb}, 0.095)`);
            grad.addColorStop(0.5, `rgba(${p.rgb}, 0.028)`);
            grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            bg.fillStyle = grad;
            bg.fillRect(px - radius, py - radius, radius * 2, radius * 2);
        }

        // Subtle cartographic range rings centered at origin
        const [ox, oy] = toPx(0, 0);
        bg.strokeStyle = 'rgba(255, 255, 255, 0.045)';
        bg.lineWidth = Math.max(1, dpr);
        const maxR = Math.hypot(W, H) * 0.42;
        for (let k = 1; k <= 4; k++) {
            bg.beginPath();
            bg.arc(ox, oy, (maxR * k) / 4, 0, Math.PI * 2);
            bg.stroke();
        }

        // Subtle origin crosshairs
        bg.strokeStyle = 'rgba(255, 255, 255, 0.075)';
        bg.beginPath();
        bg.moveTo(ox, PAD_Y * dpr * 0.5); bg.lineTo(ox, H - PAD_Y * dpr * 0.5);
        bg.moveTo(PAD_X * dpr * 0.5, oy); bg.lineTo(W - PAD_X * dpr * 0.5, oy);
        bg.stroke();
    }

    function nearestGenre(px, py) {
        if (!atlas) return -1;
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

    function draw() {
        if (!ensureSize() || !atlas) return;
        rebuildBackground();
        g.clearRect(0, 0, W, H);
        if (bgCanvas) g.drawImage(bgCanvas, 0, 0);

        const ax0 = planeAxes[0], ax1 = planeAxes[1];
        const q = filterText.trim().toLowerCase();

        // 1. Axis variance labels (quiet corner telemetry)
        g.font = `600 ${Math.round(9.5 * dpr)}px Consolas, monospace`;
        g.fillStyle = 'rgba(130, 142, 168, 0.58)';
        const v0 = Math.round((atlas.varExplained[ax0] || 0) * 100);
        const v1 = Math.round((atlas.varExplained[ax1] || 0) * 100);
        g.textAlign = 'right';
        g.textBaseline = 'bottom';
        g.fillText(`PC${ax0 + 1} (${v0}%) →`, W - 10 * dpr, H - 6 * dpr);
        g.textAlign = 'left';
        g.textBaseline = 'top';
        g.fillText(`↑ PC${ax1 + 1} (${v1}%)`, 10 * dpr, 7 * dpr);
        if (!atlas.liveModel) {
            g.textAlign = 'right';
            g.fillStyle = 'rgba(230, 162, 60, 0.6)';
            g.fillText('preview layout · loads exact YuE2 geometry on model ready', W - 10 * dpr, 7 * dpr);
        }

        // 2. Breadcrumb motion trail
        if (trail.length > 1) {
            g.save();
            g.strokeStyle = 'rgba(230, 162, 60, 0.20)';
            g.lineWidth = 1.4 * dpr;
            g.setLineDash([3 * dpr, 4 * dpr]);
            g.beginPath();
            for (let i = 0; i < trail.length; i++) {
                const [tx, ty] = toPx(trail[i][ax0] || 0, trail[i][ax1] || 0);
                if (i === 0) g.moveTo(tx, ty);
                else g.lineTo(tx, ty);
            }
            g.stroke();
            g.restore();
        }

        // 3. Target & gravity tethers to top 3 nearest genres
        const [tx, ty] = toPx(targetCoords[ax0] || 0, targetCoords[ax1] || 0);
        const nb = atlasNeighborhood(atlas, targetCoords, planeAxes, 3);
        const topSet = new Set(nb.map((x) => x.index));

        for (const item of nb) {
            if (item.share < 0.08) continue;
            const [gx, gy] = toPx(item.point.coords[ax0], item.point.coords[ax1]);
            g.strokeStyle = `rgba(${item.point.rgb}, ${(0.14 + item.share * 0.42).toFixed(2)})`;
            g.lineWidth = (1 + item.share * 1.4) * dpr;
            g.beginPath();
            g.moveTo(tx, ty);
            g.lineTo(gx, gy);
            g.stroke();
        }

        // 4. Genre landmarks with collision-free labels
        const fontSize = Math.round(10.5 * dpr);
        g.font = `500 ${fontSize}px "Segoe UI", -apple-system, sans-serif`;
        g.textAlign = 'left';
        g.textBaseline = 'middle';

        const placed = [];
        const lineH = Math.round(12.5 * dpr);
        const margin = 8 * dpr;

        // Place highlighted/snapped/top neighbors first so their labels always win cleanly
        const drawOrder = atlas.points.map((p, i) => i).sort((a, b) => {
            const pa = (atlas.points[a].name === snappedGenre ? 3 : 0) + (a === hoverGenreIdx ? 2 : 0) + (topSet.has(a) ? 1 : 0);
            const pb = (atlas.points[b].name === snappedGenre ? 3 : 0) + (b === hoverGenreIdx ? 2 : 0) + (topSet.has(b) ? 1 : 0);
            return pb - pa;
        });

        for (const i of drawOrder) {
            const p = atlas.points[i];
            const [px, py] = toPx(p.coords[ax0], p.coords[ax1]);
            const matches = !q || p.name.toLowerCase().includes(q) || p.fam.includes(q);
            const isSnapped = p.name === snappedGenre;
            const isHover = i === hoverGenreIdx;
            const isNear = topSet.has(i);
            const alpha = matches ? (isSnapped || isHover ? 1.0 : isNear ? 0.92 : 0.70) : 0.14;

            // Dot halo for snapped/hover/near
            if (isSnapped || isHover || (q && matches)) {
                g.fillStyle = `rgba(${p.rgb}, ${isSnapped ? 0.28 : 0.20})`;
                g.beginPath();
                g.arc(px, py, (isSnapped ? 11 : 8.5) * dpr, 0, Math.PI * 2);
                g.fill();
            }

            // Core dot
            const rDot = (isSnapped ? 4.8 : isHover ? 4.5 : isNear ? 3.8 : 3.1) * dpr;
            g.fillStyle = matches ? p.color : 'rgba(130, 140, 160, 0.3)';
            g.globalAlpha = alpha;
            g.beginPath();
            g.arc(px, py, rDot, 0, Math.PI * 2);
            g.fill();

            // Collision-avoiding label placement (checks right, left, above, below candidates)
            const tw = g.measureText(p.name).width;
            const padOff = (isSnapped ? 17 : 8) * dpr;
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
                if (cx < margin || cx + tw > W - margin || cy < 16 * dpr || cy > H - 16 * dpr) return true;
                for (const r of placed) {
                    if (cx < r.x + r.w + 5 * dpr && r.x < cx + tw + 5 * dpr && Math.abs(cy - r.y) < lineH) return true;
                }
                return false;
            };
            let found = false;
            for (const [cx, cy] of cands) {
                if (!overlaps(cx, cy)) { lx = cx; ly = cy; found = true; break; }
            }
            if (!found) {
                lx = Math.max(margin, Math.min(W - margin - tw, lx));
                ly = Math.max(16 * dpr, Math.min(H - 16 * dpr, ly));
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

            g.fillStyle = isSnapped || isHover ? '#ffffff' : isNear ? '#dfe6f5' : '#96a2bb';
            g.globalAlpha = matches ? (isSnapped || isHover ? 1 : isNear ? 0.92 : 0.76) : 0.16;
            g.fillText(p.name, lx, ly);
            g.globalAlpha = 1;
        }

        // 5. Pinned Track / Prompt Anchor Beacons (◆) directly on the map!
        for (const a of anchors) {
            if (!a.coords) continue;
            const [ax, ay] = toPx(a.coords[ax0] || 0, a.coords[ax1] || 0);
            const active = (a.weight || 0) > 0.01;
            const rad = (7 + (a.weight || 0) * 5) * dpr;

            // Tether to target when active
            if (active) {
                g.save();
                g.strokeStyle = 'rgba(79, 209, 165, 0.35)';
                g.lineWidth = 1.4 * dpr;
                g.setLineDash([4 * dpr, 3 * dpr]);
                g.beginPath();
                g.moveTo(ax, ay); g.lineTo(tx, ty);
                g.stroke();
                g.restore();

                g.strokeStyle = 'rgba(79, 209, 165, 0.45)';
                g.lineWidth = 1.5 * dpr;
                g.beginPath();
                g.arc(ax, ay, rad + 3 * dpr, 0, Math.PI * 2);
                g.stroke();
            }

            // Diamond beacon
            const ds = (hoverAnchorId === a.id ? 7.5 : 6) * dpr;
            g.fillStyle = active ? '#4fd1a5' : '#58627a';
            g.strokeStyle = '#090b10';
            g.lineWidth = 2 * dpr;
            g.beginPath();
            g.moveTo(ax, ay - ds);
            g.lineTo(ax + ds, ay);
            g.lineTo(ax, ay + ds);
            g.lineTo(ax - ds, ay);
            g.closePath();
            g.fill();
            g.stroke();

            // Crisp pill label above the diamond so it never collides with genre text underneath
            const tagTxt = '◆ ' + a.label;
            g.font = `600 ${Math.round(10 * dpr)}px "Segoe UI", sans-serif`;
            const tw = g.measureText(tagTxt).width + 10 * dpr;
            const pxPill = Math.max(6 * dpr, Math.min(W - tw - 6 * dpr, ax - tw / 2));
            const pyPill = Math.max(14 * dpr, ay - ds - 12 * dpr);
            g.fillStyle = 'rgba(12, 16, 22, 0.90)';
            g.strokeStyle = active ? 'rgba(79, 209, 165, 0.65)' : 'rgba(120, 130, 155, 0.35)';
            g.lineWidth = 1 * dpr;
            g.beginPath();
            g.roundRect(pxPill, pyPill - 8 * dpr, tw, 16 * dpr, 6 * dpr);
            g.fill();
            g.stroke();
            g.fillStyle = active ? '#9ff0d3' : '#8a95ad';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(tagTxt, pxPill + tw / 2, pyPill);
        }

        // 6. ON AIR pulsing ring + dashed trajectory toward TARGET
        if (onAirCoords) {
            const [ox, oy] = toPx(onAirCoords[ax0] || 0, onAirCoords[ax1] || 0);
            const distPx = Math.hypot(tx - ox, ty - oy);
            if (distPx > 6 * dpr) {
                g.save();
                g.strokeStyle = 'rgba(79, 209, 165, 0.55)';
                g.lineWidth = 1.8 * dpr;
                g.setLineDash([5 * dpr, 4 * dpr]);
                g.beginPath();
                g.moveTo(ox, oy); g.lineTo(tx, ty);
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

        // 7. TARGET Puck + Morph ETA progress halo
        const puckGlow = g.createRadialGradient(tx, ty, 2 * dpr, tx, ty, 28 * dpr);
        puckGlow.addColorStop(0, 'rgba(230, 162, 60, 0.38)');
        puckGlow.addColorStop(1, 'rgba(230, 162, 60, 0)');
        g.fillStyle = puckGlow;
        g.beginPath();
        g.arc(tx, ty, 28 * dpr, 0, Math.PI * 2);
        g.fill();

        if (etaState && etaState.active) {
            const frac = etaState.totalSec > 0
                ? Math.max(0.06, Math.min(1, 1 - etaState.remainingSec / etaState.totalSec))
                : ((performance.now() * 0.0012) % 1);
            g.strokeStyle = 'rgba(230, 162, 60, 0.25)';
            g.lineWidth = 3 * dpr;
            g.beginPath();
            g.arc(tx, ty, 15 * dpr, 0, Math.PI * 2);
            g.stroke();

            g.strokeStyle = '#f5bc61';
            g.lineWidth = 3 * dpr;
            g.beginPath();
            g.arc(tx, ty, 15 * dpr, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
            g.stroke();

            const etaText = etaState.remainingSec > 0
                ? `${Math.ceil(etaState.remainingSec)}s`
                : (etaState.label || 'updating…');
            g.font = `700 ${Math.round(9.5 * dpr)}px Consolas, monospace`;
            const ew = g.measureText(etaText).width + 10 * dpr;
            const ex = Math.min(W - ew - 6 * dpr, Math.max(6 * dpr, tx - ew / 2));
            const ey = Math.max(12 * dpr, ty - 28 * dpr);
            g.fillStyle = 'rgba(18, 20, 28, 0.92)';
            g.strokeStyle = 'rgba(230, 162, 60, 0.7)';
            g.lineWidth = 1 * dpr;
            g.beginPath();
            g.roundRect(ex, ey - 8 * dpr, ew, 16 * dpr, 8 * dpr);
            g.fill();
            g.stroke();
            g.fillStyle = '#f5bc61';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(etaText, ex + ew / 2, ey);
        }

        const pr = (dragging ? 8.5 : 7) * dpr;
        g.strokeStyle = '#090b10';
        g.lineWidth = 3 * dpr;
        g.beginPath();
        g.arc(tx, ty, pr + 1.5 * dpr, 0, Math.PI * 2);
        g.stroke();

        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(tx, ty, pr, 0, Math.PI * 2);
        g.fill();

        g.strokeStyle = '#e6a23c';
        g.lineWidth = 2.4 * dpr;
        g.beginPath();
        g.arc(tx, ty, pr + 2.5 * dpr, 0, Math.PI * 2);
        g.stroke();

        // 8. Hover preview pill (shows neighborhood blend before clicking!)
        if (hoverPx && !dragging) {
            const [hx, hy] = hoverPx;
            const label = hoverGenreIdx >= 0
                ? `${atlas.points[hoverGenreIdx].name} (click snap · shift+click pin)`
                : (() => {
                    const hc = Float64Array.from(targetCoords);
                    const [c0, c1] = fromPx(hx, hy);
                    hc[ax0] = c0; hc[ax1] = c1;
                    return formatAtlasMix(atlas, hc, null, planeAxes);
                })();
            g.font = `600 ${Math.round(10 * dpr)}px "Segoe UI", sans-serif`;
            const tw = g.measureText(label).width + 14 * dpr;
            let bx = hx + 14 * dpr;
            let by = hy - 22 * dpr;
            if (bx + tw > W - 8 * dpr) bx = hx - tw - 14 * dpr;
            if (by < 14 * dpr) by = hy + 20 * dpr;
            g.fillStyle = 'rgba(14, 16, 22, 0.90)';
            g.strokeStyle = 'rgba(255, 255, 255, 0.16)';
            g.lineWidth = 1 * dpr;
            g.beginPath();
            g.roundRect(bx, by - 9 * dpr, tw, 18 * dpr, 6 * dpr);
            g.fill();
            g.stroke();
            g.fillStyle = '#eef0f6';
            g.textAlign = 'left';
            g.textBaseline = 'middle';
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

    function pushTrail(coords) {
        const copy = Float64Array.from(coords);
        const last = trail[trail.length - 1];
        if (last) {
            const d = Math.hypot(copy[planeAxes[0]] - last[planeAxes[0]], copy[planeAxes[1]] - last[planeAxes[1]]);
            if (d < 0.08) return;
        }
        trail.push(copy);
        while (trail.length > 10) trail.shift();
    }

    function emitChange(isDragging) {
        const mix = atlasNeighborhood(atlas, targetCoords, planeAxes, 3);
        const label = formatAtlasMix(atlas, targetCoords, snappedGenre, planeAxes);
        if (o.onChange) o.onChange({ coords: Array.from(targetCoords), snappedGenre, mix, label, dragging: isDragging });
    }

    function emitCommit() {
        pushTrail(targetCoords);
        const mix = atlasNeighborhood(atlas, targetCoords, planeAxes, 3);
        const label = formatAtlasMix(atlas, targetCoords, snappedGenre, planeAxes);
        draw();
        if (o.onCommit) o.onCommit({ coords: Array.from(targetCoords), snappedGenre, mix, label });
    }

    canvas.addEventListener('pointerdown', (e) => {
        if (!atlas) return;
        if (e.button === 2) {
            const [px, py] = eventPx(e);
            const gi = nearestGenre(px, py);
            if (gi >= 0 && o.onPinGenre) o.onPinGenre(atlas.points[gi]);
            return;
        }
        const [px, py] = eventPx(e);
        const anc = nearestAnchor(px, py);
        if (anc && o.onClickAnchor) {
            o.onClickAnchor(anc);
            return;
        }
        const gi = nearestGenre(px, py);
        if (gi >= 0) {
            if (e.shiftKey && o.onPinGenre) {
                o.onPinGenre(atlas.points[gi]);
                return;
            }
            const p = atlas.points[gi];
            targetCoords = Float64Array.from(p.coords);
            snappedGenre = p.name;
            dragging = false;
            emitChange(false);
            emitCommit();
            return;
        }
        dragging = true;
        snappedGenre = null;
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        const [c0, c1] = fromPx(px, py);
        targetCoords[planeAxes[0]] = c0;
        targetCoords[planeAxes[1]] = c1;
        draw();
        emitChange(true);
    });

    canvas.addEventListener('pointermove', (e) => {
        if (!atlas) return;
        const [px, py] = eventPx(e);
        hoverPx = [px, py];
        if (dragging) {
            snappedGenre = null;
            const [c0, c1] = fromPx(px, py);
            targetCoords[planeAxes[0]] = c0;
            targetCoords[planeAxes[1]] = c1;
            draw();
            emitChange(true);
            return;
        }
        hoverGenreIdx = nearestGenre(px, py);
        const anc = nearestAnchor(px, py);
        hoverAnchorId = anc ? anc.id : null;
        canvas.style.cursor = (hoverGenreIdx >= 0 || hoverAnchorId) ? 'pointer' : 'crosshair';
        draw();
    });

    const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        emitCommit();
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', () => {
        hoverPx = null;
        hoverGenreIdx = -1;
        hoverAnchorId = null;
        draw();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('dblclick', () => {
        if (!atlas) return;
        targetCoords.fill(0);
        snappedGenre = null;
        emitChange(false);
        emitCommit();
    });

    return {
        setAtlas(nextAtlas) {
            atlas = nextAtlas;
            bgKey = '';
            draw();
        },
        setPlane(axes) {
            planeAxes = axes.slice(0, 2);
            bgKey = '';
            draw();
        },
        getPlane() { return planeAxes.slice(); },
        setTarget(coords, snapName) {
            if (coords) {
                targetCoords = Float64Array.from(coords);
                if (targetCoords.length < 8) {
                    const tmp = new Float64Array(8);
                    tmp.set(targetCoords);
                    targetCoords = tmp;
                }
            }
            snappedGenre = snapName || null;
            draw();
        },
        setOnAir(coords) {
            onAirCoords = coords ? Float64Array.from(coords) : null;
        },
        setAnchors(list) {
            anchors = list || [];
            draw();
        },
        setFilter(text) {
            filterText = text || '';
            draw();
        },
        setEta(state) {
            etaState = state || null;
        },
        snapToGenre(name) {
            if (!atlas) return false;
            const p = atlas.points.find((x) => x.name.toLowerCase() === name.toLowerCase())
                || atlas.points.find((x) => x.name.toLowerCase().includes(name.toLowerCase()));
            if (!p) return false;
            targetCoords = Float64Array.from(p.coords);
            snappedGenre = p.name;
            emitChange(false);
            emitCommit();
            return true;
        },
        redraw: draw,
    };
}
