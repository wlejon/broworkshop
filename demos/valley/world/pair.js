// pair.js — the chamber and the satchel of a page that has a valley of its own,
// with no server: kept beside it, and joined to it as a server joins its two.
import { createActs } from "/app/world/acts.js";
import { openChamber } from "/app/world/chamber.js";
import { createShop } from "/app/world/shop.js";
import { fileStore } from "/app/world/store.js";

/** Join a chamber to the `valley` (place.js) whose world is the page's own; returns () => the chamber's world, when it is open. `stores` are { chamber, satchel }, files beside the valley's unless given. */
export function besides(valley, { now = () => Date.now(), stores = { chamber: fileStore(`${bro.app.dataDir}/chamber.json`), satchel: fileStore(`${bro.app.dataDir}/satchel.json`) } } = {}) {
    const opening = openChamber({ store: stores.chamber, now }).then((chamber) => {
        const worlds = [valley.host, chamber], shop = createShop({ valley: valley.host, chamber, store: stores.satchel, onChange: (list) => { for (const w of worlds) w.satchel = list; } });
        for (const w of worlds) { const act = createActs(w, { shop }); w.satchel = shop.list; w.act = (a) => act(a, (w === chamber ? valley.rooms?.here : valley)?.hands.where); }
        return chamber;
    });
    opening.catch((e) => console.error('valley: the chamber', e));
    return () => opening;
}
