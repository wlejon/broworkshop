// Formatting: only spaces change, twice is as once, and what an author laid out stays.
import { check, eq, test, throws, done } from '/lib/kit/test.js';
import { edited, format, formats } from '/lib/code/format/index.js';

const FOUR = { tabs: false, size: 4 };
const tidy = (text, language = 'javascript', indent = FOUR) => {
    const once = edited(text, format(text, { language, indent }));
    eq(format(once, { language, indent }), [], `again: ${JSON.stringify(once)}`);
    return once;
};
const same = (text, language, why) => eq(tidy(text, language), text, why);

test('indentation by brackets', () => {
    eq(tidy('function f() {\nif (a) {\n  b();\n        }\n}\n'), 'function f() {\n    if (a) {\n        b();\n    }\n}\n');
    eq(tidy('  const a = {\n  b: 1,\n    c: [\n  "x",\n  "y"\n ]\n  };'), 'const a = {\n    b: 1,\n    c: [\n        "x",\n        "y"\n    ]\n};\n');
    eq(tidy('a(() => {\nb();\n}, {\nc: 1\n});\n', 'javascript', { tabs: true, size: 4 }), 'a(() => {\n\tb();\n}, {\n\tc: 1\n});\n');
    eq(tidy('{\n/* one\n   two */\na();\n}\n'), '{\n    /* one\n       two */\n    a();\n}\n', 'a comment moves as one');
});

test('what an author laid out stays', () => {
    same('const a = one\n    && two\n    && three;\nconst b = 1,\n      c = 2;\n');
    same('if (a\n    && b) {\n    c();\n}\n');
    same('foo(a,\n    b, {\n        c: 1,\n    });\n');
    same('if (a)\n    b();\nelse\n    c();\nfor (const x of y)\n    if (x) {\n        z();\n    }\n    else w();\nd();\n');
    same('x\n    .then(() => {\n        a();\n    })\n    .catch(b);\n');
    same('switch (a) {\n    case 1:\n        b();\n        break;\n    default: {\n        c();\n    }\n}\n');
    same('switch (a) {\ncase 1:\n    b();\n    break;\ndefault:\n    c();\n}\n');
    same('const m = [\n     1,  2,\n    10, 20,\n];\nconst t  = 1;\nconst ab = 2;\n');
    same('const s = `\n  a ${ b(\n c) }\n   d  \n\n\n`;\n');
    same('a()\nb()\n;[1].map(c)\n');
    eq(tidy('{\nfoo(a,\n    b);\n}\n'), '{\n    foo(a,\n        b);\n}\n', 'and moves along');
});

test('spaces that are missing', () => {
    eq(tidy('if(a){b=1;c=a&&b}else{d=a===b?1:2}\n'), 'if (a) {b = 1; c = a && b} else {d = a === b?1:2}\n');
    eq(tidy('const f=(a,b=1)=>{return{a:1,b}};// x\n'), 'const f = (a, b = 1) => {return {a: 1, b}}; // x\n');
    eq(tidy('a.if(b) ;[ , 1,,2]\nfor (;;) {}\n'), 'a.if(b); [ , 1,, 2]\nfor (;;) {}\n');
    eq(tidy('a = /=,b/g;s = "x=y,z"\n'), 'a = /=,b/g; s = "x=y,z"\n');
    eq(tidy('\n\na();  \n\n\n\nb();\n\n\n'), 'a();\n\nb();\n');
    eq(tidy(''), '');
});

test('TypeScript', () => {
    same('interface A {\n    a: string;\n    b?: Array<Map<string, number>>;\n}\nenum B {\n    C = 1,\n    D,\n}\n', 'typescript');
    eq(tidy('export class A<T> extends B<T>{\nprivate a:number=1;\nget b():string{ return `${this.a}=`; }\n}\n', 'typescript'), 'export class A<T> extends B<T>{\n    private a:number = 1;\n    get b():string { return `${this.a}=`; }\n}\n');
    eq(tidy('if (a>=b) x = /a{/.test(y);\nconst z = a / b / c;\n', 'typescript'), 'if (a>=b) x = /a{/.test(y);\nconst z = a / b / c;\n');
    throws(() => format('{ (', { language: 'typescript' }), /not closed/);
    eq([formats('typescript', 'a.tsx'), formats('python'), format('a', { language: 'python' })], [false, false, null]);
});

test('JSON and CSS', () => {
    eq(tidy('{"a":1,\n"b":[\n1,2,\n{ "c":null }\n]}', 'json'), '{"a": 1,\n"b": [\n    1, 2,\n    { "c": null }\n]}\n');
    eq(tidy('{\n"a":{\n"b":[]\n},\n// why\n"c":-1\n}\n', 'json'), '{\n    "a": {\n        "b": []\n    },\n    // why\n    "c": -1\n}\n');
    eq(tidy('a:hover,b{color:red;background:url(data:a,b;c) ;\n--x:1px\n}\n@media (a:b){\nc>d{\ne:f,g\n}\n}\n', 'css'), 'a:hover, b {color: red; background: url(data:a,b;c);\n--x:1px\n}\n@media (a:b) {\n    c>d {\n        e: f, g\n    }\n}\n');
    same('a,\nb {\n    margin: 0\n        auto;\n    /* c */\n}\n', 'css');
});

test('HTML', () => {
    eq(tidy('<!doctype html>\n<html>\n<head>\n<title>a</title>\n<script>\nif(a){\nb();\n}\n</script>\n</head>\n<body>\n<p>\none  \n two <b>x</b>\n three\n</p>\n<pre>\n a\n   b  \n</pre>\n</body>\n</html>', 'html'),
        '<!doctype html>\n<html>\n<head>\n    <title>a</title>\n    <script>\n    if (a) {\n        b();\n    }\n    </script>\n</head>\n<body>\n    <p>\n        one\n         two <b>x</b>\n         three\n    </p>\n    <pre>\n a\n   b  \n</pre>\n</body>\n</html>\n');
    same('<ul>\n<li>one\n  <li>two\n</ul>\n', 'html', 'what is not closed is not moved');
    eq(tidy('<div>\n<a b="1\n2"\n   c>x</a>\n<script type="x-shader">\n a\n</script>\n</div>\n', 'html'), '<div>\n    <a b="1\n2"\n       c>x</a>\n    <script type="x-shader">\n a\n    </script>\n</div>\n');
});

test('Markdown', () => {
    eq(tidy('\n#  One \n\n\n\ntext \nbreak  \nmore\n\n\n    code\n\n\n    code\n```js\na  \n\n\nb\n```\n<pre>\n\n\n</pre>\nend\n\n\n', 'markdown'), '# One\n\ntext\nbreak  \nmore\n\n\n    code\n\n\n    code\n```js\na  \n\n\nb\n```\n<pre>\n\n\n</pre>\nend\n');
    same('---\na:  1\n\n\nb: 2\n---\n# x\n', 'markdown');
    check(formats('markdown', 'a.md') && !formats('markdown', 'a.mdx'), 'not where there is JSX');
});

done('lib/code format');
