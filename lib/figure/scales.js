// lib/figure/scales.js — from data to places, sizes, shapes and colours.
//
// Position scales: linear, log, symlog, power (sqrt), time, band. Colour
// scales: ordinal, sequential, diverging, quantile, threshold. Each knows its
// ticks and how its values are written.

import { extent, quantile, sorted } from "./data.js";
import { CATEGORICAL, DIVERGING, distance, isColor, mix, scheme } from "./color.js";
import { floorTime, localZone, nextTime, offsetAt, stepFor, timeLabels, timeText, timeTicks } from "./time.js";

// --- writing numbers ----------------------------------------------------------------

const SUP = { '-': '\u207b', 0: '\u2070', 1: '\u00b9', 2: '\u00b2', 3: '\u00b3', 4: '\u2074', 5: '\u2075', 6: '\u2076', 7: '\u2077', 8: '\u2078', 9: '\u2079' };
const sup = (n) => String(n).split('').map((c) => SUP[c]).join('');
const minus = (s) => s.replace('-', '\u2212');
const UNITS = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'k']];

function fixed(v, digits, group = true) {
    const s = Math.abs(v).toFixed(Math.max(0, Math.min(20, digits)));
    const [a, b] = s.split('.');
    const sign = v < 0 && Number(s) !== 0 ? '\u2212' : '';
    return sign + (group && a.length > 4 ? a.replace(/\B(?=(\d{3})+$)/g, ',') : a) + (b ? '.' + b : '');
}

function short(v, digits) {
    for (const [k, u] of UNITS) if (Math.abs(v) >= k * 0.9995) return trim(fixed(v / k, digits)) + u;
    return trim(fixed(v, digits));
}
const trim = (s) => (s.includes('.') ? s.replace(/\.?0+$/, '') : s);

/** A number to about `digits` figures, as a reader would say it: 12,340, 1.2M, 3.1×10⁻⁶. */
export function say(v, digits = 3) {
    if (v == null || (typeof v === 'number' && Number.isNaN(v))) return 'none';
    if (typeof v !== 'number') return String(v);
    if (v === 0) return '0';
    const a = Math.abs(v), e = Math.floor(Math.log10(a));
    if (a >= 1e15 || a < 1e-4) return trim(fixed(v / 10 ** e, digits - 1)) + '\u00d710' + sup(e);
    if (a >= 1e6) return short(v, Math.max(0, digits - 1 - (e % 3)));
    if (Number.isInteger(v)) return fixed(v, 0);
    return trim(fixed(v, Math.max(0, digits - 1 - e)));
}

/**
 * A writer from a short pattern: '%', '.1%', '$,.0f', '.2f', 's' (1.2M), 'e',
 * '+.1f', with `prefix` and `suffix` text round it as '{} km/h'; or a function
 * of the value.
 */
export function formatter(spec) {
    if (typeof spec === 'function') return spec;
    if (spec.includes('{}')) { const [a, b] = spec.split('{}'); return (v) => a + say(v, 4) + b; }
    const m = /^([$\u20ac\u00a3\u00a5])?(\+)?(,)?(?:\.(\d+))?([f%se])?$/.exec(spec);
    if (!m) throw new Error(`figure: cannot read the format "${spec}"; try '.1%', '$,.0f', '.2f', 's' or '{} km'`);
    const [, money = '', plus, , d, kind = 'f'] = m, digits = d == null ? null : Number(d);
    return (v) => {
        if (!Number.isFinite(v)) return '';
        let s;
        if (kind === '%') s = fixed(v * 100, digits ?? 0) + '%';
        else if (kind === 's') s = short(v, digits ?? 1);
        else if (kind === 'e') { const e = v ? Math.floor(Math.log10(Math.abs(v))) : 0; s = fixed(v / 10 ** e, digits ?? 1) + '\u00d710' + sup(e); } else s = fixed(v, digits ?? (Number.isInteger(v) ? 0 : 2));
        if (money) s = s[0] === '\u2212' ? '\u2212' + money + s.slice(1) : money + s;
        return plus && v > 0 ? '+' + s : s;
    };
}

/** Labels for even ticks: all with as many decimals as their step needs. */
function stepLabels(ticks) {
    const step = ticks.length > 1 ? Math.min(...ticks.slice(1).map((t, i) => Math.abs(t - ticks[i]))) : Math.abs(ticks[0]) || 1;
    const top = Math.max(...ticks.map(Math.abs));
    if (top > 0 && (top < 1e-4 || top >= 1e15)) {
        const e = Math.floor(Math.log10(top) + 1e-9), d = Math.max(0, e - Math.floor(Math.log10(step) + 1e-9));
        return ticks.map((t) => (t === 0 ? '0' : fixed(t / 10 ** e, d) + '\u00d710' + sup(e)));
    }
    const unit = top >= 1e6 ? UNITS.find(([k]) => top >= k) : [1, ''];
    const d = Math.max(0, -Math.floor(Math.log10(step / unit[0]) + 1e-9));
    // A step of 2.5 needs the decimal its power of ten does not show.
    const need = ticks.every((t) => Math.abs(t / unit[0] - Number((t / unit[0]).toFixed(d))) < 1e-9 * Math.max(1, Math.abs(t / unit[0]))) ? d : d + 1;
    return ticks.map((t) => (t === 0 ? '0' : fixed(t / unit[0], need, top >= 1e4) + unit[1]));
}

const power = (v) => { const e = Math.round(Math.log10(Math.abs(v))); return e >= -2 && e <= 4 ? null : (v < 0 ? '\u2212' : '') + '10' + sup(e); };

// --- ticks --------------------------------------------------------------------------

export function tickStep(lo, hi, count) {
    const raw = (hi - lo) / Math.max(1, count), p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
    return p * (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10);
}
export function linearTicks(lo, hi, count) {
    if (!(hi > lo)) return [lo];
    const s = tickStep(lo, hi, count), out = [];
    for (let k = Math.ceil(lo / s - 1e-9); k * s <= hi + s * 1e-9; k++) out.push(Number((k * s).toPrecision(12)));
    return out;
}
function logTicks(lo, hi, count) {
    const a = Math.log10(lo), b = Math.log10(hi), n = b - a;
    if (n < 1) return linearTicks(lo, hi, count).filter((v) => v > 0);
    const out = [], every = Math.max(1, Math.ceil(n / count)), sub = n * 3 <= count ? [1, 2, 5] : [1];
    for (let e = Math.floor(a); e <= Math.ceil(b); e++) {
        if (e % every) continue;
        for (const m of sub) { const v = Number(`${m}e${e}`); if (v >= lo * 0.999999 && v <= hi * 1.000001) out.push(v); }
    }
    return out;
}

// --- position ------------------------------------------------------------------------

/** What each kind of axis does to a value before it is laid out evenly. */
export function transformOf(type, o = {}) {
    if (type === 'log') return { fwd: (v) => (v > 0 ? Math.log10(v) : NaN), inv: (u) => 10 ** u };
    if (type === 'symlog') { const c = o.constant || 1; return { fwd: (v) => Math.sign(v) * Math.log1p(Math.abs(v) / c), inv: (u) => Math.sign(u) * Math.expm1(Math.abs(u)) * c }; }
    if (type === 'power' || type === 'sqrt') { const k = type === 'sqrt' ? 0.5 : o.exponent || 0.5; return { fwd: (v) => Math.sign(v) * Math.abs(v) ** k, inv: (u) => Math.sign(u) * Math.abs(u) ** (1 / k) }; }
    return { fwd: (v) => v, inv: (u) => u };
}

const CONTINUOUS = ['linear', 'log', 'symlog', 'power', 'sqrt', 'time'];

/**
 * A position scale from what it has to show. `o` is the user's options for it:
 * type, domain, zone, format, ticks, reverse, nice, zero, padding, order.
 * `chans` are channels; `hints` { band, tight } come from the marks.
 */
export function positionScale(chans, o, hints) {
    const type = o.type || (chans.some((c) => c.kind === 'band') || hints.band ? 'band' : chans.some((c) => c.kind === 'time') ? 'time' : 'linear');
    if (type === 'band') return bandScale(chans, o);
    if (!CONTINUOUS.includes(type)) throw new Error(`figure: no scale type "${type}"; there are ${CONTINUOUS.join(', ')}, band`);
    const t = transformOf(type, o), zone = o.zone || (type === 'time' ? (chans.some((c) => c.dayOnly) ? 'UTC' : localZone()) : null);
    let lo = Infinity, hi = -Infinity, dropped = 0, whole = type === 'linear';
    for (const c of chans) {
        if (c.kind === 'band') continue;
        const v = c.values;
        for (let i = 0; i < v.length; i++) {
            const x = v[i];
            if (!(x > -Infinity && x < Infinity)) continue;
            if (type === 'log' && x <= 0) { dropped++; continue; }
            if (x < lo) lo = x;
            if (x > hi) hi = x;
            whole = whole && Number.isInteger(x);
        }
    }
    if (lo > hi) { lo = type === 'log' ? 1 : 0; hi = type === 'log' ? 10 : 1; }
    if (o.zero && type !== 'log') { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    const given = o.domain ? o.domain.map((v) => (v == null ? null : v instanceof Date || typeof v === 'string' ? +new Date(v) : v)) : [null, null];
    const data = [lo, hi];
    if (lo === hi && given[0] == null && given[1] == null) {
        if (type === 'log') { lo /= 2; hi *= 2; } else { const d = type === 'time' ? 43200000 : Math.abs(lo) * 0.1 || 1; lo -= d; hi += d; }
    } else if (o.nice !== false && !hints.tight && type !== 'time') {
        if (type === 'log') { lo = 10 ** Math.floor(Math.log10(lo) + 1e-9); hi = 10 ** Math.ceil(Math.log10(hi) - 1e-9); if (lo * 2 <= data[0]) lo *= data[0] / lo >= 5 ? 5 : 2; if (hi / 2 >= data[1]) hi /= hi / data[1] >= 5 ? 5 : 2; } else {
            const s = tickStep(lo, hi, 8);
            lo = Math.floor(lo / s + 1e-9) * s; hi = Math.ceil(hi / s - 1e-9) * s;
        }
    } else if (hints.pad) { const p = (t.fwd(hi) - t.fwd(lo)) * hints.pad; lo = t.inv(t.fwd(lo) - p); hi = t.inv(t.fwd(hi) + p); }
    if (given[0] != null) lo = given[0];
    if (given[1] != null) hi = given[1];
    if (type === 'log' && !(lo > 0 && hi > 0)) throw new Error('figure: a log axis needs a domain above zero; use type "symlog" for data that reaches it');
    const s = {
        type, zone, days: type === 'time' && chans.every((c) => c.kind !== 'time' || c.dayOnly), domain: [lo, hi], data, dropped, options: o, range: [0, 1], user: given[0] != null || given[1] != null,
        fwd: t.fwd, inv: t.inv, bandwidth: 0,
        setRange(a, b) {
            s.range = o.reverse ? [b, a] : [a, b];
            const u0 = t.fwd(s.domain[0]), u1 = t.fwd(s.domain[1]);
            s.k = (s.range[1] - s.range[0]) / (u1 - u0 || 1); s.b = s.range[0] - u0 * s.k;
            return s;
        },
        map: type === 'linear' || type === 'time' ? (v) => v * s.k + s.b : (v) => t.fwd(v) * s.k + s.b,
        invert: (px) => t.inv((px - s.b) / s.k),
        center: (v) => s.map(v),
        // Of years or counts there is no half.
        ticks: (count) => ticksOf(s, count, whole && o.integer === undefined ? { ...o, integer: true } : o),
        text: (v, span) => (o.format ? formatter(o.format)(v) : type === 'time' ? timeText(v, span == null ? (hi - lo) / 200 : span, zone, o.locale) : say(v, 4)),
    };
    return s;
}

function ticksOf(s, count, o) {
    const [a, b] = s.domain, lo = Math.min(a, b), hi = Math.max(a, b);
    let ticks, labels = null;
    if (Array.isArray(o.ticks)) ticks = o.ticks.map(Number);
    else if (s.type === 'time') {
        const r = timeTicks(lo, hi, count, s.zone, s.days);
        ticks = r.ticks;
        if (!o.format) labels = timeLabels(ticks, r.unit, s.zone, o.locale);
    } else if (s.type === 'log') ticks = logTicks(lo, hi, count);
    else if (s.type === 'symlog') {
        const c = o.constant || 1, top = Math.max(Math.abs(lo), Math.abs(hi));
        const pos = top > c ? logTicks(c, top, Math.max(2, Math.floor(count / (lo < 0 && hi > 0 ? 2 : 1)))) : [top];
        ticks = [...pos.slice().reverse().map((v) => -v), 0, ...pos].filter((v) => v >= lo && v <= hi);
    } else ticks = linearTicks(lo, hi, count);
    if (o.integer) ticks = ticks.filter(Number.isInteger);
    if (!labels) {
        if (o.format) { const f = formatter(o.format); labels = ticks.map((t) => (s.type === 'time' ? f(new Date(t)) : f(t))); }
        else if (s.type === 'time') labels = ticks.map((t) => s.text(t));
        else if (s.type === 'log' || s.type === 'symlog') {
            const wide = ticks.length > 1 && ticks.some((t) => t && power(t) && Math.abs(Math.log10(Math.abs(t)) % 1) < 1e-9);
            labels = ticks.map((t) => (wide && t && Math.abs(Math.log10(Math.abs(t)) - Math.round(Math.log10(Math.abs(t)))) < 1e-9 ? power(t) || say(t) : say(t)));
        } else labels = ticks.length ? stepLabels(ticks) : [];
    }
    return { ticks, labels };
}

function bandScale(chans, o) {
    let dom = o.domain;
    if (!dom) {
        const seen = new Set();
        let numbers = true;
        for (const c of chans) for (const v of c.values) if (v != null && !(typeof v === 'number' && Number.isNaN(v))) { if (typeof v !== 'number') numbers = false; seen.add(v); }
        dom = [...seen];
        if (numbers) dom.sort((a, b) => a - b);
        if (o.order === 'rising') dom.sort(natural);
        else if (o.order === 'falling') dom.sort((a, b) => natural(b, a));
        else if (typeof o.order === 'function') dom.sort(o.order);
    }
    const at = new Map(dom.map((v, i) => [v, i])), pad = o.padding ?? 0.2;
    const time = chans.find((c) => c.kind === 'time');
    const zone = o.zone || (time ? (time.dayOnly ? 'UTC' : localZone()) : null);
    let gap = Infinity;
    if (time) for (let i = 1; i < dom.length; i++) gap = Math.min(gap, dom[i] - dom[i - 1]);
    const text = (v) => (o.format ? formatter(o.format)(v) : time ? timeText(v, gap === Infinity ? 86400000 : gap, zone, o.locale) : typeof v === 'number' ? (Number.isInteger(v) && Math.abs(v) < 1e5 ? String(v).replace('-', '\u2212') : say(v)) : String(v));
    const s = {
        type: 'band', domain: dom, data: dom, options: o, range: [0, 1], bandwidth: 1, step: 1, zone,
        setRange(a, b) {
            if (o.reverse) [a, b] = [b, a];
            s.range = [a, b];
            const n = Math.max(1, dom.length);
            s.step = Math.abs(b - a) / n;
            s.bandwidth = s.step * (1 - pad); s.dir = b < a ? -1 : 1; s.a = a;
            return s;
        },
        center: (v) => { const i = at.get(v); return i === undefined ? NaN : s.a + s.dir * s.step * (i + 0.5); },
        map: (v) => s.center(v),
        invert: (px) => dom[Math.max(0, Math.min(dom.length - 1, Math.floor((px - s.a) / (s.dir * s.step))))],
        ticks: () => ({ ticks: Array.isArray(o.ticks) ? o.ticks : dom, labels: (Array.isArray(o.ticks) ? o.ticks : dom).map(text) }),
        text,
    };
    return s;
}

/** Text with numbers in it, in the order a person puts it: a2 before a10. */
export function natural(a, b) {
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return String(a).localeCompare(String(b), 'en', { numeric: true });
}

// --- colour ---------------------------------------------------------------------------

/**
 * A colour scale. `o`: type ('ordinal', 'sequential', 'diverging', 'quantile',
 * 'threshold'), scheme (a name or a list of colours), domain, mid, log or any
 * position type as `transform`, reverse, n (steps), format, unknown.
 */
export function colorScale(chans, o, theme) {
    const bands = chans.some((c) => c.kind === 'band'), dark = theme.dark, unknown = o.unknown || theme.unknown;
    const names = typeof o.scheme === 'string' ? o.scheme : null;
    const type = o.type || (bands ? 'ordinal' : o.mid != null || DIVERGING[names] ? 'diverging' : 'sequential');
    const text = (v) => (o.format ? formatter(o.format)(v) : typeof v === 'number' && type !== 'ordinal' ? say(v) : String(v));
    if (type === 'ordinal') {
        let dom = o.domain;
        if (!dom) {
            const seen = new Set();
            for (const c of chans) for (const v of c.values) if (v != null && v === v) seen.add(v);
            dom = [...seen];
            if (dom.every((v) => typeof v === 'number')) dom.sort((a, b) => a - b);
        }
        const pal = Array.isArray(o.scheme) ? o.scheme : null;
        // Values with a colour of their own: { Labour: '#d50000' }.
        const own = o.scheme && typeof o.scheme === 'object' && !pal ? o.scheme : o.colors || {};
        const cats = pal || (names && names !== 'categorical' ? sample(scheme(names, dark, o.reverse), dom.length) : CATEGORICAL[dark ? 'dark' : 'light']);
        const isCss = !o.scheme && !o.colors && dom.length > 0 && dom.every((v) => typeof v === 'string' && isColor(v));
        const at = new Map(dom.map((v, i) => [v, own[v] || (isCss ? v : i < cats.length ? cats[i] : shade(cats[i % cats.length], Math.floor(i / cats.length), dark))]));
        return { type, domain: dom, colors: dom.map((v) => at.get(v)), size: cats.length, css: isCss, map: (v) => at.get(v) || unknown, text, options: o };
    }
    let lo = Infinity, hi = -Infinity;
    for (const c of chans) { const e = extent(c.values); if (e) { lo = Math.min(lo, e[0]); hi = Math.max(hi, e[1]); } }
    if (lo > hi) { lo = 0; hi = 1; }
    const div = type === 'diverging', at = scheme(o.scheme || (div ? 'blue-red' : theme.sequential), dark, o.reverse);
    if (type === 'quantile' || type === 'threshold') {
        let cuts = type === 'threshold' ? o.domain : null;
        if (!cuts) {
            const all = sorted(concat(chans.map((c) => c.values))), n = o.n || 5;
            cuts = [...new Set(Array.from({ length: n - 1 }, (_, i) => quantile(all, (i + 1) / n)))];
        }
        const cols = sample(at, cuts.length + 1);
        const map = (v) => { if (v == null || v !== v) return unknown; let k = 0; while (k < cuts.length && v >= cuts[k]) k++; return cols[k]; };
        return { type, domain: [lo, hi], cuts, colors: cols, map, text, options: o };
    }
    const t = transformOf(o.transform || 'linear', o);
    if (o.transform === 'log' && lo <= 0) {
        lo = Infinity;
        for (const c of chans) for (const v of c.values) if (v > 0 && v < lo) lo = v;
        if (lo === Infinity) lo = 1;
        if (hi <= lo) hi = lo * 10;
    }
    if (o.domain) { if (o.domain[0] != null) lo = o.domain[0]; if (o.domain[o.domain.length - 1] != null) hi = o.domain[o.domain.length - 1]; }
    const mid = o.mid ?? 0;
    let pos;
    if (div) {
        const m = t.fwd(mid), reach = Math.max(Math.abs(t.fwd(hi) - m), Math.abs(t.fwd(lo) - m)) || 1;
        if (!o.domain) { lo = t.inv(m - reach); hi = t.inv(m + reach); }
        const a = m - t.fwd(lo) || 1, b = t.fwd(hi) - m || 1;
        pos = (v) => { const u = t.fwd(v) - m; return u < 0 ? 0.5 + (0.5 * u) / a : 0.5 + (0.5 * u) / b; };
    } else { const a = t.fwd(lo), b = t.fwd(hi) - a || 1; pos = (v) => (t.fwd(v) - a) / b; }
    return {
        type, domain: [lo, hi], mid: div ? mid : null, lut: at.lut, pos, text, options: o, unknown,
        map: (v) => (v == null || v !== v || (o.transform === 'log' && v <= 0) ? unknown : at(pos(v))),
        ticks: (n) => {
            const s = positionScale([{ kind: 'number', values: [lo, hi] }], { type: o.transform || 'linear', domain: [lo, hi], format: o.format, constant: o.constant, exponent: o.exponent }, { tight: true });
            return s.ticks(n);
        },
    };
}

/** A category past the palette's end: the same hue, further from the ground. */
function shade(css, turn, dark) { return mix(css, dark ? '#ffffff' : '#000000', Math.min(0.6, 0.35 * turn)); }
export function sample(at, n) { return Array.from({ length: n }, (_, i) => at(n === 1 ? 0.7 : 0.08 + (0.92 * i) / (n - 1))); }

export function concat(lists) {
    const out = new Float64Array(lists.reduce((s, l) => s + l.length, 0));
    let k = 0;
    for (const l of lists) for (let i = 0; i < l.length; i++) out[k++] = l[i];
    return out;
}

/** The two colours of a list that look most alike, over the ways of seeing given. */
export function closest(colors, visions) {
    let worst = { d: Infinity };
    for (const vision of visions) for (let i = 0; i < colors.length; i++) for (let j = 0; j < i; j++) {
        const d = distance(colors[i], colors[j], vision);
        if (d < worst.d) worst = { d, vision, i: j, j: i };
    }
    return worst;
}

// --- size and shape -------------------------------------------------------------------

/** Radii whose areas go as the values, from nothing at zero; none so small (`min`) that it cannot be seen. */
export function sizeScale(chans, o, theme) {
    let hi = 0;
    for (const c of chans) { const e = extent(c.values); if (e) hi = Math.max(hi, Math.abs(e[0]), Math.abs(e[1])); }
    if (o.domain) hi = o.domain[o.domain.length - 1];
    const max = o.max || theme.size * 1.6, min = Math.min(max, o.min ?? theme.size * 0.5), k = max / Math.sqrt(hi || 1);
    const text = o.format ? formatter(o.format) : (v) => say(v);
    return { type: 'size', domain: [0, hi], map: (v) => (v ? Math.max(min, Math.sqrt(Math.abs(v)) * k) : 0), max, text, options: o,
        ticks: () => { const t = linearTicks(0, hi, 3).filter((v) => v > 0); return t.length > 3 ? [t[0], t[t.length >> 1], t[t.length - 1]] : t; } };
}

export const SYMBOLS = ['circle', 'square', 'triangle', 'diamond', 'plus', 'wedge', 'star'];
export function symbolScale(chans, o) {
    const seen = new Set(o.domain || []);
    if (!o.domain) for (const c of chans) for (const v of c.values) if (v != null) seen.add(v);
    const at = new Map([...seen].map((v, i) => [v, i % SYMBOLS.length]));
    return { type: 'symbol', domain: [...seen], map: (v) => at.get(v) ?? 0, text: String, options: o };
}

export { floorTime, nextTime, offsetAt, stepFor, minus };
