// catalogue.js — all that is ready-made (make/kinds.js), to be had by oneself:
// N opens it, a group at a time, each by its picture (make/portraits.js).
// Touched, one is put where one touches next.
import { GROUPS, KINDS } from "/app/make/kinds.js";
import { PICK } from "/app/world/acts.js";

/** How many are shown at once. */
const SHOWS = 12;
const named = (name) => name.replace(/^(the|a|an) /, '').replace(/^./, (c) => c.toUpperCase());

/** The catalogue, on `panels` (panels.js). */
export function createCatalogue({ panels }) {
    let open = false, group = Object.keys(GROUPS)[0], page = 0, sheet = null;
    /** Where the picture of `kind` is, as panels.js has it; none if it was never drawn. */
    const picture = (kind) => { const i = sheet ? sheet.kinds.indexOf(kind) : -1; return i < 0 ? null : { url: '/app/pictures/kinds.jpg', cell: sheet.cell, at: [i % sheet.across, Math.floor(i / sheet.across)], of: [sheet.across, Math.ceil(sheet.kinds.length / sheet.across)] }; };
    const show = () => {
        const all = GROUPS[group], pages = Math.ceil(all.length / SHOWS);
        panels.own('catalogue', !open ? null : {
            title: 'Ready-made', side: 'left', wide: true, text: 'Touch one, then the place for it. The wheel turns it.',
            tabs: Object.keys(GROUPS).map((g) => [g, g === group, () => { group = g; page = 0; show(); }]),
            tiles: all.slice(page * SHOWS, (page + 1) * SHOWS).map((kind) => [named(KINDS[kind].name), picture(kind), { do: 'put', kind, at: PICK }]),
            buttons: [...(pages > 1 ? [[`More   ${page + 1} of ${pages}`, () => { page = (page + 1) % pages; show(); }]] : []), ['Close', () => catalogue.toggle(false)]],
        });
    };
    const catalogue = {
        get open() { return open; },
        toggle(to = !open) {
            open = to;
            show();
            if (open && !sheet) fetch('/app/pictures/kinds.json').then((r) => r.json()).then((s) => { sheet = s; show(); }).catch((e) => console.error('catalogue:', e));
        },
    };
    return catalogue;
}
