// lib/report/slides.js — a report as slides: what was found as each title, the
// figure large, the finding beside it, and how it was worked out in the notes. No text is under 18 points,
// which is what can be read from the back of a room.

const INK = '#16181d', DIM = '#565b66', AMBER = '#9a5b00', WIDE = 13.333, EDGE = 0.6;

/** The few columns of a finding's table that fit beside a figure. */
function brief({ columns, rows }) {
    if (rows.length > 6 || rows.length < 2) return null;
    const keep = columns.length <= 3 ? columns.map((_, j) => j) : [0, columns.length > 4 && columns[3] === 'Share' ? 3 : 2, columns.indexOf('95% interval')].filter((j) => j >= 0);
    return [keep.map((j) => columns[j]), ...rows.map((r) => keep.map((j) => r[j]))];
}

export function slidesOf(report) {
    const { options: o, findings, claims } = report, by = [o.author, o.date instanceof Date ? o.date.toISOString().slice(0, 10) : o.date].filter(Boolean).join(', ');
    const title = (words) => ({ text: words, x: EDGE, y: 0.35, w: WIDE - 2 * EDGE, h: 1.05, size: words.length > 48 ? 24 : 28, color: INK, valign: 'middle' });
    const out = [{ title: o.title || 'Report', subtitle: [o.subtitle, by].filter(Boolean).join('\n') || ' ', notes: [...report.intro, ...report.about].join('\n') }];

    const points = claims.length ? claims.map((c) => (c.faults.some((f) => f.severity === 'error') ? { runs: [{ text: c.text, strike: true }, { text: ' (not carried by the numbers)', color: '#b3261e' }] } : { text: c.text })) : findings.map((f) => ({ text: `${f.headline}.` }));
    out.push({ title: title('In short'), content: points.map((p) => ({ ...p, size: points.length > 5 ? 18 : 22, after: 10 })) });

    for (const f of findings) {
        const figure = f.draw({ size: { width: 860, height: 560, text: 19, size: 4.4, line: 2.6, least: 14 } }), small = brief(f.table), told = f.cautions.filter((c) => c.severity !== 'note'), side = 8.4, w = WIDE - side - EDGE;
        // About 0.095 inch a letter at 18 points; the table stands right under the words.
        const size = f.sentence.length > 200 ? 18 : 20, lines = Math.ceil((f.sentence.length * size * 0.0056) / w) + 1, h = Math.min(4.2, lines * size * 0.019), under = 1.6 + h + 0.15;
        const items = [
            { image: figure.png({ dpi: 192 }), x: EDGE, y: 1.6, w: 7.5, h: (7.5 * 560) / 860, alt: f.sentence },
            { text: f.sentence, x: side, y: 1.6, w, h, size, color: INK, valign: 'top' },
        ];
        if (small && under + small.length * 0.45 < 6.6) items.push({ table: small.map((r, i) => r.map((c) => ({ text: String(c), color: i ? INK : '#ffffff', bold: !i }))), widths: [w * 0.37, w * 0.22, w * 0.41], x: side, y: under, w, h: small.length * 0.47, size: 18 });
        if (told.length) items.push({ text: told.map((c) => c.text).join(' '), x: EDGE, y: 6.6, w: WIDE - 2 * EDGE - 0.8, h: 0.65, size: 18, color: AMBER, valign: 'top' });
        out.push({ title: title(f.headline), items, notes: [f.question, f.caption, ...f.method, ...f.cautions.map((c) => c.text)].join('\n') });
    }

    out.push({ title: title('The data, and how it was worked out'), content: [...report.about, report.dataWords, ...report.methodWords].map((t) => ({ text: t, size: 18, color: DIM, after: 8 })) });
    return out;
}

export function options(report) {
    const { title, author, subtitle } = report.options;
    return { font: 'Segoe UI', properties: { title: title || 'Report', ...(author ? { creator: author } : {}), ...(subtitle ? { subject: subtitle } : {}) } };
}
