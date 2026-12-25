// Saved Library, Ableton Stem Studio, and Quick Polish Editor.
//
// Lets listeners play back every saved gem, run studio-grade HTDemucs 4-stem
// separation (with 2- or 4-shift equivariant averaging and 24-bit / 32-bit
// float WAV export + Ableton BPM/firstBeat grid info), audition stems with
// sample-locked Mute/Solo/Gain, or fix a glitchy bar via yue.splice/inpaint.

import { $, h, clear, rowKeys } from "/lib/kit/dom.js";
import { scanLibrary, saveDir, savePathFor, saveTake, loadTake, exportPrefs, setExportPrefs } from "./takes.js";
import { writeWavFile, parseAbcBpm, parseStyleBpm } from "./wav_util.js";
import { STEM_QUALITY, STEM_NAMES, separateStemsAsync } from "./stems.js";
import { workerClient } from "/lib/kit/worker-rpc.js";

const FPS = 25;
const D = 64;
const SEAM = 12;

const fmtSec = (s) => {
    const t = Math.max(0, Math.floor(s));
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
};
const fmtFrame = (f) => fmtSec(f / FPS) + '.' + Math.floor(((f % FPS) / FPS) * 10);

export function createLibrary(deps) {
    let items = [];
    let selected = null;       // library item
    let audio = null;          // loaded planar StereoAudio
    let stems = null;          // { drums, bass, other, vocals, instrumental }
    let take = null;           // loaded Take (when item.hasTake)
    let beatInfo = null;
    let versions = [];         // Quick Polish history [{ label, semantic, latents, energy, audio, cands?, chosen?, span? }]
    let verIdx = 0;

    let selA = -1, selB = -1;  // selection in 25 fps frames (for polish / loop)
    let dragging = false, dragOrigin = 0;
    let job = null, jobLabel = '', jobFrac = 0;
    let wavePeaks = null;      // downsampled peak envelope for crisp fast waveform draw

    const player = deps.stemPlayer;
    // Reads, stem packs and beat fits run here, off the page thread (the radio
    // keeps playing beside the Crate).
    const io = workerClient('lib/audio_io_worker.js', { type: 'module' });
    let openSeq = 0;
    io.on('beat', (msg) => {
        if (!selected || selected.wavPath !== msg.wavPath || !msg.beat) return;
        beatInfo = msg.beat;
        renderDetail();
    });

    function computePeaks(a) {
        if (!a || !a.frames) return null;
        const bins = 900;
        const out = new Float32Array(bins);
        const step = Math.max(1, Math.floor(a.frames / bins));
        for (let b = 0; b < bins; b++) {
            const s0 = b * step, s1 = Math.min(a.frames, s0 + step);
            let pk = 0;
            for (let i = s0; i < s1; i += Math.max(1, Math.floor((s1 - s0) / 64))) {
                const v = Math.max(Math.abs(a.samples[i]), Math.abs(a.samples[a.frames + i]));
                if (v > pk) pk = v;
            }
            out[b] = pk;
        }
        return out;
    }

    function refreshList() {
        items = scanLibrary();
        renderList();
        const countEl = $('#lib-count');
        if (countEl) countEl.textContent = String(items.length);
    }

    function renderList() {
        const host = clear($('#lib-list'));
        if (!items.length) {
            host.appendChild(h('div.dim.empty-msg', null, 'No saved tracks yet in ' + saveDir() + '. Hit Save on any track you love.'));
            return;
        }
        for (const it of items) {
            const on = selected && selected.stem === it.stem;
            const badges = [];
            if (it.bpm) badges.push(h('span.mini-badge', null, Math.round(it.bpm) + ' bpm'));
            if (it.hasStems) badges.push(h('span.mini-badge.ok', null, 'stems'));
            if (it.hasTake) badges.push(h('span.mini-badge', null, 'take'));
            const card = h('div.lib-item' + (on ? '.active' : ''), { onclick: () => openItem(it) },
                h('div.k-row', null, h('b.lib-item-title', null, it.title), ...badges),
                h('div.dim.lib-item-sub', null, (it.tags || it.style || it.stem).slice(0, 84)));
            host.appendChild(card);
        }
    }

    async function openItem(it, autoPlay = false) {
        if (job) { deps.status.warn('Wait for the current job to finish or cancel it'); return; }
        const seq = ++openSeq;
        player.stop();
        selected = it;
        audio = null;
        stems = null;
        take = null;
        versions = [];
        verIdx = 0;
        selA = selB = -1;
        wavePeaks = null;
        renderList();
        renderDetail();
        if (it.hasTake && it.takeDir) {
            try { take = loadTake(it.takeDir); } catch (e) { take = null; }
        }
        const known = it.stemInfo && it.stemInfo.beatGrid;
        const hintBpm = (known && known.bpm) || parseAbcBpm(take && take.abc) || parseStyleBpm(it.style) || it.bpm || 0;
        let res;
        beatInfo = known || null;
        setBusy('Loading "' + it.title + '"…', 0.3);
        try {
            res = await io.request({
                type: 'loadTrack', wavPath: it.wavPath,
                stemDir: it.hasStems ? it.stemDir : '', needBeat: !known, hintBpm,
            });
        } catch (e) {
            if (seq === openSeq) { setBusy('', 0); deps.status.error('Read WAV: ' + e.message); }
            return;
        }
        if (seq !== openSeq) return;   // another track was opened meanwhile
        setBusy('', 0);
        audio = res.audio;
        stems = res.stems;
        if (take) {
            const energy = take.energy && take.energy.length === take.semantic.length
                ? take.energy : new Float32Array(take.semantic.length);
            versions = [{ label: 'as saved', semantic: take.semantic, latents: take.latents, energy, audio }];
        }
        wavePeaks = computePeaks(audio);
        player.resetStems();
        player.load(audio, stems);
        if (autoPlay) player.play(0);
        renderList();
        renderDetail();
    }

    function setBusy(label, frac) {
        jobLabel = label || '';
        jobFrac = frac || 0;
        const bar = $('#lib-job');
        if (bar) {
            bar.hidden = !jobLabel;
            $('#lib-job-text').textContent = jobLabel;
            $('#lib-job-fill').style.width = Math.round(jobFrac * 100) + '%';
        }
    }

    async function runStemExport(itemOverride) {
        const target = itemOverride || selected;
        if (!target) { deps.status.warn('Select a track first'); return; }
        if (job) { deps.status.warn('Another job is running'); return; }
        const sep = deps.models().sep;
        if (!sep || !sep.loaded) {
            deps.status.warn('Load the HTDemucs separator model in the top bar first');
            return;
        }
        job = { pending: true };   // held from here so a second request waits
        let mix = (selected && selected.stem === target.stem && audio) ? audio : null;
        if (!mix) {
            try { mix = (await io.request({ type: 'readMix', path: target.wavPath })).mix; }
            catch (e) { job = null; deps.status.error('Read WAV: ' + e.message); return; }
        }
        let meta = { title: target.title, style: target.style, bpm: target.bpm };
        if (target.hasTake && target.takeDir) {
            try {
                const t = loadTake(target.takeDir);
                meta = Object.assign(meta, { abc: t.abc, seed: t.seed, knobs: t.settings && t.settings.knobs });
            } catch (e) {}
        }
        const quality = $('#lib-stem-quality') ? $('#lib-stem-quality').value : (exportPrefs().stemQuality || 'high');
        const bits = $('#lib-stem-bits') ? parseInt($('#lib-stem-bits').value, 10) : (exportPrefs().bits || 24);
        const qInfo = STEM_QUALITY[quality] || STEM_QUALITY.high;
        setBusy('Separating 4 stems (' + qInfo.label + ')…', 0.02);
        deps.status.busy('Separating Ableton stems for "' + target.title + '"…');
        deps.log.add('Stem separation started: "' + target.title + '" · ' + qInfo.label + ' · ' + bits + '-bit');
        const t0 = performance.now();
        try {
            const separated = await separateStemsAsync(sep, mix, {
                quality,
                onHandle: (hnd) => { job = hnd; },
                onProgress: (p) => {
                    const f = p.total ? p.done / p.total : 0;
                    setBusy('Separating stems ' + p.done + '/' + p.total + '…', f);
                },
            });
            setBusy('Writing Ableton stem pack (' + bits + '-bit)…', 0.96);
            const path = require('node:path');
            const packDir = path.join(saveDir(), 'stems', target.stem);
            // The stems move to the worker and come back with the pack; it
            // reads the mix from the saved file.
            const res = await io.request({ type: 'exportPack', packDir, meta, mixPath: target.wavPath, stems: separated, opts: { quality, bits } });
            job = null;
            const separatedBack = res.stems;
            const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
            deps.log.add('Exported Ableton Stem Pack (' + res.files.length + ' files, ' + elapsed + 's) → ' + packDir, 'ok');
            deps.status.ok('Ableton stems ready (' + elapsed + 's)');
            if (selected && selected.stem === target.stem) {
                stems = separatedBack;
                beatInfo = res.beat || beatInfo;
                player.setStems(stems);
                player.setUseStems(true);
            }
            refreshList();
            // Re-sync selected item pointer
            selected = items.find((x) => x.stem === target.stem) || selected;
            renderDetail();
        } catch (e) {
            job = null;
            if (e.message === 'cancelled') { deps.status.warn('Stem separation cancelled'); deps.log.add('Stem separation cancelled'); }
            else { deps.status.error('Stems: ' + e.message); deps.log.add('Stems error: ' + e.message, 'err'); }
        } finally {
            setBusy('', 0);
        }
    }

    // ── Quick Polish (yue.splice + yue.inpaint on tracks with a Take) ────────
    function curVer() { return versions.length ? versions[verIdx] : null; }

    function withEnergy(latents, energy) {
        const dir = bro.music.energyDirection, T = energy.length;
        const lat = new Float32Array(latents.length);
        for (let f = 0; f < T; f++)
            for (let d = 0; d < D; d++) lat[f * D + d] = latents[f * D + d] + energy[f] * dir[d];
        return lat;
    }

    function cat(...parts) {
        const T = parts[0].constructor;
        const out = new T(parts.reduce((n, p) => n + p.length, 0));
        let at = 0;
        for (const p of parts) { out.set(p, at); at += p.length; }
        return out;
    }

    function runAsync(startFn) {
        return new Promise((resolve, reject) => {
            try {
                job = startFn((r, info) => {
                    job = null;
                    if (info && info.error) reject(new Error(info.error));
                    else if (!r || (info && info.cancelled)) reject(new Error('cancelled'));
                    else resolve(r);
                });
            } catch (e) { job = null; reject(e); }
        });
    }

    function polishReady() {
        const { yue, vae } = deps.models();
        if (!yue || !vae) { deps.status.warn('Load YuE2 + VAE first'); return false; }
        if (!deps.canUseYue()) { deps.status.warn('Stop the live Radio/Flow stream before editing a take'); return false; }
        if (!take || !take.plan || !curVer()) { deps.status.warn('This track has no full take (only Radio tracks with takes can be spliced)'); return false; }
        if (job) { deps.status.warn('Another job is running'); return false; }
        if (selA < 0 || selB <= selA + 2) { deps.status.warn('Drag across the waveform to select a region first'); return false; }
        return true;
    }

    async function polishRegenerate() {
        if (!polishReady()) return;
        const { yue, vae } = deps.models();
        const v = curVer();
        const a = Math.max(0, Math.min(v.semantic.length - 1, selA));
        const b = Math.max(a + 2, Math.min(v.semantic.length, selB));
        const K = b < v.semantic.length ? 3 : 1;
        const baseReq = { style: take.style || '', lyrics: take.lyrics || '', cot: take.cot || 'full',
                          seed: ((take.seed >>> 0) + 7919 * versions.length) >>> 0, odeSteps: 32 };
        if (take.cfgScale != null) baseReq.cfgScale = take.cfgScale;
        setBusy('Sampling ' + K + ' replacement candidate(s)…', 0.1);
        try {
            const sp = await runAsync((done) => yue.splice(take.plan, Object.assign({}, baseReq, {
                before: v.semantic.subarray(0, a), after: v.semantic.subarray(b), middleFrames: b - a, candidates: K,
                onProgress: (p) => setBusy('Sampling candidates…', p.total ? 0.3 * (p.done / p.total) : 0.15),
                onDone: done,
            })));
            const order = sp.middles.map((_, k) => k).sort((x, y) => sp.scores[x] - sp.scores[y]);
            const cands = [];
            for (let ci = 0; ci < order.length; ci++) {
                const k = order[ci];
                const sem = cat(v.semantic.subarray(0, a), sp.middles[k], v.semantic.subarray(b));
                setBusy('Rendering candidate ' + String.fromCharCode(65 + ci) + ' (' + (ci + 1) + '/' + order.length + ')…', 0.3 + 0.65 * (ci / order.length));
                const ip = await runAsync((done) => yue.inpaint(take.plan, sem, Float32Array.from(v.latents), a, b, Object.assign({}, baseReq, { onDone: done })));
                const dec = await runAsync((done) => vae.decode(withEnergy(ip.latents, v.energy), { onDone: (r, i) => done(r, i || {}) }));
                cands.push({ semantic: sem, latents: ip.latents, audio: dec, score: sp.scores[k] });
            }
            const best = cands[0];
            versions.length = verIdx + 1;
            versions.push({ label: 'regen ' + fmtFrame(a) + '–' + fmtFrame(b), semantic: best.semantic, latents: best.latents,
                            energy: v.energy, audio: best.audio, cands: cands.length > 1 ? cands : null, chosen: 0, span: [a, b] });
            verIdx = versions.length - 1;
            applyVersion();
            deps.status.ok('Regenerated ' + fmtFrame(a) + '–' + fmtFrame(b));
        } catch (e) {
            if (e.message !== 'cancelled') deps.status.error('Regenerate: ' + e.message);
        } finally { setBusy('', 0); }
    }

    async function polishCut() {
        if (!polishReady()) return;
        const { yue, vae } = deps.models();
        const v = curVer();
        const a = Math.max(0, Math.min(v.semantic.length - 1, selA));
        const b = Math.max(a + 2, Math.min(v.semantic.length, selB));
        const baseReq = { style: take.style || '', lyrics: take.lyrics || '', cot: take.cot || 'full',
                          seed: ((take.seed >>> 0) + 7919 * versions.length) >>> 0, odeSteps: 32 };
        if (take.cfgScale != null) baseReq.cfgScale = take.cfgScale;
        setBusy('Joining cut seam…', 0.2);
        try {
            const sem = cat(v.semantic.subarray(0, a), v.semantic.subarray(b));
            const lat = cat(v.latents.subarray(0, a * D), v.latents.subarray(b * D));
            const en = cat(v.energy.subarray(0, a), v.energy.subarray(b));
            const lo = Math.max(0, a - SEAM), hi = Math.min(sem.length, a + SEAM);
            const ip = await runAsync((done) => yue.inpaint(take.plan, sem, lat, lo, hi, Object.assign({}, baseReq, { onDone: done })));
            setBusy('Decoding…', 0.75);
            const dec = await runAsync((done) => vae.decode(withEnergy(ip.latents, en), { onDone: (r, i) => done(r, i || {}) }));
            versions.length = verIdx + 1;
            versions.push({ label: 'cut ' + fmtFrame(a) + '–' + fmtFrame(b), semantic: sem, latents: ip.latents, energy: en, audio: dec, span: [lo, hi] });
            verIdx = versions.length - 1;
            selA = lo; selB = hi;
            applyVersion();
            deps.status.ok('Cut complete');
        } catch (e) {
            if (e.message !== 'cancelled') deps.status.error('Cut: ' + e.message);
        } finally { setBusy('', 0); }
    }

    function applyVersion() {
        const v = curVer();
        if (!v || !v.audio) return;
        audio = v.audio;
        stems = null;
        wavePeaks = computePeaks(audio);
        player.load(audio, null);
        renderDetail();
    }

    function savePolishedVersion() {
        const v = curVer();
        if (!selected || !v || !v.audio) return;
        const path = require('node:path');
        const dir = saveDir();
        const title = selected.title + ' (edit ' + verIdx + ')';
        const { stem, wav } = savePathFor(dir, title);
        const bits = exportPrefs().bits || 24;
        writeWavFile(wav, v.audio, bits);
        if (take) {
            const tdir = path.join(dir, 'takes', stem);
            saveTake(tdir, {
                kind: 'edit', seed: take.seed, style: take.style, lyrics: take.lyrics, cot: take.cot, cfgScale: take.cfgScale,
                abc: take.abc, plan: take.plan, frames: v.semantic.length, semantic: v.semantic, latents: v.latents, energy: v.energy,
                title, tags: selected.tags, bpm: selected.bpm, wav: path.relative(tdir, wav).replace(/\\/g, '/'), when: new Date(),
            });
        }
        deps.log.add('Saved edited version "' + title + '" (' + bits + '-bit) → ' + wav, 'ok');
        deps.status.ok('Saved "' + title + '"');
        refreshList();
    }

    // ── UI Rendering ─────────────────────────────────────────────────────────
    function renderDetail() {
        const empty = $('#lib-empty'), pane = $('#lib-detail');
        if (!selected || !audio) {
            if (empty) empty.hidden = false;
            if (pane) pane.hidden = true;
            return;
        }
        if (empty) empty.hidden = true;
        if (pane) pane.hidden = false;

        $('#lib-title').textContent = selected.title;
        const dur = (audio.frames / audio.sampleRate).toFixed(1) + ' s';
        const bpmStr = beatInfo ? beatInfo.bpm.toFixed(1) + ' BPM · first beat ' + beatInfo.firstBeatSeconds.toFixed(3) + ' s' : 'BPM —';
        $('#lib-meta').textContent = dur + ' · 48 kHz stereo · ' + bpmStr + (selected.tags ? ' · ' + selected.tags : '');

        // Stem mixer rows
        const mixerHost = clear($('#lib-stems-mixer'));
        const modeBadge = $('#lib-stems-status');
        if (stems) {
            if (modeBadge) { modeBadge.textContent = '4 stems loaded'; modeBadge.className = 'k-badge ok'; }
            const srcRow = h('div.k-row.stem-mode-row', null,
                h('button.small' + (!player.useStems ? '.primary' : ''), { onclick: () => { player.setUseStems(false); renderDetail(); } }, 'Original Mix'),
                h('button.small' + (player.useStems ? '.primary' : ''), { onclick: () => { player.setUseStems(true); renderDetail(); } }, '4-Stem Mixer'),
                h('button.small', { onclick: () => { player.resetStems(); renderDetail(); } }, 'Reset Levels'));
            mixerHost.appendChild(srcRow);
            const stState = player.stemState();
            for (const name of STEM_NAMES) {
                const s = stState[name];
                const slider = h('input', { type: 'range', min: 0, max: 1.5, step: 0.02, value: s.gain,
                    oninput: (e) => { player.setStem(name, { gain: parseFloat(e.target.value) }); val.textContent = Math.round(e.target.value * 100) + '%'; } });
                const val = h('span.k-val', null, Math.round(s.gain * 100) + '%');
                mixerHost.appendChild(h('div.stem-strip', null,
                    h('span.stem-name', null, name),
                    h('button.small.stem-btn' + (s.mute ? '.danger' : ''), { onclick: () => { player.setStem(name, { mute: !s.mute }); renderDetail(); } }, 'M'),
                    h('button.small.stem-btn' + (s.solo ? '.primary' : ''), { onclick: () => { player.setStem(name, { solo: !s.solo }); renderDetail(); } }, 'S'),
                    slider, val));
            }
            if (selected.stemDir) {
                mixerHost.appendChild(h('div.dim.stem-path', null, 'Ableton pack: ' + selected.stemDir));
            }
        } else {
            if (modeBadge) { modeBadge.textContent = 'mix only'; modeBadge.className = 'k-badge'; }
            mixerHost.appendChild(h('div.dim', null, 'Click "Separate & Export Ableton Stems" to split into Drums, Bass, Other, Vocals & Instrumental (24-bit / 32-bit float WAVs + beat grid).'));
        }

        // Quick Polish availability & history
        const polishBox = $('#lib-polish-box');
        if (polishBox) {
            polishBox.hidden = !take;
            if (take) {
                const vh = clear($('#lib-polish-versions'));
                versions.forEach((v, i) => {
                    vh.appendChild(h('button.small' + (i === verIdx ? '.primary' : ''), {
                        onclick: () => { if (!job) { verIdx = i; applyVersion(); } },
                    }, 'v' + i + ' ' + v.label));
                });
                const ch = clear($('#lib-polish-cands'));
                const cv = curVer();
                if (cv && cv.cands) {
                    cv.cands.forEach((c, k) => {
                        ch.appendChild(h('button.small' + (k === cv.chosen ? '.primary' : ''), {
                            onclick: () => {
                                cv.chosen = k; cv.semantic = c.semantic; cv.latents = c.latents; cv.audio = c.audio;
                                applyVersion();
                                player.playSpan(Math.max(0, (cv.span[0] - 50) * 1920), Math.min(audio.frames, (cv.span[1] + 50) * 1920), false);
                            },
                        }, 'Candidate ' + String.fromCharCode(65 + k) + ' (fit ' + c.score.toFixed(2) + ')'));
                    });
                }
                $('#lib-polish-save').disabled = verIdx === 0 || !!job;
            }
        }
        drawWave();
    }

    function drawWave() {
        const canvas = $('#lib-wave');
        if (!canvas || !audio || !wavePeaks) return;
        const r = canvas.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) return;
        const dpr = window.devicePixelRatio || 1;
        const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
        if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
        const g = canvas.getContext('2d');
        g.fillStyle = '#0e1015';
        g.fillRect(0, 0, W, H);
        // Selection highlight
        const totalFr = audio.frames / 1920;
        if (selA >= 0 && selB > selA && totalFr > 0) {
            const x0 = (selA / totalFr) * W, x1 = (selB / totalFr) * W;
            g.fillStyle = 'rgba(230, 162, 60, 0.22)';
            g.fillRect(x0, 0, x1 - x0, H);
            g.strokeStyle = 'rgba(230, 162, 60, 0.85)';
            g.lineWidth = 1.5;
            g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0, H); g.moveTo(x1, 0); g.lineTo(x1, H); g.stroke();
        }
        // Waveform bars
        const mid = H / 2;
        g.fillStyle = stems && player.useStems ? '#4fd1a5' : '#e6a23c';
        const bw = W / wavePeaks.length;
        for (let i = 0; i < wavePeaks.length; i++) {
            const bh = Math.max(1, wavePeaks[i] * (H * 0.44));
            g.fillRect(i * bw, mid - bh, Math.max(1, bw - 0.5), bh * 2);
        }
        // Playhead
        const pos = player.position();
        if (audio.frames > 0) {
            const px = (pos / audio.frames) * W;
            g.strokeStyle = '#ffd166';
            g.lineWidth = 2;
            g.beginPath(); g.moveTo(px, 0); g.lineTo(px, H); g.stroke();
        }
        // Time readout
        const tEl = $('#lib-time');
        if (tEl) tEl.textContent = fmtSec(pos / audio.sampleRate) + ' / ' + fmtSec(audio.frames / audio.sampleRate);
        const selEl = $('#lib-sel');
        if (selEl) {
            selEl.textContent = (selA >= 0 && selB > selA)
                ? 'Selection: ' + fmtFrame(selA) + ' – ' + fmtFrame(selB) + ' (' + ((selB - selA) / FPS).toFixed(1) + ' s)'
                : 'Click to scrub · Drag to select a bar for loop or Quick Polish';
        }
    }

    function wireWaveEvents() {
        const canvas = $('#lib-wave');
        if (!canvas) return;
        const fracAt = (ev) => {
            const r = canvas.getBoundingClientRect();
            return Math.max(0, Math.min(1, (ev.clientX - r.left) / Math.max(1, r.width)));
        };
        canvas.addEventListener('mousedown', (ev) => {
            if (!audio) return;
            const f = fracAt(ev);
            dragging = true;
            dragOrigin = Math.round(f * (audio.frames / 1920));
            selA = dragOrigin; selB = dragOrigin;
            player.seek(Math.round(f * audio.frames));
            drawWave();
        });
        window.addEventListener('mousemove', (ev) => {
            if (!dragging || !audio) return;
            const cur = Math.round(fracAt(ev) * (audio.frames / 1920));
            selA = Math.min(dragOrigin, cur);
            selB = Math.max(dragOrigin, cur);
            drawWave();
        });
        window.addEventListener('mouseup', () => {
            if (!dragging) return;
            dragging = false;
            if (selB - selA < 3) { selA = selB = -1; }
            drawWave();
        });
    }

    function bind() {
        wireWaveEvents();
        rowKeys('#lib-list', '.lib-item');
        $('#lib-refresh').addEventListener('click', refreshList);
        $('#lib-play').addEventListener('click', () => {
            if (!audio) return;
            if (player.playing) player.pause();
            else {
                if (selA >= 0 && selB > selA && $('#lib-loop').checked) {
                    player.playSpan(selA * 1920, selB * 1920, true);
                } else {
                    player.setLoop(null);
                    player.play();
                }
            }
            syncPlayBtn();
        });
        $('#lib-stop').addEventListener('click', () => { player.stop(); syncPlayBtn(); drawWave(); });
        $('#lib-separate').addEventListener('click', () => runStemExport());
        $('#lib-job-cancel').addEventListener('click', () => { if (job && job.cancel) job.cancel(); });
        $('#lib-seed-radio').addEventListener('click', () => {
            if (!selected) return;
            if (deps.onSeedRadio) deps.onSeedRadio(selected, take);
        });
        $('#lib-restyle-radio').addEventListener('click', () => {
            if (!selected) return;
            if (deps.onRestyleRadio) deps.onRestyleRadio(selected, take);
        });
        $('#lib-polish-regen').addEventListener('click', polishRegenerate);
        $('#lib-polish-cut').addEventListener('click', polishCut);
        $('#lib-polish-save').addEventListener('click', savePolishedVersion);
        $('#lib-polish-clear').addEventListener('click', () => { selA = selB = -1; player.setLoop(null); drawWave(); });

        const qSel = $('#lib-stem-quality');
        if (qSel) {
            qSel.value = exportPrefs().stemQuality || 'high';
            qSel.addEventListener('change', () => setExportPrefs({ stemQuality: qSel.value }));
        }
        const bSel = $('#lib-stem-bits');
        if (bSel) {
            bSel.value = String(exportPrefs().bits || 24);
            bSel.addEventListener('change', () => setExportPrefs({ bits: parseInt(bSel.value, 10) || 24 }));
        }
        // The songs lie outside the app: until it may read files, the Library tab is what asks.
        if (!bro.app.permissions.undecided.includes('files')) refreshList();
        renderDetail();
    }

    function syncPlayBtn() {
        const b = $('#lib-play');
        if (b) b.textContent = player.playing ? '⏸ Pause' : '▶ Play';
    }

    function tick() {
        player.tick();
        if (selected && audio) {
            syncPlayBtn();
            drawWave();
        }
    }

    function openByStem(stem, autoPlay) {
        refreshList();
        const found = items.find((x) => x.stem === stem);
        if (found) openItem(found, autoPlay);
    }

    return {
        bind, tick, refreshList, openByStem, runStemExport,
        get busy() { return !!job; },
        get items() { return items; },
    };
}
