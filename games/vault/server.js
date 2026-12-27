// server.js — holds a table for the Vault, for whoever comes: bro-server --grant net games/vault
import { serve } from "/lib/together/room.js";
import { game } from "./game.js";
import { PORT } from "./port.js";

serve(game, { port: PORT, log: (line) => console.log(line), onresult: (r, who) => console.log(`night ${r.at}: ${r.sum} banked by ${who.filter(Boolean).join(', ') || 'nobody'}`) });
