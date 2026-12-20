// Valley — a piece of country that goes on whether or not anyone is there, and
// that whoever is there changes by saying what they want. Drag looks, WASD
// walks, Enter speaks, B goes to the chamber where things are made. Given a ws:// address it joins the valley that a server
// has (server/main.js), where somebody listens; `painter` beside it makes it
// that valley's painter (paint.js). Given none, it has a valley of its own.
// Given `world` it is the world alone, with nothing drawn of it (the tests).
const { argv } = bro.app, url = argv.find((a) => a.startsWith('ws://'));
if (!argv.includes('world')) {
    const { openPlace } = await import("/app/place.js");
    const { joinWorld } = await import("/app/net/far.js");
    const role = argv.includes('painter') ? 'painter' : 'visitor';
    globalThis.valley = await openPlace(url ? { host: () => joinWorld(url, { role }), role } : {});
    if (role === 'visitor') {
        const { createSound } = await import("/app/sounds/sound.js"), { createRooms } = await import("/app/rooms.js");
        valley.sound = createSound(valley);
        globalThis.rooms = createRooms(valley, url ? () => joinWorld(url, { role, room: 'chamber' }) : (await import("/app/world/pair.js")).besides(valley));
    }
    if (role === 'painter') {
        const { startPainting } = await import("/app/paint.js"), { packBytes } = await import("/app/net/wire.js"), { openBench } = await import("/app/bench.js");
        startPainting(valley, packBytes);
        startPainting(await openBench({ canvas: document.getElementById('bench'), host: await joinWorld(url, { role, room: 'chamber' }), valley, paints: true }), packBytes);
    }
}
