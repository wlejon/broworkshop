// settings.js — the user's settings: a JSON file in the app's own folder, edited in
// the editor like any other and in force as soon as it is saved.

import { DEFAULTS } from '/lib/code/editor.js';
import { fs, path } from './disk.js';

const OPTIONS = ['theme', 'fontSize', 'lineHeight', 'fontFamily', 'lineNumbers', 'minimap', 'wrap', 'whitespace', 'indentGuides', 'highlightLine', 'scrollBeyond',
    'tabSize', 'insertSpaces', 'detectIndentation', 'autoClose', 'autoIndent', 'occurrences', 'suggest', 'suggestWords', 'inlayHints'];

const FIRST = {
    theme: 'auto', fontSize: 14, wrap: false, minimap: true, tabSize: 4, insertSpaces: true,
    formatOnSave: false, trimOnSave: false, finalNewline: true, index: true, formatters: {}, servers: {}, debuggers: {}, terminals: [], keys: [],
};

export class Settings {
    constructor() {
        this.file = path.join(bro.app.configDir, 'code-settings.json');
        this.data = { ...FIRST };
    }

    /** Read the file; throws when it is there and is not JSON, and what was in force stays so. */
    async load() {
        let text = '';
        try { text = await fs.readFile(this.file, 'utf8'); } catch { return this.data; }
        this.data = { ...FIRST, ...JSON.parse(text) };
        return this.data;
    }

    /** Make sure there is a file to edit, with the settings one is most likely to change. */
    async ensure() {
        const there = await fs.stat(this.file).then(() => true, () => false);
        if (there) return this.file;
        await fs.mkdir(path.dirname(this.file), { recursive: true });
        await fs.writeFile(this.file, JSON.stringify(FIRST, null, 4) + '\n');
        return this.file;
    }

    /** The user's own keys, in the form of lib/code/keymap.js. */
    get keys() { return Array.isArray(this.data.keys) ? this.data.keys : []; }

    /** What of it is the editor's. */
    editorOptions() {
        const out = {};
        for (const name of OPTIONS) out[name] = name in this.data ? this.data[name] : DEFAULTS[name] ?? true;
        return out;
    }
}
