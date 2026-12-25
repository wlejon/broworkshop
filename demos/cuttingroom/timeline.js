// The tracks, drawn: pictures and waves in their clips, and the pointer's work on them.

import { clipOf, end, lengthOf, mediaOf, move, snap, timecode, trackOf, trim } from './edit.js';

export const RULER = 26, GAP = 8;
const EDGE = 6;    // px at a clip's end that take hold of it

/** The px rows of a film's tracks: the top picture first, then the sounds. */
export function rows(film, height) {
    const v = film.tracks.filter((t) => t.kind === 'v').reverse(), a = film.tracks.filter((t) => t.kind === 'a'), h = Math.max(18, Math.floor((height - RULER - GAP) / Math.max(1, v.length + a.length)));
    return [...v.map((t, i) => ({ t, y: RULER + i * h, h })), ...a.map((t, i) => ({ t, y: RULER + GAP + (v.length + i) * h, h }))];
}

/** The loudest of each `step` samples, both ways, for drawing. */
export function peaks(buffer, step = 256) {
    const n = Math.ceil(buffer.length / step), out = new Float32Array(n), chans = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    for (const d of chans) for (let i = 0; i < n; i++) { let top = out[i]; const to = Math.min(d.length, (i + 1) * step); for (let k = i * step; k < to; k++) { const v = d[k] < 0 ? -d[k] : d[k]; if (v > top) top = v; } out[i] = top; }
    let loud = 0; for (let i = 0; i < n; i++) if (out[i] > loud) loud = out[i];
    return { step, data: out, loud, rate: buffer.sampleRate };
}

/** Small picture k of a strip, drawn in a box. */
export const thumb = (g, s, k, x, y, w, h) => g.drawImage(s.image, k % s.across * s.width, Math.floor(k / s.across) * s.height, s.width, s.height, x, y, w, h);

export class Timeline {
    /** `app`: { film, picked: Set, frame(), seek(f), change(label, film, holding), pick(ids), strips: Map, waves: Map } */
    constructor(canvas, app) {
        this.canvas = canvas; this.app = app; this.g = canvas.getContext('2d', { alpha: false }); this.per = 6; this.left = 0; this.dirty = true; this.hover = null; this.line = null;
        new ResizeObserver(() => this.size()).observe(canvas); this.size();
        canvas.addEventListener('pointerdown', (e) => this.down(e)); canvas.addEventListener('pointermove', (e) => { if (!this.held) this.over(e); });
        canvas.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    }
    size() {
        const r = this.canvas.getBoundingClientRect(), d = devicePixelRatio || 1; if (!r.width) return;
        this.w = r.width; this.h = r.height; this.canvas.width = Math.round(r.width * d); this.canvas.height = Math.round(r.height * d); this.d = d; this.dirty = true;
        if (!this.fitted) this.fit();
    }
    /** All of the film in sight. */
    fit() { const n = lengthOf(this.app.film); if (n && this.w) { this.fitted = true; this.per = (this.w - 24) / n; this.left = 0; this.dirty = true; } }
    x(f) { return (f - this.left) * this.per; }
    at(x) { return this.left + x / this.per; }
    zoom(by, x = this.x(this.app.frame())) {
        const f = this.at(x), all = lengthOf(this.app.film) || 1; this.per = Math.max(Math.min(1, (this.w - 24) / all), Math.min(48, this.per * by));
        this.scroll(f - x / this.per);
    }
    scroll(to) { this.left = Math.max(0, Math.min(to, Math.max(0, lengthOf(this.app.film) + 48 / this.per - this.w / this.per))); this.dirty = true; }
    /** Keeps a frame in sight by turning the page. */
    follow(f) { const x = this.x(f); if (x > this.w - 12) this.scroll(f - 24 / this.per); else if (x < 0) this.scroll(f - 24 / this.per); }

    wheel(e) {
        e.preventDefault(); const x = e.clientX - this.canvas.getBoundingClientRect().left;
        if (e.ctrlKey || e.metaKey || e.altKey) this.zoom(Math.exp(-e.deltaY * 0.004), x); else this.scroll(this.left + (e.deltaX || e.deltaY) / this.per);
    }

    find(e) {
        const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (y < RULER) return { ruler: true, x, y };
        const row = rows(this.app.film, this.h).find((o) => y >= o.y && y < o.y + o.h); if (!row) return { x, y };
        const f = this.at(x), reach = EDGE / this.per; let best = null;
        for (const c of row.t.clips) {
            const grip = Math.min(reach, c.len / 4); if (f < c.start || f >= end(c)) continue;
            best = { row, c, side: f < c.start + grip ? 'start' : f > end(c) - grip ? 'end' : null };
        }
        return { x, y, row, ...best };
    }
    over(e) { const h = this.find(e); this.canvas.style.cursor = h.ruler ? 'ew-resize' : h.side ? 'col-resize' : h.c ? 'grab' : 'default'; if (this.hover !== h.c?.id) { this.hover = h.c?.id; this.dirty = true; } }

    down(e) {
        if (e.button) return; const app = this.app, hit = this.find(e); this.canvas.setPointerCapture(e.pointerId); this.canvas.focus?.();
        const drag = (fn, done) => {
            this.held = true;
            const go = (ev) => fn(ev), stop = () => { this.held = false; this.line = null; this.dirty = true; this.canvas.removeEventListener('pointermove', go); done?.(); };
            this.canvas.addEventListener('pointermove', go); this.canvas.addEventListener('pointerup', stop, { once: true });
        };
        const left = this.canvas.getBoundingClientRect().left;
        if (!hit.c) {
            const go = (ev) => { const f = this.at(ev.clientX - left), s = hit.ruler ? snap(app.film, f, 5 / this.per) : null; app.seek(s ?? f); };
            if (!hit.ruler && !e.shiftKey) app.pick([]); go(e); drag(go); return;
        }
        const id = hit.c.id; if (e.shiftKey) { const s = new Set(app.picked); if (!s.delete(id)) s.add(id); app.pick(s); return; }
        if (!app.picked.has(id)) app.pick([id]);
        const was = app.film, ids = new Set(app.picked), reach = 7 / this.per, more = [app.frame()], list = rows(was, this.h), first = list.findIndex((o) => o.t.id === trackOf(was, id).id);
        let moved = false;
        drag((ev) => {
            let by = (ev.clientX - left - hit.x) / this.per; const y = ev.clientY - this.canvas.getBoundingClientRect().top;
            if (!moved && Math.abs(by * this.per) < 3 && Math.abs(y - hit.y) < hit.row.h / 2) return; moved = true; this.line = null;
            const c = hit.c, tryAt = (f) => { const s = ev.altKey ? null : snap(was, f, reach, ids, more); return s === null ? null : s - f; };
            if (hit.side) {
                const edge = hit.side === 'start' ? c.start : end(c), s = tryAt(edge + by); if (s !== null) { by += s; this.line = edge + by; }
                app.change('Trim', trim(was, id, hit.side, Math.round(by)), true); return;
            }
            const a = tryAt(c.start + by), b = tryAt(end(c) + by), s = a === null ? b : b === null ? a : Math.abs(a) <= Math.abs(b) ? a : b;
            if (s !== null) { by += s; this.line = s === a ? c.start + by : end(c) + by; }
            const now = list.findIndex((o) => y < o.y + o.h), to = list[now < 0 ? list.length - 1 : now], down = was.tracks.indexOf(to.t) - was.tracks.indexOf(list[first].t);
            app.change('Move', move(was, ids, Math.round(by), down), true);
        }, () => { if (moved) app.change(null); });
    }

    draw() {
        if (!this.dirty || !this.w) return; this.dirty = false;
        const { g, d, w, h, per, app } = this, film = app.film, fps = film.fps; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#191a1b'; g.fillRect(0, 0, w, h);
        const steps = [1, 5, 10, fps, 2 * fps, 5 * fps, 10 * fps, 30 * fps, 60 * fps], step = steps.find((s) => s * per >= 72) ?? 60 * fps, list = rows(film, h);
        for (const o of list) { g.fillStyle = o.t.kind === 'v' ? '#212325' : '#1e2021'; g.fillRect(0, o.y, w, o.h - 1); }
        g.font = '10.5px "Avenir Next", system-ui, sans-serif'; g.textBaseline = 'middle';
        for (let f = Math.floor(this.left / step) * step; this.x(f) < w; f += step) {
            const x = Math.round(this.x(f)); g.fillStyle = '#2a2d2f'; g.fillRect(x, RULER, 1, h); g.fillStyle = '#5a5e60'; g.fillRect(x, 16, 1, RULER - 16);
            g.fillStyle = '#8d9193'; g.fillText(step < fps ? timecode(f, fps) : timecode(f, fps).slice(0, 5), x + 4, 10);
        }
        const lit = app.lit;
        for (const o of list) for (const c of o.t.clips) { const x0 = this.x(c.start), x1 = this.x(end(c)); if (x1 > 0 && x0 < w) this.clip(o, c, x0, x1, !lit.has(o.t.id)); }
        if (this.line !== null) { g.fillStyle = '#ffd27a'; g.fillRect(Math.round(this.x(this.line)), RULER, 1, h); }
    }

    clip(o, c, x0, x1, dim) {
        const { g, app, w, per } = this, y = o.y, h = o.h - 1, m = mediaOf(app.film, c), hue = o.t.hue, picked = app.picked.has(c.id), a = Math.max(0, x0), b = Math.min(w, x1), fps = app.film.fps;
        g.save(); g.beginPath(); g.rect(a, y, Math.max(1, b - a - 1), h); g.clip(); g.globalAlpha = dim ? 0.35 : 1;
        g.fillStyle = `hsl(${hue} 24% ${o.t.kind === 'v' ? 20 : 23}%)`; g.fillRect(a, y, b - a, h);
        const strip = o.t.kind === 'v' && app.strips.get(c.media), wave = o.t.kind === 'a' && app.waves.get(c.media);
        if (strip) {
            // As many pictures as fit side by side, each of the moment it stands at.
            const tw = Math.max(12, h * strip.width / strip.height);
            for (let i = Math.floor((a - x0) / tw); x0 + i * tw < b; i++) {
                const sec = (c.in + (i * tw + tw / 2) / per) / fps, k = Math.max(0, Math.min(strip.count - 1, Math.floor(sec / (m.length / fps) * strip.count)));
                thumb(g, strip, k, x0 + i * tw, y, tw, h);
            }
        }
        if (wave) {
            const mid = y + h / 2, up = (h / 2 - 1.5) / (wave.loud || 1), each = wave.rate / fps / wave.step; g.fillStyle = `hsl(${hue} 46% 66%)`; g.beginPath();
            const top = []; for (let x = Math.floor(a); x < b; x++) { const p = (c.in + (x - x0) / per) * each, q = Math.max(p + 1, p + each / per); let v = 0; for (let i = Math.max(0, p | 0); i < q && i < wave.data.length; i++) if (wave.data[i] > v) v = wave.data[i]; top.push(Math.max(0.4, v * up * (c.gain ?? 1))); }
            top.forEach((v, i) => g.lineTo(Math.floor(a) + i, mid - v)); for (let i = top.length - 1; i >= 0; i--) g.lineTo(Math.floor(a) + i, mid + top[i]); g.fill();
        }
        g.fillStyle = 'rgba(12,13,14,.62)';
        if (c.fadeIn) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + c.fadeIn * per, y); g.lineTo(x0, y + h); g.fill(); }
        if (c.fadeOut) { g.beginPath(); g.moveTo(x1, y); g.lineTo(x1 - c.fadeOut * per, y); g.lineTo(x1, y + h); g.fill(); }
        g.fillStyle = `hsl(${hue} 52% 58%)`; g.fillRect(x0, y, 2, h);
        g.globalAlpha = 1; g.restore();
        if (picked || this.hover === c.id) { g.strokeStyle = picked ? '#fff' : 'rgba(255,255,255,.4)'; g.lineWidth = picked ? 1.5 : 1; g.strokeRect(x0 + 0.75, y + 0.75, x1 - x0 - 2.5, h - 1.5); }
    }
}
