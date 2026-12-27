// server.js — holds a table for Shatterbank, for whoever comes: bro-server --grant net games/shatterbank
import { serve } from "/lib/together/room.js";
import { game } from "./game.js";
import { PORT } from "./port.js";

serve(game, { port: PORT, log: (line) => console.log(line), onresult: (r, who) => console.log(`night ${r.at}: ${r.gold.join(' against ')} gold, by ${who.filter(Boolean).join(', ') || 'nobody'}`) });
