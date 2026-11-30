// map.js — the city drawn in three layers over one view transform.
//
//   roads    a 2D canvas: the river, then every edge coloured by its ratio
//            (load / capacity), read from the edges table or, while the
//            history slider is back in time, from the timeline's snapshot.
//            Redrawn when the tables sync or the view moves.
//   traffic  a 'kernel' canvas: every vehicle splatted on the GPU straight
//            from the simulation's x / y / kind columns (atomic counts per
//            kind, then one pass that tints and tone-maps them). Nothing is
//            read back; it is redrawn every frame.
//   overlay  a 2D canvas on top: the route, the selection, the probe circle.
//
// View: wheel zooms about the cursor, drag pans, double-click resets.

import { W, H, KINDS, riverY } from "/app/city.js";

const SPLAT_BK = `
@kernel @grid(1)
fn k_clear(g: grid<1>, acc: write_store<u32, 1>) {
    acc[g.x()] = 0u;
}

@kernel @grid(1)
fn k_splat(g: grid<1>, n: i32, vx: read_store<f32, 1>, vy: read_store<f32, 1>, vkind: read_store<i32, 1>,
           acc: rw_store<u32, 1>, pw: i32, ph: i32, ox: f32, oy: f32, sc: f32, rad: i32) {
    let i = g.x() as i32;
    if i >= n { return; }
    let px = ((vx[i] - ox) * sc) as i32;
    let py = ((vy[i] - oy) * sc) as i32;
    let plane = vkind[i] * pw * ph;
    for (var dy = -rad; dy <= rad; dy = dy + 1) {
        for (var dx = -rad; dx <= rad; dx = dx + 1) {
            let x = px + dx;
            let y = py + dy;
            if x >= 0 && y >= 0 && x < pw && y < ph {
                acc.atomic_add(plane + y * pw + x, 1u);
            }
        }
    }
}

@kernel @grid(2)
fn k_tone(g: grid<2>, acc: read_store<u32, 1>, out: write_store<u32, 2>, pw: i32, ph: i32,
          kc: read_store<f32, 1>, gain: f32) {
    let x = g.x() as i32;
    let y = g.y() as i32;
    if x >= pw || y >= ph { return; }
    let p = y * pw + x;
    let P = pw * ph;
    var r = 0.0;
    var gr = 0.0;
    var b = 0.0;
    var n = 0.0;
    for (var k = 0; k < 4; k = k + 1) {
        let c = acc[k * P + p] as f32;
        r += c * kc[k * 3];
        gr += c * kc[k * 3 + 1];
        b += c * kc[k * 3 + 2];
        n += c;
    }
    if n <= 0.0 {
        out[g.x(), g.y()] = 0u;
        return;
    }
    let a = 1.0 - exp(-n * gain);
    let lift = 1.0 + 0.6 * min(n * gain * 0.25, 1.0);
    let ri = (clamp(r / n * lift, 0.0, 1.0) * a * 255.0) as u32;
    let gi = (clamp(gr / n * lift, 0.0, 1.0) * a * 255.0) as u32;
    let bi = (clamp(b / n * lift, 0.0, 1.0) * a * 255.0) as u32;
    let ai = (a * 255.0) as u32;
    out[g.x(), g.y()] = ri | (gi << 8u) | (bi << 16u) | (ai << 24u);
}
`;

function hexRgb(hex) {
    const v = parseInt(hex.slice(1), 16);
    return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255];
}

/** Ratio -> road colour: calm slate, then amber, then red past capacity. */
export function ratioColor(r) {
    if (r < 0.6) return '#2b3646';
    if (r < 1.0) return '#b8962f';
    if (r < 1.6) return '#e8792f';
    return '#ff3d3d';
}

export function createMap(host, city, sim, { onPick, onHover } = {}) {
    // The map keeps the city's aspect inside its column: sized to the column's
    // box (width or height, whichever binds), refitted on resize; the canvases'
    // backing stays at the size it first fitted.
    const wrap = host.parentElement;
    function fit() {
        const aw = wrap.clientWidth, ah = wrap.clientHeight;
        const w = Math.min(aw, ah * W / H);
        host.style.width = `${Math.floor(w)}px`;
        host.style.height = `${Math.floor(w * H / W)}px`;
    }
    fit();
    window.addEventListener('resize', fit);
    const PW = Math.round(host.clientWidth) || 1000;
    const PH = Math.round(PW * H / W);
    const mk = (cls) => {
        const c = document.createElement('canvas');
        c.className = cls;
        c.width = PW; c.height = PH;
        host.appendChild(c);
        return c;
    };
    const roadsC = mk('map-roads'), trafficC = mk('map-traffic'), overC = mk('map-over');
    const roads = roadsC.getContext('2d'), over = overC.getContext('2d');
    const kctx = trafficC.getContext('kernel');

    const mod = bro.kernel.compile(SPLAT_BK, { file: 'table-lab/map.bk' });
    const kClear = mod.kernel('k_clear'), kSplat = mod.kernel('k_splat'), kTone = mod.kernel('k_tone');
    const acc = bro.kernel.createBuffer(PW * PH * 4 * 4);
    const pixels = bro.kernel.createBuffer(PW * PH * 4);
    const kc = bro.kernel.createBuffer(Float32Array.from(KINDS.flatMap((k) => hexRgb(k.color))));

    const base = PW / W;
    const view = { ox: 0, oy: 0, zoom: 1 };
    const map = {
        view, PW, PH, fit,
        roadsDirty: true, overlayDirty: true,
        /** null = live; otherwise a TableSnapshot of the edges table to draw. */
        history: null,
        showTraffic: true,
        route: null,          // { nodes: [...ids] }
        selection: null,      // { kind: 'vehicle' | 'road' | 'node', ... }
        marks: [],            // [{ x, y, label }]
        frame,
        toWorld, toScreen,
        resetView,
    };
    const sc = () => base * view.zoom;
    function toWorld(px, py) { return [view.ox + px / sc(), view.oy + py / sc()]; }
    function toScreen(x, y) { return [(x - view.ox) * sc(), (y - view.oy) * sc()]; }
    function clampView() {
        const vw = W / view.zoom, vh = H / view.zoom;
        view.ox = Math.min(Math.max(view.ox, 0), W - vw);
        view.oy = Math.min(Math.max(view.oy, 0), H - vh);
    }
    function resetView() { view.ox = 0; view.oy = 0; view.zoom = 1; map.roadsDirty = map.overlayDirty = true; }

    // ── input ────────────────────────────────────────────────────────────
    const cssScale = () => PW / host.getBoundingClientRect().width;
    const local = (ev) => {
        const r = host.getBoundingClientRect(), s = cssScale();
        return [(ev.clientX - r.left) * s, (ev.clientY - r.top) * s];
    };
    host.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        const [px, py] = local(ev);
        const [wx, wy] = toWorld(px, py);
        view.zoom = Math.min(Math.max(view.zoom * Math.pow(1.0015, -ev.deltaY), 1), 24);
        view.ox = wx - px / sc(); view.oy = wy - py / sc();
        clampView();
        map.roadsDirty = map.overlayDirty = true;
    }, { passive: false });
    let drag = null;
    host.addEventListener('pointerdown', (ev) => {
        drag = { x: ev.clientX, y: ev.clientY, ox: view.ox, oy: view.oy, moved: false };
        host.setPointerCapture(ev.pointerId);
    });
    host.addEventListener('pointermove', (ev) => {
        if (drag) {
            const s = cssScale() / sc();
            const dx = (ev.clientX - drag.x) * s, dy = (ev.clientY - drag.y) * s;
            if (Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) > 4) drag.moved = true;
            if (drag.moved) {
                view.ox = drag.ox - dx; view.oy = drag.oy - dy;
                clampView();
                map.roadsDirty = map.overlayDirty = true;
            }
        } else if (onHover) {
            onHover(...toWorld(...local(ev)));
        }
    });
    host.addEventListener('pointerup', (ev) => {
        const d = drag; drag = null;
        if (d && !d.moved && onPick) onPick(...toWorld(...local(ev)), ev);
    });
    host.addEventListener('dblclick', () => resetView());

    // ── roads ────────────────────────────────────────────────────────────
    const g = city.gpu;
    function drawRoads() {
        const s = sc();
        roads.fillStyle = '#0d1219';
        roads.fillRect(0, 0, PW, PH);
        // river: a band about its centreline
        roads.beginPath();
        for (let px = 0; px <= PW; px += 4) {
            const [wx] = toWorld(px, 0);
            const [, sy] = toScreen(wx, riverY(wx) - 55);
            px === 0 ? roads.moveTo(px, sy) : roads.lineTo(px, sy);
        }
        for (let px = PW; px >= 0; px -= 4) {
            const [wx] = toWorld(px, 0);
            roads.lineTo(px, toScreen(wx, riverY(wx) + 55)[1]);
        }
        roads.closePath();
        roads.fillStyle = '#12304a';
        roads.fill();

        const src = map.history || city.edges;
        const ratio = src.columnArray('ratio'), closed = src.columnArray('closed');
        const lanes = g.lanes;
        // Batch by colour so a few thousand segments are a handful of strokes.
        const buckets = new Map();
        const [x0, y0] = toWorld(0, 0), [x1, y1] = toWorld(PW, PH);
        for (let e = 0; e < g.E; e++) {
            const a = g.src[e], b = g.dst[e];
            if (a > b && !closed[e]) continue;      // one stroke per two-way street, unless closed
            const ax = g.nodeX[a], ay = g.nodeY[a], bx = g.nodeX[b], by = g.nodeY[b];
            if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) continue;
            const key = closed[e] ? 'closed' : ratioColor(ratio[e]) + '|' + lanes[e];
            let list = buckets.get(key);
            if (!list) buckets.set(key, list = []);
            list.push(ax, ay, bx, by);
        }
        roads.lineCap = 'round';
        for (const [key, list] of buckets) {
            const [color, ln] = key === 'closed' ? ['#ff2bd6', '2'] : key.split('|');
            roads.strokeStyle = color;
            roads.lineWidth = Math.max(0.8, (ln === '2' ? 9 : 5) * s);
            if (key === 'closed') roads.setLineDash([6, 4]); else roads.setLineDash([]);
            roads.beginPath();
            for (let i = 0; i < list.length; i += 4) {
                const [sx, sy] = toScreen(list[i], list[i + 1]), [tx, ty] = toScreen(list[i + 2], list[i + 3]);
                roads.moveTo(sx, sy); roads.lineTo(tx, ty);
            }
            roads.stroke();
        }
        roads.setLineDash([]);
    }

    // ── overlay ──────────────────────────────────────────────────────────
    function drawOverlay() {
        over.clearRect(0, 0, PW, PH);
        if (map.route && map.route.nodes.length > 1) {
            over.lineJoin = 'round'; over.lineCap = 'round';
            for (const [w, c] of [[7, 'rgba(0,0,0,0.6)'], [3.5, '#ffffff']]) {
                over.strokeStyle = c; over.lineWidth = w;
                over.beginPath();
                map.route.nodes.forEach((n, i) => {
                    const [x, y] = toScreen(g.nodeX[n], g.nodeY[n]);
                    i ? over.lineTo(x, y) : over.moveTo(x, y);
                });
                over.stroke();
            }
        }
        for (const m of map.marks) {
            const [x, y] = toScreen(m.x, m.y);
            over.fillStyle = '#ffffff'; over.strokeStyle = '#000';
            over.lineWidth = 2;
            over.beginPath(); over.arc(x, y, 6, 0, Math.PI * 2); over.fill(); over.stroke();
            if (m.label) {
                over.font = '600 12px sans-serif';
                over.fillStyle = '#000'; over.fillText(m.label, x + 9, y + 5);
                over.fillStyle = '#fff'; over.fillText(m.label, x + 8, y + 4);
            }
        }
        const sel = map.selection;
        if (sel && sel.radius) {
            const [x, y] = toScreen(sel.x, sel.y);
            over.strokeStyle = 'rgba(255,255,255,0.7)'; over.lineWidth = 1.5; over.setLineDash([4, 4]);
            over.beginPath(); over.arc(x, y, sel.radius * sc(), 0, Math.PI * 2); over.stroke();
            over.setLineDash([]);
        }
        if (sel && sel.segment) {
            const [ax, ay, bx, by] = sel.segment;
            const [sx, sy] = toScreen(ax, ay), [tx, ty] = toScreen(bx, by);
            over.strokeStyle = '#ffffff'; over.lineWidth = 4;
            over.beginPath(); over.moveTo(sx, sy); over.lineTo(tx, ty); over.stroke();
        }
    }

    // A selected vehicle is followed: its position comes from the table
    // row the inspector re-reads, so the ring sits where the table says.
    function drawSelectionRing() {
        const sel = map.selection;
        if (!sel || sel.kind !== 'vehicle') return;
        const [x, y] = toScreen(sel.x, sel.y);
        over.strokeStyle = '#ffffff'; over.lineWidth = 2.5;
        over.beginPath(); over.arc(x, y, 9, 0, Math.PI * 2); over.stroke();
        over.strokeStyle = 'rgba(255,255,255,0.35)';
        const [tx, ty] = toScreen(sel.tx, sel.ty);
        over.setLineDash([3, 5]);
        over.beginPath(); over.moveTo(x, y); over.lineTo(tx, ty); over.stroke();
        over.setLineDash([]);
        over.beginPath(); over.arc(tx, ty, 4, 0, Math.PI * 2); over.stroke();
    }

    /** Per frame: traffic always, roads and overlay when dirty. */
    function frame() {
        if (map.roadsDirty) { drawRoads(); map.roadsDirty = false; }
        if (map.overlayDirty) { drawOverlay(); drawSelectionRing(); map.overlayDirty = false; }
        kClear.dispatch(PW * PH * 4, acc);
        if (map.showTraffic && !map.history) {
            const rad = view.zoom >= 10 ? 2 : view.zoom >= 4 ? 1 : 0;
            kSplat.dispatch(sim.N, sim.N, sim.col.x, sim.col.y, sim.col.kind, acc, PW, PH, view.ox, view.oy, sc(), rad);
        }
        kTone.dispatch([PW, PH], acc, pixels, PW, PH, kc, view.zoom >= 4 ? 1.2 : 0.8);
        kctx.present(pixels);
    }

    return map;
}
