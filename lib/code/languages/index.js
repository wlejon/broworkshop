// index.js — every language, made known by loading this. The brace family is in
// clike.js; here are Python, shell, SQL, the markup and the data languages.

import { defineLanguage, embed, indentOf, push } from '../lexer.js';
import { BRACKET, C_COMMENTS, code, comment, goOn, identifier, NUMBER, SPACE, string } from './common.js';
import { withExpr } from './clike.js';

defineLanguage({
    name: 'text', aliases: ['plaintext', 'plain', ''], extensions: ['txt', 'log'], folding: 'indent', pairs: ['()', '[]', '{}', '""'],
    modes: { code: [['.+', 'text']] },
});

// ── Python ──────────────────────────────────────────────────────────────────

const holes = (mode) => [['\\{\\{|\\}\\}', 'escape'], ['\\{', 'bracket', 'push ' + mode]];

defineLanguage({
    name: 'python', aliases: ['py', 'python3'], extensions: ['py', 'pyi', 'pyw'], names: ['sconstruct', 'wscript'],
    comments: { line: '#' }, folding: 'indent', indentAfter: /:\s*(?:#.*)?$/, outdentAfter: /^\s*(?:return|pass|break|continue|raise)\b/,
    outline: [[/^\s*(?:async\s+)?def\s+(\w+)/, 'function'], [/^\s*class\s+(\w+)/, 'class'], [/^([A-Za-z_]\w*)\s*(?::[^=]+)?=(?!=)/, 'variable']],
    modes: {
        ...withExpr(code(identifier({
            keyword: 'and as class def del from global import in is lambda nonlocal not or', control: 'assert async await break case continue elif else except finally for if match pass raise return try while with yield',
            constant: 'True False None NotImplemented Ellipsis', builtin: 'self cls abs all any bool bytes callable chr dict dir enumerate filter float format frozenset getattr hasattr hash id input int isinstance issubclass iter len list map max min next object open ord print property range repr reversed round set setattr sorted staticmethod classmethod str sum super tuple type vars zip',
        }, { types: 'class' }), [
            ['[rR]?[fFtT][rR]?"""', 'string', 'push ft2'], ["[rR]?[fFtT][rR]?'''", 'string', 'push ft1'],
            ['[rRbBuU]{0,2}"""', 'string', 'push t2'], ["[rRbBuU]{0,2}'''", 'string', 'push t1'],
            ['[rR]?[fFtT][rR]?"', 'string', 'push f2'], ["[rR]?[fFtT][rR]?'", 'string', 'push f1'],
            ['[rRbBuU]{0,2}"', 'string', 'push s2'], ["[rRbBuU]{0,2}'", 'string', 'push s1'],
            ['@[\\w.]+', (t, lx) => { if (!lx.prev) return 'meta'; lx.end = lx.pos + 1; return 'operator'; }],
        ], { hash: true })),
        s1: string("'"), s2: string('"'), t1: string("'''", { multi: true }), t2: string('"""', { multi: true }),
        f1: string("'", { extra: holes('expr1') }), f2: string('"', { extra: holes('expr1') }),
        ft1: string("'''", { multi: true, extra: holes('expr') }), ft2: string('"""', { multi: true, extra: holes('expr') }),
    },
});

// ── Shell ───────────────────────────────────────────────────────────────────

const VARIABLE = ['\\$(?:[\\w]+|[@*#?$!-])', 'variable'];
const EXPANSION = [['\\$\\(', 'bracket', 'push sub'], ['\\$\\{', 'bracket', 'push param'], VARIABLE];
const shellWord = identifier({
    keyword: 'function local export readonly declare typeset unset alias source set shift trap', control: 'if then elif else fi for in do done while until case esac return exit break continue select',
    builtin: 'echo printf read cd pwd test eval exec kill wait grep sed awk cat ls rm cp mv mkdir find xargs sort head tail cut tr git cmake make',
    constant: 'true false',
}, { capitals: false, constants: false });
const shell = [
    SPACE,
    ['(?<![^\\s;(&|])#.*', 'comment'],
    ['^\\s*[\\w*?.|-]+\\)', 'operator'],
    ['\\\\$', 'escape', goOn], ['\\\\.', 'escape'],
    ['<<-?\\s*(?:"\\w+"|\'\\w+\'|\\\\?\\w+)', 'operator', (lx) => push(lx.state, 'heredocLine', lx.text.replace(/[^\w]/g, ''))],
    ["\\$?'", 'string', 'push sq'], ['"', 'string', 'push dq'], ['`', 'string', 'push tick'],
    ...EXPANSION,
    ['[A-Za-z_]\\w*(?=\\+?=)', 'variable'],
    ['--?[A-Za-z][\\w-]*', 'attribute'],
    ['[A-Za-z_][\\w.-]*(?=\\s*\\(\\))', 'function'],
    ['[A-Za-z_][\\w-]*', (t, lx) => { const type = shellWord(t, lx); return type === 'variable' ? 'text' : type; }],
    ['\\d+(?![\\w.])', 'number'],
    BRACKET,
    ['[|&;<>=!*?+~]+', 'operator'],
];

defineLanguage({
    name: 'shell', aliases: ['sh', 'bash', 'zsh', 'console'], extensions: ['sh', 'bash', 'zsh', 'ksh'], names: ['.bashrc', '.bash_profile', '.profile', '.zshrc', '.envrc'],
    comments: { line: '#' }, folding: 'indent', indentAfter: /(?:\b(?:then|do|else|in)|\{)\s*$/, outdent: /^\s*(?:fi|done|esac|else|elif)\b/,
    outline: [[/^\s*(?:function\s+)?([\w.-]+)\s*\(\)/, 'function'], [/^\s*function\s+([\w.-]+)/, 'function'], [/^(?:export\s+|readonly\s+)?([A-Za-z_]\w*)=/, 'variable']],
    modes: {
        code: shell,
        sub: [['\\)', 'bracket', 'pop'], ['\\(', 'bracket', 'push sub'], ...shell],
        param: [['\\}', 'bracket', 'pop'], ...EXPANSION, ['\\w+', 'variable'], ['[^\\w}$]', 'operator']],
        heredocLine: { eol: (lx) => push(lx.state.parent, 'heredoc', lx.state.data), rules: shell },
        heredoc: { base: 'string', rules: [
            ['^\\s*\\w+$', (t, lx) => (t.trim() === lx.state.data ? 'operator' : 'string'), (lx) => (lx.text.trim() === lx.state.data ? lx.state.parent : undefined)],
            ...EXPANSION, ['[^$]+', 'string']] },
        sq: string("'", { multi: true, escapes: false }), dq: string('"', { multi: true, extra: EXPANSION }), tick: string('`', { multi: true }),
    },
});

// ── SQL ─────────────────────────────────────────────────────────────────────

defineLanguage({
    name: 'sql', aliases: ['sqlite', 'mysql', 'postgres', 'postgresql'], extensions: ['sql'], ignoreCase: true, comments: { line: '--', block: ['/*', '*/'] },
    outline: [[/^\s*create\s+(?:or\s+replace\s+)?(?:temp(?:orary)?\s+|unique\s+)?(?:table|view|index|function|procedure|trigger)\s+(?:if\s+not\s+exists\s+)?([\w."`]+)/i, 'class']],
    modes: {
        code: [SPACE, ['--.*', 'comment'], ['/\\*', 'comment', 'push comment'], ["'", 'string', 'push sq'], ['"[^"]*"?|`[^`]*`?', 'variable'],
            ['[A-Za-z_]\\w*', identifier(Object.fromEntries(Object.entries({
                keyword: 'select from where insert into values update set delete create alter drop table view index unique primary key foreign references constraint default check on using join inner left right full outer cross natural group by order having limit offset distinct as and or not in is like ilike between exists union all any intersect except with recursive returning cascade if temporary temp trigger function procedure begin commit rollback transaction grant revoke asc desc over partition window add column rename to replace conflict do nothing explain analyze',
                control: 'case when then else end return loop while', constant: 'null true false current_timestamp current_date',
                type: 'int integer bigint smallint tinyint serial bigserial real double precision float numeric decimal boolean bool char varchar text blob bytea date time timestamp timestamptz interval json jsonb uuid',
            }).map(([k, v]) => [k, v + ' ' + v.toUpperCase()])), { capitals: false, constants: false })],
            [NUMBER, 'number'], BRACKET, ['[$:@?]\\w*', 'variable'], ['[.,;]', 'punctuation'], ['[+\\-*/%=<>!|&^~]+', 'operator']],
        comment: comment(),
        sq: { base: 'string', rules: [["''", 'escape'], ["'", 'string', 'pop'], ["[^']+", 'string']] },
    },
});

// ── HTML, CSS ───────────────────────────────────────────────────────────────

const tagRules = (end) => [
    SPACE, ['/?>', 'tag', end], ['"', 'string', 'push dq'], ["'", 'string', 'push sq'],
    ['=', 'operator'], ['[^\\s=>"\'/]+', (t, lx) => (lx.prev === '=' ? 'string' : 'attribute')], ['/', 'tag'],
];
const embedded = (name, end) => (lx) => (lx.text === '/>' ? lx.state.parent : embed(lx.state.parent, name, end));

defineLanguage({
    name: 'html', aliases: ['xml', 'svg', 'htm', 'vue'], extensions: ['html', 'htm', 'xhtml', 'xml', 'svg', 'vue', 'plist', 'xaml', 'csproj', 'vcxproj'],
    comments: { block: ['<!--', '-->'] }, folding: 'indent', closeTags: true,
    outline: [[/<(?:h[1-6]|title)\b[^>]*>([^<]+)/i, 'string'], [/<[\w-]+\b[^>]*\bid\s*=\s*["']([\w:-]+)/, 'property']],
    modes: {
        code: [
            ['<!--', 'comment', 'push comment'], ['<!\\[CDATA\\[.*?\\]\\]>', 'string'], ['<[!?][^>]*>?', 'meta'],
            ['<[sS][cC][rR][iI][pP][tT](?![\\w:-])', 'tag', 'push script'], ['<[sS][tT][yY][lL][eE](?![\\w:-])', 'tag', 'push style'],
            ['</?[A-Za-z][\\w:.-]*', 'tag', 'push tag'], ['&#?\\w+;', 'escape'], ['[^<&]+', 'text'],
        ],
        tag: tagRules('pop'), script: tagRules(embedded('javascript', 'script')), style: tagRules(embedded('css', 'style')),
        comment: { base: 'comment', rules: [['-->', 'comment', 'pop'], ['[^-]+', 'comment']] },
        dq: { base: 'string', rules: [['"', 'string', 'pop'], ['&#?\\w+;', 'escape'], ['[^"&]+', 'string']] },
        sq: { base: 'string', rules: [["'", 'string', 'pop'], ['&#?\\w+;', 'escape'], ["[^'&]+", 'string']] },
    },
});

defineLanguage({
    name: 'css', aliases: ['scss', 'less'], extensions: ['css', 'scss', 'less'], comments: { block: ['/*', '*/'] },
    outline: [[/^\s*([^\s{}/@][^{}]*?)\s*\{/, 'class'], [/^\s*(@[\w-]+[^{;]*?)\s*\{/, 'namespace']],
    modes: {
        code: [
            SPACE, ['/\\*', 'comment', 'push comment'], ['//.*', 'comment'], ['"', 'string', 'push dq'], ["'", 'string', 'push sq'],
            ['@[\\w-]+', 'control'],
            ['--[\\w-]+(?=\\s*:)', 'variable', 'push value'],
            ['[$]?[a-zA-Z-][\\w-]*(?=\\s*:(?![^;{}]*\\{))', 'property', 'push value'],
            ['\\.-?[A-Za-z_][\\w-]*', 'type'], ['#[\\w-]+', 'constant'], ['::?[\\w-]+', 'keyword'], ['&', 'keyword'],
            ['[A-Za-z][\\w-]*', 'tag'], ['[\\d.]+[\\w%]*', 'number'], BRACKET, ['[,;]', 'punctuation'], ['[>+~*=^$|:]', 'operator'],
        ],
        value: [
            SPACE, ['/\\*', 'comment', 'push comment'], [';', 'punctuation', 'pop'], ['(?=[{}])', 'text', 'pop'], ['"', 'string', 'push dq'], ["'", 'string', 'push sq'],
            ['#[\\da-fA-F]{3,8}(?![\\w-])', 'number'], ['[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:e[+-]?\\d+)?(?:%|[a-zA-Z]+)?', 'number'], ['!\\s*important', 'control'],
            ['--[\\w-]+|\\$[\\w-]+', 'variable'], ['[A-Za-z-][\\w-]*(?=\\()', 'function'], ['[A-Za-z-][\\w-]*', 'text'], BRACKET, [',', 'punctuation'], ['[-+*/:=<>]', 'operator'],
        ],
        comment: comment(), dq: string('"'), sq: string("'"),
    },
});

// ── JSON, YAML, TOML ────────────────────────────────────────────────────────

const VALUES = ['(?:true|false|null|yes|no|on|off|inf|nan|~)(?![\\w.:-])', 'constant'];

defineLanguage({
    name: 'json', aliases: ['jsonc', 'json5'], extensions: ['json', 'jsonc', 'json5', 'webmanifest', 'ipynb', 'geojson', 'map'], names: ['.eslintrc', '.prettierrc'],
    comments: C_COMMENTS, pairs: ['()', '[]', '{}', '""'], outline: [[/^\s*"([^"]+)"\s*:\s*[[{]/, 'property']],
    modes: {
        code: [SPACE, ['"(?:[^"\\\\]|\\\\.)*"(?=\\s*:)', 'property'], ['"', 'string', 'push dq'], ["'", 'string', 'push sq'],
            ['//.*', 'comment'], ['/\\*', 'comment', 'push comment'], VALUES, ['-?' + '(?:' + NUMBER + ')', 'number'],
            ['[A-Za-z_$][\\w$]*(?=\\s*:)', 'property'], BRACKET, ['[,:]', 'punctuation'], ['[^\\s]', 'invalid']],
        comment: comment(), dq: string('"'), sq: string("'"),
    },
});

defineLanguage({
    name: 'yaml', aliases: ['yml'], extensions: ['yaml', 'yml', 'clang-format', 'clang-tidy'], comments: { line: '#' }, folding: 'indent', indentAfter: /(?::|[|>][+-]?)\s*(?:#.*)?$/,
    outline: [[/^([^\s#'"-][^:#]*):(?:\s|$)/, 'property'], [/^ {2}([^\s#'"-][^:#]*):\s*$/, 'property']],
    modes: {
        code: [
            SPACE, ['(?<!\\S)#.*', 'comment'], ['^(?:---|\\.\\.\\.)(?!\\S)', 'meta'], ['-(?=\\s|$)', 'punctuation'],
            ['"(?:[^"\\\\]|\\\\.)*"(?=\\s*:)|\'[^\']*\'(?=\\s*:)', 'property'],
            ['[^\\s#\'"\\[\\]{},&*!|>%@`:-](?:[^#:{}\\[\\],]|:(?=\\S))*(?=\\s*:(?:\\s|$))', 'property'],
            ['"', 'string', 'push dq'], ["'", 'string', 'push sq'],
            ['[|>][+-]?\\d*[+-]?(?=\\s*(?:#.*)?$)', 'operator', (lx) => push(lx.state, 'block', String(indentOf(lx.line)))],
            ['[&*][\\w-]+', 'variable'], ['!\\S*', 'type'], VALUES, ['-?\\d[\\d_.]*(?:[eE][+-]?\\d+)?(?=\\s|$|,|\\]|\\})', 'number'],
            BRACKET, ['[:,?]', 'punctuation'], ['[^\\s#:,\\[\\]{}]+', 'string'],
        ],
        block: { base: 'string', rules: [
            ['^(?=.)', 'string', (lx) => (lx.line.trim() && indentOf(lx.line) <= Number(lx.state.data) ? lx.state.parent : undefined)], ['.+', 'string']] },
        dq: string('"', { multi: true }), sq: string("'", { multi: true, escapes: false }),
    },
});

defineLanguage({
    name: 'toml', aliases: ['ini', 'conf'], extensions: ['toml', 'ini', 'cfg', 'conf', 'editorconfig', 'gitconfig', 'properties'], names: ['cargo.lock', '.editorconfig', '.gitconfig'],
    comments: { line: '#' }, folding: 'heading', heading: (text) => (/^\s*\[/.test(text) ? 1 : 0), outline: [[/^\s*\[+([^\]]+)\]/, 'namespace']],
    modes: {
        code: [
            SPACE, ['[#;].*', 'comment'], ['^\\s*\\[+[^\\]]*\\]+', 'heading'], ['(?:[\\w.-]+|"[^"]*"|\'[^\']*\')(?=\\s*=)', 'property'],
            ['"""', 'string', 'push t2'], ["'''", 'string', 'push t1'], ['"', 'string', 'push dq'], ["'", 'string', 'push sq'],
            ['\\d{4}-\\d\\d-\\d\\d(?:[T ][\\d:.]+(?:Z|[+-][\\d:]+)?)?', 'number'], VALUES, ['[+-]?(?:' + NUMBER + ')', 'number'],
            BRACKET, ['[=]', 'operator'], [',', 'punctuation'], ['[^\\s=,\\[\\]{}]+', 'text'],
        ],
        t2: string('"""', { multi: true }), t1: string("'''", { multi: true, escapes: false }), dq: string('"'), sq: string("'", { escapes: false }),
    },
});

// ── Markdown ────────────────────────────────────────────────────────────────

const fence = (lx) => {
    const [, mark, info] = /^\s*(`{3,}|~{3,})\s*([\w+#-]*)/.exec(lx.text);
    return embed(push(lx.state, 'fenceEnd'), info || 'text', 'fence', mark);
};

defineLanguage({
    name: 'markdown', aliases: ['md', 'mdx'], extensions: ['md', 'markdown', 'mdx'], start: 'head', comments: { block: ['<!--', '-->'] },
    folding: 'heading', heading: (text) => { const m = /^(#{1,6})\s/.exec(text); return m ? m[1].length : 0; },
    pairs: ['()', '[]', '{}', '""', '``'], wrap: true,
    outline: [[/^#{1,6}\s+(.*?)\s*#*$/, 'string']],
    modes: {
        head: [['^---\\s*$', 'meta', () => embed(push(push(null, 'code'), 'fenceEnd'), 'yaml', 'rule', '---')], ['(?=.)', 'text', 'to code']],
        code: [
            ['^#{1,6}\\s.*', 'heading'], ['^\\s*(?:`{3,}[^`]*|~{3,}.*)$', 'code', fence], ['^\\s*(?:[-*_]\\s*){3,}$', 'punctuation'],
            ['^\\s*(?:[-*+]|\\d+[.)])\\s+(?:\\[[ xX]\\]\\s)?', 'keyword'], ['^\\s*(?:>\\s?)+', 'keyword'],
            ['\\\\.', 'escape'], ['``.*?``|`[^`]+`', 'code'], ['<!--', 'comment', 'push comment'],
            ['!?\\[[^\\]]*\\](?:\\([^)]*\\)|\\[[^\\]]*\\])', 'link'], ['<?https?://[^\\s>)]+>?', 'link'], ['</?[A-Za-z][^>]*>', 'tag'],
            ['\\*\\*[^*]+\\*\\*|__[^_]+__', 'strong'], ['\\*[^\\s*][^*]*\\*|(?<!\\w)_[^\\s_][^_]*_(?!\\w)', 'emphasis'], ['~~[^~]+~~', 'deleted'],
            ['[^\\\\`<!\\[*_~h]+|h', 'text'],
        ],
        comment: { base: 'comment', rules: [['-->', 'comment', 'pop'], ['[^-]+', 'comment']] },
        fenceEnd: [['.*', 'code', 'pop']],
    },
});

defineLanguage({
    name: 'diff', aliases: ['patch'], extensions: ['diff', 'patch'], pairs: [],
    modes: { code: [['^(?:diff|index|---|\\+\\+\\+).*', 'heading'], ['^@@.*', 'meta'], ['^\\+.*', 'inserted'], ['^-.*', 'deleted'], ['.+', 'text']] },
});

defineLanguage({
    name: 'cmake', extensions: ['cmake'], names: ['cmakelists.txt'], comments: { line: '#' },
    outline: [[/^\s*(?:function|macro|add_library|add_executable|project)\s*\(\s*([\w:.-]+)/i, 'function']],
    modes: {
        code: [SPACE, ['#.*', 'comment'], ['"', 'string', 'push dq'], ['\\$(?:ENV)?\\{[^}]*\\}', 'variable'], ['\\$<', 'operator'],
            ['(?:if|elseif|else|endif|foreach|endforeach|while|endwhile|return|break|continue)(?=\\s*\\()', 'control'], ['[A-Za-z_]\\w*(?=\\s*\\()', 'function'],
            ['(?:ON|OFF|TRUE|FALSE)\\b', 'constant'], ['[A-Z][A-Z\\d_]+\\b', 'keyword'], ['[\\w./:+-]+', 'text'], BRACKET],
        dq: string('"', { multi: true, extra: [['\\$\\{[^}]*\\}', 'variable']] }),
    },
});
