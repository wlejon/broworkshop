// layers.js: the list of layers, the topmost first. A click on one opens its look
// right under it; the box beside it hides it.

import { clear, h } from '/lib/kit/dom.js';
import { SAVES } from './files.js';
import { colourOf, RAMPS } from './styles.js';

const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#888888');

export class LayerList {
    constructor(app, el) {
        this.app = app;
        this.el = el;
        this.open = null;  // the item whose look is shown
    }

    render() {
        clear(this.el);
        for (const item of [...this.app.items].reverse()) this.el.append(this.entry(item));
    }

    swatch(item) {
        const el = h('span.swatch');
        if (item.raster || item.tiles) el.classList.add('grid');
        else {
            const type = item.layer.length ? item.layer.type(0) || '' : '';
            if (/Line/.test(type)) el.classList.add('line');
            if (/Point/.test(type)) el.classList.add('point');
            el.style.background = colourOf(item);
        }
        return el;
    }

    entry(item) {
        const { app } = this, shown = item.look.visible !== false, opened = this.open === item;
        const box = h('input', { type: 'checkbox', title: shown ? 'Hide' : 'Show', 'aria-label': `Show ${item.name}` });
        box.checked = shown;
        box.addEventListener('click', (e) => e.stopPropagation());
        box.addEventListener('change', () => { app.restyle(item, { visible: box.checked }); this.render(); });
        const row = h('div.row', { onclick: () => { this.open = opened ? null : item; this.render(); } }, box, this.swatch(item), h('span.name', { class: shown ? '' : 'off', title: item.name }, item.name));
        const el = h('div.layer', { class: opened ? 'open-look' : '' }, row);
        el.dataset.id = item.id;
        if (opened) el.append(this.look(item, el));
        return el;
    }

    slider(title, value, min, max, step, set) {
        const input = h('input', { type: 'range', min, max, step, 'aria-label': title });
        input.value = String(value);
        input.addEventListener('input', () => set(Number(input.value)));
        return h('label', null, h('span', null, title), input);
    }

    choice(title, options, value, set) {
        const select = h('select', { 'aria-label': title }, options.map(([v, words]) => h('option', { value: v }, words)));
        select.value = value;
        select.addEventListener('change', () => set(select.value));
        return h('label', null, h('span', null, title), select);
    }

    look(item, entry) {
        const { app } = this, { look } = item, el = h('div.look'), again = (patch) => { app.restyle(item, patch); this.render(); };
        if (item.layer) {
            const columns = item.layer.columns.filter((c) => c.type !== 'json' && c.type !== 'null').map((c) => [c.name, c.name]);
            const color = h('input', { type: 'color', 'aria-label': 'Colour' });
            color.value = hex(colourOf(item));
            color.addEventListener('input', () => {
                app.restyle(item, { color: color.value });
                entry.querySelector('.swatch').style.background = color.value;
            });
            color.addEventListener('change', () => again({ color: color.value }));
            if (!look.by) el.append(h('label', null, h('span', null, 'Colour'), color, look.color && h('button', { onclick: () => again({ color: null }) }, 'Usual')));
            if (columns.length) el.append(this.choice('Colour by', [['', 'One colour'], ...columns], look.by || '', (v) => again({ by: v })));
            if (item.classes) el.append(h('div.key', null, item.classes.key.map(([c, words]) => h('div', null, h('span.swatch', { style: { background: c } }), words))));
            el.append(this.slider('Size', look.width, 0.25, 4, 0.25, (v) => app.restyle(item, { width: v })));
            if (columns.length) el.append(this.choice('Names', [['*', 'As usual'], ['', 'None'], ...columns], look.label === undefined ? '*' : look.label, (v) => app.restyle(item, { label: v === '*' ? undefined : v })));
        } else if (item.raster) {
            if (!look.bands) el.append(this.choice('Colours', [...Object.keys(RAMPS).map((k) => [k, k]), ['', 'none']], look.ramp || '', (v) => app.restyle(item, { ramp: v })));
            if (!look.bands) {
                const shade = h('input', { type: 'checkbox', 'aria-label': 'Shading' });
                shade.checked = !!look.shade;
                shade.addEventListener('change', () => app.restyle(item, { shade: shade.checked }));
                el.append(h('label', null, h('span', null, 'Shading'), shade));
            }
        }
        if (!item.tiles || item.tiles.type === 'raster') el.append(this.slider('Opacity', look.opacity, 0, 1, 0.05, (v) => app.restyle(item, { opacity: v })));
        const i = app.items.indexOf(item);
        el.append(h('div.acts', null,
            h('button', { onclick: () => app.zoomTo(item) }, 'Zoom to'),
            h('button', { disabled: i === app.items.length - 1, title: 'Nearer the top', onclick: () => this.move(item, 1) }, 'Up'),
            h('button', { disabled: i === 0, title: 'Nearer the bottom', onclick: () => this.move(item, -1) }, 'Down'),
            !item.tiles && h('button', { onclick: () => this.save(item) }, 'Save as…'),
            h('button', { onclick: () => app.remove(item) }, 'Remove')));
        return el;
    }

    move(item, by) {
        const { items } = this.app, i = items.indexOf(item), k = i + by;
        if (k < 0 || k >= items.length) return;
        [items[i], items[k]] = [items[k], items[i]];
        this.app.refresh();
        this.render();
    }

    async save(item) {
        const name = item.name.replace(/[\\/:*?"<>|]/g, ' ');
        const file = await showSaveFileDialogAsync(item.raster ? 'GeoTIFF|tif' : SAVES, `${name}.${item.raster ? 'tif' : 'geojson'}`);
        if (!file) return;
        try {
            if (item.raster) bro.geo.saveRaster(item.raster, file);
            else bro.geo.save(item.layer, file);
            this.app.note(`Saved ${file}`);
        } catch (e) { this.app.note(`It could not be saved: ${e.message}`, 'bad'); }
    }
}
