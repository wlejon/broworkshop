// Clockroom — a clockmaker's room: the bench under the window, the sun in at
// it, and on every wall clocks that go. Drag looks, WASD walks, and the bar
// at the foot of the view has the rest (lib/nature/visit.js).
import { visit } from "/lib/nature/visit.js";
import { createRoom, VIEWS } from "/app/room.js";
import { PARTS, SOUNDS } from "/app/parts.js";
import { createSound } from "/app/sound.js";

globalThis.clockroom = await visit({ create: createRoom, parts: PARTS, sounds: SOUNDS, singer: new URL('./singer.js', import.meta.url), createSound, views: VIEWS });
