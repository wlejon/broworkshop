// inspector.js — what a clip is like, in a small panel by the clip itself.
//
// Drag a name sideways to change its number, or type one; twice on the name puts it back.
// The diamond puts a key where the playhead is, or takes it away.

import { asButton, clear, h, trackDrag } from '/lib/kit/dom.js';
import { DEFAULTS, EASES, MOVES, TEXT_STYLE, TRANSITIONS, cropClip, evaluate, findClip, getAt, hasSound, isKeyed, isTimed, joinedTo, key, kindOf, parseCube, rateOf, retime, setAt, setClip, setEnter, setLeave, setTrack, valueAt } from '/lib/film/index.js';
import { curvePad, wheel } from './pads.js';

const CURVES = [['all', 'All', '#e4e7ee'], ['r', 'Red', '#ff7b7b'], ['g', 'Green', '#7fd98a'], ['b', 'Blue', '#7fb2ff']], SIDES = ['left', 'top', 'right', 'bottom'];

// [name, path, what it is with nothing said, a pixel of dragging, shown times, digits, least, most]
const PLACE = [['Across', 'x', 0, 0.001, 100, 1], ['Down', 'y', 0, 0.001, 100, 1], ['Scale', 'scale', 1, 0.005, 100, 1, 0.01], ['Turn', 'rotate', 0, 0.5, 1, 1], ['Opacity', 'opacity', 1, 0.005, 100, 0, 0, 1], ['Blur', 'blur', 0, 0.0005, 100, 2, 0]];
const LIGHT = [['Exposure', 'grade.exposure', 0, 0.01, 1, 2], ['Warmth', 'grade.temperature', 0, 0.5, 1, 0, -100, 100], ['Tint', 'grade.tint', 0, 0.5, 1, 0, -100, 100], ['Contrast', 'grade.contrast', 1, 0.005, 100, 0, 0], ['Saturation', 'grade.saturation', 1, 0.005, 100, 0, 0], ['Vibrance', 'grade.vibrance', 0, 0.005, 100, 0, -1]];
const SOUND = [['Gain, dB', 'gain', 0, 0.1, 1, 1, -96, 24], ['Left to right', 'pan', 0, 0.01, 100, 0, -1, 1]];
const LETTERS = [['Size', 'style.size', TEXT_STYLE.size, 0.0005, 100, 1, 0.005], ['Weight', 'style.weight', TEXT_STYLE.weight, 5, 1, 0, 100, 900], ['Spacing', 'style.tracking', 0, 0.002, 100, 0], ['Width', 'style.width', TEXT_STYLE.width, 0.002, 100, 0, 0.05]];

export class Inspector {
    constructor(app, host) {
        this.app = app;
        this.el = h('div#inspector', { hidden: true });
        this.tab = 'Place';
        this.curve = 'all';
        this.shown = '';
        host.append(this.el);
        this.el.addEventListener('mousedown', (e) => e.stopPropagation());
    }

    /** Show it for the one chosen clip, by it; or not at all. */
    show() {
        if (this.trackId) return;
        const { app, el } = this, id = app.selection.size === 1 ? [...app.selection][0] : null, box = id && app.prefs.data.inspector ? app.timeline.boxOf(id) : null;
        if (!box || app.timeline.dragging) { el.hidden = true; this.shown = ''; return; }
        const { track, clip } = findClip(app.film, id);
        this.id = id;
        el.hidden = false;
        // While a field here is what changes it, that field stays as it is.
        if (!(this.holding || el.contains(document.activeElement)) || this.shown !== id + this.tab) this.fill(track, clip);
        this.shown = id + this.tab;
        this.stand(box);
    }

    // Over the timeline, by the clip, and never off the window.
    stand(box) {
        const { el } = this, x = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, box.left)), top = this.app.timeline.canvas.getBoundingClientRect().top;
        el.style.left = x + 'px';
        el.style.top = Math.max(8, top - el.offsetHeight - 44) + 'px';
    }

    get clip() { return findClip(this.app.film, this.id).clip; }
    get local() { return this.app.player.frame - this.clip.at; }

    fill(track, clip) {
        const { film } = this.app, kind = kindOf(film, track, clip), tabs = {};
        if (kind === 'text') tabs.Text = () => this.text(clip);
        if (kind === 'caption') tabs.Text = () => [this.area(clip)];
        if (track.kind === 'picture') tabs.Place = () => [...PLACE.map((f) => this.number(clip, ...f)), kind === 'text' || kind === 'colour' ? null : this.crop(clip), kind === 'text' || kind === 'colour' ? null : this.choice('Fit', ['contain', 'cover', 'fill', 'none'], clip.fit || DEFAULTS.fit, (v) => ({ fit: v })), this.choice('Blend', ['normal', 'add', 'multiply', 'screen', 'overlay', 'soft-light'], clip.blend || 'normal', (v) => ({ blend: v })), kind === 'colour' ? this.colour('Colour', clip.colour || '#000000', (v) => ({ colour: v })) : null];
        if (track.kind === 'picture' && kind !== 'text' && kind !== 'colour') tabs.Colour = () => this.grade(clip);
        if (isTimed(film, clip)) tabs.Time = () => this.time(clip);
        if (hasSound(film, track, clip)) tabs.Sound = () => [...SOUND.map((f) => this.number(clip, ...f)), this.frames('Fade in', clip.fadeIn, (n) => (f) => setClip(f, this.id, { fadeIn: n || undefined })), this.frames('Fade out', clip.fadeOut, (n) => (f) => setClip(f, this.id, { fadeOut: n || undefined }))];
        if (track.kind === 'picture') tabs.Join = () => this.joins(track, clip);
        const names = Object.keys(tabs), tab = names.includes(this.tab) ? this.tab : names[0];
        clear(this.el).append(h('nav', null, names.map((n) => h(n === tab ? 'button.on' : 'button', { onclick: () => { this.tab = n; this.shown = ''; this.show(); } }, n))), ...tabs[tab]().filter(Boolean));
    }

    /** Change the film by `fn(film)`: while dragging, over and over from where it began. */
    change(fn, live = false) {
        const { app } = this, from = app.base || app.film, next = fn(from);
        if (live) app.preview(next); else app.edit(next);
    }

    // ── Fields ──────────────────────────────────────────────────────────────

    number(clip, name, path, otherwise, step, times, digits, least = -Infinity, most = Infinity) {
        const p = getAt(clip, path), now = () => { const v = valueAt(getAt(this.clip, path), this.local, otherwise); return typeof v === 'number' ? v : otherwise; };
        const show = (v) => String(+(v * times).toFixed(digits)), field = h('input', { value: show(now()), 'aria-label': name }), label = h('label.scrub', null, name);
        const set = (v, live) => this.change((f) => setAt(f, this.id, path, Math.max(least, Math.min(most, v)), { local: this.local }), live);
        this.typed(field, (text) => { const v = Number(text.replace(',', '.')); if (Number.isFinite(v) && text) set(v / times); else field.value = show(now()); });
        label.addEventListener('mousedown', (e) => {
            const from = now(), x = e.clientX;
            let v = from;
            e.preventDefault();
            this.holding = true;
            trackDrag((m) => { v = Math.max(least, Math.min(most, from + (m.clientX - x) * step * (m.shiftKey ? 0.1 : 1))); field.value = show(v); set(v, true); }, () => { this.holding = false; if (v !== from) set(v); else this.app.cancel(); });
        });
        label.addEventListener('dblclick', () => { set(otherwise); this.refresh(); });
        const at = isKeyed(p) && p.keys.some((k) => k.t === this.local);
        const diamond = asButton(h('span.key', { title: at ? 'Take the key away' : 'A key here', onclick: () => { this.change((f) => key(f, this.id, path, this.local, at ? { value: null } : { value: now() })); this.refresh(); } }, '◆'), { name: `${name}: ${at ? 'take the key away' : 'a key here'}` });
        if (isKeyed(p)) diamond.classList.add(at ? 'on' : 'some');
        const row = h('div.field', null, label, field, diamond);
        if (at) row.addEventListener('contextmenu', (e) => { e.preventDefault(); this.easeOf(row, path, p); });
        diamond.addEventListener('contextmenu', (e) => e.preventDefault());
        return row;
    }

    // How a key goes on to the next, under its row.
    easeOf(row, path, p) {
        const k = p.keys.find((x) => x.t === this.local);
        if (row.nextSibling && row.nextSibling.classList && row.nextSibling.classList.contains('ease')) return;
        const f = this.pickField('To the next key', EASES, typeof k.e === 'string' ? k.e : 'linear', (e) => { this.change((film) => key(film, this.id, path, this.local, { value: k.v, e })); this.refresh(); });
        f.classList.add('ease');
        row.after(f);
    }

    typed(field, done) {
        field.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') field.blur(); else if (e.key === 'Escape') { field.value = field.defaultValue; field.blur(); } });
        field.addEventListener('change', () => done(field.value.trim()));
    }

    refresh() { this.shown = ''; if (document.activeElement && this.el.contains(document.activeElement)) document.activeElement.blur(); this.show(); }

    pickField(name, list, value, done) {
        const s = h('select', { 'aria-label': name }, list.map((v) => h('option', { value: v }, v)));
        s.value = value;
        s.addEventListener('change', () => done(s.value));
        return h('div.field', null, h('label', null, name), s);
    }

    choice(name, list, value, change) { return this.pickField(name, list, value, (v) => { this.change((f) => setClip(f, this.id, change(v))); this.refresh(); }); }

    colour(name, value, change) {
        const c = h('input', { type: 'color', value, 'aria-label': name });
        c.addEventListener('input', () => this.change((f) => setClip(f, this.id, change(c.value)), true));
        c.addEventListener('change', () => this.change((f) => setClip(f, this.id, change(c.value))));
        return h('div.field', null, h('label', null, name), c);
    }

    /** A length, shown in seconds and kept in frames. `make(frames)` gives the edit. */
    frames(name, value, make) {
        const rate = rateOf(this.app.film), field = h('input', { value: +((value || 0) / rate).toFixed(2), 'aria-label': name });
        this.typed(field, (text) => { const n = Math.max(0, Math.round(Number(text.replace(',', '.')) * rate)); if (Number.isFinite(n)) this.change(make(n)); this.refresh(); });
        return h('div.field', null, h('label', null, name + ', s'), field, h('span.key'));
    }

    area(clip) {
        const a = h('textarea', { 'aria-label': 'Text' });
        a.value = typeof clip.text === 'string' ? clip.text : '';
        a.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') a.blur(); });
        a.addEventListener('input', () => this.change((f) => setClip(f, this.id, { text: a.value }), true));
        a.addEventListener('change', () => this.change((f) => setClip(f, this.id, { text: a.value })));
        return a;
    }

    // ── What the tabs hold ──────────────────────────────────────────────────

    text(clip) {
        const s = { ...TEXT_STYLE, ...clip.style }, font = h('input.wide', { value: s.font, 'aria-label': 'Font' }), a = clip.animate || {};
        this.typed(font, (v) => this.change((f) => setClip(f, this.id, { style: { ...this.clip.style, font: v || undefined } })));
        const style = (change) => ({ style: { ...this.clip.style, ...change } });
        const moves = (side) => this.choice(side === 'in' ? 'Comes in' : 'Goes', ['at once', ...Object.keys(MOVES)], a[side] ? a[side].kind : 'at once', (v) => ({ animate: { ...this.clip.animate, [side]: v === 'at once' ? undefined : { ...(a[side] || {}), kind: v } } }));
        return [
            this.area(clip), h('div.field', null, h('label', null, 'Font'), font), ...LETTERS.map((f) => this.number(clip, ...f)),
            this.colour('Colour', /^#[0-9a-f]{6}$/i.test(s.colour) ? s.colour : '#ffffff', (v) => style({ colour: v })), this.choice('Lines', ['left', 'center', 'right'], s.align, (v) => style({ align: v })),
            moves('in'), moves('out'),
            this.choice('Moves by', ['line', 'word', 'letter'], (a.in || a.out || {}).by || 'line', (v) => ({ animate: Object.fromEntries(['in', 'out'].filter((k) => a[k]).map((k) => [k, { ...a[k], by: v }])) })),
        ];
    }

    grade(clip) {
        const g = () => { const v = this.clip.grade || {}; return Object.fromEntries(Object.keys(v).map((k) => [k, valueAt(v[k], this.local)])); };
        const pad = (name, path, middle, reach) => h('div', null, wheel({ value: () => g()[path], middle, reach, set: (v, live) => { this.holding = live; this.change((f) => setAt(f, this.id, 'grade.' + path, v, { local: this.local }), live); } }), name);
        return [
            ...LIGHT.map((f) => this.number(clip, ...f)),
            h('div.wheels', null, pad('Shadows', 'lift', 0, 0.25), pad('Middle', 'gamma', 1, 0.6), pad('Lights', 'gain', 1, 0.6)),
            ...this.curves(g), ...this.table(clip),
        ];
    }

    // One curve for all three colours, and one for each; the others are seen behind the one in hand.
    curves(g) {
        const now = g().curves || {}, bent = (c) => c && c.some(([x, y]) => x !== y);
        const tabs = CURVES.map(([k, name, colour]) => h(k === this.curve ? 'button.on' : 'button', { 'aria-label': `Curve: ${name}`, style: `color:${colour}`, onclick: () => { this.curve = k; this.refresh(); } }, name + (bent(now[k]) ? ' •' : '')));
        return [
            h('div.curves', null, tabs),
            curvePad({
                points: () => (g().curves || {})[this.curve], colour: CURVES.find(([k]) => k === this.curve)[2],
                others: CURVES.filter(([k]) => k !== this.curve && bent(now[k])).map(([k, , colour]) => ({ points: now[k], colour })),
                set: (points, live) => { this.holding = live; this.change((f) => setClip(f, this.id, { grade: { curves: { [this.curve]: points } } }), live); },
            }),
        ];
    }

    // A colour table from a .cube file, and how much of it.
    table(clip) {
        const lut = (clip.grade || {}).lut, pick = async () => { const [file] = [].concat(await showOpenFileDialogAsync('Colour table|cube', false) || []); if (file) this.useTable(file); };
        const name = lut && lut.path ? lut.path.split(/[\\/]/).pop() : 'None', button = h('button.wide', { title: lut ? lut.path : 'A .cube file', 'aria-label': 'Colour table', onclick: () => this.app.told(pick()) }, name);
        if (!lut) return [h('div.field', null, h('label', null, 'Colour table'), button)];
        const away = h('button.key.some', { title: 'Without it', onclick: () => { this.change((f) => setClip(f, this.id, { grade: { lut: undefined } })); this.refresh(); } }, '×');
        return [h('div.field', null, h('label', null, 'Colour table'), button, away), this.number(clip, 'Amount', 'grade.lut.amount', 1, 0.005, 100, 0, 0, 1)];
    }

    /** Grade the clip with a .cube file; one that is none is said to be, and changes nothing. */
    useTable(file) {
        try { parseCube(require('fs').readFileSync(file, 'utf8')); } catch (e) { this.app.note(`${file.split(/[\\/]/).pop()}: ${e.message}`, true); return; }
        this.app.stage.forgetCubes();
        this.change((f) => setClip(f, this.id, { grade: { lut: { path: file } } }));
        this.refresh();
    }

    // What is cut off each side, in hundredths. What is left stays where it is.
    crop(clip) {
        const now = () => valueAt(this.clip.crop, this.local, [0, 0, 0, 0]), show = (v) => String(+(v * 100).toFixed(1));
        const fields = SIDES.map((side, i) => {
            const field = h('input.small', { value: show(now()[i]), title: side, 'aria-label': `Crop ${side}` });
            this.typed(field, (text) => {
                const v = Number(text.replace(',', '.')) / 100, was = now();
                if (text && Number.isFinite(v)) this.change((f) => cropClip(f, this.id, this.local, was.map((x, k) => (k === i ? Math.max(0, Math.min(0.98 - was[(i + 2) % 4], v)) : x))));
                this.refresh();
            });
            return field;
        });
        return h('div.field', null, h('label', { title: 'Left, top, right, bottom; or drag the bars in the picture' }, 'Crop'), ...fields);
    }

    time(clip) {
        const { film } = this.app, field = h('input', { value: typeof clip.speed === 'number' ? clip.speed : isKeyed(clip.speed) ? 'curve' : 1, 'aria-label': 'Speed' });
        this.typed(field, (t) => { const v = Number(t.replace(',', '.')); if (Number.isFinite(v) && t) this.change((f) => retime(f, this.id, v)); this.refresh(); });
        const ramp = (a, b) => () => { this.change((f) => retime(f, this.id, { keys: [{ t: Math.round(clip.len * 0.3), v: a, e: 'inOut' }, { t: Math.round(clip.len * 0.7), v: b }] })); this.refresh(); };
        const l = evaluate(film, this.app.player.frame).layers.flatMap((x) => (x.mix ? [x.a, x.b] : [x])).find((x) => x && x.clip === clip.id);
        return [
            h('div.field', null, h('label', null, 'Speed'), field, h('span.key')),
            h('div.field', null, h('button', { onclick: ramp(1, 0.3) }, 'Slows down'), h('span.gap'), h('button', { onclick: ramp(0.3, 1) }, 'Speeds up'), h('span.gap'), h('button', { onclick: () => { this.change((f) => retime(f, this.id, -1)); this.refresh(); } }, 'Backwards')),
            h('div.field', null, h('label', null, 'In its file'), h('span', null, `${(l && l.source !== undefined ? l.source : clip.from || 0).toFixed(2)} s`)),
        ];
    }

    joins(track, clip) {
        const i = track.clips.indexOf(clip), n = track.clips[i + 1], half = Math.round(rateOf(this.app.film) / 2), kinds = ['cut', ...Object.keys(TRANSITIONS)], out = [];
        const side = (name, at, edit) => {
            out.push(this.pickField(name, kinds, at ? at.kind : 'cut', (v) => { this.change((f) => edit(f, v === 'cut' ? null : { ...(at || { len: half }), kind: v })); this.refresh(); }));
            if (at) out.push(this.frames('Lasts', at.len, (len) => (f) => edit(f, { ...at, len })));
        };
        side(joinedTo(track.clips, i) ? 'From the clip before' : 'Comes from nothing', clip.enter, (f, v) => setEnter(f, this.id, v));
        if (!n || clip.at + clip.len !== n.at) side('Goes to nothing', clip.leave, (f, v) => setLeave(f, this.id, v));
        return out;
    }

    // ── A track ─────────────────────────────────────────────────────────────

    /** The same panel for a track: its name, its level, and what it gives way to. */
    track(id, x, y) {
        const { app, el } = this, track = app.film.tracks.find((t) => t.id === id), set = (change) => this.change((f) => setTrack(f, id, change)), name = h('input.wide', { value: track.name || '', 'aria-label': 'Name' });
        app.select([]);
        this.trackId = id;
        this.typed(name, (v) => set({ name: v || undefined }));
        const rows = [h('div.field', null, h('label', null, 'Name'), name)];
        if (track.kind === 'sound') {
            const gain = h('input', { value: track.gain || 0, 'aria-label': 'Level' }), others = app.film.tracks.filter((t) => t !== track && t.kind !== 'captions' && t.clips.some((c) => hasSound(app.film, t, c)));
            this.typed(gain, (v) => { if (Number.isFinite(Number(v))) set({ gain: Number(v) || undefined }); });
            rows.push(h('div.field', null, h('label', null, 'Level, dB'), gain));
            for (const o of others) {
                const on = !!track.duck && (track.duck.under || []).includes(o.id), box = h('input', { type: 'checkbox', style: 'width:18px' });
                box.checked = on;
                box.addEventListener('change', () => {
                    const duck = app.film.tracks.find((t) => t.id === id).duck, under = ((duck && duck.under) || []).filter((q) => q !== o.id).concat(box.checked ? [o.id] : []);
                    set({ duck: under.length ? { by: 12, ...duck, under } : undefined });
                });
                rows.push(h('div.field', null, h('label', null, `Quieter under ${o.name || (o.kind === 'sound' ? 'A' : 'V') + (app.film.tracks.filter((t) => t.kind === o.kind).indexOf(o) + 1)}`), box));
            }
        }
        const away = (e) => { if (el.contains(e.target)) return; document.removeEventListener('mousedown', away, true); if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur(); this.trackId = null; el.hidden = true; };
        clear(el).append(...rows);
        el.hidden = false;
        this.shown = '';
        el.style.left = x + 'px';
        el.style.top = Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, y - el.offsetHeight / 2)) + 'px';
        document.addEventListener('mousedown', away, true);
    }
}
