// style.js — how a document looks before a program says otherwise. Colours and
// type come from custom properties on `.prose`, so a theme is a few lines.
//
// Space between blocks is a block's own bottom margin and, above a heading, its
// own padding: no margins collapse, so blocks can be moved apart by an exact
// height (view.js, `setGaps`).

export const PROSE_CSS = `
.prose { --prose-ink: #1d1d1f; --prose-dim: #6e6e73; --prose-line: #d2d2d7; --prose-soft: #f5f5f7; --prose-accent: #0a66c2;
    --prose-pick: rgba(10, 102, 194, 0.22); --prose-insert: #11734b; --prose-delete: #b3261e;
    color: var(--prose-ink); font: 11pt/1.45 Georgia, 'Times New Roman', serif; white-space: pre-wrap; overflow-wrap: break-word;
    outline: none; caret-color: var(--prose-ink); counter-reset: prose-note; }
.prose > * { margin-top: 0; }
.prose p { margin: 0 0 0.7em; }
.prose h1, .prose h2, .prose h3, .prose h4, .prose h5, .prose h6 { font-family: 'Segoe UI', system-ui, sans-serif; font-weight: 600; line-height: 1.25; margin: 0 0 0.45em; padding-top: 0.7em; }
.prose h1 { font-size: 1.75em; } .prose h2 { font-size: 1.4em; } .prose h3 { font-size: 1.17em; }
.prose h4 { font-size: 1em; } .prose h5 { font-size: 0.92em; } .prose h6 { font-size: 0.86em; color: var(--prose-dim); }
.prose blockquote { margin: 0 0 0.7em; padding: 0 0 0 1em; border-inline-start: 3px solid var(--prose-line); color: #48484a; }
.prose ul, .prose ol { margin: 0 0 0.7em; padding: 0 0 0 1.7em; }
.prose li > p { margin-bottom: 0.25em; }
.prose li > ul, .prose li > ol { margin-bottom: 0.25em; }
.prose ul[data-kind="task"] { padding-left: 0; }
.prose ul[data-kind="task"] > li { list-style: none; position: relative; padding-left: 1.7em; }
.prose ul[data-kind="task"] > li::before { content: ''; position: absolute; left: 0.15em; top: 0.22em; width: 0.8em; height: 0.8em;
    border: 1.5px solid var(--prose-dim); border-radius: 3px; cursor: pointer; }
.prose ul[data-kind="task"] > li[data-done]::before { content: '\\2713'; background: var(--prose-accent); border-color: var(--prose-accent);
    color: #fff; font: 700 0.75em/1.05 system-ui, sans-serif; text-align: center; width: 1.067em; height: 1.067em; }
.prose ul[data-kind="task"] > li[data-done] > p { color: var(--prose-dim); }
.prose table { border-collapse: collapse; margin: 0 0 0.9em; width: 100%; font-variant-numeric: lining-nums tabular-nums; }
.prose td, .prose th { border: 1px solid var(--prose-line); padding: 0.32em 0.55em; vertical-align: top; text-align: start; min-width: 1.5em; }
.prose th { background: var(--prose-soft); font-weight: 600; }
.prose td > p, .prose th > p { margin-bottom: 0; }
.prose tr[data-gap] > td { border: none; padding: 0; background: none; }
.prose figure { margin: 0 0 0.9em; text-align: center; }
.prose figure > img { max-width: 100%; }
.prose figcaption { font-size: 0.88em; color: var(--prose-dim); padding-top: 0.4em; }
.prose img { max-width: 100%; vertical-align: bottom; }
.prose pre { margin: 0 0 0.9em; padding: 0.55em 0.75em; background: var(--prose-soft); border-radius: 5px;
    font: 0.88em/1.45 'Cascadia Mono', 'SF Mono', Consolas, 'DejaVu Sans Mono', monospace; }
.prose code { font-family: 'Cascadia Mono', 'SF Mono', Consolas, 'DejaVu Sans Mono', monospace; font-size: 0.9em; background: var(--prose-soft); border-radius: 3px; padding: 0.05em 0.25em; }
.prose pre code { background: none; padding: 0; font-size: 1em; }
.prose a { color: var(--prose-accent); }
.prose hr { border: none; border-top: 1px solid var(--prose-line); margin: 0 0 0.7em; padding-top: 0.7em; }
.prose .prose-formula, .prose > div[data-latex] { margin: 0 0 0.8em; text-align: center; white-space: normal; }
.prose .prose-formula[data-number] { position: relative; }
.prose .prose-formula[data-number]::after { content: attr(data-number); position: absolute; right: 0; top: 50%; line-height: 1.2em; margin-top: -0.6em; }
.prose h1[data-number]::before, .prose h2[data-number]::before, .prose h3[data-number]::before, .prose h4[data-number]::before,
.prose h5[data-number]::before, .prose h6[data-number]::before, .prose figcaption[data-number]::before, .prose caption[data-number]::before { content: attr(data-number); }
.prose caption { caption-side: top; text-align: center; font-size: 0.88em; color: var(--prose-dim); padding-bottom: 0.4em; }
.prose .prose-drawn { line-height: 0; white-space: normal; }
.prose .prose-drawn svg { max-width: 100%; height: auto; }
.prose .prose-listing { margin: 0 0 0.9em; white-space: normal; }
.prose .prose-listing p { margin: 0; line-height: 1.6; }
.prose .prose-listing .head { font-size: 1.4em; font-weight: 600; line-height: 1.25; margin-bottom: 0.4em; }
.prose .prose-listing .line { display: flex; }
.prose .prose-listing .dots { flex: 1; margin: 0 0.4em 0.42em; border-bottom: 1px dotted var(--prose-dim); }
.prose .prose-listing a, .prose .prose-ref a, .prose .prose-cite a { color: inherit; text-decoration: none; }
.prose .prose-entry { display: inline-block; width: 0; height: 0.7em; position: relative; text-indent: 0; }
.prose .prose-math { white-space: normal; }
.prose .prose-note { counter-increment: prose-note; cursor: pointer; color: var(--prose-accent); font-size: 0.72em; line-height: 0; vertical-align: super; }
.prose .prose-note::before { content: counter(prose-note); }
.prose [data-page-break] { height: 0; margin: 0 0 0.7em; border-top: 1px dashed var(--prose-line); }
.prose ins { text-decoration: underline; text-decoration-color: var(--prose-insert); color: var(--prose-insert); }
.prose del { text-decoration: line-through; color: var(--prose-delete); }
.prose [data-comment] { background-color: rgba(255, 204, 0, 0.22); }
.prose [data-style="Title"] { font: 600 2.2em/1.2 'Segoe UI', system-ui, sans-serif; margin-bottom: 0.3em; }
.prose [data-style="Subtitle"] { font: 400 1.25em/1.35 'Segoe UI', system-ui, sans-serif; color: var(--prose-dim); }
`;

/** Only for editing: what is picked, the hint in an empty document, and what is marked for the eye. */
const EDITING_CSS = `
.prose[contenteditable="true"] { cursor: text; }
.prose [contenteditable="false"] { cursor: default; }
.prose[data-empty] > :first-child::before { content: attr(data-hint); position: absolute; color: var(--prose-dim); opacity: 0.6; pointer-events: none; }
.prose .prose-picked { outline: 2px solid var(--prose-accent); outline-offset: 1px; }
.prose td.prose-picked, .prose th.prose-picked { outline: none; background-color: var(--prose-pick) !important; }
.prose [data-change="insert"] { border-inline-start: 2px solid var(--prose-insert); }
.prose [data-change="delete"] { border-inline-start: 2px solid var(--prose-delete); }
.prose .prose-entry { cursor: pointer; }
.prose .prose-entry::before { content: ''; position: absolute; left: -3px; top: -3px; width: 6px; height: 6px; border-radius: 50%; background: var(--prose-accent); opacity: 0.6; }
.prose .prose-ref:empty::before, .prose .prose-cite:empty::before { content: '?'; }
.prose .prose-listing:empty { min-height: 1.4em; }
.prose .prose-code { padding: 0.35em 0.4em; cursor: text; }
::highlight(prose-found) { background-color: rgba(255, 213, 79, 0.55); }
::highlight(prose-found-here) { background-color: rgba(255, 145, 0, 0.75); }
::highlight(prose-spelling) { text-decoration: underline wavy #d93025; }
`;

export function installStyle() {
    if (document.getElementById('prose-style')) return;
    const style = document.createElement('style');
    style.id = 'prose-style';
    style.textContent = PROSE_CSS + EDITING_CSS;
    document.head.appendChild(style);
}
