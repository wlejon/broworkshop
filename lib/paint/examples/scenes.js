// Any sentence, painted to a file: tests/out/shots/say-<its words>-<style>.png.
//
// Run: bro-headless --grant files,declared lib-tests lib/paint/examples/scenes.js -- "<sentence>" [style] [composition] [mood]
//      ... -- "An old woman reads by the window, a boy waves." pastel 2
//      ... -- "Two friends talk at the harbour." gouache best mist
//
// `style` is one of STYLES (gouache if it is left out), `composition` the number of one of COMPOSITIONS ('best', or left out, for the best by its own
// plan), `mood` one of MOODS (by the hour and the weather if it is left out).
import { createPainting } from '/lib/paint/painting.js';
import { looker } from '/lib/paint/look.js';
import { COMPOSITIONS, paintingOf } from '/lib/paint/scene.js';
import { STYLES } from '/lib/paint/styles.js';
import { MOODS } from '/lib/paint/moods.js';

const [sentence, style = 'gouache', which, mood = null] = scriptArgs, began = Date.now(), since = () => `${((Date.now() - began) / 1000).toFixed(1)} s`;
if (!sentence) throw new Error(`say a sentence: -- "<sentence>" [${Object.keys(STYLES).join(' | ')}] [${COMPOSITIONS.map((c, i) => `${i} ${c.name}`).join(' | ')}]`);

const it = paintingOf(sentence, { style, mood, composition: which === undefined || which === 'best' ? null : Number(which) }), { place, hour, season, weather, cast, assumed } = it.scene;
const where = (u) => u.rels.map((r) => `, ${r.how}${r.to === null ? '' : ` ${Number.isInteger(r.to) ? cast[r.to].noun : r.to}`}`).join('');
console.log(`read: ${place}, ${hour}, ${season}, ${weather}; ${cast.map((u) => `${u.n > 1 ? `${u.n} ` : ''}${u.like} ${u.noun}${u.does ? ` (${u.does})` : ''}${u.by === null ? '' : `, with ${cast[u.by].noun}`}${where(u)}`.trim()).join('; ')}`);
if (assumed.length) console.log(`filled in: ${assumed.join(', ')}`);
if (it.unread.length) console.log(`not known: ${it.unread.join(', ')}`);
console.log(it.compositions.map((c, i) => `${i === it.chosen ? '>' : ' '} ${i} ${c.name}: ${c.score}`).join('\n'));
console.log(`mood: ${it.mood} (${MOODS[it.mood].says})\n${it.said}\nplanned in ${since()}`);

const p = await createPainting({ ...it.sheet, scale: 0.6, keeps: 0 });
it.paint(p);
const words = sentence.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48), path = `tests/out/shots/say-${words}-${style.replace(/ /g, '-')}.png`;
looker(p).write(p.image(), path);
p.destroy();
console.log(`${path}, ${since()}`);
