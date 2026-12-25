// tokens.js — a text as tokens and comments for the formatter, each with where it is:
// { type, value, start, end }, type 'name', 'number', 'string', 'regexp', 'template', 'mark', 'comment' or 'line' (a comment
// to the end of its line). What is in none of them is space. Throws where the text is not what its language says.

import { parse } from '../js/parse.js';

const JS_MARK = '\\.\\.\\.|=>|===|!==|\\*\\*=|<<=|&&=|\\|\\|=|\\?\\?=|\\?\\.(?!\\d)|==|!=|\\*\\*|\\*=|\\+\\+|\\+=|--|-=|<<|<=|>=|&&|&=|\\|\\||\\|=|\\?\\?|\\^=|%=|\\/=|[^\\s\\w]';
const STRINGS = '"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"|\'(?:[^\'\\\\\\n]|\\\\[\\s\\S])*\'';
const COMMENTS = '(\\/\\*[\\s\\S]*?\\*\\/)|(\\/\\/[^\\n]*)';
const NUMBER = '(?:\\d[\\w.]*(?:(?<=[eE])[+-]\\d+)?|\\.\\d[\\w]*)';
// Groups: 1 block comment, 2 line comment, 3 string, 4 name, 5 number, 6 mark.
const SPECS = {
    typescript: `${COMMENTS}|(${STRINGS})|([#@]?[A-Za-z_$\\u0080-\\uffff][\\w$\\u0080-\\uffff]*)|(${NUMBER})|(${JS_MARK})`,
    json: `${COMMENTS}|(${STRINGS})|([A-Za-z_$][\\w$]*)|([+-]?${NUMBER})|([{}[\\],:])`,
    // In CSS a // is only a comment where a line or a space is before it: not in an address.
    css: `(\\/\\*[\\s\\S]*?\\*\\/)|((?<![^\\s])\\/\\/[^\\n]*)|(${STRINGS}|(?<![\\w-])url\\(\\s*(?!["'\\s])[^)\\n]*\\))|((?:[^\\s{}()[\\];:,"'/\\\\]|\\\\[\\s\\S])+)|((?!))|([{}()[\\];:,/])`,
};
const TYPES = ['', 'comment', 'line', 'string', 'name', 'number', 'mark'];
const REGEXP = /\/(?![*/])(?:[^\\/[\n]|\\[^\n]|\[(?:[^\]\\\n]|\\[^\n])*\])+\/[A-Za-z]*/y;
const VALUE_NEXT = /^(?:return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await|instanceof|default|extends)$/;
const HEAD = /^(?:if|while|for|with)$/, OPEN = { ')': '(', ']': '[', '}': '{' };

export function tokensOf(text, language) {
    if (language === 'javascript') {
        const { tokens, comments } = parse(text);
        return [...tokens, ...comments.map((c) => ({ type: c.block ? 'comment' : 'line', value: text.slice(c.start, c.end), start: c.start, end: c.end }))].sort((a, b) => a.start - b.start);
    }
    const re = new RegExp(SPECS[language], 'g'), out = [], open = [], ts = language === 'typescript';
    let pos = 0, prev = null, heads = false;
    const fail = (why, at) => { throw new Error(`line ${text.slice(0, at).split('\n').length}: ${why}`); };
    const add = (type, start, end) => { const t = { type, value: text.slice(start, end), start, end }; out.push(t); if (type !== 'comment' && type !== 'line') prev = t; pos = end; return t; };
    // The text of a template from `at` on, whose piece began at `start`.
    const template = (start, at) => {
        for (; at < text.length; at++) {
            if (text[at] === '\\') at++;
            else if (text[at] === '`') { add('template', start, at + 1); return; } else if (text[at] === '$' && text[at + 1] === '{') { open.push({ value: '${', at: start }); add('template', start, at + 2); return; }
        }
        fail('a template that does not end', start);
    };
    for (;;) {
        while (pos < text.length && /[\s\ufeff]/.test(text[pos])) pos++;
        if (pos >= text.length) break;
        if (ts && !pos && text.startsWith('#!')) { add('line', 0, text.split('\n', 1)[0].length); continue; }
        if (ts && text[pos] === '`') { template(pos, pos + 1); continue; }
        if (ts && text[pos] === '/') {
            const value = !prev || VALUE_NEXT.test(prev.value) || (prev.type === 'mark' && !/^(?:[\])}]|\+\+|--)$/.test(prev.value)) || (prev.value === ')' && heads);
            REGEXP.lastIndex = pos;
            const m = value && REGEXP.exec(text);
            if (m) { add('regexp', pos, pos + m[0].length); continue; }
        }
        re.lastIndex = pos;
        const m = re.exec(text);
        if (!m || m.index !== pos) fail(`${JSON.stringify(text[pos])} is not understood`, pos);
        const type = TYPES[m.findIndex((g, i) => i && g !== undefined)], [value] = m, before = prev;
        if (type === 'mark' && (value === '"' || value === "'")) fail('a string that does not end', pos);
        if (type === 'mark' && value === '}' && open.length && open[open.length - 1].value === '${') { open.pop(); template(pos, pos + 1); continue; }
        add(type, pos, pos + value.length);
        if (type !== 'mark') continue;
        if (/^[([{]$/.test(value)) open.push({ value, at: pos - 1, head: !!before && before.type === 'name' && HEAD.test(before.value) });
        else if (OPEN[value]) { const o = open.pop(); if (!o || o.value !== OPEN[value]) fail(`${value} closes nothing`, pos - 1); heads = !!o.head; }
    }
    if (open.length) fail(`${open[open.length - 1].value} is not closed`, open[open.length - 1].at);
    return out;
}
