// server.js — holds a table for Gustwork, for whoever comes: bro-server --grant net games/gustwork
import { serve } from "/lib/together/room.js";
import { game } from "./rules.js";
import { PORT } from "./port.js";

serve(game, { port: PORT, log: (line) => console.log(line), onresult: (r, who) => console.log(`run ${r.at}: ${r.sum}, highest ${r.best}, by ${who.filter(Boolean).join(', ') || 'nobody'}`) });
