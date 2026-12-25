// lib/report/slides.js — a report as slides: what was found as each title, the
// figure large, the finding beside it, and how it was worked out in the notes.

const INK = '#16181d', DIM = '#565b66', AMBER = '#9a5b00', WIDE = 13.333, EDGE = 0.6;

/** The few columns of a finding's table that fit beside a figure. */
function brief({ columns, rows }) {
    if (rows.length > 6 || rows.length < 2) return null;
    const keep = columns.length <= 3 ? columns.map((_, j) => j) : [0, columns.length > 4 && columns[3] === 'Share' ? 3 : 2, columns.indexOf('95% interval')].filter((j) => j >= 0);
    return [keep.map((j) => columns[j]), ...rows.map((r) => keep.map((j) => r[j]))];
}

export function slidesOf(report) {
    const { options: o, findings, claims } = report, by = [o.author, o.date instanceof Date ? o.date.toISOString().slice(0, 10) : o.date].filter(Boolean).join(', ');
    const title = (words) => ({ text: words, x: EDGE, y: 0.35, w: WIDE - 2 * EDGE, h: 1.05, size: words.length > 70 ? 24 : 28, color: INK, valign: 'middle' });
    const out = [{ title: o.title || 'Report', subtitle: [o.subtitle, by].filter(Boolean).join('\n') || ' ', notes: [...report.intro, ...report.about].join('\n') }];

    const points = claims.length ? claims.map((c) => (c.faults.some((f) => f.severity === 'error') ? { runs: [{ text: c.text, strike: true }, { text: ' (not carried by the numbers)', color: '#b3261e' }] } : { text: c.text })) : findings.map((f) => ({ text: `${f.headline}.` }));
    out.push({ title: title('In short'), content: points.map((p) => ({ ...p, size: points.length > 5 ? 18 : 22, after: 10 })) });

    for (const f of findings) {
        const figure = f.draw({ size: { width: 860, height: 560, text: 19, size: 4.4, line: 2.6, least: 14 } }), small = brief(f.table), told = f.cautions.filter((c) => c.severity !== 'note'), side = 8.75, w = WIDE - side - EDGE;
        const items = [
            { image: figure.png({ dpi: 192 }), x: EDGE, y: 1.6, w: 7.9, h: (7.9 * 560) / 860, alt: f.sentence },
            { text: f.sentence, x: side, y: 1.6, w, h: small ? 2.5 : 3.6, size: f.sentence.length > 260 ? 13 : 15, color: INK, valign: 'top' },
        ];
        if (small) items.push({ table: small, x: side, y: 4.2, w, size: 11, color: INK });
        if (told.length) items.push({ text: told.map((c) => c.text).join('\n'), x: EDGE, y: 6.8, w: WIDE - 2 * EDGE, h: 0.6, size: 11, color: AMBER, valign: 'top' });
        out.push({ title: title(f.headline), items, notes: [f.question, f.caption, ...f.method, ...f.cautions.map((c) => c.text)].join('\n') });
    }

    out.push({ title: title('The data, and how it was worked out'), content: [...report.about, report.dataWords, ...report.methodWords].map((t) => ({ text: t, size: 16, color: DIM, after: 8 })) });
    return out;
}

export function options(report) {
    const { title, author, subtitle } = report.options;
    return { font: 'Segoe UI', properties: { title: title || 'Report', ...(author ? { creator: author } : {}), ...(subtitle ? { subject: subtitle } : {}) } };
}
