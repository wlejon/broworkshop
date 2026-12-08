// Save directory preferences, timestamped filenames, and take folder I/O.
// Shares ~/Music/YuE2 by default so songs saved here or in yue2-lab coexist.

import { prefStore } from "/lib/kit/prefs.js";
import { writeWavFile } from "./wav_util.js";

const savePrefs = prefStore('yue2-radio.saves', { dir: '', bits: 24, autoStems: false, stemQuality: 'high' });

export function saveDir() {
    return savePrefs.data.dir || require('node:path').join(require('node:os').homedir(), 'Music', 'YuE2');
}
export function setSaveDir(dir) { savePrefs.set({ dir: dir || '' }); }
export function exportPrefs() { return savePrefs.data; }
export function setExportPrefs(patch) { savePrefs.set(patch); }

const pad2 = (n) => String(n).padStart(2, '0');
export function stampOf(d) {
    const t = d || new Date();
    return t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate()) + '_' +
           pad2(t.getHours()) + '-' + pad2(t.getMinutes()) + '-' + pad2(t.getSeconds());
}

export function cleanName(title) {
    return String(title || 'track')
        .replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80) || 'track';
}

export function savePathFor(dir, title, takenSet, when) {
    const fs = require('node:fs'), path = require('node:path');
    const stem0 = stampOf(when || new Date()) + '_' + cleanName(title);
    const taken = (s) =>
        fs.existsSync(path.join(dir, s + '.wav')) ||
        fs.existsSync(path.join(dir, 'takes', s)) ||
        (takenSet && takenSet.has(s));
    let stem = stem0;
    for (let n = 2; taken(stem); n++) stem = stem0 + '_' + n;
    return { stem, wav: path.join(dir, stem + '.wav') };
}

/** Write a take folder (take.json, semantic.i32, latents.f32, energy.f32, score.abc). */
export function saveTake(dir, t) {
    const fs = require('node:fs');
    fs.mkdirSync(dir, { recursive: true });
    const meta = {
        kind: t.kind || 'radio',
        seed: t.seed,
        style: t.style || '',
        lyrics: t.lyrics || '',
        cot: t.cot || 'full',
        cfgScale: t.cfgScale,
        settings: t.settings || {},
        abc: t.abc || (t.plan ? t.plan.abc : ''),
        frames: t.frames || (t.semantic ? t.semantic.length : 0),
        plan: t.plan ? {
            abc: t.plan.abc || '',
            abcIds: Array.from(t.plan.abcIds || []),
            prefix: Array.from(t.plan.prefix || []),
            truncated: !!t.plan.truncated,
        } : null,
        when: (t.when instanceof Date ? t.when : new Date()).toISOString(),
        title: t.title || 'Track',
        tags: t.tags || '',
        bpm: t.bpm || 0,
        wav: t.wav || '',
    };
    fs.writeFileSync(dir + '/take.json', JSON.stringify(meta, null, 2));
    const bytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    if (t.semantic && t.semantic.length) fs.writeFileSync(dir + '/semantic.i32', bytes(t.semantic));
    if (t.latents && t.latents.length) fs.writeFileSync(dir + '/latents.f32', bytes(t.latents));
    if (t.energy && t.energy.some((v) => v !== 0)) fs.writeFileSync(dir + '/energy.f32', bytes(t.energy));
    if (meta.abc) fs.writeFileSync(dir + '/score.abc', meta.abc);
    if (t.audio && t.audio.frames && t.writeTakeWav) {
        writeWavFile(dir + '/take.wav', t.audio, t.bits || 24);
    }
    return dir;
}

/** Load a take folder back from disk. */
export function loadTake(dir) {
    const fs = require('node:fs');
    const meta = JSON.parse(fs.readFileSync(dir + '/take.json', 'utf8'));
    const read = (name, T) => {
        try {
            const b = fs.readFileSync(dir + '/' + name);
            return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
        } catch (e) { return new T(0); }
    };
    const t = Object.assign({}, meta);
    t.semantic = read('semantic.i32', Int32Array);
    t.latents = read('latents.f32', Float32Array);
    t.energy = read('energy.f32', Float32Array);
    t.frames = Math.floor(t.latents.length / 64) || t.semantic.length || meta.frames || 0;
    if (meta.plan) {
        t.plan = {
            abc: meta.plan.abc || '',
            abcIds: Int32Array.from(meta.plan.abcIds || []),
            prefix: Int32Array.from(meta.plan.prefix || []),
            truncated: !!meta.plan.truncated,
        };
    }
    return t;
}

/** Scan `saveDir()` for all saved WAV tracks, their matching takes, and any exported stem packs. */
export function scanLibrary() {
    const fs = require('node:fs'), path = require('node:path');
    const root = saveDir();
    let names = [];
    try { names = fs.readdirSync(root); } catch (e) { return []; }
    const items = [];
    for (const fname of names) {
        if (!/\.wav$/i.test(fname)) continue;
        const stem = fname.replace(/\.wav$/i, '');
        const wavPath = path.join(root, fname);
        const takeDir = path.join(root, 'takes', stem);
        const stemDir = path.join(root, 'stems', stem);
        let meta = null;
        try { meta = JSON.parse(fs.readFileSync(path.join(takeDir, 'take.json'), 'utf8')); } catch (e) { /* wav-only */ }
        let stemInfo = null;
        try { stemInfo = JSON.parse(fs.readFileSync(path.join(stemDir, 'ableton_info.json'), 'utf8')); } catch (e) { /* no stems yet */ }
        let mtime = 0;
        try { mtime = fs.statSync(wavPath).mtimeMs; } catch (e) {}
        items.push({
            stem,
            title: (meta && meta.title) || stem.replace(/^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_/, ''),
            style: (meta && meta.style) || '',
            tags: (meta && meta.tags) || '',
            bpm: (stemInfo && stemInfo.beatGrid && stemInfo.beatGrid.bpm) || (meta && meta.bpm) || 0,
            frames: (meta && meta.frames) || 0,
            when: (meta && meta.when) || '',
            wavPath,
            takeDir: meta ? takeDir : '',
            hasTake: !!meta,
            stemDir: stemInfo ? stemDir : '',
            hasStems: !!stemInfo,
            stemInfo,
            mtime,
        });
    }
    return items.sort((a, b) => b.mtime - a.mtime || (a.stem < b.stem ? 1 : -1));
}
