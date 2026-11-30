// DOM & Web Standards Lab — one tab per platform API, each a small module:
//   custom-elements.js            customElements.define + the lifecycle callbacks
//   shadow-dom.js                 attachShadow, scoped styles, named slots
//   range-ops.js / range-view.js  Range + Selection over a contenteditable
//   observer.js                   MutationObserver on that same editor
//   parser.js                     DOMParser under three MIME types
//   web-animations.js             element.animate() transport + state

import { boot } from "/lib/kit/app.js";
import { tabs, logView, frameLoop, stats as statsView } from "/lib/kit/ui.js";
import { initCustomElements } from "/app/custom-elements.js";
import { initShadowDom } from "/app/shadow-dom.js";
import { initRangeView, editorEl } from "/app/range-view.js";
import { initObserver, observerState } from "/app/observer.js";
import { initParser } from "/app/parser.js";
import { initWebAnimations, renderTelemetry } from "/app/web-animations.js";

export const ui = { tabs: null, lifecycleLog: null, readouts: null };

export function init() {
    const { status } = boot();
    ui.lifecycleLog = logView('#lifecycle-log', { newestFirst: true, max: 200 });
    ui.readouts = statsView('#stats', { selection: 'selection', caret: 'caret', mutations: 'mutations' });
    ui.tabs = tabs('#tabs', { onChange: (name) => status.set(name) });

    initCustomElements(ui.lifecycleLog);
    initShadowDom();
    initRangeView(showRange);
    initObserver(editorEl(), showMutations);
    initParser();
    const label = initWebAnimations();
    frameLoop(() => { renderTelemetry(); label(); });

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
