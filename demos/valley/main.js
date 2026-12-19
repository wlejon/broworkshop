// Valley — a small piece of country that goes on whether or not anyone is
// there, and can be changed while it does: its stream moved, the rules its
// deer, its grass and its sky go by rewritten, and any of it undone. Drag
// looks, WASD walks. Given `world` as an argument it is the world alone, with
// nothing drawn of it (tests/test_world.js).
if (!bro.app.argv.includes('world')) {
    const { openPlace } = await import("/app/place.js");
    globalThis.valley = await openPlace();
}
