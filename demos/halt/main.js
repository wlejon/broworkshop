// Halt — a country railway stop on a wet night: lamps along its platform, a
// waiting room, a crossing, and every few minutes a railcar that comes out of
// the dark, stands, and goes. Drag looks, WASD walks, and the bar at the foot
// of the view has the rest (lib/nature/visit.js).
import { visit } from "/lib/nature/visit.js";
import { VIEWS, createHalt } from "/app/halt.js";
import { PARTS, SOUNDS } from "/app/parts.js";
import { createSound } from "/app/sound.js";
import { floorAt } from "/app/walls.js";

globalThis.halt = await visit({ create: createHalt, parts: PARTS, sounds: SOUNDS, singer: new URL('./singer.js', import.meta.url), createSound, views: VIEWS, landAt: floorAt });
