// lib/grid/style.js — colours, and the styles of what lies over the canvas.

export const THEMES = {
    dark: {
        dark: true, bg: '#10141c', ink: '#d7dde6', muted: '#8b95a7', line: '#1f2635', head: '#161b26', headInk: '#aab4c4', headLine: '#2c3546', group: '#19202d', foot: '#161b26', frozen: '#3a465e',
        select: 'rgba(92,157,255,0.17)', active: '#5c9dff', headOn: '#22304a', bar: '#2f7dd1', barPale: '#2a3446', error: '#ff8585', wait: '#1d2432', scroll: 'rgba(140,155,180,0.32)', scrollHover: 'rgba(140,155,180,0.55)',
        popup: '#161b26', input: '#0f131b', border: '#33405a', hover: '#22304a',
    },
    light: {
        dark: false, bg: '#ffffff', ink: '#1a1d23', muted: '#69707d', line: '#e3e6eb', head: '#f4f5f7', headInk: '#4a515d', headLine: '#cfd4dc', group: '#f0f2f6', foot: '#f4f5f7', frozen: '#b3bac6',
        select: 'rgba(26,110,230,0.13)', active: '#1a6ee6', headOn: '#dbe7fb', bar: '#4a90d9', barPale: '#d5dbe4', error: '#c62828', wait: '#eceef2', scroll: 'rgba(80,90,110,0.32)', scrollHover: 'rgba(80,90,110,0.55)',
        popup: '#ffffff', input: '#ffffff', border: '#c3c9d3', hover: '#e8eefa',
    },
};
export function themeOf(t) {
    if (typeof t === 'string' && !THEMES[t]) throw new Error(`grid: no theme "${t}"; there are ${Object.keys(THEMES).join(', ')}`);
    return typeof t === 'string' ? THEMES[t] : { ...THEMES[(t && t.base) || 'dark'], ...t };
}

const CSS = `
.gr-root { position: relative; width: 100%; height: 100%; overflow: hidden; outline: none; }
.gr-canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
.gr-area { position: absolute; left: 0; top: 0; width: 2px; height: 20px; box-sizing: border-box; margin: 0; padding: 0; border: 0; outline: none; resize: none; overflow: hidden; opacity: 0; pointer-events: none; white-space: pre; background: transparent; color: transparent; }
.gr-area.on { opacity: 1; pointer-events: auto; z-index: 5; padding: 1px 5px; border: 2px solid var(--gr-active); background: var(--gr-input); color: var(--gr-ink); }
.gr-area.on.bad { border-color: var(--gr-error); }
.gr-mirror { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: hidden; color: transparent; pointer-events: none; }
.gr-mirror div { position: absolute; overflow: hidden; white-space: nowrap; }
.gr-popup { position: absolute; z-index: 20; box-sizing: border-box; background: var(--gr-popup); color: var(--gr-ink); border: 1px solid var(--gr-border); border-radius: 6px; box-shadow: 0 6px 20px rgba(0,0,0,0.3); font: 13px system-ui, sans-serif; overflow: hidden; }
.gr-choices { padding: 4px; min-width: 120px; max-height: 260px; overflow-y: auto; }
.gr-choices > div { display: flex; gap: 10px; padding: 4px 8px; border-radius: 4px; white-space: nowrap; cursor: default; }
.gr-choices > div.on { background: var(--gr-hover); }
.gr-choices small { color: var(--gr-muted); overflow: hidden; }
.gr-fault { padding: 5px 9px; color: var(--gr-error); font-size: 12px; }
.gr-filter { width: 300px; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.gr-filter .row { display: flex; align-items: center; gap: 6px; }
.gr-filter .row > input { flex: 1; min-width: 0; }
.gr-filter b { font-weight: 600; flex: 1; overflow: hidden; }
.gr-filter small { color: var(--gr-muted); }
.gr-filter button { height: 24px; padding: 0 8px; border: 1px solid var(--gr-border); border-radius: 4px; background: transparent; color: var(--gr-ink); font: 12px system-ui, sans-serif; cursor: pointer; }
.gr-filter button:hover { background: var(--gr-hover); }
.gr-filter button.on { border-color: var(--gr-active); color: var(--gr-active); }
.gr-filter input[type=text] { height: 26px; box-sizing: border-box; padding: 0 7px; border: 1px solid var(--gr-border); border-radius: 4px; background: var(--gr-input); color: var(--gr-ink); font: 13px system-ui, sans-serif; outline: none; }
.gr-filter input[type=text]:focus { border-color: var(--gr-active); }
.gr-values { max-height: 220px; overflow-y: auto; }
.gr-values label { display: flex; align-items: center; gap: 7px; height: 22px; white-space: nowrap; position: relative; }
.gr-values label > span { flex: 1; overflow: hidden; }
.gr-values label > i { position: absolute; left: 22px; bottom: 0; height: 2px; background: var(--gr-bar); }
`;

export function installStyle() {
    if (document.getElementById('gr-style')) return;
    const s = document.createElement('style');
    s.id = 'gr-style'; s.textContent = CSS;
    document.head.append(s);
}

/** The theme's colours for the styles above. */
export function dress(root, theme) { for (const k of ['active', 'input', 'ink', 'muted', 'error', 'popup', 'border', 'hover', 'bar']) root.style.setProperty('--gr-' + k, theme[k]); }
