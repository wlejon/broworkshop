// Reef — a coral reef from under the water: the sun let in through the waves,
// the rock and what grows on it, the fish about it. Drag looks, WASD swims
// the way one looks, and the bar at the foot of the view has the rest
// (lib/nature/visit.js).
import { visit } from "/lib/nature/visit.js";
import { createReef, VIEWS } from "/app/reef.js";
import { PARTS, SOUNDS } from "/app/parts.js";
import { createSound } from "/app/sound.js";

globalThis.reef = await visit({ create: createReef, parts: PARTS, sounds: SOUNDS, singer: new URL('./singer.js', import.meta.url), createSound, views: VIEWS });
