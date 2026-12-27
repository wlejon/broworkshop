// among.js — the others at the table: a finger to point with, two words, and voices that come from where people stand. The parts are shared
// (lib/together/talk.js); here is only where they are seen and heard in this game. Alone there is nothing of it.
import { Talk, WORDS } from '/lib/together/talk.js';
import { H, W } from './shore.js';
import { COLOURS } from './draw.js';

const SHOWN = 4000, AGAIN = 1500;
export function createAmong(host, { note, heard, back }) {
    const whole = (l) => Array.isArray(l) && l.length < 80 && l.every((v) => Number.isInteger(v) && v >= 0 && v < 72);
    let talk = null, room = null, on = '', told = '', toldAt = 0, sat = null, left = {}, night = 0; const points = new Map(), minds = new Map(), news = new Map(), where = (n, seat) => `${n.phase} ${n.phase === 'wall' ? n.players[seat]?.side ?? 0 : ''}`;
    const show = (seat, q) => { if (![q?.x, q?.y].every(Number.isFinite) || !room.state.night.players[seat]) return; points.set(seat, { x: q.x, y: q.y, on: String(q.on), t: performance.now() }); if (seat !== room.seat) heard('point'); };
    return {
        /** Another room: this computer's own, or a table. */
        at(r) { if (r === room) return; talk?.close(); for (const m of [points, minds, news]) m.clear(); sat = null; told = ''; room = r; talk = new Talk(r, { onpoint: show, note, onsaid: (seat, word, at) => { if (word === 'back') back(seat, at); }, change: () => { for (let i = 0; i < 4; i++) if (i !== r.seat && talk?.word(i) && !on.includes(i)) heard('point'); on = [0, 1, 2, 3].filter((i) => talk?.word(i)).join(); } }); host.append(talk.bar);
            const others = r.onpass; r.onpass = (seat, m) => { others(seat, m); const o = m?.mind; if (o && [o.ids, o.places].every(whole) && (o.sets === undefined || Array.isArray(o.sets) && o.sets.length < 16 && o.sets.every((q) => Array.isArray(q) && Number.isInteger(q[0]) && whole(q[1])))) minds.set(seat, { seat, ids: o.ids, places: o.places, sets: o.sets ?? [], on: String(o.on), t: performance.now() }); }; },
        /** Tells the others what one has in mind at the wall, when it changes and now and then again. */
        mind(o) { if (!talk.voice.with) return; const now = performance.now(), text = JSON.stringify(o); if (now - toldAt < 150 || text === told && (now - toldAt < AGAIN || !o.ids.length)) return; told = text; toldAt = now; room.pass(null, { mind: { ...o, on: where(room.state.night, room.seat) } }); },
        /** What the others have in mind, behind the same wall. */
        minds(n, me) { const now = performance.now(); return [...minds.values()].filter((o) => o.seat !== me && now - o.t < AGAIN * 2.5 && o.on === where(n, me) && room.who[o.seat]); },
        get company() { return !!talk?.voice.with; },
        /** Said to oneself, on sitting down in the middle of a night. */
        welcome(say) { news.set(room.seat, { t: performance.now(), say }); },
        point(x, y) { if (!talk?.voice.with) return; const n = room.state.night, q = { x: Math.round(x), y: Math.round(y), on: where(n, room.seat) }; talk.point(q); show(room.seat, q); },
        /** The name of who sat there tonight and got up before its end. */
        gone: (i) => (room.who[i] ? '' : left[i] ?? ''),
        draw(x, w, h, n, me, names) {
            // Who sits down or gets up is said, also when nobody else is left; a mate goes on for them.
            if (night !== n.seed) { night = n.seed; left = {}; }
            const since = performance.now(); if (sat) room.who.forEach((name, i) => { if (i !== me && !!name !== !!sat[i]) news.set(i, { t: since, say: name ? `+ ${name}` : `− ${sat[i]}` }); });
            room.who.forEach((name, i) => { if (name) left[i] = name; }); sat = [...room.who];
            if (!talk.voice.with && !news.size) return; const k = Math.min(w / W, h / H), own = n.players[me], now = performance.now(); x.setTransform(k, 0, 0, k, (w - W * k) / 2, (h - H * k) / 2); x.font = '600 20px system-ui, sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'center';
            const tag = (t, a, b, col) => { const wide = x.measureText(t).width + 22; a = Math.min(W - wide / 2 - 6, Math.max(wide / 2 + 6, a)); x.beginPath(); x.roundRect(a - wide / 2, b - 17, wide, 34, 9); x.fillStyle = '#0c1820'; x.fill(); x.strokeStyle = col; x.lineWidth = 3; x.stroke(); x.fillStyle = '#fff'; x.fillText(t, a, b + 1); };
            for (const [seat, q] of points) { const age = (now - q.t) / SHOWN; if (age > 1) { points.delete(seat); continue; } if (q.on !== where(n, me)) continue; const c = COLOURS[seat], r = 30 + 14 * Math.abs(Math.sin(age * 12)); for (const [col, l] of [['#0c1820', 9], [c, 5]]) { x.beginPath(); x.arc(q.x, q.y, r, 0, 7); x.strokeStyle = col; x.lineWidth = l; x.stroke(); } tag(seat === me ? 'You' : names[seat] || 'Somebody', q.x, q.y - 62, c); }
            // On the sand words stand over who said them, and voices come from there; at the wall all are near, but for those behind the other one.
            let row = 0; for (const [i, o] of news) if (now - o.t > (i === me ? 11000 : 6000)) news.delete(i); else n.phase === 'run' ? tag(o.say, W / 2, 146 + 40 * row++, COLOURS[i]) : tag(o.say, i === me ? W / 2 : 660 + 200 * i, 58, COLOURS[i]);
            n.players.forEach((p, i) => {
                const word = talk.word(i), speaks = talk.voice.speaks(i); if (word || speaks) { const t = `${i === me ? 'You' : names[i] || 'Somebody'}: ${word ? WORDS[word] : '…'}`; if (n.phase === 'run') tag(t, p.x, p.y - (i === me ? 92 : 130), COLOURS[i]); else tag(t, 660 + 200 * i, 58, COLOURS[i]); }
                if (i !== me && own) { const dx = p.x - own.x, dy = p.y - own.y; talk.voice.place(i, n.phase === 'run' ? { far: Math.min(1, Math.sqrt(dx * dx + dy * dy) / 1300), side: Math.max(-1, Math.min(1, dx / 800)) } : { far: p.side === own.side ? 0 : 0.8, side: 0 }); }
            });
        },
        get points() { return points; }, get talk() { return talk; },
    };
}
