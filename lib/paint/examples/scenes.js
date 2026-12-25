// Any sentence, painted to a file: tests/out/shots/say-<its words>-<style>.png.
//
// Run: bro-headless --grant files,declared lib-tests lib/paint/examples/scenes.js -- "<sentence>" [style] [composition]
//      ... -- "An old woman reads by the window, a boy waves." pastel 2
//
// `style` is one of STYLES (gouache if it is left out), `composition` the number of one of COMPOSITIONS (the best by its own plan if it is).
import { createPainting } from '/lib/paint/painting.js';
import { looker } from '/lib/paint/look.js';
import { COMPOSITIONS, paintingOf } from '/lib/paint/scene.js';
import { STYLES } from '/lib/paint/styles.js';

const [sentence, style = 'gouache', which] = scriptArgs, began = Date.now(), since = () => `${((Date.now() - began) / 1000).toFixed(1)} s`;
if (!sentence) throw new Error(`say a sentence: -- "<sentence>" [${Object.keys(STYLES).join(' | ')}] [${COMPOSITIONS.map((c, i) => `${i} ${c.name}`).join(' | ')}]`);

const it = paintingOf(sentence, { style, composition: which === undefined ? null : Number(which) }), { place, hour, season, weather, cast, assumed } = it.scene;
const where = (u) => u.rels.map((r) => `, ${r.how}${r.to === null ? '' : ` ${Number.isInteger(r.to) ? cast[r.to].noun : r.to}`}`).join('');
console.log(`read: ${place}, ${hour}, ${season}, ${weather}; ${cast.map((u) => `${u.n > 1 ? `${u.n} ` : ''}${u.like} ${u.noun}${u.does ? ` (${u.does})` : ''}${u.by === null ? '' : `, with ${cast[u.by].noun}`}${where(u)}`.trim()).join('; ')}`);
if (assumed.length) console.log(`filled in: ${assumed.join(', ')}`);
if (it.unread.length) console.log(`not known: ${it.unread.join(', ')}`);
console.log(it.compositions.map((c, i) => `${i === it.chosen ? '>' : ' '} ${i} ${c.name}: ${c.score}`).join('\n'));
console.log(`${it.said}\nplanned in ${since()}`);

const p = await createPainting({ ...it.sheet, scale: 0.6, keeps: 0 });
it.paint(p);
const words = sentence.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48), path = `tests/out/shots/say-${words}-${style.replace(/ /g, '-')}.png`;
looker(p).write(p.image(), path);
p.destroy();
console.log(`${path}, ${since()}`);
