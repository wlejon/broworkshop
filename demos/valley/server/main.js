// The valley's server: the world, going on whether or not anyone is there, the
// chamber beside it where things are made, and the keeper of both, in one
// process. Pages join either room (net/far.js), and one beside it paints for the keeper.
//
//   bro-server --grant net,files,env demos/valley demos/valley/server/main.js
//   bro-headless ... demos/valley demos/valley/server/painter.js -- painter ws://127.0.0.1:8790
//   bro demos/valley -- ws://127.0.0.1:8790
//
// VALLEY_MODEL     the directory of the model's weights; without it nobody listens
// VALLEY_DRAFT     the directory of its drafter
// VALLEY_HOME      where the world and the pictures are kept (the app's data directory)
// VALLEY_PORT      the port it listens at
// VALLEY_ADDRESS   the address it listens at: 127.0.0.1, this machine alone, unless said; 0.0.0.0 is any that can reach it
// VALLEY_EFFORT    how much it thinks: xhigh, high, low or off
// VALLEY_THINKS    the most tokens it thinks before it sets to work
// VALLEY_EARS      the directory of Parakeet's weights; without it nobody hears what is said aloud
// VALLEY_VOICE     the directory of Kokoro's weights; without it the keeper's words are only to be read
// VALLEY_SPEAKS    which of its voices is the keeper's
// VALLEY_SOUNDS    the directory of what turns English into sounds (brosoundml-data; the one over VALLEY_VOICE)
import { loadEars, loadVoice } from "/app/server/ears.js";
import { createKeeper } from "/app/server/keeper.js";
import { openDoor } from "/app/server/door.js";
import { createHub } from "/app/server/hub.js";
import { loadMind } from "/app/server/model.js";
import { createActs } from "/app/world/acts.js";
import { openChamber } from "/app/world/chamber.js";
import { createLand } from "/app/world/land.js";
import { openWorld } from "/app/world/host.js";
import { createShop } from "/app/world/shop.js";
import { fileStore, shippedRules } from "/app/world/store.js";
import { PORT } from "/app/net/wire.js";

const fs = require('fs'), { VALLEY_MODEL: dir, VALLEY_DRAFT: draft, VALLEY_HOME: home = bro.app.dataDir, VALLEY_PORT: port = PORT, VALLEY_ADDRESS: address, VALLEY_EFFORT: effort } = process.env;
const began = Date.now(), WIDTH = 768, HEIGHT = 448;
fs.mkdirSync(`${home}/pictures`, { recursive: true });
const log = (entry) => { const line = JSON.stringify({ s: Math.round((Date.now() - began) / 100) / 10, ...entry }); console.log('KEEPER', line); fs.appendFileSync(`${home}/keeper.log`, `${line}\n`); };

const host = await openWorld({ store: fileStore(`${home}/valley.json`), shipped: await shippedRules(), now: () => Date.now(), seed: 20261219 });
const chamber = await openChamber({ store: fileStore(`${home}/chamber.json`), now: () => Date.now() });
const shop = createShop({ valley: host, chamber, store: fileStore(`${home}/satchel.json`), onChange: (satchel) => tell({ satchel }) });
let keeper = null, ears = null, voice = null, drawn = 0;
const lands = new Map();
/** The land of `world` as it lies now. */
const landOf = (world) => { if (lands.get(world)?.course !== world.course) lands.set(world, { course: world.course, land: createLand(world.course) }); return lands.get(world).land; };

/** Tell the pages `m`, or those in `room` alone, what the keeper says in it aloud too. */
const tell = (m, room = null) => {
    for (const [name, hub] of Object.entries(hubs)) if (!room || room === name) hub.tell(m);
    if (m.says && voice) voice(m.says).then(({ samples, sampleRate }) => { for (const hub of Object.values(hubs)) hub.sound(samples, sampleRate); }, (e) => log({ step: 'dumb', why: e.message }));
};
/** The hub that `who` has come to. */
const hubOf = (who) => Object.values(hubs).find((h) => h.has(who)) ?? hubs.valley;

const onSay = (text, visitor, who) => { log({ step: 'said', text, at: visitor?.at, ...(visitor?.room ? { room: visitor.room } : {}), who }); tell({ heard: text }); if (keeper) keeper.hear(text, who); else { tell({ says: 'There is nobody here to hear you yet.' }); tell({ idle: true }); } };
const door = openDoor({ port: Number(port), address }), hubs = {};
for (const [room, world] of [['valley', host], ['chamber', chamber]]) hubs[room] = createHub(world, {
    door,
    room,
    act: createActs(world, { shop }),
    greet: () => ({ satchel: shop.list }),
    onSay,
    async onVoice(pcm, visitor, who) {
        const t0 = Date.now();
        let text = '';
        try { if (ears) text = await ears(pcm); else tell({ says: 'I cannot hear speech here yet. Write it to me.' }); }
        catch (e) { log({ step: 'deaf', why: e.message }); }
        log({ step: 'listened', seconds: Math.round(pcm.length / 1600) / 10, ms: Date.now() - t0, text });
        if (/\w/.test(text)) onSay(text, visitor, who); else if (ears) tell({ says: 'I did not catch that. Say it once more?' });
    },
    onStop: () => keeper?.stop(),
    onJoin: (role) => log({ step: 'joined', role, room }),
    onAct: (act, got, who) => log({ step: 'act', act, room, ...(got?.refused ? { refused: got.refused } : {}), who }),
});
for (const [room, world] of [['valley', host], ['chamber', chamber]]) world.onTrouble = (e) => { log({ step: 'trouble', room, says: e.message }); hubs[room].tell({ trouble: e.message }); };

/** Pictures of `world` for the keeper, each kept as a file too. */
async function paint(shots, world = host) {
    const t0 = Date.now(), pictures = await hubs[world === chamber ? 'chamber' : 'valley'].paint({ shots, width: WIDTH, height: HEIGHT });
    if (!pictures?.length) { log({ step: 'painted', none: true }); return null; }
    const files = pictures.map(({ data, width, height }, i) => { const file = `${String(++drawn).padStart(3, '0')}.jpg`; bro.image.encodeJpegFile(`${home}/pictures/${file}`, data, width, height, 4, 88); return `${file}${shots[i].says ? ` ${shots[i].says}` : ''}`; });
    log({ step: 'painted', files, ms: Date.now() - t0 });
    return pictures;
}

log({ step: 'open', port: door.port, things: Object.keys(host.things), satchel: shop.list.length });
const { VALLEY_EARS, VALLEY_VOICE, VALLEY_SPEAKS = 'bm_george', VALLEY_SOUNDS } = process.env;
try { if (VALLEY_EARS) { ears = await loadEars(VALLEY_EARS); log({ step: 'hears' }); } }
catch (e) { log({ step: 'deaf', why: e.message }); }
try { if (VALLEY_VOICE) { voice = await loadVoice(VALLEY_VOICE, VALLEY_SPEAKS, VALLEY_SOUNDS ?? `${VALLEY_VOICE}/..`); log({ step: 'speaks' }); } }
catch (e) { log({ step: 'dumb', why: e.message }); }
if (dir) {
    const t0 = Date.now(), stream = loadMind({ dir, draft, effort, thinks: process.env.VALLEY_THINKS, step: process.env.VALLEY_DRAFT_STEP, onProgress: (p) => { if (p.tokens % 500 === 0) log({ step: 'writes', ...p }); }, onStats: ({ promptTokens, reusedTokens, promptMs, tokens, ms }) => log({ step: 'mind', promptTokens, reusedTokens, promptMs: Math.round(promptMs), tokens, perSecond: Math.round(tokens / Math.max(0.001, (ms - promptMs) / 1000)) }) });
    keeper = createKeeper(host, { stream, shop, land: landOf, visitor: (who) => hubOf(who).visitorOf(who), become: (who, self) => hubOf(who).tellOne(who, { self }), paint, tell, log });
    await keeper.wake();
    log({ step: 'awake', ms: Date.now() - t0 });
}
