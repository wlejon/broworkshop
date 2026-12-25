// look.js: how a notebook's contents look, on the page and in what is made of it.

import { GEOMETRY_CSS } from '/lib/geometry/index.js';
import { PROSE_CSS } from '/lib/prose/index.js';

export const NOTEBOOK_CSS = `
.notebook { --ink: #1d1d1f; --dim: #6e6e73; --line: #d5d5da; --soft: #f7f7f8; --good: #11734b; --bad: #b3261e; --accent: #0a66c2;
    width: 672px; max-width: 100%; color: var(--ink); font: 13px/1.45 'Segoe UI', system-ui, sans-serif; }
.notebook .prose { white-space: normal; font-variant-numeric: lining-nums; }
.notebook .prose > :last-child { margin-bottom: 0; }
.notebook .result > * + * { margin-top: 10px; }
.notebook .source { margin: 0; padding: 7px 10px; background: var(--soft); border-radius: 5px; font: 13px/20px 'Cascadia Mono', 'SF Mono', Consolas, 'DejaVu Sans Mono', monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.notebook .source .line.wrong { background: #fbe3e1; }
.notebook .out { margin: 0; padding: 0 10px; font: 13px/19px 'Cascadia Mono', 'SF Mono', Consolas, 'DejaVu Sans Mono', monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.notebook .out.wrong { color: var(--bad); }
.notebook .formula { display: flex; align-items: center; gap: 16px; min-height: 30px; break-inside: avoid; }
.notebook .formula + .formula, .notebook .worked + .formula, .notebook .formula + .worked { margin-top: 4px; }
.notebook .tex { font-size: 16px; min-width: 0; overflow-x: auto; overflow-y: hidden; padding: 2px 0; }
.notebook .tex math { display: inline-block; text-align: left; }
.notebook .side { margin-left: auto; text-align: right; color: var(--dim); font-size: 12px; max-width: 45%; }
.notebook .side .note { margin-right: 8px; }
.notebook .check { white-space: nowrap; }
.notebook .check b, .notebook .why .check { font-weight: 600; }
.notebook .check.proved { color: var(--good); }
.notebook .check.sampled { color: #8a6100; }
.notebook .check.unchecked { color: var(--dim); }
.notebook .check.refuted { color: var(--bad); }
.notebook .steps { list-style: none; margin: 0 0 6px; padding: 2px 0 2px 14px; border-left: 2px solid var(--line); }
.notebook .steps li { padding: 4px 0; break-inside: avoid; }
.notebook .steps .why { display: block; color: var(--dim); font-size: 12px; }
.notebook .steps .tex { display: block; }
.notebook .table { overflow-x: auto; }
.notebook .table table { border-collapse: collapse; font-size: 12.5px; break-inside: avoid; }
.notebook .table th, .notebook .table td { padding: 3px 12px 3px 0; border-bottom: 1px solid #ececef; text-align: left; white-space: nowrap; font-variant-numeric: tabular-nums; }
.notebook .table th { font-weight: 600; border-bottom-color: var(--line); }
.notebook .table p { margin: 4px 0 0; }
.notebook .dim { color: var(--dim); font-size: 12px; }
.notebook .fig { break-inside: avoid; max-width: 100%; }
.notebook img.fig { display: block; height: auto; }
.notebook .sound { display: flex; align-items: center; gap: 10px; }
.notebook .set { display: flex; gap: 8px; }
.notebook .set b { font-weight: 600; }
.notebook .why { color: var(--bad); font-size: 12.5px; padding: 3px 10px; }
.notebook .steps .why, .notebook .waiting > .body > .why { color: var(--dim); padding: 0; }
`;

export const CONTENT_CSS = PROSE_CSS + GEOMETRY_CSS + NOTEBOOK_CSS;
