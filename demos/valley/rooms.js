// rooms.js — the two places a page has: the valley, and the chamber beside it
// where things are made. One is in one of them at a time; the other is parked,
// its scene off its canvas, and costs nothing. B goes from one to the other.
import { asButton } from "/lib/kit/dom.js";
import { darkAt } from "/app/world/hours.js";

const $ = (id) => document.getElementById(id);
/** The chamber's own panel: what can be had of it, for trying things in. */
const RANGE = {
    title: 'The chamber', side: 'left', text: 'What is made here touches nothing in the valley.',
    buttons: [['By day', { do: 'time', hour: 10 }], ['By night', { do: 'time', hour: 23.5 }], ['Rain', { do: 'weather', fall: 'rain', hours: 1 }], ['Snow', { do: 'weather', fall: 'snow', hours: 1 }], ['Clear sky', { do: 'weather', fall: 'natural' }], ['Things to cast at', { do: 'butts' }]],
};

/**
 * The rooms of a page in the `valley` (place.js): { here (the place one is in), go(to), chamber() }.
 * `host()` resolves to the chamber's world, asked for the first time one goes in.
 */
export function createRooms(valley, host) {
    const canvas = $('bench'), button = $('room');
    let chamber = null, opening = null, here = valley, going = false;
    /** The chamber, made if it is not there yet. */
    const open = () => (opening ??= (async () => {
        const { openBench } = await import("/app/bench.js");
        chamber = await openBench({ canvas, host: await host(), valley });
        chamber.hands.panels.own('range', RANGE);
        chamber.sound = valley.sound;
        chamber.rooms = rooms;
        return chamber;
    })().catch((e) => { opening = null; throw e; }));
    const rest = (place) => {
        place.resting = true;
        place.hands.rest();
        place.scene.detach();
        place.canvas.style.display = 'none';
    };
    const wake = (place) => {
        place.canvas.style.display = 'block';
        place.scene.attachTo(place.canvas);
        place.resting = false;
        place.hurry = 2;
        place.hands.wake();
        leads(place);
    };
    /** What the button says in `place`: where it leads from there. */
    const leads = (place) => { button.textContent = place.chamber ? 'To the valley  B' : 'To the chamber  B'; };
    const rooms = {
        valley,
        get here() { return here; },
        chamber: open,
        /** Go to 'chamber' or 'valley', or with nothing said to the one one is not in. */
        async go(to = here === valley ? 'chamber' : 'valley') {
            if (going || (to === 'valley') === (here === valley)) return here;
            going = true;
            try {
                if (!chamber) valley.hands.say('The chamber is opened.', 4);
                const next = to === 'valley' ? valley : await open();
                rest(here);
                here = next;
                wake(here);
                // (Nobody works in the dark there unless they ask for it.)
                if (here === chamber && !chamber.entered) { chamber.entered = true; if (darkAt(chamber.host.world.time / 3600 % 24) > 0.1) chamber.host.act({ do: 'time', hour: 10 }).catch(() => {}); }
            } catch (e) { here.hands.say(`The chamber stays shut: ${e.message}.`, 12); console.error('chamber:', e); }
            finally { going = false; }
            return here;
        },
    };
    valley.rooms = rooms;
    button.onclick = () => rooms.go();
    asButton(button);
    leads(valley);
    button.classList.add('shown');
    addEventListener('keydown', (e) => {
        if (document.activeElement === $('typed') || e.repeat || e.ctrlKey || e.metaKey || e.key.toLowerCase() !== 'b') return;
        rooms.go();
    });
    return rooms;
}
