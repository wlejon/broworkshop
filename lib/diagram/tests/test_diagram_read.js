// Mermaid, DOT and plain lines read to the specs they mean.
//
// Run: scripts/validate.sh lib-tests

import { check, done, eq, test, throws } from '/lib/kit/test.js';
import { diagram, dot, mermaid, read } from '/lib/diagram/index.js';
import { isDot } from '/lib/diagram/dot.js';
import { isMermaid } from '/lib/diagram/mermaid.js';

const node = (s, id) => s.nodes.find((n) => n.id === id);
const pairs = (s) => s.edges.map((e) => `${e.from}>${e.to}`);
const drawn = (text, name) => { const d = diagram(text), f = d.check().filter((q) => q.severity === 'error'); check(!f.length, `${name}: ${f.map((q) => q.what).join(' | ')}`); check(d.svg().includes('</svg>'), name); return d; };

test('plain lines', () => {
    const s = read('title: Shop\ndirection: right\n# a remark\na: The first\na -> b -> c: then\nb --> d');
    eq([s.title, s.direction, node(s, 'a').label], ['Shop', 'right', 'The first']);
    const d = drawn('a: The first\na -> b -> c: then', 'lines');
    eq(d.scene.edges.map((e) => [e.id, e.e.label]), [['a->b', 'then'], ['b->c', 'then']], 'a label is for the whole chain');
    eq(read('root\n  one\n  - two').type, 'tree');
});
test('which text is which', () => {
    for (const t of ['graph TD\nA-->B', 'flowchart LR;A-->B', '%% x\nsequenceDiagram\nA->>B: hi', '---\ntitle: T\n---\nerDiagram\nA ||--o{ B : has']) check(isMermaid(t) && !isDot(t), t);
    for (const t of ['digraph { a -> b }', 'graph G { a -- b }', 'strict digraph "x y" {\n a }', '// hi\ndigraph x{}', 'graph\n{ a -- b }']) check(isDot(t), t);
});

test('mermaid flowchart: shapes, arrows, chains, groups, styles', () => {
    const s = mermaid(`flowchart LR
        A[Start] --> B{Is it?}
        B -->|Yes| C([OK]) & D[(Store)]
        B -- No thanks --> E((round))
        C -.-> F>flag]; D ==> F
        E --- G[["sub [x]"]] --o H{{hex}} --x I[/in/]
        F -. dotted .-> A <--> I
        subgraph one [The first]
          direction TB
          C
          subgraph two
            D
          end
        end
        one --> Z:::hot
        classDef hot fill:#f96,stroke:#333,color:#000
        style A fill:#bbf
        linkStyle 0 stroke:red`);
    eq(s.direction, 'LR');
    eq(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map((id) => node(s, id).shape), ['rect', 'diamond', 'pill', 'cylinder', 'circle', 'flag', 'subroutine', 'hexagon', 'slant']);
    eq(pairs(s), ['A>B', 'B>C', 'B>D', 'B>E', 'C>F', 'D>F', 'E>G', 'G>H', 'H>I', 'F>A', 'A>I', 'one>Z']);
    eq(s.edges.map((e) => e.label), ['', 'Yes', 'Yes', 'No thanks', '', '', '', '', '', 'dotted', '', '']);
    eq(s.edges.map((e) => e.line).slice(3, 7), ['solid', 'dotted', 'thick', 'solid']);
    eq([s.edges[6].head, s.edges[7].head, s.edges[8].head, s.edges[10].tail], ['none', 'circle', 'cross', 'arrow']);
    eq(node(s, 'G').label, 'sub [x]');
    eq(s.groups.map((g) => [g.id, g.label, g.parent, g.direction]), [['one', 'The first', null, 'TB'], ['two', 'two', 'one', undefined]]);
    eq([node(s, 'C').group, node(s, 'D').group, node(s, 'Z').fill, node(s, 'A').fill, s.edges[0].stroke], ['one', 'two', '#f96', '#bbf', 'red']);
});
test('mermaid: names with dashes, codes, long arrows, @ shapes', () => {
    const s = mermaid('graph TD\nmy-node-->b.c---->d\nd["a &amp; b #35;1<br/>two"] ~~~ e@{ shape: cyl, label: "Disk" }');
    eq(pairs(s), ['my-node>b.c', 'b.c>d', 'd>e']); eq(s.edges[1].length, 3); check(s.edges[2].hidden, 'hidden');
    eq(node(s, 'd').label, 'a & b #1\ntwo'); eq([node(s, 'e').shape, node(s, 'e').label], ['cylinder', 'Disk']);
    drawn('graph TD\nmy-node-->b.c---->d\nd["a &amp; b"] ~~~ e', 'flow');
    throws(() => mermaid('graph TD\nA -->'), /line 2/);
    throws(() => mermaid('pie\n"a": 3'), /"pie" is not read/);
});
test('mermaid sequence', () => {
    const text = `sequenceDiagram
        autonumber
        actor U as The user
        participant A
        U->>+A: Log in
        Note right of A: thinks
        alt known
          A-->>-U: welcome
        else unknown
          A-xU: no
        end
        loop every minute
          A->>A: tick
        end`, s = mermaid(text);
    eq(s.participants, [{ id: 'U', label: 'The user', shape: 'person' }, { id: 'A', label: 'A' }]); check(s.numbers, 'numbers');
    eq(s.steps[0], { from: 'U', to: 'A', label: 'Log in', line: 'solid', head: 'arrow', activate: true });
    eq(s.steps[1], { note: 'thinks', right: 'A' }); eq(s.steps[2].alt.map((p) => [p.label, p.steps[0].head, p.steps[0].line]), [['known', 'arrow', 'dashed'], ['unknown', 'cross', 'solid']]);
    eq(drawn(text, 'sequence').scene.edges.length, 4);
});
test('mermaid state', () => {
    const text = `stateDiagram-v2
        [*] --> Idle
        Idle --> Busy : work
        state "Hard at it" as Busy {
          [*] --> One
          One --> Two
        }
        Busy --> [*]
        note right of Idle : waits`, s = mermaid(text);
    eq(s.groups.map((g) => [g.id, g.label]), [['Busy', 'Hard at it']]); eq(node(s, 'One').group, 'Busy');
    const d = drawn(text, 'state');
    eq(d.scene.nodes.filter((n) => n.shape === 'start').length, 2); eq(d.scene.nodes.filter((n) => n.shape === 'end').length, 1);
});
test('mermaid entities and classes', () => {
    const er = 'erDiagram\nCUSTOMER ||--o{ ORDER : places\nORDER }|..|| LINE-ITEM : has\nCUSTOMER {\n string name PK "the name"\n int age\n}', s = mermaid(er);
    eq(s.edges.map((e) => [e.tail, e.head, e.line, e.label]), [['one', 'any', 'solid', 'places'], ['many', 'one', 'dashed', 'has']]); eq(node(s, 'CUSTOMER').rows, [{ name: 'name', type: 'string', key: 'PK' }, { name: 'age', type: 'int' }]);
    drawn(er, 'er');
    const cl = 'classDiagram\nAnimal <|-- Duck\nDuck "1" *-- "many" Egg : lays\nclass Animal {\n <<abstract>>\n +int age\n +eat(food) void\n}\nDuck : +swim()\nShape<|..Animal', c = mermaid(cl);
    eq(c.edges.map((e) => [e.from, e.tail, e.head, e.to, e.line]), [['Animal', 'triangle', 'none', 'Duck', 'solid'], ['Duck', 'diamond', 'none', 'Egg', 'solid'], ['Shape', 'triangle', 'none', 'Animal', 'dashed']]);
    eq(node(c, 'Animal').rows.map((r) => [r.id, !!r.rule]), [['age', false], ['eat', true]]); eq([c.edges[1].fromLabel, c.edges[1].toLabel], ['1', 'many']);
    drawn(cl, 'class');
});
test('mermaid mind map, timeline, gantt', () => {
    const m = mermaid('mindmap\n  root((Core))\n    Origins\n      Long history\n    b[Boxed]');
    eq([m.root.label, m.root.shape, m.root.children.map((c) => c.label), m.root.children[0].children[0].label], ['Core', 'circle', ['Origins', 'Boxed'], 'Long history']);
    drawn('mindmap\n  root((Core))\n    Origins\n      Long history\n    b[Boxed]', 'mindmap');
    const t = mermaid('timeline\ntitle Sites\nsection Old\n2002 : LinkedIn\n2004 : Facebook : Google\n : Orkut');
    eq(t.periods, [{ label: '2002', section: 'Old', events: ['LinkedIn'] }, { label: '2004', section: 'Old', events: ['Facebook', 'Google', 'Orkut'] }]); drawn('timeline\n2002 : LinkedIn\n2004 : Facebook', 'timeline');
    const g = 'gantt\ndateFormat YYYY-MM-DD\nsection A\nDone thing :done, a1, 2024-01-01, 10d\nNext :after a1, 5d\nEnd :milestone, 2024-01-20, 0d', q = mermaid(g);
    eq(q.tasks.map((k) => [k.label, k.id, k.duration, k.after, !!k.milestone]), [['Done thing', 'a1', '10d', undefined, false], ['Next', undefined, '5d', ['a1'], false], ['End', undefined, undefined, undefined, true]]);
    drawn(g, 'gantt');
});

test('dot: chains, defaults, clusters, attributes', () => {
    const text = `/* one */ digraph G {
        rankdir=LR; node [shape=box, style="rounded,filled" fillcolor=lightblue];
        a -> b -> { c; d } [label="go" color=red];
        subgraph cluster_x { label="In \\"x\\""; e; node [shape=ellipse]; f }
        a [label="First\\nline"]; b:e -> e [style=dashed, dir=both];  // last
        { rank=same; c; d }
        "with space" -> a [arrowhead=none]
        f -> 3.5 }`, s = dot(text);
    eq(s.direction, 'LR'); eq(pairs(s), ['a>b', 'b>c', 'b>d', 'b>e', 'with space>a', 'f>3.5']);
    eq([node(s, 'a').label, node(s, 'a').shape, node(s, 'a').fill, node(s, 'f').shape], ['First\nline', 'box', 'lightblue', 'ellipse']);
    eq([s.edges[1].label, s.edges[1].stroke, s.edges[3].line, s.edges[3].tail, s.edges[3].fromPort, s.edges[4].head], ['go', 'red', 'dashed', 'arrow', 'right', 'none']);
    eq(s.groups.map((g) => [g.id, g.label]), [['cluster_x', 'In "x"']]); eq(node(s, 'e').group, 'cluster_x'); eq(s.same, [['c', 'd']]);
    drawn(text, 'dot');
});
test('dot: records, HTML tables, undirected, strict, mistakes', () => {
    const s = dot('digraph { s [shape=record label="{Name|<p> one|two\\ words}"]; t [shape=plain label=<<table><tr><td port="h">H &amp; M</td><td>2</td></tr></table>>]; s:p -> t:h }');
    eq([node(s, 's').label, node(s, 's').rows.map((r) => r.id)], ['Name', ['p', 'two words']]); eq(node(s, 't').rows[0].cells, ['H & M', '2']); eq([s.edges[0].fromPort, s.edges[0].toPort], ['p', 'h']);
    const u = dot('strict graph { a -- b; b -- a; b -- c }'); eq(u.edges.length, 2); eq(u.edges[0].head, 'none');
    throws(() => dot('digraph {\n a -> \n}'), /line 3/); throws(() => dot('digraph { a'), /at the end/);
    drawn('graph { layout=neato; a -- b -- c -- a; c -- d }', 'neato');
});

done('lib/diagram readers');
