// Files that came with a message. Each is fetched whole to this computer as soon
// as it is told of, and seen, played and opened from here.
import { h, clear } from '/lib/kit/dom.js';

const fs = require('fs'), path = require('path');
const dir = path.join(bro.app.dataDir, 'things');
const KINDS = {
    picture: /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i,
    film: /\.(webm|mp4|mov|mkv)$/i,
    sound: /\.(wav|mp3|ogg|opus|flac|m4a)$/i,
    paper: /\.(pdf|txt|md)$/i,
};
export const kindOf = (name) => Object.keys(KINDS).find((k) => KINDS[k].test(name)) || 'file';
export const size = (n) => (n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB');
const url = (at) => encodeURI('file:///' + at.replace(/\\/g, '/').replace(/^\//, '')).replace(/#/g, '%23').replace(/\?/g, '%3F');

const coming = new Map();        // file -> Promise of where it is
/** @returns {Promise<string>} where it is on this computer */
export function here(server, t) {
    if (!/^[0-9a-f]{12}-[^/\\]+$/.test(t.file)) return Promise.reject(new Error('not a file of ours'));
    if (!coming.has(t.file)) coming.set(t.file, (async () => {
        const to = path.join(dir, t.file);
        if (fs.existsSync(to) && fs.statSync(to).size === t.size) return to;
        const r = await fetch('http://' + server + '/file/' + encodeURIComponent(t.file));
        if (!r.ok) throw new Error('the service no longer has it');
        const data = Buffer.from(await r.arrayBuffer());
        if (data.length !== t.size) throw new Error('it did not come whole');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(to + '.part', data);
        fs.renameSync(to + '.part', to);
        return to;
    })());
    const p = coming.get(t.file);
    p.catch(() => coming.delete(t.file));
    return p;
}

/** Over everything, as large as the screen. */
function large(kind, at) {
    const box = document.querySelector('#large'), view = kind === 'film' ? h('video', { controls: true }) : h('img', { alt: '' });
    view.src = url(at);
    clear(box).appendChild(view);
    box.hidden = false;
    box.requestFullscreen().catch(() => {});
    const shut = () => {
        if (box.hidden) return;
        box.hidden = true;
        if (kind === 'film') view.pause();
        clear(box);
        document.removeEventListener('fullscreenchange', left);
        removeEventListener('keydown', key);
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
    const left = () => { if (!document.fullscreenElement) shut(); }, key = (ev) => { if (ev.key === 'Escape') shut(); };
    document.addEventListener('fullscreenchange', left);
    addEventListener('keydown', key);
    if (kind === 'film') view.play().catch(() => {});
    box.onclick = (ev) => { if (kind !== 'film' || ev.target === box) shut(); };
}

/**
 * @param {string} server host:port
 * @param {{file: string, name: string, size: number}} t
 * @param {Object} settings volume, outId
 */
export function thing(server, t, settings) {
    const kind = kindOf(t.name), box = h('figure.thing.' + kind), says = h('figcaption', null, t.name + ' · ' + size(t.size));
    const get = async () => {
        clear(box).append(h('p.wait', null, 'Fetching…'), says);
        let at;
        try { at = await here(server, t); } catch (e) {
            clear(box).append(h('p.wait', null, 'Not here: ' + e.message), h('button', { onclick: get }, 'Try again'), says);
            return;
        }
        const acts = h('span.acts', null,
            kind === 'picture' || kind === 'film' ? h('button', { onclick() { if (kind === 'film') box.querySelector('video').pause(); large(kind, at); } }, 'Full screen') : null,
            // (Only what is looked at or read: a click never starts a program somebody sent.)
            kind === 'file' ? null : h('button', { onclick: () => window.open(url(at)) }, 'Open'),
            h('button', { onclick: () => bro.app.revealPath(at) }, 'Show in folder'));
        clear(box);
        if (kind === 'picture') box.appendChild(h('img', { src: url(at), alt: t.name, onclick: () => large(kind, at) }));
        if (kind === 'film' || kind === 'sound') {
            const el = h(kind === 'film' ? 'video' : 'audio', { controls: true });
            el.src = url(at);
            el.volume = settings.volume;
            if (settings.outId) el.setSinkId(settings.outId).catch(() => {});
            box.appendChild(el);
        }
        box.append(says, acts);
        box.dispatchEvent(new CustomEvent('here', { bubbles: true }));
    };
    get();
    return box;
}
