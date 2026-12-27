// Shore — a cove between two headlands, its surf worked out wave by wave
// over the sand, under bro's physical sky. Drag looks, WASD walks, and the
// bar at the foot of the view has the rest (lib/nature/visit.js).
import { visit } from "/lib/nature/visit.js";
import { createShore, VIEWS } from "/app/shore.js";
import { PARTS, SOUNDS } from "/app/parts.js";
import { createSound } from "/app/sound.js";
import { landAt } from "/app/land.js";

globalThis.shore = await visit({ create: createShore, parts: PARTS, sounds: SOUNDS, singer: new URL('./singer.js', import.meta.url), createSound, views: VIEWS, landAt });
