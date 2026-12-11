// walls.js — what hangs on the wall beside the tall clock: an engraving in a
// frame, and a supplier's calendar at this month, its days gone by struck out.
import { board, put } from "/lib/nature/made.js";
import { picture } from "/lib/nature/pictures.js";
import { ROOM } from "/app/shell.js";

const TAU = 2 * Math.PI, LEFT = Math.PI / 2, MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function hangOnWalls(stuff, rnd, today = new Date()) {
    engraving(stuff.place([-ROOM.x, 1.62, 1.12], LEFT), rnd);
    calendar(stuff.place([-ROOM.x, 1.5, 1.68], LEFT), rnd, today);
}

/** A sheet w x h facing +z, its top at y = 0, its lower part curling off the wall by `curl`. */
function sheet(w, h, curl, n = 10) {
    const p = [], uv = [], i = [];
    for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) {
        const u = a / n, v = b / n, low = Math.max(0, v - 0.5);
        p.push((u - 0.5) * w, -v * h, 0.002 + curl * low * low * (0.5 + (u - 0.5) ** 2 * 2));
        uv.push(u, v);
        if (a < n && b < n) { const k = b * (n + 1) + a; i.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
    }
    const m = new Mesh({ positions: new Float32Array(p), uvs: new Float32Array(uv), indices: new Uint32Array(i) });
    m.computeNormals();
    return m;
}

/** Paper gone yellow, darker at its edges, spotted with age. */
function aged(g, S, T, rnd, ground = '#d9cca8') {
    g.fillStyle = ground; g.fillRect(0, 0, S, T);
    const edge = g.createRadialGradient(S / 2, T / 2, Math.min(S, T) * 0.35, S / 2, T / 2, Math.max(S, T) * 0.72);
    edge.addColorStop(0, 'rgba(120, 90, 40, 0)'); edge.addColorStop(1, 'rgba(120, 90, 40, 0.28)');
    g.fillStyle = edge; g.fillRect(0, 0, S, T);
    for (let k = 0; k < 40; k++) { const x = S * rnd(), y = T * rnd(), r = 2 + 9 * rnd(); g.fillStyle = `rgba(130, 90, 40, ${0.05 + 0.1 * rnd()})`; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
}

/** An engraving of a church tower with its clock, under glass in a walnut frame. */
function engraving(here, rnd) {
    const w = 0.34, h = 0.44, art = picture(512, (g, S, T) => {
        aged(g, S, T, rnd, '#ddd2b4');
        g.strokeStyle = g.fillStyle = '#2b2219';
        // (Engraved: every tone is hatching.)
        const hatch = (x0, y0, x1, y1, gap, lean = 0) => { g.lineWidth = 1.7; g.beginPath(); for (let y = y0; y < y1; y += gap) { g.moveTo(x0, y); g.lineTo(x1, y + lean); } g.stroke(); };
        const m = 54, top = 70, foot = T - 120;
        g.lineWidth = 2; g.strokeRect(m, top - 20, S - 2 * m, foot - top + 40);
        // The sky, fine lines; the tower; its spire; the houses at its foot.
        hatch(m, top - 20, S - m, foot - 140, 7);
        const tx = S / 2 - 52, tw = 104, ty = top + 140;
        g.fillStyle = '#ddd2b4'; g.fillRect(tx, ty, tw, foot - ty); g.beginPath(); g.moveTo(tx - 8, ty); g.lineTo(S / 2, top + 6); g.lineTo(tx + tw + 8, ty); g.fill();
        g.lineWidth = 1.4; g.strokeRect(tx, ty, tw, foot - ty); g.beginPath(); g.moveTo(tx - 8, ty); g.lineTo(S / 2, top + 6); g.lineTo(tx + tw + 8, ty); g.closePath(); g.stroke();
        hatch(tx + tw * 0.55, ty + 2, tx + tw, foot, 3.2);
        g.save(); g.beginPath(); g.moveTo(S / 2, top + 6); g.lineTo(tx + tw + 8, ty); g.lineTo(S / 2, ty); g.clip(); hatch(S / 2, top, tx + tw + 8, ty, 3, 4); g.restore();
        // Its clock.
        const cx = S / 2, cy = ty + 70;
        g.fillStyle = '#ddd2b4'; g.beginPath(); g.arc(cx, cy, 30, 0, TAU); g.fill(); g.lineWidth = 1.6; g.stroke(); g.beginPath(); g.arc(cx, cy, 24, 0, TAU); g.stroke();
        for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; g.beginPath(); g.moveTo(cx + 20 * Math.cos(a), cy + 20 * Math.sin(a)); g.lineTo(cx + 24 * Math.cos(a), cy + 24 * Math.sin(a)); g.stroke(); }
        g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + 12, cy - 9); g.moveTo(cx, cy); g.lineTo(cx - 3, cy - 19); g.stroke();
        // Belfry openings, and windows lower down.
        g.fillStyle = '#2b2219';
        for (const x of [tx + 22, tx + tw - 38]) { g.fillRect(x, ty + 16, 16, 30); g.fillRect(x, ty + 130, 14, 36); }
        // Roofs about it.
        for (const [x, w_, hh] of [[m, 120, 70], [m + 96, 70, 46], [S - m - 140, 140, 80], [S - m - 64, 64, 54]]) {
            g.fillStyle = '#ddd2b4'; g.beginPath(); g.moveTo(x, foot); g.lineTo(x, foot - hh); g.lineTo(x + w_ / 2, foot - hh - 34); g.lineTo(x + w_, foot - hh); g.lineTo(x + w_, foot); g.fill();
            g.lineWidth = 1.2; g.stroke(); hatch(x + w_ * 0.5, foot - hh, x + w_, foot, 4);
        }
        hatch(m, foot - 8, S - m, foot + 20, 2.5);
        g.fillStyle = '#2b2219'; g.font = 'italic 21px Georgia, serif'; g.textAlign = 'center';
        g.fillText('Der Uhrturm zu Freiburg', S / 2, foot + 52);
        g.font = '12px Georgia, serif'; g.fillText('nach der Natur gez. u. gest.', S / 2, foot + 74);
    }, 660);
    // The frame: a walnut moulding, mitred, and glass over the mount.
    const f = 0.032, d = 0.022;
    for (const [x, y, bw, bh] of [[0, h / 2 - f / 2, w, f], [0, -h / 2 + f / 2, w, f], [-w / 2 + f / 2, 0, f, h], [w / 2 - f / 2, 0, f, h]]) here.add(board(bw, bh, d, { ease: 0.005 }), 'walnut', { at: [x, y, d / 2] });
    here.picture(sheet(w - 2 * f + 0.004, h - 2 * f + 0.004, 0, 2), art, { position: [0, (h - 2 * f) / 2, 0.006], roughness: 0.85 });
    here.glass(put(board(w - 2 * f, h - 2 * f, 0.002), [0, 0, d - 0.006]), {}, { color: [0.9, 0.95, 0.92, 0.06] });
}

/** A supplier's calendar on a nail: a picture over a pad of months, at this one. */
function calendar(here, rnd, today) {
    const w = 0.25, h = 0.39, month = today.getMonth(), year = today.getFullYear(), first = (new Date(year, month, 1).getDay() + 6) % 7, days = new Date(year, month + 1, 0).getDate();
    const art = picture(512, (g, S, T) => {
        aged(g, S, T, rnd, '#e2d6b6');
        // A printed card: the firm's name over a coloured picture of the hills.
        g.fillStyle = '#5a2a1e'; g.font = 'bold 30px Georgia, serif'; g.textAlign = 'center';
        g.fillText('BRUNNER & SOHN', S / 2, 50);
        g.font = 'italic 17px Georgia, serif'; g.fillText('Uhrenfurnituren · Pforzheim', S / 2, 76);
        const y0 = 96, y1 = 370;
        const sky = g.createLinearGradient(0, y0, 0, y1); sky.addColorStop(0, '#9fb5bd'); sky.addColorStop(1, '#e6d7aa');
        g.fillStyle = sky; g.fillRect(40, y0, S - 80, y1 - y0);
        for (const [y, tall, c, at] of [[0.62, 30, '#7d8d8a', 1], [0.75, 24, '#5d7258', 3], [0.88, 16, '#3e553c', 5]]) {
            g.fillStyle = c; g.beginPath(); g.moveTo(40, y1);
            for (let x = 40; x <= S - 40; x += 6) g.lineTo(x, y0 + (y1 - y0) * y - tall * (Math.sin(x / 50 + at) + 0.6 * Math.sin(x / 21 + 2 * at)));
            g.lineTo(S - 40, y1); g.closePath(); g.fill();
        }
        // Firs, dark, on the nearest hill; a house with a red roof.
        g.fillStyle = '#23331f';
        for (let k = 0; k < 14; k++) { const x = 50 + 30 * k + 8 * rnd(), b = y0 + (y1 - y0) * 0.95, t = 26 + 22 * rnd(); g.beginPath(); g.moveTo(x - 9, b); g.lineTo(x, b - t); g.lineTo(x + 9, b); g.fill(); }
        g.fillStyle = '#efe6cf'; g.fillRect(300, y0 + (y1 - y0) * 0.7, 40, 26); g.fillStyle = '#9a3b26'; g.beginPath(); g.moveTo(294, y0 + (y1 - y0) * 0.7); g.lineTo(320, y0 + (y1 - y0) * 0.7 - 18); g.lineTo(346, y0 + (y1 - y0) * 0.7); g.fill();
        g.strokeStyle = '#5a2a1e'; g.lineWidth = 3; g.strokeRect(40, y0, S - 80, y1 - y0);
        // The pad: the month, the days of the week, the days in their rows.
        const pad = 392;
        g.fillStyle = '#efe7d2'; g.fillRect(36, pad, S - 72, T - pad - 24);
        g.fillStyle = '#2a211a'; g.font = 'bold 34px Georgia, serif'; g.fillText(`${MONTHS[month]} ${year}`, S / 2, pad + 44);
        const col = (S - 100) / 7, row = 46;
        g.font = 'bold 15px Georgia, serif';
        ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach((d, k) => { g.fillStyle = k === 6 ? '#9a2a1e' : '#2a211a'; g.fillText(d, 50 + col * (k + 0.5), pad + 78); });
        g.font = '24px Georgia, serif';
        for (let d = 1; d <= days; d++) {
            const k = first + d - 1, x = 50 + col * (k % 7 + 0.5), y = pad + 116 + row * Math.floor(k / 7);
            g.fillStyle = k % 7 === 6 ? '#9a2a1e' : '#2a211a'; g.fillText(String(d), x, y);
            // (The days gone by, struck out in pencil as each was done; and today ringed.)
            g.strokeStyle = 'rgba(70, 70, 76, 0.85)'; g.lineWidth = 2.2;
            if (d < today.getDate()) { g.beginPath(); g.moveTo(x - 15 + 3 * rnd(), y + 4); g.lineTo(x + 15 - 3 * rnd(), y - 22); g.stroke(); }
            if (d === today.getDate()) { g.beginPath(); g.ellipse(x, y - 8, 20, 17, 0.2, 0, TAU); g.stroke(); }
        }
        // (The months gone by were torn off: their stubs are under the nail.)
        g.fillStyle = '#d8ccab'; for (let k = 0; k < 6; k++) g.fillRect(36 + 20 * rnd(), pad - 6 - k, S - 72 - 30 * rnd(), 2);
    }, 800);
    here.picture(sheet(w, h, 0.035), art, { position: [0, 0, 0], roughness: 0.92, twoSided: true, castsShadow: true });
    // Its nail and the loop of cord it hangs by.
    here.add(board(0.004, 0.004, 0.02), 'iron', { at: [0, 0.035, 0.01] });
    for (const s of [-1, 1]) here.add(board(0.0022, 0.05, 0.0022), 'cord', { at: [s * 0.012, 0.012, 0.004], roll: s * 0.45 });
}
