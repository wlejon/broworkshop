// layout.js — the spaces between tokens put right, for the languages with braces: how far each
// line is indented, one empty line at most, a space where one is missing. Every line keeps
// what is on it.
//
// A line that surely begins a statement, a member or an element goes where its bracket says. Any other
// one goes on with what is before it, and only moves along with the line where that began: how an
// author lays out a long expression is left alone. So is all that is inside a template string.

import { indentText } from '../structure.js';

const AROUND = new Set('= += -= *= /= %= **= <<= &= |= ^= &&= ||= ??= => == != === !== && || ??'.split(' '));
const GOES_ON = /^(?:else|catch|finally|while|of|in|instanceof|as|satisfies|from|extends|implements)$/;
const VALUE = /^(?:return|default|in|of|yield|await|typeof|new|throw|import|export|type|as|satisfies)$/;
const HEAD = /^(?:if|for|while|switch|catch)$/;

export const widthOf = (space, tab) => { let n = 0; for (const c of space) n += c === '\t' ? tab - (n % tab) : 1; return n; };

/**
 * Edits [{ from, to, text }] of only spaces. `base` is the indentation of what is in no bracket. With `old`, the text is a part of
 * a larger one whose first line begins at that column, and what is before and after its tokens is left alone.
 */
export function layout(text, tokens, language, { indent, base = 0, old = -1 }) {
    const edits = [], unit = indent.size, css = language === 'css', json = language === 'json', part = old >= 0;
    const put = (from, to, next) => { if (text.slice(from, to) !== next) edits.push({ from, to, text: next }); };
    const stack = [{ kind: '', last: true, line: null, ref: null, type: css ? 'css' : 'block' }];
    const real = (t) => t.type !== 'comment' && t.type !== 'line', moved = (r) => (r ? r.now - r.old : 0);
    let prev = null, prev2 = null, prev3 = null, before = null, lead = null, line = { old: 0, now: 0 }, held = 0, headOf = '', closed = '';

    // Whether a bracket is the last thing on its line.
    const isLast = (i) => { let k = i + 1; while (k < tokens.length && !real(tokens[k])) k++; return k >= tokens.length || text.slice(tokens[i].end, tokens[k].start).includes('\n'); };
    const nextReal = (i) => { while (i < tokens.length && !real(tokens[i])) i++; return tokens[i] || null; };

    // The column of a line whose first token is tokens[i].
    const place = (i, was) => {
        const t = tokens[i], frame = stack[stack.length - 1], after = real(t) ? t : nextReal(i), along = (r) => Math.max(0, was + moved(r));
        if (t.type === 'mark' && /^[)\]}]$/.test(t.value)) return frame.last && frame.line ? frame.line.now : along(frame.line);
        if (frame.type === 'switch') {
            if (after && /^(?:case|default)$/.test(after.value) && prev.value !== ':') { const r = { old: was, now: along(frame.line) }; if (real(t)) frame.ref = r; return r.now; }
            return along(frame.ref || frame.line);
        }
        const word = after && after.type === 'name' ? after.value : '', { kind } = frame, p = prev && prev.type === 'mark' ? prev.value : '';
        let sure = false;
        if (!prev) sure = true;
        else if (frame.last && !(GOES_ON.test(word) && !css && (p === '}' || p === ';') && frame.type !== 'object')) {
            if (prev === frame.open) sure = json || !((kind === '[' || kind === '(') && (after.type === 'number' || after.value === '-'));
            else if (p === ',') sure = json || (kind === '[' || kind === '(' ? after.type !== 'number' && after.value !== '-' : frame.type === 'object');
            else if (p === ';') sure = kind === '{' || !kind;
            else if (p === '}') sure = css || ((kind === '{' || !kind) && (!after || after.type !== 'mark' || after.value === '}' || after.value === '@') && after?.type !== 'template');
        }
        if (!sure) return along(frame.ref || frame.line);
        const now = kind ? frame.line.now + unit : base;
        frame.ref = { old: was, now };
        return now;
    };

    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i], from = before ? before.end : 0, gap = text.slice(from, t.start), lines = gap.split('\n').length - 1, frame = stack[stack.length - 1];
        const starts = !before || lines > 0, usual = /^[ \t\n]*$/.test(gap);
        if (starts) {
            lead = t;
            const space = gap.slice(gap.lastIndexOf('\n') + 1), was = !before && part ? old : widthOf(space, indent.size);
            const now = held || !usual ? was : place(i, was);
            line = { old: was, now };
            if (!held && usual && (before || !part)) put(from, t.start, '\n'.repeat(before ? Math.min(lines, 2) : 0) + (now === was ? space : indentText(now, indent)));
            // The other lines of a comment move with its first.
            if (t.type === 'comment' && now !== was && !held) {
                for (let at = text.indexOf('\n', t.start) + 1; at && at < t.end; at = text.indexOf('\n', at) + 1) {
                    const own = /^[ \t]*/.exec(text.slice(at, t.end))[0];
                    if (text[at + own.length] !== '\n') put(at, at + own.length, indentText(Math.max(0, widthOf(own, indent.size) + now - was), indent));
                }
            }
        } else if (!held && usual) {
            const space = spaced(t, gap, frame, i);
            if (space !== gap) put(from, t.start, space);
        }
        if (t.type === 'line' && !held) { const kept = t.value.trimEnd().length; if (kept < t.value.length) put(t.start + kept, t.end, ''); }
        before = t;
        if (!real(t)) continue;

        if (t.type === 'template') { if (t.value[0] === '}') held--; if (t.value.endsWith('${')) held++; } else if (t.type === 'mark' && /^[([{]$/.test(t.value)) {
            stack.push({ kind: t.value, open: t, last: isLast(i), line, ref: null, head: prev && prev.type === 'name' ? prev.value : '', type: t.value === '{' ? typeOf(frame) : 'list' });
            frame.words = '';
        } else if (t.type === 'mark' && /^[)\]}]$/.test(t.value)) {
            const f = stack.pop();
            closed = f.head;
            headOf = f.kind;
            // What comes after `b) {` belongs to the line that the bracket was opened on.
            ({ line } = f);
        } else if (t.type === 'mark' && t.value === ';') frame.words = '';
        else if (t.type === 'name' && /^(?:class|interface|enum)$/.test(t.value) && !(prev && prev.value === '.') && tokens[i + 1] && (tokens[i + 1].type === 'name' || tokens[i + 1].value === '{')) frame.words = t.value;
        prev3 = prev2;
        prev2 = prev;
        prev = t;
    }
    const end = before ? before.end : 0;
    if (!part && /^\s*$/.test(text.slice(end))) put(end, text.length, before ? '\n' : '');
    return edits;

    // What a { begins: 'object' for all with commas between its members.
    function typeOf(frame) {
        if (css) return 'css';
        if (json) return 'object';
        if (!prev) return 'block';
        const { words } = frame;
        if (words) return words === 'class' ? 'class' : 'object';
        if (prev.type === 'name') return VALUE.test(prev.value) ? 'object' : 'block';
        if (prev.type !== 'mark') return 'block';
        if (prev.value === ')') return closed === 'switch' && headOf === '(' ? 'switch' : 'block';
        if (prev.value === ':') return frame.type === 'switch' ? 'block' : 'object';
        return /^(?:=>|[;{}\]>])$/.test(prev.value) ? 'block' : 'object';
    }

    // The space before a token that is on the line of the one before it.
    function spaced(t, gap, frame, i) {
        const p = before, mark = t.type === 'mark' ? t.value : '', was = p.type === 'mark' ? p.value : '';
        if (t.type === 'line') return gap || ' ';
        if (t.type === 'comment' || !real(p)) return gap;
        if (mark === ',') return was === ',' || was === '[' || was === '(' ? gap : '';
        if (mark === ';') return frame.kind === '(' || was === ';' || was === '{' ? gap : '';
        if (gap) return gap;
        const closes = /^[)\]}]$/.test(mark);
        if (was === ',') return closes ? '' : ' ';
        // `;[1].map(f)` guards its own line.
        if (was === ';') return closes || p === lead ? '' : ' ';
        if (css) {
            if (mark === '{') return was || /[#@$]$/.test(p.value) ? (was === ')' || was === ']' ? ' ' : '') : ' ';
            if (was === ':' && frame.kind === '{' && prev2 && prev2.type === 'name' && !prev2.value.startsWith('--') && prev3 && /^[{};]$/.test(prev3.value) && !closes && mark !== ':' && mark !== ';') {
                // `a:hover {` is no declaration.
                for (let k = i; k < tokens.length; k++) if (tokens[k].type === 'mark') { if (tokens[k].value === '{') return ''; if (tokens[k].value === ';' || tokens[k].value === '}') break; }
                return ' ';
            }
            return '';
        }
        if (was === ':') return json || (frame.type === 'object' && prev2 && prev2.type !== 'mark' && prev3 && (prev3 === frame.open || prev3.value === ',')) ? ' ' : '';
        if (json) return '';
        if (AROUND.has(mark) || AROUND.has(was)) return ' ';
        if (mark === '{') return was === ')' || p.type === 'name' ? ' ' : '';
        if (was === '}' && t.type === 'name') return ' ';
        if (mark === '(' && p.type === 'name' && HEAD.test(p.value) && frame.type !== 'class' && frame.type !== 'object' && (!prev2 || (prev2.type === 'mark' ? /^[;{})]$/.test(prev2.value) : prev2.value === 'else' || prev2.value === 'do'))) return ' ';
        return '';
    }
}
