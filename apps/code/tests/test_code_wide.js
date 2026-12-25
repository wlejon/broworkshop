// Every script of the repository read as JavaScript: what the refactorings and the formatter stand on.
import { check, test, done, tier } from '/lib/kit/test.js';
import { Doc } from '/lib/code/document.js';
import { edited, format } from '/lib/code/format/index.js';
import { tokensOf } from '/lib/code/format/tokens.js';
import { detectIndent } from '/lib/code/structure.js';
import { parse, ParseError, walk } from '/lib/code/js/parse.js';
import { analyse } from '/lib/code/js/scope.js';

const fs = require('fs'), path = require('path');
const root = path.resolve(bro.app.dir, '../..');
const files = [];
const look = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) { if (!/^(?:\.|node_modules$|out$|dist$|build)/.test(e.name)) look(p); } else if (/\.m?js$/.test(e.name) && fs.statSync(p).size < 1024 * 1024) files.push(p); } };
look(root);
const some = files.filter((f, i) => i % tier(10, 1) === 0);
// The files of docs/ that end in -api.js tell of calls in the form of a script, and some write what is none: `f(a, b?)`, `[...]`.
const isTold = (name) => /(?:^|[\\/])docs[\\/][^\\/]+-api\.js$/.test(name);

test('all are read, and every node and token is where it says', () => {
    const wrong = [];
    for (const f of some) {
        const text = fs.readFileSync(f, 'utf8').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
        try {
            const m = analyse(text);
            let at = 0, bad = '';
            for (const t of m.ast.tokens) { if (t.start < at || t.end <= t.start) bad ||= `the token at ${t.start}`; at = t.end; }
            walk(m.ast, (n, p) => { if (p && (n.start < p.start || n.end > p.end)) bad ||= `${n.type} at ${n.start} in ${p.type}`; });
            // Between the tokens are only spaces and comments.
            let rest = '', from = 0;
            for (const x of [...m.ast.tokens, ...m.ast.comments].sort((a, b) => a.start - b.start)) { rest += text.slice(from, x.start); from = x.end; }
            if ((rest + text.slice(from)).trim()) bad ||= `text that is in no token: ${(rest + text.slice(from)).trim().slice(0, 40)}`;
            if (bad) wrong.push(`${path.relative(root, f)}: ${bad}`);
        } catch (e) {
            if (isTold(f) && e instanceof ParseError) console.log(`  ${path.relative(root, f)} is not a script: ${e.message}`);
            else wrong.push(`${path.relative(root, f)}: ${e.message}`);
        }
    }
    console.log(`  ${some.length} files`);
    check(files.length > 100 && !wrong.length, `${wrong.length} of ${some.length}: ${wrong.slice(0, 40).join('; ')}`);
    check(parse('').body.length === 0, 'nothing at all');
});

const LANGUAGES = { js: 'javascript', mjs: 'javascript', ts: 'typescript', json: 'json', css: 'css', html: 'html', md: 'markdown' };
test('formatted, all have the tokens they had, and twice is as once', () => {
    const all = [], wrong = [], unread = [], count = {};
    const find = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) { if (!/^(?:\.|node_modules$|out$|dist$|build)/.test(e.name)) find(p); } else if (LANGUAGES[e.name.split('.').pop()] && fs.statSync(p).size < 512 * 1024) all.push(p); } };
    find(root);
    // The words of a comment, wherever its lines begin.
    const squeezed = (list) => list.map((t) => `${t.type} ${t.type === 'comment' || t.type === 'line' ? t.value.replace(/[ \t]*\n[ \t]*/g, '\n').trimEnd() : t.value}`);
    let lines = 0, changed = 0;
    const seen = {};
    for (const f of all) {
        const language = LANGUAGES[f.split('.').pop()], step = tier(language === 'javascript' ? 10 : 2, 1);
        seen[language] = (seen[language] || 0) + 1;
        if (seen[language] % step) continue;
        const text = fs.readFileSync(f, 'utf8').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'), indent = detectIndent(new Doc(text)), name = path.relative(root, f);
        let edits;
        try { edits = format(text, { language, file: f, indent }); } catch (e) { (/more than spaces/.test(e.message) ? wrong : unread).push(`${name}: ${e.message}`); continue; }
        if (!edits) continue;
        try {
            const next = edited(text, edits), again = format(next, { language, file: f, indent });
            if (again.length) wrong.push(`${name}: again at line ${next.slice(0, again[0].from).split('\n').length}`);
            if (language in { javascript: 1, typescript: 1, json: 1, css: 1 }) {
                const a = squeezed(tokensOf(text, language)), b = squeezed(tokensOf(next, language)), at = a.findIndex((t, i) => t !== b[i]);
                if (at >= 0 || a.length !== b.length) wrong.push(`${name}: ${a[at]} became ${b[at]}`);
                // A line end between two tokens can be a semicolon.
                if (language === 'javascript' && parse(text).tokens.map((t) => +t.nl).join('') !== parse(next).tokens.map((t) => +t.nl).join('')) wrong.push(`${name}: other lines`);
            }
            const old = text.split('\n'), now = new Set(next.split('\n')), n = old.filter((l) => !now.has(l)).length;
            count[language] = (count[language] || 0) + 1;
            lines += old.length;
            changed += n;
        } catch (e) { wrong.push(`${name}: ${e.message}`); }
    }
    console.log(`  ${JSON.stringify(count)}, ${changed} of ${lines} lines would change; not read: ${unread.length}`);
    for (const u of unread.slice(0, 20)) console.log(`    ${u}`);
    check(!wrong.length, `${wrong.length} wrong: ${wrong.slice(0, 40).join('; ')}`);
    const scripts = unread.filter((u) => /\.m?js:/.test(u) && !isTold(u.slice(0, u.search(/js: /) + 2)));
    check(!scripts.length, `scripts not read: ${scripts.join('; ')}`);
});

done('apps/code wide');
