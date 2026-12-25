// style.js — the editor's own styles, put in the page once by the first editor, so
// that an app needs no stylesheet for it. Colours come as --ce-* from the theme.

const CSS = `
.ce-root { position: relative; width: 100%; height: 100%; overflow: hidden; outline: none; color: var(--ce-text); }
.ce-canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; cursor: text; }
.ce-minimap { position: absolute; right: 13px; top: 0; height: 100%; }
.ce-area { position: absolute; left: 0; top: 0; width: 2px; padding: 0; margin: 0; border: 0; outline: none; resize: none; overflow: hidden;
    opacity: 0; pointer-events: none; white-space: pre; background: transparent; color: transparent; }
.ce-overlay { position: absolute; left: 0; top: 0; width: 0; height: 0; }
.ce-block { position: absolute; box-sizing: border-box; overflow: hidden; }
.ce-popup { position: absolute; z-index: 20; box-sizing: border-box; background: var(--ce-popup); color: var(--ce-text); border: 1px solid var(--ce-border);
    border-radius: 6px; box-shadow: 0 6px 20px rgba(0,0,0,0.3); font: 13px system-ui, sans-serif; overflow: hidden; }
.ce-list { width: 340px; padding: 4px; }
.ce-item { display: flex; align-items: center; gap: 8px; height: 22px; padding: 0 8px; border-radius: 4px; font-family: var(--ce-font); font-size: 13px; white-space: nowrap; overflow: hidden; cursor: default; }
.ce-item.on { background: var(--ce-selected); }
.ce-item b { color: var(--ce-accent); font-weight: 700; }
.ce-item .kind { width: 14px; flex: none; text-align: center; color: var(--ce-muted); font-size: 11px; }
.ce-item .name { flex: none; max-width: 230px; overflow: hidden; }
.ce-item .more { flex: 1; min-width: 0; overflow: hidden; text-align: right; color: var(--ce-muted); font-size: 12px; }
.ce-doc { max-width: 520px; max-height: 260px; overflow: auto; padding: 8px 12px; line-height: 1.45; user-select: text; }
.ce-popup.ce-doc { width: max-content; }
.ce-doc p { margin: 0 0 6px; } .ce-doc p:last-child { margin: 0; }
.ce-doc pre, .ce-doc code { font-family: var(--ce-font); font-size: 12.5px; white-space: pre-wrap; } .ce-doc pre { margin: 0 0 6px; }
.ce-doc hr { border: 0; border-top: 1px solid var(--ce-border); margin: 6px 0; }
.ce-doc .error { color: var(--ce-error); } .ce-doc .warning { color: var(--ce-warning); } .ce-doc .muted { color: var(--ce-muted); }
.ce-find { position: absolute; z-index: 15; top: 0; display: grid; grid-template-columns: 1fr auto; gap: 5px; width: 440px; max-width: 90%; box-sizing: border-box; padding: 6px 8px;
    background: var(--ce-popup); border: 1px solid var(--ce-border); border-top: 0; border-radius: 0 0 6px 6px; box-shadow: 0 4px 14px rgba(0,0,0,0.25); font: 13px system-ui, sans-serif; }
.ce-find input, .ce-ask input { min-width: 0; height: 26px; box-sizing: border-box; padding: 0 8px; border: 1px solid var(--ce-muted); border-radius: 4px; background: var(--ce-input); color: var(--ce-text); font: 13px var(--ce-font); outline: none; }
.ce-find input:focus, .ce-ask input:focus { border-color: var(--ce-accent); }
.ce-find input.bad { border-color: var(--ce-error); }
.ce-find .row { display: flex; align-items: center; gap: 2px; }
.ce-find button { height: 24px; min-width: 24px; padding: 0 5px; border: 1px solid transparent; border-radius: 4px; background: transparent; color: var(--ce-text); font: 12px var(--ce-font); cursor: pointer; }
.ce-find button:hover { background: var(--ce-selected); }
.ce-find button.on { border-color: var(--ce-accent); color: var(--ce-accent); }
.ce-find .count { width: 82px; text-align: center; color: var(--ce-muted); font-size: 12px; white-space: nowrap; }
.ce-ask { display: flex; flex-direction: column; gap: 4px; padding: 6px; width: 260px; }
.ce-ask .hint { color: var(--ce-muted); font-size: 12px; }
`;

export function installStyle() {
    if (document.getElementById('ce-style')) return;
    const style = document.createElement('style');
    style.id = 'ce-style';
    style.textContent = CSS;
    document.head.append(style);
}
