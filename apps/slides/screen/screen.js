// screen.js — what the audience sees: a window with nothing but the slide. It is
// told what to show by the speaker's window (speaker.js) and tells it what is
// clicked and pressed here.

import { Show } from '/lib/deck/index.js';

const host = document.getElementById('show'), tell = (message) => bro.window.parent?.postMessage(message);
let show = null;

const HEAR = {
    deck({ deck, at, dark }) {
        show?.destroy();
        show = new Show(host, deck);
        show.go(at.slide, at.step, false);
        host.classList.toggle('dark', dark);
    },
    at({ at, moving }) { show?.go(at.slide, at.step, moving); },
    dark({ dark }) { host.classList.toggle('dark', dark); },
};

window.addEventListener('message', (e) => HEAR[e.data?.type]?.(e.data));
window.addEventListener('resize', () => show?.fit());
window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    tell({ type: 'key', key: e.key });
});
window.addEventListener('mousedown', (e) => tell({ type: 'move', by: e.button === 2 ? -1 : 1 }));
window.addEventListener('contextmenu', (e) => e.preventDefault());

tell({ type: 'ready' });
