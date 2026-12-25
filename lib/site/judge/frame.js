// frame.js — a built page laid out in a frame out of sight, at any width and on
// the side that is asked for, with its files given to it from memory.

import { editTags, readSrcset, resolve } from '../html.js';
import { takeSide } from '../sheet.js';

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json', xml: 'application/xml; charset=utf-8', svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', txt: 'text/plain; charset=utf-8', pdf: 'application/pdf', ics: 'text/calendar; charset=utf-8', mp4: 'video/mp4', webmanifest: 'application/manifest+json' };
export const typeOf = (path) => TYPES[path.split('.').pop().toLowerCase()] || 'application/octet-stream';

/** The file of a built site that an address on a page leads to: `{ file, path, hash }`; `file` is null where there is none, and all is null for another site's. */
export function fileAt(built, url, from) {
    const base = built.base || '/', to = resolve(url, base + from.slice(1), built.origin);
    if (!to) return null;
    if (!`${to.path}/`.startsWith(base)) return { file: null, path: to.path, hash: to.hash };
    const path = `/${to.path.slice(base.length)}`, file = [path, `${path.replace(/\/$/, '')}/index.html`].find((f) => built.files.has(f)) || null;
    return { file, path, hash: to.hash };
}

const HEIGHT = 800;
const until = async (good, frames = 120) => { for (let i = 0; i < frames && !good(); i++) await new Promise((go) => requestAnimationFrame(go)); return good(); };

export class Frame {
    constructor(built) {
        this.built = built;
        this.urls = new Map();
        this.host = document.createElement('div');
        this.host.style.cssText = 'position:fixed;left:-20000px;top:0;width:1px;height:1px;pointer-events:none;';
        this.host.setAttribute('aria-hidden', 'true');
        document.body.append(this.host);
    }

    url(file) {
        if (!this.urls.has(file)) this.urls.set(file, URL.createObjectURL(new Blob([this.built.files.get(file)], { type: typeOf(file).split(';')[0] })));
        return this.urls.get(file);
    }

    /** The page's markup with its sheets inside and its other files as addresses into memory. */
    markup(page, dark) {
        const to = (u, from = page.file) => { const f = /^(data|blob):/.test(u) ? null : fileAt(this.built, u, from); return f?.file ? this.url(f.file) : u; };
        const css = (text, from) => takeSide(text, dark).replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (_, q, u) => `url("${to(u, from)}")`);
        this.sheets = [];
        const html = editTags(this.built.files.get(page.file), (name, a) => {
            if (name === 'link' && /\bstylesheet\b/i.test(a.rel)) {
                const f = fileAt(this.built, a.href, page.file);
                if (!f?.file) return null;
                this.sheets.push({ file: f.file, media: a.media, css: css(this.built.files.get(f.file), f.file) });
                return { 'data-sheet': this.sheets.length - 1 };
            }
            if (['img', 'source', 'video', 'audio', 'script', 'track'].includes(name)) {
                for (const k of ['src', 'poster']) if (typeof a[k] === 'string') a[k] = to(a[k]);
                if (typeof a.srcset === 'string') a.srcset = readSrcset(a.srcset).map((s) => `${to(s.url)} ${s.size}`.trim()).join(', ');
                if (a.loading === 'lazy') { a.loading = 'eager'; a['data-lazy'] = ''; }
                return a;
            }
            return null;
        });
        // A sheet stands where its link stood, so that the order of rules is the same.
        const inside = html.replace(/<link data-sheet="(\d+)"\s*\/?>/g, (_, n) => { const s = this.sheets[n]; return `<style data-file="${s.file}"${s.media ? ` media="${s.media}"` : ''}>${s.css}</style>`; });
        return takeSide(inside, dark).replace(/(<html\b[^>]*?)\sdata-theme="[^"]*"/, '$1');
    }

    async open(page, dark = false) {
        this.el?.remove();
        const el = this.el = document.createElement('iframe');
        el.style.cssText = `position:absolute;left:0;top:0;border:0;width:1280px;height:${HEIGHT}px;`;
        let done = false;
        el.addEventListener('load', () => { done = true; });
        el.srcdoc = this.markup(page, dark);
        this.host.append(el);
        if (!await until(() => done, 1200)) throw new Error(`the page ${page.path} did not load`);
        this.doc = el.contentDocument;
        this.win = el.contentWindow;
        this.doc.documentElement.removeAttribute('data-theme');         // a side that was chosen earlier by a page's button
        if (dark) {                             // form controls and the page's own ground go with it
            const s = this.doc.createElement('style');
            s.setAttribute('data-judge', '');
            s.textContent = /color-scheme\s*:[^;}]*dark/.test(this.sheets.map((x) => x.css).join('')) ? ':root { color-scheme: dark; }' : '';
            this.doc.head.append(s);
        }
        await Promise.all([...this.doc.querySelectorAll('img')].map((img) => (img.complete ? null : img.decode().catch(() => null))));
        return this;
    }

    async size(width, height = HEIGHT) {
        this.el.style.width = `${width}px`;
        this.el.style.height = `${height}px`;
        const now = () => { this.doc.documentElement.getBoundingClientRect(); return this.win.innerWidth === width && this.win.innerHeight === height; };
        if (!await until(now)) throw new Error(`the frame did not become ${width} by ${height} px`);
        return this;
    }

    /** As wide as is asked and as high as the page is then, or `most`; gives the height. */
    async whole(width, most = 12000) {
        await this.size(width);
        const high = Math.min(most, Math.max(HEIGHT, Math.ceil(this.doc.documentElement.scrollHeight)));
        await this.size(width, high);
        return high;
    }

    /** All of the page at its width, as ImageData; at most `most` px of it. */
    async picture(width, most) {
        await this.whole(width, most);
        const p = this.el.capture();
        await this.size(width);
        if (!p) throw new Error('the page could not be pictured');
        return p;
    }

    close() {
        this.host.remove();
        for (const u of this.urls.values()) URL.revokeObjectURL(u);
        this.urls.clear();
    }
}
