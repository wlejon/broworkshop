// satchel.js — what one carries, as it is seen: the things that were made in
// the chamber and have passed there (world/shop.js), on a panel that I opens.
// Touched, one is put in the valley where one touches next.
import { PICK } from "/app/world/acts.js";

/** How many are shown at once. */
const SHOWS = 10;
const named = (name) => name.replace(/^the /, '').replace(/^./, (c) => c.toUpperCase());

/** The satchel of who is in `place`, on its `panels` (panels.js); `run` does an act (select.js). */
export function createSatchel(place, { panels, run }) {
    let open = false, drops = false, page = 0, seen = null;
    const show = () => {
        const all = place.host.satchel ?? [], pages = Math.max(1, Math.ceil(all.length / SHOWS));
        seen = place.host.satchel;
        page = Math.min(page, pages - 1);
        if (!all.length) drops = false;
        panels.own('satchel', !open ? null : {
            title: `Satchel   ${all.length || 'empty'}`, side: 'left',
            text: !all.length ? 'What is made in the chamber, and passes there, comes in here.' : drops ? 'Touch what is to go.' : 'Touch one, then the place for it.',
            buttons: [
                ...all.slice(page * SHOWS, (page + 1) * SHOWS).map(({ id, name }) => [named(name), drops ? { do: 'discard', item: id } : { do: 'place', item: id, at: PICK }]),
                ...(pages > 1 ? [[`More   ${page + 1} of ${pages}`, () => { page = (page + 1) % pages; show(); }]] : []),
                ...(all.length ? [[drops ? 'Done' : 'Take out', () => { drops = !drops; show(); }]] : []),
                ['Close', () => satchel.toggle(false)],
            ],
        });
    };
    const satchel = {
        get open() { return open; },
        toggle(to = !open) { open = to; drops = false; show(); },
        /** What is in it may be other than it was. */
        update() { if (open && place.host.satchel !== seen) show(); },
        run,
    };
    return satchel;
}
