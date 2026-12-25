// design.js — a whole look from few decisions: colours for light and dark whose
// contrast is worked out, a scale of type that grows with the window, one scale
// of spaces.

import { contrast, fromOklch, hexOf, solve } from './color.js';

/** Faces that are on people's machines already, so nothing is fetched. */
export const FACES = {
    system: 'system-ui, sans-serif',
    humanist: `Seravek, 'Gill Sans Nova', Ubuntu, Calibri, 'DejaVu Sans', source-sans-pro, sans-serif`,
    geometric: `Avenir, Montserrat, Corbel, 'URW Gothic', source-sans-pro, sans-serif`,
    book: `'Iowan Old Style', 'Palatino Linotype', Palatino, 'URW Palladio L', P052, serif`,
    old: `Charter, 'Bitstream Charter', 'Sitka Text', Cambria, serif`,
    slab: `Rockwell, 'Rockwell Nova', 'Roboto Slab', 'DejaVu Serif', 'Sitka Small', serif`,
    mono: `ui-monospace, 'Cascadia Code', 'Source Code Pro', Menlo, Consolas, 'DejaVu Sans Mono', monospace`,
};

/** The spaces, in px of a 16 px root. Every margin, gap and padding of the sheet is one of them. */
export const SPACES = [4, 8, 12, 16, 24, 32, 48, 64, 96, 128];

export const LOOKS = {
    plain: { hue: 255, chroma: 0.14, tint: 0.004, heads: 'system', text: 'system', scale: 1.25, size: 17, corners: 8, weight: 700 },
    warm: { hue: 45, chroma: 0.12, tint: 0.014, heads: 'book', text: 'book', scale: 1.28, size: 18, corners: 3, weight: 600 },
    crisp: { hue: 200, chroma: 0.11, tint: 0.006, heads: 'geometric', text: 'humanist', scale: 1.25, size: 17, corners: 12, weight: 700 },
    paper: { hue: 25, chroma: 0.13, tint: 0.008, heads: 'old', text: 'old', scale: 1.22, size: 18, corners: 0, weight: 600 },
    manual: { hue: 265, chroma: 0.16, tint: 0.005, heads: 'system', text: 'system', scale: 1.2, size: 16, corners: 6, weight: 650 },
};

const KNOWN = ['look', 'hue', 'chroma', 'tint', 'tintHue', 'heads', 'text', 'mono', 'scale', 'size', 'corners', 'weight', 'width', 'measure', 'air', 'dark', 'colors', 'fonts'];

/** The colours of one side. Each text colour is measured against the worst ground it stands on. */
function side(d, dark) {
    const tintHue = d.tintHue ?? d.hue, tone = (L, k = 1) => hexOf(fromOklch(L, d.tint * k, tintHue));
    const ground = dark ? tone(0.185, 1.2) : tone(0.988), raised = dark ? tone(0.235, 1.4) : tone(d.tint > 0.01 ? 0.998 : 1, 0.4), soft = dark ? tone(0.28, 2) : tone(0.95, 2), grounds = [ground, raised, soft];
    const text = (ratio, chroma, hue = tintHue) => solve({ hue, chroma, grounds, ratio, darker: !dark });
    const accent = text(4.6, d.chroma, d.hue);
    const onAccent = contrast('#ffffff', accent) >= 4.55 ? '#ffffff' : solve({ hue: d.hue, chroma: 0.03, grounds: [accent], ratio: 7, darker: true });
    const strong = solve({ hue: d.hue, chroma: d.chroma, grounds, ratio: 7, darker: !dark });
    return {
        ground, raised, soft, ink: text(dark ? 12 : 13, d.tint * 1.5), dim: text(5.2, d.tint * 2), accent, strong, 'on-accent': onAccent,
        line: dark ? tone(0.36, 2) : tone(0.89, 2.5), edge: text(3.1, d.tint * 2), focus: text(3.4, Math.max(d.chroma, 0.12), d.hue), good: text(4.6, 0.12, 150), bad: text(4.6, 0.17, 27),
    };
}

const PAIRS = [['ink', 'ground', 7], ['ink', 'raised', 7], ['ink', 'soft', 7], ['dim', 'ground', 4.5], ['dim', 'raised', 4.5], ['dim', 'soft', 4.5], ['accent', 'ground', 4.5], ['accent', 'raised', 4.5], ['accent', 'soft', 4.5],
    ['on-accent', 'accent', 4.5], ['on-accent', 'strong', 4.5], ['good', 'ground', 4.5], ['bad', 'ground', 4.5], ['edge', 'ground', 3], ['edge', 'raised', 3], ['focus', 'ground', 3], ['focus', 'soft', 3]];

const round = (n, k = 1000) => Math.round(n * k) / k;

/**
 * A design from decisions: a `look` (`plain warm crisp paper manual`) and what is
 * to differ from it: `hue` (0..360), `chroma` (0 grey, 0.2 loud), `tint` of the
 * grounds, faces `heads` and `text` (names of FACES or a CSS list), `scale` of
 * the type, `size` of the text in px, `corners` in px, `width` of the page and
 * `measure` of a line in rem (and never more than 60 figures of the face), `air` (0.75 close, 1, 1.5 wide), `dark: false` for
 * light alone, `colors: { light: {}, dark: {} }` for a colour that is given, and
 * `fonts: [{ family, src, weight, style }]` for files of the site's own.
 */
export function design(decisions = {}) {
    for (const k in decisions) if (!KNOWN.includes(k)) throw new Error(`a design has no ${k}; it has ${KNOWN.join(', ')}`);
    const look = decisions.look || 'plain';
    if (!LOOKS[look]) throw new Error(`no look is called ${look}; there are ${Object.keys(LOOKS).join(', ')}`);
    const d = { width: 72, measure: 38, air: 1, mono: 'mono', dark: true, fonts: [], ...LOOKS[look], ...decisions, look };
    const face = (f) => FACES[f] || f, light = { ...side(d, false), ...d.colors?.light }, dark = d.dark ? { ...side(d, true), ...d.colors?.dark } : null;

    // On a phone the steps are closer: a heading of 60 px there is two words a line.
    const small = Math.min(d.scale, 1.18), steps = [-1, 0, 1, 2, 3, 4, 5].map((n) => {
        const px = d.size * d.scale ** n, low = n <= 0 ? px : d.size * small ** n, lo = Math.max(n < 0 ? 14 : 0, low), hi = Math.max(n < 0 ? 14 : 0, px);
        if (hi - lo < 0.5) return { n, lo: hi, hi, css: `${round(hi / 16)}rem` };
        const slope = (hi - lo) / (1280 - 360), base = lo - slope * 360;
        return { n, lo, hi, css: `clamp(${round(lo / 16)}rem, ${round(base / 16)}rem + ${round(slope * 100)}vw, ${round(hi / 16)}rem)` };
    });
    const snap = (px) => SPACES.reduce((a, b) => (Math.abs(b - px) < Math.abs(a - px) ? b : a));
    const between = [48, 64, 96].map((px) => snap(px * d.air));

    const faults = [];
    for (const [name, colors] of [['light', light], ['dark', dark]]) {
        if (!colors) continue;
        for (const [a, b, ratio] of PAIRS) {
            const c = contrast(colors[a], colors[b]);
            if (c < ratio) faults.push(`${name}: ${a} ${colors[a]} on ${b} ${colors[b]} has ${c.toFixed(2)} to 1, and needs ${ratio}`);
        }
    }
    return { decisions: d, light, dark, steps, spaces: SPACES, between, faces: { heads: face(d.heads), text: face(d.text), mono: face(d.mono) }, faults };
}

const vars = (colors) => Object.entries(colors).map(([k, v]) => `--${k}: ${v};`).join(' ');

/** The design as the head of a sheet: custom properties, with `button` also for a page that is told which side to take. */
export function designCSS(made, { button = false, url = (u) => u } = {}) {
    const { decisions: d, light, dark, steps, faces } = made, out = [];
    for (const f of d.fonts) out.push(`@font-face { font-family: '${f.family}'; src: url('${url(f.src)}')${/\.woff2$/.test(f.src) ? ` format('woff2')` : ''}; font-weight: ${f.weight || 400}; font-style: ${f.style || 'normal'}; font-display: swap; }`);
    out.push(`:root { color-scheme: ${dark ? 'light dark' : 'light'}; ${vars(light)}
  --heads: ${faces.heads}; --text: ${faces.text}; --mono: ${faces.mono};
  ${steps.map((s) => `--t${s.n < 0 ? 'small' : s.n}: ${s.css};`).join(' ')}
  ${SPACES.map((s, i) => `--s${i + 1}: ${s / 16}rem;`).join(' ')}
  --between: ${made.between[0] / 16}rem; --corners: ${d.corners}px; --width: ${d.width}rem; --measure: min(${d.measure}rem, 60ch); --weight: ${d.weight}; }`);
    out.push(`@media (min-width: 48rem) { :root { --between: ${made.between[1] / 16}rem; } }`, `@media (min-width: 75rem) { :root { --between: ${made.between[2] / 16}rem; } }`);
    if (dark) {
        out.push(`@media (prefers-color-scheme: dark) { :root${button ? ':not([data-theme="light"])' : ''} { ${vars(dark)} } }`);
        if (button) out.push(`:root[data-theme="dark"] { color-scheme: dark; ${vars(dark)} }`, ':root[data-theme="light"] { color-scheme: light; }');
    }
    return out.join('\n');
}
