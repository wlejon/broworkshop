// Birds: open a photo, find the animal, name the species with BioCLIP
// (bro.vision.wildlife). The models load on the first photo, not at boot, so
// the app opens instantly and boots on a machine without the weights (the
// status line then says why).
import { boot, ids, h, clear } from "/lib/kit/index.js";

const { status } = boot({});
const el = ids('open', 'model', 'crop', 'photo', 'hits', 'viewport', 'empty', 'emptyTitle', 'emptySub',
    'emptyMissing', 'emptyOpen', 'emptyFetch', 'fetchBar');
const wildlife = bro.vision && bro.vision.wildlife;

let analyzer = null;

/**
 * What the app has, per model choice: `ok` when at least one choice has every
 * model it needs; `missing` what the others lack and `fetch` the
 * bro.models.fetch names that would install it. The model menu offers only
 * the choices that are ready.
 */
function setup() {
    if (!wildlife) return { ok: false, missing: [], fetch: [] };
    const missing = new Set(), fetch = new Set();
    let firstReady = null;
    for (const opt of el.model.options) {
        const loc = wildlife.locate({ model: opt.value });
        opt.disabled = loc.missing.length > 0;
        opt.textContent = opt.dataset.label + (opt.disabled ? ' (not installed)' : '');
        if (!opt.disabled && !firstReady) firstReady = opt.value;
        for (const k of loc.missing) missing.add(k === 'classifier' ? opt.dataset.label : k);
        for (const n of loc.fetch || []) fetch.add(n);
    }
    if (firstReady && el.model.selectedOptions[0].disabled) el.model.value = firstReady;
    return { ok: !!firstReady && wildlife.available(), missing: [...missing], fetch: [...fetch] };
}

// One analyzer at a time: another model replaces it.
function open(model) {
    if (analyzer && analyzer.config.classifier.name === model) return analyzer;
    if (analyzer) analyzer.dispose();
    analyzer = null;
    status.busy('loading OWLv2 and ' + model + ', embedding the species list…');
    analyzer = wildlife.open({
        model,
        cacheDir: bro.app && bro.app.cacheDir ? bro.app.cacheDir + '/species' : false,
    });
    return analyzer;
}

function show(hits) {
    clear(el.hits);
    for (const r of hits) {
        el.hits.appendChild(h('div.hit', null,
            h('span.p', null, (r.score * 100).toFixed(1) + '%'),
            h('span', null, r.common, ' ', h('span.sci.dim', null, r.scientific))));
    }
}

function classify(path) {
    const img = bro.image.decodeScaled(path, { width: 1280, height: 1280 });
    if (!img.width) { status.error('could not decode ' + path + ': ' + img.error); return; }
    el.photo.src = path;
    const an = open(el.model.value);
    const name = an.config.classifier.name;
    const t = Date.now();
    if (!el.crop.checked) {
        show(an.classify(img, { topK: 5 }));
        status.ok(`${name}, whole frame, ${Date.now() - t} ms`);
        return;
    }
    const rec = an.analyze(img);
    if (!rec.animal) {
        clear(el.hits);
        status.ok(`no animal found (OWLv2, ${Date.now() - t} ms)`);
        return;
    }
    show(rec.species);
    const best = rec.detections[0];
    status.ok(`${name}, ${best.label.replace(/^an? /, '')} ${(best.score * 100).toFixed(0)}%, ${Date.now() - t} ms`);
}

// --- the empty card: what to do first, or what is missing and a way to get it ---

function pick() {
    const files = showOpenFileDialog('Photos|jpg;jpeg;png;heic;cr3');
    if (files.length) take(files[0]);
}

function take(path) {
    el.empty.hidden = true;
    classify(path);
}

function showCard() {
    const s = setup();
    const canFetch = s.fetch.length > 0 && !!(bro.models && bro.models.fetch);
    el.emptyOpen.hidden = !s.ok;
    el.emptyFetch.hidden = !canFetch;
    el.emptyFetch.className = s.ok ? '' : 'primary';
    el.emptyFetch.textContent = s.ok ? 'Download ' + s.missing.join(', ') : 'Download models';
    el.emptyMissing.hidden = !s.missing.length;
    el.emptyMissing.textContent = 'not installed: ' + s.missing.join(' · ');
    if (s.ok) {
        el.emptyTitle.textContent = 'Name the animal in a photo';
        el.emptySub.textContent = 'OWLv2 finds the animal, BioCLIP names its species from the ' +
            'Upper-Midwest list. Drop a photo here, or';
    } else if (!wildlife) {
        el.emptyTitle.textContent = 'This build has no species identification';
        el.emptySub.textContent = 'bro.vision.wildlife is not compiled into this bro.';
    } else {
        el.emptyTitle.textContent = 'The models are not installed';
        el.emptySub.textContent = canFetch
            ? 'They download once into your bro models folder.'
            : 'Put them in a bro.models folder (see README.md).';
    }
    if (!s.ok) status.warn(wildlife ? 'missing ' + s.missing.join(', ') : 'this build has no bro.vision.wildlife');
    el.open.disabled = !s.ok;
    return s.ok;
}

async function download() {
    const names = setup().fetch;
    el.emptyFetch.disabled = true;
    el.fetchBar.hidden = false;
    try {
        for (let i = 0; i < names.length; i++) {
            const name = names[i];
            await bro.models.fetch(name, {
                onProgress: (p) => {
                    const frac = p.total ? p.done / p.total : 0;
                    el.fetchBar.firstElementChild.style.width = ((i + frac) / names.length * 100).toFixed(1) + '%';
                    status.busy(`downloading ${name}: ${(p.done / 1e6).toFixed(0)} / ${(p.total / 1e6).toFixed(0)} MB`);
                },
            });
        }
        status.ok('models installed');
    } catch (e) {
        status.error('download failed: ' + e.message);
    }
    el.emptyFetch.disabled = false;
    el.fetchBar.hidden = true;
    if (showCard()) status.set('open a photo');
}

el.open.addEventListener('click', pick);
el.emptyOpen.addEventListener('click', pick);
el.emptyFetch.addEventListener('click', download);
el.viewport.addEventListener('dragover', (e) => e.preventDefault());
el.viewport.addEventListener('drop', (e) => {
    e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    const p = f ? (f.path || f.name || '').replace(/\\/g, '/') : '';
    if (p && !el.open.disabled) take(p);
});

if (showCard()) status.set('open a photo');
