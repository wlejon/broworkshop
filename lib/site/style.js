// style.js — the one sheet of every site, over the custom properties of
// design.js. A site gets only the rules its pages have a use for (sheet.js).
//
// The menu and a manual's contents are popovers: a phone opens them by a button
// with nothing but HTML (Escape and a tap beside them close them), and a wide
// window shows them in place. A browser without popovers shows them always.

export const STYLE = `
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
body { margin: 0; background: var(--ground); color: var(--ink); font-family: var(--text); font-size: var(--t0); line-height: 1.6; overflow-wrap: break-word; }
h1, h2, h3, h4 { margin: 0; font-family: var(--heads); font-weight: var(--weight); line-height: 1.18; text-wrap: balance; }
h1 { font-size: var(--t4); letter-spacing: -0.015em; }
h2 { font-size: var(--t3); letter-spacing: -0.01em; }
h3 { font-size: var(--t1); }
h4 { font-size: var(--t0); }
p, ul, ol, dl, dd, figure, blockquote, pre, table { margin: 0; }
p { text-wrap: pretty; }
a { color: var(--accent); text-underline-offset: 0.18em; }
a:hover { color: var(--strong); }
img, svg, video { display: block; max-width: 100%; height: auto; }
picture { display: block; }
button, input, select, textarea { font: inherit; color: inherit; }
hr { border: 0; border-top: 1px solid var(--line); }
[hidden] { display: none !important; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
:target { scroll-margin-top: var(--s5); }
.out { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.skip { position: absolute; left: var(--s4); top: -6rem; z-index: 2; padding: var(--s3) var(--s4); background: var(--accent); color: var(--on-accent); }
.skip:focus { top: var(--s4); color: var(--on-accent); }
.wrap { width: 100%; max-width: calc(var(--width) + 2 * var(--s5)); margin-inline: auto; padding-inline: var(--s5); }

.top { border-bottom: 1px solid var(--line); }
.bar { display: flex; align-items: center; justify-content: space-between; gap: var(--s5); padding-block: var(--s3); }
.brand { display: inline-flex; align-items: center; gap: var(--s3); min-height: 2.75rem; color: var(--ink); font-family: var(--heads); font-size: var(--t1); font-weight: var(--weight); line-height: 1.2; text-decoration: none; }
.brand svg, .brand img { width: 2rem; height: 2rem; flex: none; }
.menu-button { display: inline-flex; align-items: center; gap: var(--s2); min-height: 2.75rem; padding: var(--s2) var(--s4); border: 1px solid var(--edge); border-radius: var(--corners); background: var(--raised); cursor: pointer; }
.menu-button svg { width: 1.25rem; height: 1.25rem; }
.menu { color: inherit; }
.menu ul { display: flex; flex-direction: column; gap: var(--s1); padding: 0; list-style: none; }
.menu li > a, .menu li > button { display: flex; align-items: center; min-height: 2.75rem; padding-inline: var(--s3); border: 0; border-radius: var(--corners); background: none; color: var(--ink); text-decoration: none; cursor: pointer; }
.menu li > a:hover, .menu li > button:hover { background: var(--soft); }
.menu li > a[aria-current] { color: var(--accent); font-weight: 600; }
.menu li > a.button { background: var(--accent); color: var(--on-accent); }
@supports not selector(:popover-open) { .menu-button { display: none; } .bar { flex-wrap: wrap; } }
@media (max-width: 47.99rem) {
  .menu[popover], .side[popover] { position: fixed; inset: var(--s3) var(--s3) auto auto; width: min(20rem, calc(100vw - 2 * var(--s3))); max-height: calc(100vh - 2 * var(--s3)); overflow-y: auto; margin: 0; padding: var(--s4); border: 1px solid var(--edge); border-radius: var(--corners); background: var(--raised); color: var(--ink); }
  .menu::backdrop, .side::backdrop { background: rgb(0 0 0 / 0.4); }
}
@media (min-width: 48rem) {
  .bar .menu-button, .docs .menu-button { display: none; }
  .menu[popover] { display: block; position: static; width: auto; height: auto; margin: 0; padding: 0; border: 0; overflow: visible; background: none; }
  .menu ul { flex-direction: row; flex-wrap: wrap; align-items: center; }
}

.band { padding-block: var(--between); }
.band.soft { background: var(--soft); }
.band:not(.soft) + .band:not(.soft) { padding-top: 0; }
.band-head { max-width: 46rem; margin-bottom: var(--s6); }
.band-head p { margin-top: var(--s3); color: var(--dim); font-size: var(--t1); }
.kicker { margin-bottom: var(--s3); color: var(--accent); font-size: var(--tsmall); font-weight: 600; letter-spacing: 0.04em; }
.buttons { display: flex; flex-wrap: wrap; gap: var(--s3); margin-top: var(--s5); }
.button { display: inline-flex; align-items: center; justify-content: center; min-height: 2.75rem; padding: var(--s2) var(--s5); border: 1px solid var(--accent); border-radius: var(--corners); background: var(--accent); color: var(--on-accent); font-weight: 600; text-decoration: none; cursor: pointer; }
.button:hover { border-color: var(--strong); background: var(--strong); color: var(--on-accent); }
.button.quiet { background: transparent; color: var(--accent); }
.button.quiet:hover { background: var(--soft); color: var(--strong); }

.hero { display: grid; gap: var(--s6); align-items: center; }
.hero h1 { font-size: var(--t5); }
.hero .lead { max-width: 36rem; margin-top: var(--s4); color: var(--dim); font-size: var(--t1); }
.hero img, .hero svg { width: 100%; border-radius: var(--corners); }
@media (min-width: 60rem) { .hero.two { grid-template-columns: minmax(0, 6fr) minmax(0, 5fr); gap: var(--s8); } }

.cards { display: grid; gap: var(--s5); padding: 0; list-style: none; }
@media (min-width: 40rem) and (max-width: 63.99rem) {
  .m2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mx > :last-child { grid-column: 1 / -1; }
}
@media (min-width: 64rem) {
  .w2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .w3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .w4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .wx > :last-child { grid-column: 1 / -1; }
}
.card { display: flex; flex-direction: column; gap: var(--s3); padding: var(--s5); border: 1px solid var(--line); border-radius: var(--corners); background: var(--raised); }
.card.plain { padding: 0; border: 0; background: none; }
.card .icon { width: 2rem; height: 2rem; color: var(--accent); }
.card p { color: var(--dim); }
.card h2 { font-size: var(--t1); letter-spacing: 0; }
.card h2 a, .card h3 a { color: var(--ink); text-decoration: none; }
.card h2 a:hover, .card h3 a:hover { color: var(--accent); text-decoration: underline; }
.card img, .card > svg { width: 100%; border-radius: var(--corners); }
.card .small { margin-top: auto; }
.small { color: var(--dim); font-size: var(--tsmall); }

.price { font-family: var(--heads); font-size: var(--t2); font-weight: var(--weight); line-height: 1.2; }
.card p.price { color: var(--ink); }
.price span { color: var(--dim); font-family: var(--text); font-size: var(--tsmall); font-weight: 400; }
.card.chosen { border: 2px solid var(--accent); }
.card.chosen .kicker { margin: 0; color: var(--accent); }
.ticks { display: grid; gap: var(--s2); padding: 0; list-style: none; }
.ticks li { display: grid; grid-template-columns: 1.25rem minmax(0, 1fr); gap: var(--s2); }
.ticks li::before { content: "\\2713"; color: var(--accent); font-weight: 700; }
.card .buttons { margin-top: auto; padding-top: var(--s3); }

.questions { max-width: 40rem; border-top: 1px solid var(--line); }
.questions details { border-bottom: 1px solid var(--line); }
.questions summary { padding-block: var(--s4); font-weight: 600; cursor: pointer; }
.questions summary:hover { color: var(--accent); }
.questions details > div { padding-bottom: var(--s5); }

.gallery figcaption, .flow figcaption { margin-top: var(--s2); color: var(--dim); font-size: var(--tsmall); }
.gallery img, .gallery svg { width: 100%; border-radius: var(--corners); }
.quotes blockquote { font-family: var(--heads); font-size: var(--t1); line-height: 1.45; }
.quotes figcaption { color: var(--dim); font-size: var(--tsmall); }

.facts { display: grid; gap: var(--s6); }
.facts h3 { margin-bottom: var(--s3); }
.facts dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--s2) var(--s5); }
.facts dt { color: var(--dim); }
.facts dd { font-variant-numeric: tabular-nums; }
.facts address { font-style: normal; }
.form { display: grid; gap: var(--s5); max-width: 36rem; }
.form > button { justify-self: start; }
.after { margin-top: var(--s6); }
.field { display: grid; gap: var(--s2); }
.field label { font-weight: 600; }
.field .small { margin-top: calc(-1 * var(--s1)); }
.field input, .field textarea, .field select, .find input { width: 100%; min-height: 2.75rem; padding: var(--s2) var(--s3); border: 1px solid var(--edge); border-radius: var(--corners); background: var(--raised); color: var(--ink); }
.field textarea { min-height: 9rem; resize: vertical; }
.check { display: grid; grid-template-columns: 1.5rem minmax(0, 1fr); gap: var(--s3); align-items: start; }
.check input { width: 1.5rem; height: 1.5rem; margin: 0; accent-color: var(--accent); }

.flow > * + * { margin-top: var(--s4); }
.flow > * + h2 { margin-top: var(--s7); }
.flow > * + h3 { margin-top: var(--s6); }
.flow > h2 { font-size: var(--t2); }
.flow > figure, .flow > pre, .flow > .table, .flow > blockquote, .flow > .note { margin-block: var(--s5); }
.flow > :first-child { margin-top: 0; }
.flow > :last-child { margin-bottom: 0; }
.flow ul, .flow ol { padding-left: var(--s5); }
.flow li + li { margin-top: var(--s2); }
.flow li > ul, .flow li > ol, .flow li > p + p { margin-top: var(--s2); }
.flow .tasks { padding-left: 0; list-style: none; }
.flow blockquote { padding-left: var(--s5); border-left: 3px solid var(--accent); font-size: var(--t1); line-height: 1.5; }
.flow blockquote p + p { margin-top: var(--s3); }
.flow img { border-radius: var(--corners); }
.flow code { padding: 0.1em 0.3em; border-radius: 3px; background: var(--soft); font-family: var(--mono); font-size: 0.88em; }
.flow p code, .flow li code { overflow-wrap: anywhere; }
.flow li pre code { overflow-wrap: normal; }
.flow kbd { padding: 0.1em 0.4em; border: 1px solid var(--edge); border-radius: 4px; font-family: var(--mono); font-size: 0.85em; }
.flow pre { overflow-x: auto; padding: var(--s4); border: 1px solid var(--line); border-radius: var(--corners); background: var(--soft); line-height: 1.5; }
.flow pre code { padding: 0; background: none; font-size: var(--tsmall); }
.flow .code figcaption { margin: 0 0 var(--s2); font-family: var(--mono); }
.table { overflow-x: auto; }
.table table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.table th, .table td { padding: var(--s2) var(--s3); border-bottom: 1px solid var(--line); text-align: start; vertical-align: top; }
.table th { border-bottom-color: var(--edge); font-size: var(--tsmall); }
.table .end { text-align: end; }
.table .middle { text-align: center; }
.note { padding: var(--s4) var(--s5); border-left: 3px solid var(--accent); border-radius: 0 var(--corners) var(--corners) 0; background: var(--soft); }
.note .note-title { margin-bottom: var(--s1); color: var(--accent); font-weight: 600; }
.note.warning, .note.caution { border-left-color: var(--bad); }
.note.warning .note-title, .note.caution .note-title { color: var(--bad); }
.note p + p { margin-top: var(--s3); }
.notes { max-width: 34rem; padding-top: var(--s4); border-top: 1px solid var(--line); color: var(--dim); font-size: var(--tsmall); }
.flow a.cite { padding-inline: var(--s1); }

.article { max-width: calc(var(--measure) + 2 * var(--s5)); }
.band > .article.flow { max-width: calc(var(--width) + 2 * var(--s5)); }
.band > .article.flow > * { max-width: var(--measure); }
.article-head { margin-bottom: var(--s6); }
.article-head .lead { margin-top: var(--s4); color: var(--dim); font-size: var(--t1); }
.article-head .small { margin-top: var(--s4); }
.article-head img { width: 100%; margin-top: var(--s6); border-radius: var(--corners); }
.trail { margin-bottom: var(--s4); font-size: var(--tsmall); }
.trail ol { display: flex; flex-wrap: wrap; column-gap: var(--s2); padding: 0; list-style: none; }
.trail a, .trail [aria-current] { display: inline-flex; align-items: center; min-height: 1.75rem; color: var(--dim); }
.trail li + li::before { content: "/"; margin-right: var(--s2); color: var(--dim); }
.beside { display: grid; gap: var(--s4); margin-top: var(--s7); padding-top: var(--s5); border-top: 1px solid var(--line); }
.beside a { display: block; padding-block: var(--s2); }
.beside span { display: block; color: var(--dim); font-size: var(--tsmall); }
@media (min-width: 40rem) { .beside { grid-template-columns: 1fr 1fr; } .beside .next { grid-column: 2; text-align: end; } }

.entries { display: grid; gap: var(--s6); max-width: 40rem; padding: 0; list-style: none; }
.entries h2, .entries h3 { font-size: var(--t2); }
.entries h2 a, .entries h3 a { color: var(--ink); text-decoration: none; }
.entries h2 a:hover, .entries h3 a:hover { color: var(--accent); text-decoration: underline; }
.entries p { margin-top: var(--s2); }
.flow > .entries { padding-left: 0; }
.flow > .entries > li { margin-top: 0; }
.flow > .entries h3 { font-size: var(--t1); }
.pages { display: flex; gap: var(--s5); margin-top: var(--s7); }
.pages a { display: inline-flex; align-items: center; min-height: 2.75rem; }

.product { display: grid; gap: var(--s6); align-items: start; }
.product img, .product svg { width: 100%; border-radius: var(--corners); }
.product > div { max-width: var(--measure); }
.product .price { margin-block: var(--s4); }
@media (min-width: 60rem) { .product { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--s8); } }

.docs { display: grid; gap: var(--s5); padding-block: var(--s6); }
.docs > main { min-width: 0; max-width: var(--measure); }
.docs > .menu-button { justify-self: start; }
.side { font-size: var(--tsmall); }
.side h2 { margin: var(--s4) 0 var(--s2); padding-inline: var(--s3); font-size: var(--tsmall); }
.side ul { padding: 0; list-style: none; }
.side a { display: flex; align-items: center; min-height: 2rem; padding: var(--s1) var(--s3); border-radius: var(--corners); color: var(--dim); text-decoration: none; }
.side a:hover { background: var(--soft); color: var(--ink); }
.side a[aria-current] { background: var(--soft); color: var(--accent); font-weight: 600; }
.toc { display: none; }
@media (min-width: 48rem) {
  .docs { grid-template-columns: 14rem minmax(0, 1fr); gap: var(--s7); }
  .side[popover] { display: block; position: sticky; top: var(--s5); inset-inline: auto; align-self: start; width: auto; height: auto; max-height: calc(100vh - 2 * var(--s5)); overflow-y: auto; margin: 0; padding: 0; border: 0; background: none; color: inherit; }
}
@media (min-width: 80rem) {
  .docs.three { grid-template-columns: 14rem minmax(0, 1fr) 13rem; }
  .toc { display: block; position: sticky; top: var(--s5); align-self: start; font-size: var(--tsmall); }
  .toc h2 { margin-bottom: var(--s2); font-size: var(--tsmall); }
  .toc ul { padding: 0; list-style: none; }
  .toc a { display: block; padding-block: var(--s1); color: var(--dim); text-decoration: none; }
  .toc a:hover { color: var(--accent); }
  .toc .deep a { padding-left: var(--s4); }
}

.find { display: grid; gap: var(--s2); max-width: 36rem; margin-bottom: var(--s6); }
.find label { font-weight: 600; }

.foot { padding-block: var(--s7); border-top: 1px solid var(--line); background: var(--raised); font-size: var(--tsmall); }
.foot-parts { display: grid; gap: var(--s6); }
.foot h2 { margin-bottom: var(--s2); font-size: var(--tsmall); }
.foot ul { padding: 0; list-style: none; }
.foot li > a { display: inline-flex; align-items: center; min-height: 2rem; color: var(--dim); text-decoration: none; }
.foot li > a:hover { color: var(--accent); text-decoration: underline; }
.foot .last { margin-top: var(--s6); color: var(--dim); }

@media print { .top, .foot, .side, .toc, .beside, .skip { display: none; } }
`;
