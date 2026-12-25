// timeline.js — the tracks on a canvas, and the mouse on them.
//
// Dragging a clip moves it; with Alt it slips (shows another part of its file), with
// Ctrl it slides between its neighbours. An edge trims, with Ctrl it ripples; right on
// the cut between two clips it rolls. The edge being dragged is what the viewer shows.

import { trackDrag } from '/lib/kit/dom.js';
import { edges, endOf, filmLength, findClip, hasSound, joinedTo, keyTimes, kindOf, move, nameOf, rateOf, rippleTrim, roll, setTrack, slide, slip, sourceTime, timecode, transitionsOf, trim } from '/lib/film/index.js';
import { trackName } from './inspector.js';

const HEAD = 118, RULER = 22, HEIGHTS = { picture: 54, sound: 46, captions: 24 }, GAP = 2;
const FILLS = { video: '#2d4a6b', image: '#3a5560', html: '#54467a', scene: '#54467a', canvas: '#54467a', text: '#6b4a75', colour: '#4a4f5c', sound: '#28564a', caption: '#6a5a30', missing: '#5c2230' };

// What a track's own buttons show, 16 px wide.
const ICONS = {
    lock: 'M4 7.500h8v6H4z M5.500 7.500V5a2.500 2.500 0 0 1 5 0v2.500', open: 'M4 7.500h8v6H4z M5.500 7.500V5a2.500 2.500 0 0 1 4.800-1',
    seen: 'M1.500 8C3.500 4.800 5.700 3.500 8 3.500S12.500 4.800 14.500 8C12.500 11.200 10.300 12.500 8 12.500S3.500 11.200 1.500 8z M10 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0z', unseen: 'M1.500 8C3.500 4.800 5.700 3.500 8 3.500S12.500 4.800 14.500 8C12.500 11.200 10.300 12.500 8 12.500S3.500 11.200 1.500 8z M3 14 13 2',
    heard: 'M2.500 6v4H5l3.500 3V3L5 6z M11 5.500a3.500 3.500 0 0 1 0 5 M13 3.500a6.400 6.400 0 0 1 0 9', unheard: 'M2.500 6v4H5l3.500 3V3L5 6z M11 6l4 4 M15 6l-4 4',
};
const SAYS = { off: (t) => (t.kind === 'sound' ? (t.muted ? 'Let it be heard' : 'Mute') : t.hidden ? 'Show' : 'Hide'), lock: (t) => (t.locked ? 'Unlock' : 'Lock') };

export class Timeline {
    constructor(app, host, canvas) {
        this.app = app;
        this.host = host;
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.zoom = 4;
        this.scroll = 0;
        this.down = 0;
        this.guide = null;
        this.asked = false;
        canvas.addEventListener('mousedown', (e) => this.press(e));
        canvas.addEventListener('mousemove', (e) => { if (!this.dragging) canvas.style.cursor = this.cursorAt(e); });
        canvas.addEventListener('contextmenu', (e) => this.contextMenu(e));
        host.addEventListener('wheel', (e) => {
            e.preventDefault();
            const by = e.deltaY || e.deltaX;
            if (e.ctrlKey) this.zoomBy(by < 0 ? 1.2 : 1 / 1.2, this.frameAt(e.clientX));
            else if (e.shiftKey || !e.deltaY) this.scrollTo(this.scroll + Math.sign(by) * 90 / this.zoom);
            else if (this.tall() > this.height) { this.down = Math.max(0, Math.min(this.tall() - this.height, this.down + Math.sign(by) * 40)); this.draw(); }
            else this.scrollTo(this.scroll + Math.sign(by) * 90 / this.zoom);
        }, { passive: false });
    }

    layout() {
        this.width = this.host.clientWidth;
        this.height = this.host.clientHeight;
        const k = window.devicePixelRatio || 1;
        this.canvas.width = Math.round(this.width * k);
        this.canvas.height = Math.round(this.height * k);
        this.canvas.style.width = this.width + 'px';
        this.canvas.style.height = this.height + 'px';
        this.k = k;
        this.draw();
    }

    // ── Places ──────────────────────────────────────────────────────────────

    /** The tracks from the top down: pictures as they lie over one another, sound under them. */
    rows() {
        const all = this.app.film.tracks, list = [...all.filter((t) => t.kind !== 'sound').reverse(), ...all.filter((t) => t.kind === 'sound').reverse()];
        let y = RULER - this.down;
        return list.map((track) => { const r = { track, y, h: HEIGHTS[track.kind] }; y += r.h + GAP; return r; });
    }

    tall() { return this.app.film.tracks.reduce((n, t) => n + HEIGHTS[t.kind] + GAP, RULER + 10); }

    x(frame) { return HEAD + (frame - this.scroll) * this.zoom; }

    frameAt(clientX) { return (clientX - this.canvas.getBoundingClientRect().left - HEAD) / this.zoom + this.scroll; }

    /** Where a clip is on the page: { left, top, width, height }. */
    boxOf(id) {
        const r = this.rows().find((x) => x.track.clips.some((c) => c.id === id)), at = this.canvas.getBoundingClientRect();
        if (!r) return null;
        const { clip } = findClip(this.app.film, id);
        return { left: at.left + this.x(clip.at), top: at.top + r.y, width: clip.len * this.zoom, height: r.h };
    }

    scrollTo(frame) {
        this.scroll = Math.max(0, frame);
        this.draw();
        this.app.inspector.show();
    }

    zoomBy(by, about = this.app.player.frame) {
        const x = (about - this.scroll) * this.zoom;
        this.zoom = Math.max(0.01, Math.min(40, this.zoom * by));
        this.scrollTo(about - x / this.zoom);
    }

    fit() {
        this.zoom = Math.max(0.01, Math.min(12, (this.width - HEAD - 40) / Math.max(50, filmLength(this.app.film))));
        this.scrollTo(0);
    }

    /** Scroll so that a frame is seen. */
    reveal(frame) {
        const wide = (this.width - HEAD) / this.zoom;
        if (frame < this.scroll) this.scrollTo(frame - wide * 0.1);
        else if (frame > this.scroll + wide * 0.97) this.scrollTo(frame - wide * 0.1);
        else this.draw();
    }

    /** The track and frame at a point of the page, for what is dropped there. */
    spot(clientX, clientY) {
        const y = clientY - this.canvas.getBoundingClientRect().top, r = this.rows().find((x) => y >= x.y && y < x.y + x.h);
        return { track: r ? r.track.id : null, at: Math.max(0, this.snapped(this.frameAt(clientX), new Set(), [0], this.app.player.frame)) };
    }

    hit(e) {
        const at = this.canvas.getBoundingClientRect(), x = e.clientX - at.left, y = e.clientY - at.top;
        if (y < RULER) return { part: x < HEAD ? 'none' : 'ruler' };
        const r = this.rows().find((q) => y >= q.y && y < q.y + q.h);
        if (!r) return { part: 'none' };
        const { track } = r;
        if (x < HEAD) return { part: 'head', track, button: x > HEAD - 26 ? 'off' : x > HEAD - 48 ? 'lock' : null };
        for (let i = track.clips.length - 1; i >= 0; i--) {
            const c = track.clips[i], a = this.x(c.at), b = this.x(endOf(c)), near = Math.min(8, (b - a) / 4);
            if (x < a - 3 || x > b + 1) continue;
            if (joinedTo(track.clips, i) && Math.abs(x - a) <= 3) return { part: 'cut', track, clip: c };
            if (x < a) continue;
            return { part: x - a < near ? 'headEdge' : b - x < near ? 'tailEdge' : 'clip', track, clip: c };
        }
        return { part: 'empty', track };
    }

    cursorAt(e) {
        const { part, track, button } = this.hit(e);
        this.canvas.title = part === 'head' && button ? SAYS[button](track) : '';
        if (button) return 'pointer';
        if (track && track.locked && part !== 'head') return 'default';
        return { cut: 'col-resize', headEdge: 'w-resize', tailEdge: 'e-resize', clip: e.altKey ? 'ew-resize' : 'grab', head: 'default', ruler: 'pointer' }[part] || 'default';
    }

    /** A frame drawn to the nearest edge, marker, or the playhead if it is given, within 8 pixels; whole. */
    snapped(frame, but, more = [0], playhead = null) {
        this.guide = null;
        const { app } = this;
        if (app.prefs.data.snap) {
            const spots = [...edges(app.base || app.film, { but }), ...app.film.markers.map((m) => m.at)];
            if (playhead !== null) spots.push(playhead);
            let best = 8 / this.zoom, to = null;
            for (const s of spots) for (const m of more) { const d = Math.abs(frame + m - s); if (d < best) { best = d; to = s - m; this.guide = s; } }
            if (to !== null) return to;
        }
        return Math.round(frame);
    }

    // ── The mouse ───────────────────────────────────────────────────────────

    press(e) {
        const { app } = this, hit = this.hit(e);
        this.host.focus();
        if (e.button !== 0) return;
        e.preventDefault();
        if (hit.part === 'ruler') { this.scrub(e); return; }
        if (hit.part === 'head') { this.pressHead(hit); return; }
        if (hit.part === 'none' || hit.part === 'empty') { this.sweep(e); return; }
        const { clip, track, part } = hit;
        if (e.shiftKey) {
            const next = new Set(app.selection);
            if (next.has(clip.id)) next.delete(clip.id); else next.add(clip.id);
            app.select(next);
            return;
        }
        if (!app.selection.has(clip.id)) app.select([clip.id]);
        if (track.locked) return;
        this.drag(e, clip, part);
    }

    drag(e, clip, part) {
        const { app } = this, film = app.film, from = this.frameAt(e.clientX), startY = e.clientY, shown = app.player.frame, { id } = clip, ids = [...app.selection];
        const fixed = part === 'tailEdge' ? endOf(clip) : clip.at, but = new Set(part === 'clip' && !e.altKey && !e.ctrlKey ? ids : [id]), alt = e.altKey, ctrl = e.ctrlKey || e.metaKey;
        const tracks = this.rows().filter((r) => r.track.kind === findClip(film, id).track.kind);
        let moved = false, last = film;
        this.dragging = true;
        const go = (m) => {
            const by = this.frameAt(m.clientX) - from;
            if (!moved && Math.abs(m.clientX - e.clientX) < 3 && Math.abs(m.clientY - startY) < 6) return;
            moved = true;
            if (part === 'clip') {
                if (alt) last = slip(film, id, -Math.round(by));
                else if (ctrl) last = slide(film, id, this.snapped(clip.at + by, but, [0, clip.len], shown) - clip.at);
                else {
                    const y = m.clientY - this.canvas.getBoundingClientRect().top, own = tracks.findIndex((r) => r.track.clips.some((c) => c.id === id)), over = tracks.findIndex((r) => y >= r.y && y < r.y + r.h);
                    last = move(film, ids, { by: this.snapped(clip.at + by, but, [0, clip.len], shown) - clip.at, tracks: over < 0 ? 0 : own - over });
                }
            } else {
                const to = this.snapped(fixed + by, but, [0], shown) - fixed;
                if (part === 'cut') last = roll(film, id, to);
                else last = (ctrl ? rippleTrim : trim)(film, id, part === 'headEdge' ? 'head' : 'tail', to);
            }
            // At the frame of what is being moved, for the eye to cut by.
            const now = findClip(last, id).clip;
            app.preview(last, part === 'tailEdge' ? endOf(now) - 1 : part === 'clip' && !alt ? shown : now.at);
        };
        const end = (keep) => {
            stop();
            window.removeEventListener('keydown', escape, true);
            this.dragging = false;
            this.guide = null;
            app.player.frame = shown;
            if (keep && moved) app.edit(last); else app.cancel();
            // A click on one of several chooses that one.
            if (keep && !moved && ids.length > 1) app.select([id]);
            app.redraw();
        };
        const escape = (k) => { if (k.key === 'Escape') { k.stopPropagation(); k.preventDefault(); end(false); } };
        const stop = trackDrag(go, () => end(true));
        window.addEventListener('keydown', escape, true);
    }

    scrub(e) {
        const { app } = this, go = (m) => { app.player.seek(Math.max(0, this.snapped(this.frameAt(m.clientX), new Set()))); };
        app.player.pause();
        this.dragging = true;
        go(e);
        trackDrag(go, () => { this.dragging = false; this.guide = null; app.redraw(); });
    }

    // Everything that a box drawn over the tracks touches.
    sweep(e) {
        const { app } = this, at = this.canvas.getBoundingClientRect(), x0 = this.frameAt(e.clientX), y0 = e.clientY - at.top, kept = e.shiftKey ? [...app.selection] : [];
        if (!e.shiftKey) app.select([]);
        this.dragging = true;
        trackDrag((m) => {
            const x1 = this.frameAt(m.clientX), y1 = m.clientY - at.top, [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, d] = [Math.min(y0, y1), Math.max(y0, y1)];
            this.box = [a, c, b, d];
            app.select(kept.concat(this.rows().filter((r) => r.y < d && r.y + r.h > c).flatMap((r) => r.track.clips.filter((q) => q.at < b && endOf(q) > a).map((q) => q.id))));
        }, () => { this.box = null; this.dragging = false; app.redraw(); });
    }

    pressHead({ track, button }) {
        const { app } = this, set = (change) => app.edit(setTrack(app.film, track.id, change));
        if (button === 'off') set(track.kind === 'sound' ? { muted: track.muted ? undefined : true } : { hidden: track.hidden ? undefined : true });
        else if (button === 'lock') set({ locked: track.locked ? undefined : true });
        else app.inspector.track(track.id);
    }

    contextMenu(e) {
        const { app } = this, hit = this.hit(e);
        e.preventDefault();
        if (hit.clip) {
            if (!app.selection.has(hit.clip.id)) app.select([hit.clip.id]);
            app.menu(e.clientX, e.clientY, ['split', 'speed', 'duplicate', null, 'fadeOut', 'detach', 'silence', 'scenes', null, 'lift', 'extract']);
        } else app.menu(e.clientX, e.clientY, ['paste', 'title', 'import', null, 'closeGap', 'addPictures', 'addSound']);
    }

    // ── Drawing ─────────────────────────────────────────────────────────────

    /** Draw it all again before the next frame is shown. */
    draw() {
        if (this.asked || !this.width) return;
        this.asked = true;
        requestAnimationFrame(() => { this.asked = false; this.paint(); });
    }

    paint() {
        const { ctx, app, width: W, height: H } = this, { film } = app, empty = !filmLength(film);
        ctx.setTransform(this.k, 0, 0, this.k, 0, 0);
        ctx.fillStyle = '#1a1c22';
        ctx.fillRect(0, 0, W, H);
        ctx.textBaseline = 'middle';
        for (const r of this.rows()) {
            if (r.y > H || r.y + r.h < RULER) continue;
            ctx.fillStyle = '#16181d';
            ctx.fillRect(HEAD, r.y, W - HEAD, r.h);
            ctx.save();
            ctx.beginPath();
            ctx.rect(HEAD, Math.max(RULER, r.y), W - HEAD, r.h);
            ctx.clip();
            ctx.globalAlpha = r.track.muted || r.track.hidden ? 0.35 : 1;
            if (empty && r.track === film.tracks.find((t) => t.kind === r.track.kind)) { ctx.font = '13px system-ui, sans-serif'; ctx.fillStyle = '#7d8596'; ctx.fillText(r.track.kind === 'sound' ? 'Music and sound go here' : 'Videos and pictures go here', HEAD + 14, r.y + r.h / 2); }
            r.track.clips.forEach((c) => { if (this.x(endOf(c)) > HEAD && this.x(c.at) < W) this.clip(r, c); });
            for (const t of transitionsOf(r.track)) this.transition(r, t);
            ctx.restore();
            this.head(r);
        }
        this.ruler();
        for (const m of film.markers) this.line(m.at, m.name === 'beat' ? 'rgba(255,207,92,0.28)' : '#ffcf5c', m.name === 'beat' ? RULER : 12);
        if (app.checked === film) for (const f of app.findings || []) if (f.severity !== 'note') { ctx.fillStyle = '#ff6276'; const x = this.x(f.at); if (x >= HEAD) ctx.fillRect(x, RULER - 3, Math.max(3, Math.min(f.len, filmLength(film)) * this.zoom), 3); }
        if (this.guide !== null) this.line(this.guide, '#6fb7ff', 0);
        this.line(app.player.frame, '#ffffff', 0);
        if (this.box) { ctx.strokeStyle = '#6fb7ff'; ctx.lineWidth = 1; const [a, c, b, d] = this.box; ctx.strokeRect(this.x(a), c, (b - a) * this.zoom, d - c); }
    }

    line(frame, colour, top) {
        const x = Math.round(this.x(frame));
        if (x < HEAD || x > this.width) return;
        this.ctx.fillStyle = colour;
        this.ctx.fillRect(x, top, 1, this.height - top);
    }

    ruler() {
        const { ctx, width: W } = this, { film } = this.app, rate = rateOf(film);
        ctx.fillStyle = '#23262e';
        ctx.fillRect(0, 0, W, RULER);
        ctx.font = '11px ui-monospace, Consolas, monospace';
        const steps = [1, 5, 10, rate / 2, rate, 2 * rate, 5 * rate, 10 * rate, 30 * rate, 60 * rate, 300 * rate, 600 * rate, 3600 * rate].map(Math.round), step = steps.find((s) => s * this.zoom >= 76) || steps[steps.length - 1];
        for (let f = Math.floor(this.scroll / step) * step; this.x(f) < W; f += step) {
            const x = this.x(f);
            if (x < HEAD) continue;
            ctx.fillStyle = '#4a5060';
            ctx.fillRect(x, RULER - 7, 1, 7);
            ctx.fillStyle = '#8d95a5';
            // Whole seconds are said without their frames.
            ctx.fillText(step >= Math.round(rate) ? timecode(film, f).replace(/:\d\d$/, '').replace(/^0/, '') : timecode(film, f), x + 4, 10);
        }
        ctx.fillStyle = '#23262e';
        ctx.fillRect(0, 0, HEAD, RULER);
    }

    head({ track, y, h }) {
        const { ctx } = this, off = track.muted || track.hidden, name = trackName(this.app.film, track);
        const icon = (which, x, colour) => { ctx.save(); ctx.translate(x, y + h / 2 - 8); ctx.strokeStyle = colour; ctx.lineWidth = 1.3; ctx.stroke(new Path2D(ICONS[which])); ctx.restore(); };
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, RULER, HEAD, this.height);
        ctx.clip();
        ctx.fillStyle = '#23262e';
        ctx.fillRect(0, y, HEAD - 2, h);
        ctx.font = '12px system-ui, sans-serif';
        ctx.fillStyle = '#c9cedb';
        ctx.fillText(name.length > 9 ? name.slice(0, 8) + '…' : name, 10, y + h / 2);
        icon(track.locked ? 'lock' : 'open', HEAD - 45, track.locked ? '#ffcf5c' : '#6f7686');
        icon(track.kind === 'sound' ? (off ? 'unheard' : 'heard') : off ? 'unseen' : 'seen', HEAD - 23, off ? '#ff6276' : '#99a1b1');
        ctx.restore();
    }

    clip({ track, y, h }, c) {
        const { ctx, app } = this, { film } = app, x = this.x(c.at), w = Math.max(1, c.len * this.zoom - 1), kind = kindOf(film, track, c), m = film.media[c.media], on = app.selection.has(c.id);
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, y + 1, w, h - 2, Math.min(4, w / 2));
        ctx.fillStyle = FILLS[kind] || FILLS.missing;
        ctx.fill();
        ctx.clip();
        const sound = hasSound(film, track, c), wave = sound ? (kind === 'sound' ? h - 16 : 14) : 0;
        if (kind === 'video' || kind === 'image') this.strip(c, m, x, y + 1, w, h - 2 - wave);
        if (kind === 'colour') { ctx.fillStyle = typeof c.colour === 'string' ? c.colour : '#888'; ctx.fillRect(x, y + 18, w, h - 20); }
        if (sound) this.wave(c, m, x, y + h - 1 - wave, w, wave);
        if (w > 26) {
            ctx.font = '11px system-ui, sans-serif';
            const name = nameOf(film, c) + (typeof c.speed === 'number' && c.speed !== 1 ? `  ${c.speed}×` : c.speed ? '  ⤳' : ''), at = Math.max(x, HEAD) + 5;
            ctx.fillStyle = 'rgba(0,0,0,0.55)';
            if (kind === 'video' || kind === 'image') ctx.fillRect(at - 5, y + 1, Math.min(w, ctx.measureText(name).width + 10), 15);
            ctx.fillStyle = '#eef1f7';
            ctx.fillText(name, at, y + (h < 30 ? h / 2 : 9));
        }
        ctx.fillStyle = '#ffcf5c';
        if (on) for (const t of keyTimes(c)) if (t >= 0 && t <= c.len) { const kx = x + t * this.zoom; ctx.beginPath(); ctx.moveTo(kx, y + h - 9); ctx.lineTo(kx + 4, y + h - 5); ctx.lineTo(kx, y + h - 1); ctx.lineTo(kx - 4, y + h - 5); ctx.fill(); }
        ctx.restore();
        if (on) { ctx.strokeStyle = '#6fb7ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x + 1, y + 2, Math.max(1, w - 2), h - 4, Math.min(4, w / 2)); ctx.stroke(); }
    }

    // A picture for every width of one, each from about the time it stands at.
    strip(c, m, x, y, w, h) {
        const s = this.app.look(m, 'strip');
        if (!s && this.app.waits(m, 'strip') && w > 130) { this.ctx.font = '11px system-ui, sans-serif'; this.ctx.fillStyle = '#9fb0cc'; this.ctx.fillText('Reading…', Math.max(x, HEAD) + 5, y + h / 2 + 7); }
        if (!s || !s.count || h < 8) return;
        const wide = s.width * h / s.height, from = Math.max(0, Math.floor((HEAD - x) / wide)), to = Math.min(Math.ceil(w / wide), Math.ceil((this.width - x) / wide));
        for (let i = from; i < to; i++) {
            const t = sourceTime(this.app.film, c, Math.min(c.len - 1, i * wide / this.zoom));
            let best = 0;
            for (let k = 1; k < s.count; k++) if (Math.abs(s.times[k] - t) < Math.abs(s.times[best] - t)) best = k;
            this.ctx.drawImage(s.image, best * s.width, 0, s.width, s.height, x + i * wide, y, wide, h);
        }
    }

    wave(c, m, x, y, w, h) {
        const p = this.app.look(m, 'wave'), { ctx } = this;
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(x, y, w, h);
        if (!p) return;
        const n = p.min.length, rate = n / p.duration, gain = 10 ** ((typeof c.gain === 'number' ? c.gain : 0) / 20);
        ctx.fillStyle = '#7fd6bb';
        for (let i = Math.max(0, Math.floor(HEAD - x)); i < w && x + i < this.width; i++) {
            const a = sourceTime(this.app.film, c, i / this.zoom) * rate, b = sourceTime(this.app.film, c, (i + 1) / this.zoom) * rate;
            let lo = 0, hi = 0;
            for (let k = Math.max(0, Math.floor(Math.min(a, b))), end = Math.min(n, Math.max(k + 1, Math.ceil(Math.max(a, b)))); k < end; k++) { if (p.min[k] < lo) lo = p.min[k]; if (p.max[k] > hi) hi = p.max[k]; }
            const top = y + h / 2 - Math.min(1, hi * gain) * h / 2, low = y + h / 2 - Math.max(-1, lo * gain) * h / 2;
            ctx.fillRect(x + i, top, 1, Math.max(1, low - top));
        }
    }

    transition({ y, h }, t) {
        const { ctx } = this, a = this.x(t.from), b = this.x(t.to);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(a, y + 1, b - a, h - 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (t.b) { ctx.moveTo(a, y + h - 1); ctx.lineTo(b, y + 1); }
        if (t.a) { ctx.moveTo(a, y + 1); ctx.lineTo(b, y + h - 1); }
        ctx.stroke();
    }
}
