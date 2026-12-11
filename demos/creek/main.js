// Creek — a stony creek bank from morning to moonlight, made of photoscanned
// matter under bro's physical sky, and its sounds. Drag looks, WASD walks,
// and the bar at the foot of the view has the rest (lib/nature/visit.js).
import { visit } from "/lib/nature/visit.js";
import { createCreek, VIEWS } from "/app/creek.js";
import { PARTS, SOUNDS } from "/app/parts.js";
import { createSound } from "/app/sound.js";
import { middle, landAt } from "/app/land.js";

// (A view's x is from the channel's middle.)
globalThis.creek = await visit({ create: createCreek, parts: PARTS, sounds: SOUNDS, createSound, views: VIEWS, landAt, origin: middle });
