// Download YuE2-3B and its VAE when they are not on the machine, with
// bro.models.fetch (the wlejon/brosoundml-data dataset: yue2/YuE2-3B and
// yue2/vae; the button shows their size once a listing answers). Files land in the per-user models directory, resume after
// an interruption, and are verified before the folder appears.
//
// Markup (index.html, Models card): #dl-row, #btn-dl-models, #btn-dl-cancel,
// #dl-fill, #dl-text.

import { $ } from "/lib/kit/dom.js";

// sep (HTDemucs) is looked up in the models directories but no source has it.
export const MODEL_FOLDERS = { model: 'yue2/YuE2-3B', vae: 'yue2/vae', sep: 'htdemucs_ft' };
const LABEL = { model: 'YuE2-3B', vae: 'VAE' };

const gb = (b) => (b / 1e9).toFixed(b >= 1e10 ? 1 : 2) + ' GB';

export function modelsApi() {
    return typeof bro !== 'undefined' && bro.models && typeof bro.models.fetch === 'function' ? bro.models : null;
}

/** An installed copy of a folder in the models directories, else ''. */
export function findInstalled(kind) {
    const m = modelsApi();
    try { return (m && m.find(MODEL_FOLDERS[kind])) || ''; } catch (e) { return ''; }
}

/**
 * deps: { missing() -> ['model'|'vae', ...], onInstalled(kind, dir), onAllInstalled(), status, log,
 *         onProgress?(frac, text), onFailed?(message) }
 * Returns { refresh(), download() -> Promise<boolean>, busy }: the row shows
 * while something is missing; download() fetches what is missing (true once
 * all of it is installed).
 */
export function createModelDownload(deps) {
    const row = $('#dl-row'), btn = $('#btn-dl-models'), cancel = $('#btn-dl-cancel');
    const fill = $('#dl-fill'), text = $('#dl-text');
    let ctl = null;
    const sizes = {};

    function label() {
        const miss = deps.missing();
        const known = miss.every((k) => sizes[k]);
        const total = miss.reduce((s, k) => s + (sizes[k] || 0), 0);
        return 'Download ' + miss.map((k) => LABEL[k]).join(' + ') + (known && total ? ' (' + gb(total) + ')' : '');
    }

    function refresh() {
        const miss = deps.missing();
        row.hidden = !modelsApi() || (!miss.length && !ctl);
        show();
        // For a mere size nobody is asked whether the network may be used.
        if (miss.some((k) => !sizes[k] && !asked[k]) && !bro.app.permissions.undecided.includes('net')) sizeUp();
    }
    function show() {
        if (ctl) return;
        btn.hidden = false;
        btn.textContent = label();
        cancel.hidden = true;
    }

    // Each folder's size is asked once (a listing request, about a second).
    const asked = {};
    async function sizeUp() {
        const m = modelsApi();
        if (!m) return;
        for (const k of deps.missing()) {
            if (asked[k]) continue;
            asked[k] = true;
            try {
                const a = await m.available(MODEL_FOLDERS[k]);
                if (a) sizes[k] = a.bytes;
            } catch (e) { asked[k] = false; /* offline: asked again on the next refresh, which this is not */ }
        }
        show();
    }

    async function run() {
        const m = modelsApi();
        const miss = deps.missing();
        if (!m) { if (deps.onFailed) deps.onFailed('This build cannot download models'); return false; }
        if (!miss.length || ctl) return !miss.length;
        if (miss.some((k) => !sizes[k])) await sizeUp();
        ctl = new AbortController();
        btn.hidden = true;
        cancel.hidden = false;
        const total = miss.reduce((s, k) => s + (sizes[k] || 0), 0);
        let before = 0;
        try {
            for (const k of miss) {
                deps.log.add('Downloading ' + LABEL[k] + ' (' + MODEL_FOLDERS[k] + ')');
                const dir = await m.fetch(MODEL_FOLDERS[k], {
                    signal: ctl.signal,
                    onProgress: (p) => {
                        const all = total || p.total;
                        const done = before + p.done;
                        const frac = all ? Math.min(1, done / all) : 0;
                        fill.style.width = (frac * 100).toFixed(1) + '%';
                        text.textContent = LABEL[k] + ' · ' + gb(done) + ' / ' + gb(all);
                        if (deps.onProgress) deps.onProgress(frac, text.textContent);
                    },
                });
                before += sizes[k] || 0;
                deps.log.add(LABEL[k] + ' installed → ' + dir, 'ok');
                deps.onInstalled(k, dir);
            }
            fill.style.width = '100%';
            text.textContent = 'Installed';
            ctl = null;
            refresh();
            deps.onAllInstalled();
            return true;
        } catch (e) {
            const aborted = e && e.name === 'AbortError';
            ctl = null;
            text.textContent = aborted ? 'Paused · resumes where it stopped' : (e.code === 'network' ? 'Offline? ' : '') + e.message;
            if (aborted) deps.status.warn('Download paused');
            else { deps.status.error('Download: ' + e.message); deps.log.add('Download: ' + e.message, 'err'); }
            if (deps.onFailed) deps.onFailed(text.textContent);
            refresh();
            return false;
        }
    }

    btn.addEventListener('click', run);
    cancel.addEventListener('click', () => { if (ctl) ctl.abort(); });
    refresh();
    return { refresh, download: run, get busy() { return !!ctl; } };
}
