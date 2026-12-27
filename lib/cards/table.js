// table.js — cards that lie, fan, fly and turn over on a canvas.
//
//   import { createTable, fan } from '/lib/cards/table.js';
//   const table = createTable(canvas, { faces: 52 canvases, back: canvas, ground: (g, w, h) => {} });
//   table.lay([{ id, x, y, turn, up, wide, wait }], { from });     // where every card is to be, the last on top; those left out go away. x, y: the middle, CSS px; turn: radians; wide: px; wait: s before it sets off
//   fan(9, { x: 640, y: 900, radius: 900, wide: 190, step: 0.1 })    // places of a hand held at the bottom, to be given ids
//   table.at(x, y)                                                   // the id of the card seen there, or null
//   table.hold(ids, x, y); table.drop();                             // these go with the pointer; lie where they are laid again
//   table.frame(now)                                                 // draws; true while anything moves
export const fan = (n, { x, y, radius = 900, wide = 180, step = 0.09, raised = null } = {}) => Array.from({ length: n }, (_, i) => { const a = (i - (n - 1) / 2) * step, r = radius + (i === raised ? wide * 0.24 : 0); return { x: x + Math.sin(a) * r, y: y + radius - Math.cos(a) * r, turn: a, wide, up: true }; });

export function createTable(canvas, { faces, back, ratio = 880 / 630, corner = 31 / 630, ground = null, quick = 15 } = {}) {
    const g = canvas.getContext('2d'), cards = new Map(); let order = [], held = null, last = null, W = 0, H = 0, dpr = 1;
    const size = () => { dpr = devicePixelRatio || 1; const w = canvas.clientWidth, h = canvas.clientHeight; if (W !== w || H !== h || canvas.width !== Math.round(w * dpr)) { W = w; H = h; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); } return [W, H]; };
    const shade = { on: false, much: 0 };
    /** `alone`: the last is held up by itself, and the others lie in the dark behind it. */
    function lay(list, { from = null, now = false, alone = false } = {}) {
        shade.on = alone && list.length > 0; const has = new Set(list.map((q) => q.id)); for (const id of [...cards.keys()]) if (!has.has(id)) cards.delete(id); order = list.map((q) => q.id);
        for (const q of list) { const to = { x: q.x, y: q.y, turn: q.turn ?? 0, wide: q.wide, face: q.up ? 1 : 0 }; let c = cards.get(q.id); if (!c) { c = { ...to, ...(from ? { x: from.x, y: from.y, turn: from.turn ?? 0, face: from.up ? 1 : 0, wide: from.wide ?? q.wide } : {}), v: {}, up: 0 }; cards.set(q.id, c); } c.to = to; c.wait = q.wait ?? 0; c.off = Math.hypot(c.x - to.x, c.y - to.y); if (now) { Object.assign(c, to); c.v = {}; c.wait = 0; } }
    }
    const inside = (c, x, y) => { const s = Math.sin(-c.turn), k = Math.cos(-c.turn), dx = x - c.x, dy = y - c.y, u = dx * k - dy * s, v = dx * s + dy * k; return Math.abs(u) < c.wide / 2 && Math.abs(v) < c.wide * ratio / 2; };
    /** (Where a card is going to lie is where it is, for a hand that is quicker than it.) */
    const at = (x, y) => { for (let i = order.length - 1; i >= 0; i--) { const c = cards.get(order[i]); if (inside(c.wait > 0 ? c : c.to, x, y)) return order[i]; } return null; };
    function hold(ids, x, y) { if (!held || held.ids[0] !== ids[0]) { const c = cards.get(ids[0]); held = { ids, dx: ids.map((id) => cards.get(id).to.x - c.to.x), dy: ids.map((id) => cards.get(id).to.y - c.to.y), ox: c.x - x, oy: c.y - y, sway: 0, px: x }; } held.x = x; held.y = y; }
    const drop = () => { const ids = held?.ids ?? []; held = null; return ids; };
    // A large picture drawn small is ragged, so each is kept at halves of its size too, made when first wanted.
    const halves = new Map(), sized = (pic, px) => { let q = pic; while (q.width >= px * 2) { let h = halves.get(q); if (!h) { h = document.createElement('canvas'); h.width = Math.ceil(q.width / 2); h.height = Math.ceil(q.height / 2); h.getContext('2d').drawImage(q, 0, 0, h.width, h.height); halves.set(q, h); } q = h; } return q; };
    // Blurring a shadow for every card in every frame is most of the work of a frame. It has one shape at every width, so it is blurred once for each of a few heights.
    const HEIGHTS = 16, SHADE = 256, shades = []; function shadow(lift) {
        const n = Math.round(Math.max(0, Math.min(1, lift)) * HEIGHTS); if (shades[n]) return shades[n]; const l = n / HEIGHTS, blur = SHADE * (0.03 + 0.12 * l), pad = Math.ceil(blur * 1.6), c = document.createElement('canvas'), tall = SHADE * ratio, away = 4000;
        c.width = SHADE + pad * 2; c.height = Math.ceil(tall) + pad * 2; const s = c.getContext('2d'); s.shadowColor = `rgba(8,14,18,${0.42 - 0.12 * l})`; s.shadowBlur = blur; s.shadowOffsetX = away; s.fillStyle = '#000'; s.beginPath(); s.roundRect(pad - away, pad, SHADE, tall, SHADE * corner); s.fill(); return shades[n] = { pic: c, pad };
    }
    function draw(id, c, lift, alone = true) {
        const w = c.wide, h = w * ratio, open = Math.abs(Math.cos(c.face * Math.PI)), r = w * corner, stand = (x, y) => { g.save(); g.translate(c.x + x, c.y - lift * w * 0.05 + y); g.rotate(c.turn); g.scale(Math.max(0.02, open) * (1 + lift * 0.04), 1 + lift * 0.04); };
        // Its shadow lies on what is under it, down and a little to the right however the card is turned.
        if (alone || lift) { const s = w * (0.012 + 0.07 * lift), { pic, pad } = shadow(lift), k = w / SHADE; stand(s * 0.5, s * 1.6); g.drawImage(pic, -w / 2 - pad * k, -h / 2 - pad * k, pic.width * k, pic.height * k); g.restore(); }
        stand(0, 0);
        g.drawImage(sized(c.face > 0.5 ? faces[id] : back, w * dpr),-w / 2, -h / 2, w, h); g.strokeStyle = 'rgba(20,28,36,0.22)'; g.lineWidth = Math.max(0.5, w * 0.004); g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, r); g.stroke(); g.restore();
    }
    function frame(now) {
        size(); const dt = Math.min(0.034, last === null ? 0.016 : (now - last) / 1000); last = now; let busy = !!held; if (held) { const go = (held.x - held.px) / Math.max(dt, 0.001); held.px = held.x; held.sway += (Math.max(-0.16, Math.min(0.16, go * 0.00016)) - held.sway) * Math.min(1, dt * 12); }
        for (const [id, c] of cards) {
            const k = held ? held.ids.indexOf(id) : -1; if (k >= 0) { const f = Math.min(1, dt * 40); c.x += (held.x + held.ox + held.dx[k] - c.x) * f; c.y += (held.y + held.oy + held.dy[k] - c.y) * f; c.turn = held.sway; c.up += (1 - c.up) * Math.min(1, dt * 14); c.v = {}; continue; }
            if (c.wait > 0) { c.wait -= dt; busy = true; continue; } let far = 0;
            // Each number goes to its place like a thing on a soft spring that does not swing back.
            for (const [e, scale] of [['x', 1], ['y', 1], ['turn', 300], ['wide', 1], ['face', 120]]) { let v = c.v[e] ?? 0; const d = c.to[e] - c[e], w = quick * (e === 'face' ? 0.95 : 1); if (Math.abs(d) * scale < 0.2 && Math.abs(v) * scale < 4) { c[e] = c.to[e]; c.v[e] = 0; continue; } for (let i = 0; i < 2; i++) { v += (w * w * (c.to[e] - c[e]) - 2 * w * v) * dt / 2; c[e] += v * dt / 2; } c.v[e] = v; far = Math.max(far, Math.abs(d) * scale); }
            const lift = Math.min(1, far / 160) * (c.off > 40 ? 0.8 : 0.35); c.up += (lift - c.up) * Math.min(1, dt * 16); if (c.up < 0.004) c.up = 0; if (far || c.up) busy = true;
        }
        g.setTransform(dpr, 0, 0, dpr, 0, 0); if (ground) ground(g, W, H); else g.clearRect(0, 0, W, H); const top = held?.ids ?? [], air = [], one = shade.on ? order.at(-1) : null; let under = null;
        // (In a pile only the lowest throws a shadow, or they would add up to black.)
        for (const id of order) { const c = cards.get(id); if (top.includes(id) || id === one) continue; if (c.up > 0.3) air.push(id); else { draw(id, c, c.up, !under || Math.hypot(under.x - c.x, under.y - c.y) > 2); under = c; } } for (const id of air) draw(id, cards.get(id), cards.get(id).up);
        shade.much += ((shade.on ? 1 : 0) - shade.much) * Math.min(1, dt * 9); if (Math.abs((shade.on ? 1 : 0) - shade.much) > 0.01) busy = true; if (shade.much > 0.01) { g.fillStyle = `rgba(14,26,28,${0.62 * shade.much})`; g.fillRect(0, 0, W, H); } if (one !== null) draw(one, cards.get(one), Math.max(0.5, cards.get(one).up)); for (const id of top) draw(id, cards.get(id), cards.get(id).up); return busy;
    }
    return { lay, at, hold, drop, frame, size, get held() { return held?.ids ?? null; }, place: (id) => cards.get(id) };
}
