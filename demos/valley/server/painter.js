// The painter's run in bro-headless: its page (paint.js) is kept going for as
// long as it has a valley to paint.
//   BRO_SCRIPT_SETTLE_MS=2000000000 bro-headless --grant net demos/valley demos/valley/server/painter.js -- painter ws://127.0.0.1:8790
await new Promise(() => {});
