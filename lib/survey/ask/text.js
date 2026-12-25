// lib/survey/ask/text.js: a questionnaire as a text one can write by hand, read
// into the spec that survey.js takes, and written back.
//
//   # The library and you
//   asker: Hill Street library
//   anonymous: 5
//
//   ## Your visits
//   visits. How often did you come to the library in the last 3 months?
//   ( ) Not at all
//   ( ) Once or twice
//   ( ) More often
//
//   uses. What did you do there?
//   if: visits is not "Not at all"
//   [ ] Borrow books
//   [ ] other: Something else
//   [ ] alone: None of these
//
// A line `name. words` begins a question (`? words` one without a name), and the
// lines below it say how it is answered. `> words` is something to read.

import { clean, count, fail } from '../common.js';

const HEAD = new Set(['about', 'asker', 'contact', 'thanks', 'anonymous']);
const FLAGS = new Set(['must', 'shuffle', 'background']);

/** The spec of a text. Faults name their line, and come all at once. */
export function readSurvey(text) {
    const spec = { title: '', sections: [] }, faults = [];
    let part = null, q = null;
    const open = () => (part ??= (spec.sections.push({ title: '', questions: [] }), spec.sections[0]));
    const begin = (id, words) => { q = { id, text: clean(words) }; open().questions.push(q); };
    String(text).split(/\r?\n/).forEach((full, i) => {
        const line = full.trim(), wrong = (why) => faults.push(`line ${i + 1}: ${why}`);
        let m;
        if (!line || line.startsWith('//')) return;
        if ((m = /^#\s+(.+)$/.exec(line))) { if (spec.title) wrong('a second title; a part begins with ##'); spec.title = m[1]; return; }
        if ((m = /^##\s+(.+)$/.exec(line))) { part = { title: m[1], questions: [] }; spec.sections.push(part); q = null; return; }
        if ((m = /^>\s*(.+)$/.exec(line))) { begin(undefined, m[1]); q.kind = 'note'; return; }
        if ((m = /^\?\s+(.+)$/.exec(line))) { begin(undefined, m[1]); return; }
        if ((m = /^([A-Za-z]\w*)\.\s+(.+)$/.exec(line))) { begin(m[1], m[2]); return; }
        if ((m = /^([([])\s*[)\]]\s*(.+)$/.exec(line))) {
            if (!q) return wrong('an answer before any question');
            const kind = m[1] === '(' ? 'choice' : 'many', special = /^(other|alone):\s*(.*)$/i.exec(m[2]);
            if (q.kind && q.kind !== kind) return wrong(`"${q.text}" has both ( ) and [ ], or two ways to be answered`);
            q.kind = kind; q.options ??= [];
            if (!special) q.options.push(clean(m[2]));
            else if (special[1].toLowerCase() === 'other') q.other = special[2] || 'Other';
            else (q.alone ??= []).push(clean(special[2]));
            return;
        }
        if ((m = /^[-*]\s+(.+)$/.exec(line))) {
            if (!q) return wrong('an item before any question');
            if (q.kind === 'cards') { const a = /^([^:]+):\s*(.+)$/.exec(m[1]); if (!a) return wrong('a property of the offers is written "- Price: 5 | 10 | 15"'); q.attributes.push({ name: a[1], levels: a[2].split('|').map(clean) }); return; }
            const back = /^reversed:\s*(.+)$/i.exec(m[1]);
            (q.items ??= []).push({ text: clean(back ? back[1] : m[1]), reversed: !!back });
            if (q.kind === 'scale') q.kind = 'grid';
            return;
        }
        if (FLAGS.has(line.toLowerCase())) { if (!q) return wrong(`"${line}" before any question`); q[line.toLowerCase()] = true; return; }
        m = /^([A-Za-z][A-Za-z ]*?)(?::\s*(.*))?$/.exec(line);
        const key = m?.[1].toLowerCase(), v = clean(m?.[2]);
        if (!q) {
            if (part && key === 'if') { part.if = v; return; }
            if (!part && HEAD.has(key)) { if (key === 'anonymous') spec.anonymous = /\d/.test(v) ? { least: +/\d+/.exec(v)[0] } : v !== 'no'; else spec[key] = v; return; }
            return wrong(`"${line}" is not understood here`);
        }
        const kind = (name) => { if (q.kind && q.kind !== name) wrong(`"${q.text}" has two ways to be answered`); q.kind = name; }, numbers = (v.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
        if (key === 'if') q.if = v;
        else if (key === 'stop if') q.stopIf = v;
        else if (key === 'help') q.help = v;
        else if (key === 'none') q.none = v || true;
        else if (key === 'choose') { const n = numbers; q.kind ??= 'many'; if (/at most/.test(v)) q.most = n[0]; else if (/at least/.test(v)) q.least = n[0]; else { q.least = n[0]; q.most = n[n.length - 1]; } }
        else if (key === 'scale') { kind(q.items ? 'grid' : 'scale'); q.scale = v || 'agree'; }
        else if (key === 'number') {
            kind('number');
            const r = /^(?:from\s+)?(-?\d+(?:\.\d+)?)?\s*(?:(?:to|-|–)\s*(-?\d+(?:\.\d+)?))?\s*(.*)$/.exec(v);
            if (r[1] !== undefined) q.from = +r[1];
            if (r[2] !== undefined) q.to = +r[2];
            q.unit = r[3].replace(/,?\s*(with )?decimals$/, ''); q.whole = !/decimals$/.test(r[3]);
        }
        else if (key === 'text') { kind('text'); if (numbers.length) q.lines = numbers[0]; }
        else if (key === 'rank') { kind('rank'); if (numbers.length) q.top = numbers[0]; }
        else if (key === 'pairs') { kind('pairs'); if (numbers.length) q.times = numbers[0]; }
        else if (key === 'best' || key === 'cards') { kind(key); if (key === 'cards') q.attributes = []; if (numbers.length) { q.size = numbers[0]; if (numbers.length > 1) q.times = numbers[1]; } }
        else if (key === 'neither') q.neither = v || true;
        else wrong(`"${line}" is not understood below a question`);
    });
    if (faults.length) fail(faults.length === 1 ? faults[0] : `${count(faults.length, 'line')} to mend: ${faults.join('; ')}`, faults);
    return spec;
}

/** The text of a questionnaire, which `readSurvey` reads as the same one. */
export function writeSurvey(s) {
    const out = [`# ${s.title}`], say = (key, v) => { if (v) out.push(`${key}: ${v}`); };
    say('about', s.about); say('asker', s.asker); say('contact', s.contact); say('thanks', s.thanks); say('anonymous', s.anonymous?.least);
    s.sections.forEach((part, k) => {
        if (part.title) { out.push('', `## ${part.title}`); say('if', part.ifText); }
        for (const q of s.questions) {
            if (q.section !== k) continue;
            out.push('', q.kind === 'note' ? `> ${q.text}` : `${q.id}. ${q.text}`);
            say('help', q.help); say('if', q.ifText);
            for (const f of FLAGS) if (q[f]) out.push(f);
            if (q.options) {
                const box = q.kind === 'many' ? '[ ]' : '( )';
                for (const o of q.options) if (!q.alone?.includes(o)) out.push(`${box} ${o}`);
                if (q.other) out.push(`${box} other: ${q.other}`);
                for (const o of q.alone || []) out.push(`${box} alone: ${o}`);
                if (q.least && q.most) out.push(`choose: ${q.least} to ${q.most}`); else if (q.least) out.push(`choose: at least ${q.least}`); else if (q.most) out.push(`choose: at most ${q.most}`);
            }
            if (q.scale) { const { from, to, labels } = q.scale, all = labels.every(Boolean), ends = labels[0] ? [labels[0], ...(labels.length % 2 && labels[(labels.length - 1) / 2] ? [labels[(labels.length - 1) / 2]] : []), labels[labels.length - 1]] : []; out.push(`scale: ${all && from === 1 ? labels.join(' | ') : [`${from} to ${to}`, ...(all ? labels : ends)].join(' | ')}`); }
            say('none', q.scale?.none || q.none);
            if (q.kind === 'number') out.push(`number: ${[q.from ?? '',q.to !== null ? `to ${q.to}` : '', q.unit, q.whole ? '' : 'with decimals'].filter((x) => x !== '').join(' ')}`.trim());
            if (q.kind === 'text') out.push(`text: ${q.lines}`);
            if (q.kind === 'rank') out.push(`rank: ${q.top}`);
            if (q.kind === 'pairs') out.push(`pairs: ${q.times}`);
            if (q.kind === 'best' || q.kind === 'cards') out.push(`${q.kind}: ${q.size} at a time, ${q.times} times`);
            for (const t of q.items || []) out.push(`- ${t.reversed ? 'reversed: ' : ''}${t.text}`);
            for (const a of q.attributes || []) out.push(`- ${a.name}: ${a.levels.join(' | ')}`);
            say('neither', q.neither); say('stop if', q.stopText);
        }
    });
    return `${out.join('\n')}\n`;
}
