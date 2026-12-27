// server.js — holds a table for Low Water, for whoever comes: bro-server --grant net games/low-water
import { serve } from '/lib/together/room.js';
import { game } from './game.js';
import { PORT } from './port.js';

serve(game, { port: PORT, log: (line) => console.log(line), onresult: (r, who) => console.log(`night ${r.at}: ${r.bank} brought in, ${r.lamps} lamps, by ${who.filter(Boolean).join(', ') || 'nobody'}`) });
