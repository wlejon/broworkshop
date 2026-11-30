// DOM & Web Standards Lab — one tab per platform API, each a small module:
//   custom-elements.js            customElements.define + the lifecycle callbacks
//   shadow-dom.js                 attachShadow, scoped styles, named slots
//   range-ops.js / range-view.js  Range + Selection over a contenteditable
//   observer.js                   MutationObserver on that same editor
//   parser.js                     DOMParser under three MIME types
//   animations.js                 element.animate(): stage, transport, inspector
//   mediaquery.js                 matchMedia against real @media rules, listeners
//   borderimage.js                CSS nine-slice borders: longhands and pixels
//   compression.js                CompressionStream / DecompressionStream bench

import { boot } from "/lib/kit/app.js";
import { tabs, logView, stats as statsView, frameLoop } from "/lib/kit/ui.js";
import { initMediaQueries, tickMediaQueries } from "/app/mediaquery.js";
import { initBorderImage, tickBorderImage } from "/app/borderimage.js";
import { initCompression } from "/app/compression.js";
import { initCustomElements } from "/app/custom-elements.js";
import { initShadowDom } from "/app/shadow-dom.js";
import { initRangeView, editorEl } from "/app/range-view.js";
import { initObserver, observerState } from "/app/observer.js";
import { initParser } from "/app/parser.js";
import { start as initAnimations } from "/app/animations.js";

export const ui = { tabs: null, lifecycleLog: null, readouts: null };

export function init() {
    const app = boot();
    const { status } = app;
    ui.lifecycleLog = logView('#lifecycle-log', { newestFirst: true, max: 200 });
    ui.readouts = statsView('#stats', { selection: 'selection', caret: 'caret', mutations: 'mutations' });
    ui.tabs = tabs('#tabs', { onChange: (name) => status.set(name) });

    initCustomElements(ui.lifecycleLog);
    initShadowDom();
    initRangeView(showRange);
    initObserver(editorEl(), showMutations);
    initParser();
    initAnimations(app);
    // The media-query table must exist before the first evaluateAll(): the CSS
    // side of the comparison reads probe elements that must already be styled.
    initMediaQueries();
    initBorderImage();
    initCompression();

    // The @media and border-image readouts change only on a resize, a setting
    // or a slider, so they refresh at ~10 Hz.
    let frame = 0;
    frameLoop(() => {
        if (frame++ % 6 === 0) { tickMediaQueries(); tickBorderImage(); }
    });

    status.ok('ready');
}

export function selectTab(name) { ui.tabs.select(name); }

function showRange(m) {
    if (!ui.readouts) return;
    ui.readouts.set('selection', !m.hasSelection ? 'none' : !m.inEditor ? 'outside the editor'
        : m.selection.isCollapsed ? 'caret' : `${m.range.text.length} chars`);
    ui.readouts.set('caret', m.hasSelection ? `${m.range.start.split(' ')[0]} @ ${m.range.startOffset}` : '—');
}

function showMutations() {
    if (!ui.readouts) return;
    ui.readouts.set('mutations', observerState.stats.total + (observerState.paused ? ' (paused)' : ''));
}
