// server.js — holds a table for Ghost Supper, for whoever comes: bro-server --grant net games/ghost-supper
import { serve } from "/lib/together/room.js";
import { game } from "./game.js";
import { PORT } from "./port.js";

serve(game, { port: PORT, log: (line) => console.log(line), onresult: (r, who) => console.log(`festival ${r.at}: ${r.nights} nights, ${r.points.join(' against ')} points, by ${who.filter(Boolean).join(', ') || 'nobody'}`) });
