// clike.js — the languages with braces: JavaScript and TypeScript with JSX, C and
// C++, Rust, Go, Java, C#, GLSL, WGSL and brokernel.

import { defineLanguage, push } from '../lexer.js';
import { C_COMMENTS, code, comment, ESCAPE, identifier, string } from './common.js';

const CONTROL = 'if else for while do switch case default break continue return goto';

// `code`, and `expr`: the same inside a string's ${ }, where the last } goes back.
// `expr1` is one that a line's end closes, for strings of one line.
export const withExpr = (rules) => ({
    code: rules,
    expr: [['\\{', 'bracket', 'push expr'], ['\\}', 'bracket', 'pop'], ...rules],
    expr1: { eol: 'pop', rules: [['\\{', 'bracket', 'push expr1'], ['\\}', 'bracket', 'pop'], ...rules] },
});

const commentModes = { comment: comment(), doc: comment('doc') };
const strings = [['"', 'string', 'push dq'], ["'", 'string', 'push sq']];
const stringModes = { dq: string('"'), sq: string("'") };

// ── JavaScript, TypeScript ──────────────────────────────────────────────────

const JS_KEYWORDS = 'const let var function class extends new delete typeof instanceof in of void static get set async import export from as default debugger with';
const JS_CONTROL = 'if else for while do switch case break continue return throw try catch finally await yield';
const TS_KEYWORDS = ' interface type enum namespace module declare abstract implements private public protected readonly keyof infer is satisfies override asserts unique';
const CONTEXTUAL = new Set('get set of from as type async static is module namespace declare abstract readonly default asserts unique infer override public private protected'.split(' '));

// Whether an expression, and not an operator, can come next.
function expects(lx) {
    const { prev, prevType } = lx;
    if (!prev) return true;
    if (prevType === 'keyword' || prevType === 'control') return true;
    if (prevType === 'operator' || prevType === 'punctuation') return prev !== '++' && prev !== '--';
    return prevType === 'bracket' && !/[)\]}]$/.test(prev);
}

const REGEXP = '/(?![*/])(?:[^\\\\/\\[\\n]|\\\\.|\\[(?:[^\\]\\\\\\n]|\\\\.)*\\])+/[a-z]*';

function jsLike(name, { ts, jsx, ...rest }) {
    const plain = identifier({
        keyword: JS_KEYWORDS + (ts ? TS_KEYWORDS : ''), control: JS_CONTROL, constant: 'true false null undefined NaN Infinity',
        builtin: 'this super arguments globalThis',
        ...(ts ? { type: 'string number boolean any unknown never object symbol bigint' } : {}),
    }, { types: 'class extends interface implements new instanceof enum' });
    // A word that is a keyword only in its place is a name where one is used.
    const ident = (text, lx) => {
        const type = plain(text, lx);
        if (type !== 'keyword' || !CONTEXTUAL.has(text)) return type;
        const next = /^\s*(.?.?)/.exec(lx.rest)[1];
        if (next[0] === '(') return text === 'async' ? 'keyword' : 'function';
        return /^(?:[=.,;)\]:?+\-*/<>&|]|$)/.test(next) && !(text === 'default' && next[0] === ':') ? 'variable' : type;
    };
    const rules = code(ident, [
        ['#!.*', 'comment'],
        ...strings,
        ['`', 'string', 'push template'],
        [REGEXP, (t, lx) => { if (expects(lx)) return 'regexp'; lx.end = lx.pos + 1; return 'operator'; }],
        jsx && ['<(?=[A-Za-z_$>])', (t, lx) => (expects(lx) ? 'tag' : 'operator'),
            (lx) => (lx.prevType === 'tag' ? push(lx.state, 'jsxTag') : undefined)],
        ['@[A-Za-z_][\\w.]*', 'meta'],
        ['#?[A-Za-z_$\\u0080-\\uffff][\\w$\\u0080-\\uffff]*', ident],
        ['=>', 'operator'],
    ].filter(Boolean));
    const element = (lx) => { lx.prev = ')'; lx.prevType = 'bracket'; return lx.state.parent; };
    return defineLanguage({
        name, comments: C_COMMENTS, pairs: ['()', '[]', '{}', '""', "''", '``'],
        outline: [
            [/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([\w$]+)/, 'function'],
            [/^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([\w$]+)/, 'class'],
            [/^\s*(?:export\s+)?(?:declare\s+)?(?:interface|type|enum|namespace)\s+([\w$]+)/, 'type'],
            [/^\s*(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[\w$]+\s*=>)/, 'function'],
            [/^(?:export\s+)?(?:const|let|var)\s+([\w$]+)/, 'variable'],
            [/^\s+(?:(?:public|private|protected|static|async|get|set|override|readonly)\s+)*\*?\s*(?!if\b|for\b|while\b|switch\b|catch\b|return\b|function\b|with\b)(#?[\w$]+)\s*\([^;]*\{\s*(?:.*\})?\s*$/, 'method'],
        ],
        modes: {
            ...withExpr(rules), ...commentModes, ...stringModes,
            template: string('`', { multi: true, extra: [['\\$\\{', 'bracket', 'push expr']] }),
            jsxTag: [
                ['\\s+', 'text'],
                ['/>', 'tag', element],
                ['>', 'tag', 'to jsxText'],
                ['\\{', 'bracket', 'push expr'],
                ['"[^"]*"?|\'[^\']*\'?', 'string'],
                ['[\\w$.:-]+', (t, lx) => (lx.prevType === 'tag' && /<$/.test(lx.prev) ? (/^[A-Z]/.test(t) ? 'type' : 'tag') : 'attribute')],
                ['=', 'operator'],
            ],
            jsxText: [
                ['</[\\w$.:-]*\\s*>?', 'tag', element],
                ['<', 'tag', 'push jsxTag'],
                ['\\{', 'bracket', 'push expr'],
                ['&\\w+;', 'escape'],
                ['[^<{&]+', 'text'],
            ],
        },
        ...rest,
    });
}

jsLike('javascript', { jsx: true, aliases: ['js', 'jsx', 'mjs', 'node', 'javascriptreact'], extensions: ['js', 'mjs', 'cjs', 'jsx'] });
jsLike('typescript', { ts: true, aliases: ['ts', 'mts'], extensions: ['ts', 'mts', 'cts'] });
jsLike('tsx', { ts: true, jsx: true, aliases: ['typescriptreact'], extensions: ['tsx'] });

// ── C and C++ ───────────────────────────────────────────────────────────────

const C_TYPES = 'void bool char short int long float double signed unsigned size_t ssize_t ptrdiff_t intptr_t uintptr_t wchar_t auto '
    + 'int8_t int16_t int32_t int64_t uint8_t uint16_t uint32_t uint64_t char8_t char16_t char32_t FILE';
const C_KEYWORDS = 'const static extern inline volatile register restrict typedef struct union enum sizeof';
const CPP_KEYWORDS = ' class namespace using template typename public private protected virtual override final explicit friend operator new delete '
    + 'constexpr consteval constinit concept requires mutable noexcept decltype alignas alignof static_assert thread_local typeid '
    + 'static_cast dynamic_cast reinterpret_cast const_cast export import module and or not xor asm';

const directive = [
    ['#\\s*\\w+', (t, lx) => (lx.line.slice(0, lx.pos).trim() ? 'operator' : 'meta')],
    ['<[\\w./+-]+>', (t, lx) => { if (/^#\s*(?:include|import)/.test(lx.prev)) return 'string'; lx.end = lx.pos + 1; return 'operator'; }],
];
const C_OUTLINE = [
    [/^\s*(?:template\s*<.*>\s*)?(?:typedef\s+)?(?:class|struct|union)\s+(?:\[\[.*?\]\]\s*)?(?:[A-Z_]+\s+)?(\w+)(?=[^;]*$)/, 'class'],
    [/^\s*(?:typedef\s+)?enum\s+(?:class\s+)?(\w+)/, 'type'],
    [/^\s*namespace\s+([\w:]+)/, 'namespace'],
    [/^\s*#\s*define\s+(\w+)/, 'constant'],
    // On one line with its body it has semicolons, and ends with the brace.
    [/^(?!\s*(?:return|else|if|for|while|switch|case|do|new|delete|throw|using|typedef|goto)\b)[\w\s*&:<>,~[\]]*?((?:\w+::)*~?\w+)\s*\((?:[^;]*$|[^;{]*\)[^;{]*\{.*\}\s*$)/, 'function'],
];
const rawString = {
    raw: { base: 'string', rules: [['\\)[^\\s()\\\\"]*"', 'string', (lx) => (lx.text === ')' + lx.state.data + '"' ? lx.state.parent : undefined)], ['[^)]+', 'string'], ['\\)', 'string']] },
};

function cLike(name, more, rest) {
    const ident = identifier({
        keyword: C_KEYWORDS + more, control: CONTROL + (more ? ' try catch throw co_await co_return co_yield' : ''),
        constant: 'true false NULL nullptr', type: C_TYPES, builtin: more ? 'this' : '',
    }, { types: 'class struct enum union namespace typename' });
    return defineLanguage({
        name, comments: C_COMMENTS, outline: C_OUTLINE,
        modes: {
            code: code(ident, [
                ...directive,
                ['(?:u8|[uUL])?R"[^\\s()\\\\"]*\\(', 'string', (lx) => push(lx.state, 'raw', /"(.*)\(/.exec(lx.text)[1])],
                ['(?:u8|[uUL])(?=["\'])', 'string'],
                ['\\[\\[.*?\\]\\]', 'meta'],
                ...strings,
            ]),
            ...commentModes, ...stringModes, ...rawString,
        },
        ...rest,
    });
}

cLike('c', '', { extensions: ['c'] });
cLike('cpp', CPP_KEYWORDS, { aliases: ['c++', 'cc', 'cxx', 'objective-c', 'objc'], extensions: ['cpp', 'cc', 'cxx', 'h', 'hpp', 'hh', 'hxx', 'inl', 'ipp', 'm', 'mm', 'cu'] });

// ── Rust ────────────────────────────────────────────────────────────────────

defineLanguage({
    name: 'rust', aliases: ['rs'], extensions: ['rs'], comments: C_COMMENTS, pairs: ['()', '[]', '{}', '""'],
    outline: [
        [/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:default\s+)?(?:const\s+)?(?:async\s+)?(?:unsafe\s+)?(?:extern\s+(?:"[^"]*"\s+)?)?fn\s+(\w+)/, 'function'],
        [/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|union|trait|type)\s+(\w+)/, 'class'],
        [/^\s*(?:unsafe\s+)?impl(?:<.*?>)?\s+(.*?)\s*(?:where\b.*)?\{?\s*$/, 'class'],
        [/^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+(\w+)/, 'namespace'],
        [/^\s*macro_rules!\s*(\w+)/, 'function'],
        [/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:const|static)\s+(?:mut\s+)?(\w+)\s*:/, 'constant'],
    ],
    modes: {
        code: code(identifier({
            keyword: 'as async const crate dyn enum extern fn impl let mod move mut pub ref static struct trait type union unsafe use where in macro_rules',
            control: 'if else for while loop match break continue return await', constant: 'true false',
            type: 'bool char str String i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 Self', builtin: 'self super',
        }, { types: 'struct enum trait impl type union', macro: true }), [
            ['b?r#*"', 'string', (lx) => push(lx.state, 'raw', '#'.repeat(lx.text.split('#').length - 1))],
            ["b?'(?:" + ESCAPE + "|[^'\\\\])'", 'string'],
            ["'[A-Za-z_]\\w*", 'meta'],
            ['b?"', 'string', 'push dq'],
            ['#!?\\[[^\\]]*\\]?', 'meta'],
        ]),
        comment: comment('comment', true), doc: comment('doc'), dq: string('"', { multi: true }),
        raw: { base: 'string', rules: [['"#*', 'string', (lx) => {
            const { data, parent } = lx.state;
            return lx.text.length - 1 >= data.length ? parent : undefined;
        }], ['[^"]+', 'string']] },
    },
});

// ── Go, Java, C# ────────────────────────────────────────────────────────────

defineLanguage({
    name: 'go', aliases: ['golang'], extensions: ['go'], comments: C_COMMENTS, pairs: ['()', '[]', '{}', '""', "''", '``'], tabs: true,
    outline: [[/^func\s+(?:\([^)]*\)\s*)?(\w+)/, 'function'], [/^type\s+(\w+)/, 'class'], [/^(?:var|const)\s+(\w+)/, 'variable']],
    modes: {
        code: code(identifier({
            keyword: 'package import func var const type struct interface map chan', control: 'if else for range switch case default break continue return goto fallthrough select go defer',
            constant: 'true false nil iota', type: 'bool string byte rune error any int int8 int16 int32 int64 uint uint8 uint16 uint32 uint64 uintptr float32 float64 complex64 complex128',
            builtin: 'append cap clear close copy delete len make max min new panic print println recover',
        }, { types: 'type', constants: false, capitals: false }), [...strings, ['`', 'string', 'push raw']]),
        ...commentModes, ...stringModes, raw: string('`', { multi: true, escapes: false }),
    },
});

const MANAGED_OUTLINE = [
    [/^\s*(?:(?:public|private|protected|internal|static|final|abstract|sealed|partial|readonly|ref|strictfp|non-sealed)\s+)*(?:class|interface|enum|struct|record|@interface)(?:\s+(?:class|struct))?\s+(\w+)/, 'class'],
    [/^\s*namespace\s+([\w.]+)/, 'namespace'],
    [/^\s*(?!return\b|new\b|throw\b|else\b|await\b|yield\b|using\b|if\b|for\b|foreach\b|while\b|switch\b|catch\b|lock\b)(?:@\w+\s+)*(?:[\w<>[\],.?]+\s+)+(\w+)\s*(?:<[^>]*>)?\s*\([^;=]*(?:\{.*|=>.*)?$/, 'method'],
];
const triple = { triple: string('"""', { multi: true }) };

defineLanguage({
    name: 'java', extensions: ['java'], comments: C_COMMENTS, outline: MANAGED_OUTLINE,
    modes: {
        code: code(identifier({
            keyword: 'abstract assert class const enum extends final implements import instanceof interface native new package private protected public record permits sealed static strictfp synchronized throws transient var volatile',
            control: CONTROL + ' try catch finally throw yield', constant: 'true false null', type: 'void boolean byte char short int long float double', builtin: 'this super',
        }, { types: 'class interface enum extends implements new record' }), [['"""', 'string', 'push triple'], ...strings, ['@\\w[\\w.]*', 'meta']]),
        ...commentModes, ...stringModes, ...triple,
    },
});

const holes = [['\\{\\{|\\}\\}', 'escape'], ['\\{', 'bracket', 'push expr1']];
defineLanguage({
    name: 'csharp', aliases: ['cs', 'c#'], extensions: ['cs', 'csx'], comments: C_COMMENTS, outline: MANAGED_OUTLINE,
    modes: {
        ...withExpr(code(identifier({
            keyword: 'abstract as async base checked class const delegate enum event explicit extern fixed get global implicit in init interface internal is lock namespace new operator out override params partial private protected public readonly record ref required sealed set sizeof stackalloc static struct typeof unchecked unsafe using virtual volatile when where with var',
            control: CONTROL + ' foreach try catch finally throw yield await', constant: 'true false null',
            type: 'void bool byte sbyte char short ushort int uint long ulong float double decimal string object dynamic nint nuint', builtin: 'this',
        }, { types: 'class interface struct enum new record' }), [
            ['\\$*"""', 'string', 'push triple'],
            ['(?:\\$@|@\\$)"', 'string', 'push verbatim'],
            ['@"', 'string', 'push verbatim'],
            ['\\$"', 'string', 'push holes'],
            ...strings,
            ['#\\s*\\w+.*', 'meta'],
        ])),
        ...commentModes, ...stringModes, triple: string('"""', { multi: true, escapes: false }),
        holes: string('"', { extra: holes }),
        verbatim: { base: 'string', rules: [['""', 'escape'], ['"', 'string', 'pop'], ['[^"]+', 'string']] },
    },
});

// ── Shaders and kernels ─────────────────────────────────────────────────────

const GPU_FUNCTIONS = 'abs acos all any asin atan atan2 ceil clamp cos cosh cross degrees determinant distance dot exp exp2 floor fma fract inversesqrt '
    + 'inverseSqrt length log log2 max min mix mod modf normalize pow radians reflect refract round sign sin sinh smoothstep sqrt step tan tanh transpose trunc';

defineLanguage({
    name: 'glsl', extensions: ['glsl', 'vert', 'frag', 'comp', 'geom', 'tesc', 'tese', 'vs', 'fs'], comments: C_COMMENTS, outline: C_OUTLINE, pairs: ['()', '[]', '{}'],
    modes: {
        code: code(identifier({
            keyword: 'attribute const uniform varying buffer shared layout centroid flat smooth noperspective in out inout struct precision highp mediump lowp invariant readonly writeonly coherent restrict volatile',
            control: CONTROL + ' discard', constant: 'true false',
            type: 'void bool int uint float double vec2 vec3 vec4 ivec2 ivec3 ivec4 uvec2 uvec3 uvec4 bvec2 bvec3 bvec4 dvec2 dvec3 dvec4 mat2 mat3 mat4 mat2x3 mat2x4 mat3x2 mat3x4 mat4x2 mat4x3 '
                + 'sampler2D sampler3D samplerCube sampler2DArray sampler2DShadow samplerCubeShadow isampler2D usampler2D image2D image3D',
            builtin: GPU_FUNCTIONS + ' dFdx dFdy fwidth texture texture2D textureLod texelFetch textureSize imageLoad imageStore barrier '
                + 'gl_Position gl_FragCoord gl_FragColor gl_VertexID gl_InstanceID gl_PointSize gl_GlobalInvocationID gl_LocalInvocationID gl_WorkGroupID',
        }, { types: 'struct' }), directive),
        ...commentModes,
    },
});

const VECTORS = 'vec2 vec3 vec4 mat2x2 mat2x3 mat2x4 mat3x2 mat3x3 mat3x4 mat4x2 mat4x3 mat4x4 vec2f vec3f vec4f vec2i vec3i vec4i vec2u vec3u vec4u';
const GPU_OUTLINE = [
    [/^\s*(?:@\w+(?:\([^)]*\))?\s*)*(?:pub\s+)?fn\s+(\w+)/, 'function'],
    [/^\s*(?:pub\s+)?(?:struct|enum|newtype)\s+(\w+)/, 'class'],
    [/^\s*(?:@\w+(?:\([^)]*\))?\s*)*(?:pub\s+)?(?:var(?:<[^>]*>)?|const|override)\s+(\w+)/, 'variable'],
];
const ATTRIBUTE = ['@[A-Za-z_]\\w*', 'meta'];

defineLanguage({
    name: 'wgsl', extensions: ['wgsl'], comments: C_COMMENTS, outline: GPU_OUTLINE, pairs: ['()', '[]', '{}'],
    modes: {
        code: code(identifier({
            keyword: 'alias const const_assert diagnostic enable fn let override requires struct var', control: CONTROL + ' loop continuing discard', constant: 'true false',
            type: 'bool f16 f32 i32 u32 array atomic ptr sampler sampler_comparison ' + VECTORS + ' texture_1d texture_2d texture_2d_array texture_3d texture_cube texture_depth_2d texture_storage_2d texture_storage_3d',
            builtin: GPU_FUNCTIONS + ' arrayLength bitcast dpdx dpdy fwidth select saturate textureSample textureSampleLevel textureLoad textureStore textureDimensions workgroupBarrier storageBarrier '
                + 'atomicAdd atomicLoad atomicStore atomicMax atomicMin storage uniform workgroup private function read write read_write',
        }, { types: 'struct alias' }), [ATTRIBUTE]),
        comment: comment('comment', true), doc: comment('doc'),
    },
});

defineLanguage({
    name: 'brokernel', aliases: ['bk'], extensions: ['bk'], comments: C_COMMENTS, outline: GPU_OUTLINE,
    modes: {
        code: code(identifier({
            keyword: 'as const enum fn from import let newtype pub struct use var in', control: CONTROL + ' loop match discard', constant: 'true false',
            type: 'bool f16 f32 f64 i8 i16 i32 i64 u8 u16 u32 u64 array grid stencil read_store write_store rw_store buffer read_buffer uniform sampler2d image2d atomic vec2i vec3i vec4i vec2u vec3u vec4u vec2 vec3 vec4 mat2 mat3 mat4',
            builtin: GPU_FUNCTIONS + ' select saturate probe probe_if check grad expect moments cell_expect sizeof offsetof bitcast '
                + 'atomic_add atomic_load atomic_store atomic_max atomic_min atomic_exchange atomic_or atomic_and',
        }, { types: 'struct enum newtype' }), [ATTRIBUTE, ...strings]),
        ...commentModes, ...stringModes,
    },
});
