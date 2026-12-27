// server.js — holds a table for Call It Ashore, for whoever comes: bro-server --grant net games/ashore
import { serve } from '/lib/together/room.js';
import { game } from './game.js';
import { PORT } from './port.js';

serve(game, { port: PORT, log: (line) => console.log(line), onresult: (r, who) => console.log(`night ${r.at}: ${r.home} of ${r.all} lamps, ${r.score}, by ${who.filter(Boolean).join(', ') || 'nobody'}`) });
