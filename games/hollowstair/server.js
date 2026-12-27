// server.js — holds a table of Hollowstair for whoever comes: bro-server --grant net games/hollowstair
import { serve } from '/lib/together/room.js';
import { game } from './rules.js';
import { PORT } from './port.js';

const read = (key) => JSON.parse(localStorage.getItem(key) || 'null');
serve(game, {
    port: PORT, log: (line) => console.log(line),
    load: (name) => read('who:' + name), save: (name, kept) => localStorage.setItem('who:' + name, JSON.stringify(kept)),
    onresult(r, who) {
        const runs = read('climbs') || [];
        runs.push({ when: new Date().toISOString(), floor: r.floor, from: r.from, home: r.home, who: who.filter(Boolean) });
        localStorage.setItem('climbs', JSON.stringify(runs.slice(-500)));
        console.log(`fell on floor ${r.floor}: ${who.filter(Boolean).join(', ') || 'nobody'}`);
    },
});
