// server.js — holds a table for Bellcourt, for whoever comes: bro-server --grant net games/bellcourt
import { serve } from "/lib/together/room.js";
import { game } from "./game.js";
import { PORT } from "./port.js";

serve(game, { port: PORT, log: (line) => console.log(line), onresult: (r, who) => console.log(`run ${r.at}: ${r.points.map((n, k) => `${n} points${r.won[k] ? `, all ${r.courts} courts` : ''}`).join(' against ')}, by ${who.filter(Boolean).join(', ') || 'nobody'}`) });
