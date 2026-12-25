// sentence.js — what a sentence says is in a picture: people, animals and things, what each does, and where each is by the others.
//
//   readScene('Two men play chess under a tree in a park in autumn, an old dog beside them').cast
//   // person man x2, does 'play chess', under the tree; animal dog, old, beside the men
//
// The grammar is small. Every noun it knows is a mention. After 'under', 'beside', 'on' ... it is where something is; after a verb it is
// what is acted on; otherwise it is someone or something new, and what follows says what they do. A word nothing here knows stays in what is done,
// and is told by whoever reads that (posture.js, creatures.js). The words themselves are in KINDS, creatures.js, things.js and doing.js.
import { ANIMALS, HERDS, animalDoing } from '/lib/paint/creatures.js';
import { THINGS, wordsOf } from '/lib/paint/things.js';
import { HOLDABLE } from '/lib/paint/posture.js';

/** People by the word for them: age, what they wear, their hair. */
export const KINDS = {
    man: { age: 43, wear: ['shirt', 'trousers'], hair: 'short' }, woman: { age: 35, wear: ['jumper', 'skirt'], hair: 'bun' },
    boy: { age: 10, wear: ['t-shirt', 'shorts'], hair: 'short' }, girl: { age: 10, wear: ['dress'], hair: 'braid' }, child: { age: 7, wear: ['jumper', 'trousers'], hair: 'bob' },
    mother: { age: 34, wear: ['jacket', 'skirt'], hair: 'low bun' }, father: { age: 38, wear: ['jacket', 'trousers'], hair: 'short', beard: 0.3 },
    grandmother: { age: 74, wear: ['jumper', 'skirt'], hair: 'bun' }, grandfather: { age: 76, wear: ['jacket', 'trousers', 'cap'], hair: 'receding' },
    farmer: { age: 56, wear: ['shirt', 'trousers', 'hat'], hair: 'short' }, fisherman: { age: 60, wear: ['jumper', 'trousers', 'cap'], hair: 'short', beard: 0.5 }, baker: { age: 50, wear: ['shirt', 'trousers', 'apron'], hair: 'short' },
    friend: { age: 30, wear: ['shirt', 'trousers'], hair: 'curls' }, neighbour: { age: 52, wear: ['jumper', 'trousers'], hair: 'bob' },
};
const MANY = { men: 'man', women: 'woman', children: 'child', fishermen: 'fisherman', ladies: 'woman', gentlemen: 'man', kids: 'child' }, ALSO = { husband: 'man', wife: 'woman', son: 'boy', daughter: 'girl', brother: 'boy', sister: 'girl', lady: 'woman', gentleman: 'man', kid: 'child', toddler: 'child', neighbor: 'neighbour', gardener: 'farmer', shepherd: 'farmer', sailor: 'fisherman' };
const COUNT = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, some: 3, several: 4, many: 6, 'a few': 3, 'a pair of': 2, 'a couple of': 2, 'a flock of': 6, 'a herd of': 5 };
const LIKE = 'old|young|little|small|tall|stout|tired|weary|sleepy|happy|cheerful|sad|lonely|proud|shy|cold|angry|thoughtful', LOOKS = 'black|white|brown|grey|gray|red|ginger|blue|green|yellow|big|large|great|sleeping|wooden|empty|full|round|stone|spotted';
const AIR = 'sunny|windy|rainy|wet|foggy|misty|cloudy|late|early|warm|cold|quiet|still|grey|bright|snowy|busy|long|old|summer|winter|autumn|spring|cafe|village|harbour|mountain|station|city|town';
const WHERE = [
    ['market', 'market(?: ?place| square)?'], ['station', '(?:railway |train )?station(?: platform)?|platform'], ['workshop', 'workshop|workroom'], ['library', 'library'], ['church', 'church|chapel'], ['rooftop', 'roof ?tops?|roofs?'], ['harvest', 'harvest(?: time)?|corn ?field|wheat ?field|stubble'], ['farmyard', 'farm ?yard|barn ?yard|yard|farm'], ['garden', 'gardens?|orchard'], ['park', 'park'], ['beach', 'beach|sea ?side|sea ?shore|sands|sea'], ['mountain', 'mountains?(?: paths?| tracks?)?'], ['wood', '(?:a|the) wood|woods|forest|woodland'], ['river', 'river ?(?:banks?|sides?)?|stream'],
    ['harbour', 'harbou?r|quay|pier|port'], ['cafe', 'cafe|coffee house|inn'], ['kitchen', 'kitchen'], ['lane', 'lane|village'], ['street', 'street|town|shops?'], ['fields', 'fields?|meadows?|hills?|countryside'], ['lane', 'snow'],
];
const SEASON = [['blossom', 'blossoms?|cherry trees?'], ['autumn', 'autumn|fallen leaves|falling leaves'], ['winter', 'winter|bare trees?'], ['spring', 'spring ?time|spring'], ['summer', 'summer']], WEATHER = [['rain', 'rain(?:y|ing|s)?|drizzle|wet'], ['fog', 'fog(?:gy)?|mist(?:y)?'], ['grey', 'overcast|cloudy|(?:grey|gray) (?=day|morning|afternoon|evening|sky|weather)']];
const WHEN = [['night', 'night|midnight|moonlight'], ['night', 'lamp ?light|lamp|candle ?light|candle'], ['dusk', 'dusk|evening|sunset|twilight'], ['morning', 'morning|dawn|sunrise|breakfast'], ['noon', 'noon|midday'], ['afternoon', 'afternoon']];
const phrase = (words) => new RegExp(`\\b(?:(?:by|in|at|on|over|among|across|through|along|near|beside|under|during|before|from|down)\\s+)*(?:(?:the|a|an)\\s+)?(?:(?:${AIR})\\s+)*(?:${words})\\b(?:\\s+table)?`, 'g');
const PASSING = /\b(past|home|alone|together|towards?|them|him|each|other|quietly|slowly|to|for|some|about|there|is|are|into|onto|after|out of)\b/g;
/** Words a place may have something for in its own `near`, and that are nothing on their own. */
const PARTS = 'doors?|doorway|barns?|hous(?:e|es)|cottages?|paths?|ponds?|water|rivers?|walls?|flowers|flower beds?|windows?|hedges?|fields?|bridges?|reeds|banks?|chimneys?|corn|pews?|altars?|trains?|stalls?|posts?|edge|breakwater';
/** What is said before a noun to say where, and what it comes to. */
const WAYS = { 'in front of': 'before', 'on top of': 'on', 'next to': 'beside', 'close to': 'beside', 'far from': 'far', underneath: 'under', beneath: 'under', under: 'under', beside: 'beside', by: 'beside', near: 'beside', against: 'beside', along: 'beside', past: 'beside', towards: 'beside', toward: 'beside', from: 'beside', behind: 'behind', before: 'before', between: 'between', among: 'between', around: 'around', round: 'around', over: 'over', above: 'over', upon: 'on', onto: 'on', on: 'on', inside: 'in', into: 'in', in: 'in', at: 'at', with: 'with', to: 'to', for: 'to', after: 'to', of: 'of' };
const WAY = Object.keys(WAYS).join('|'), HANDLED = Object.keys(HOLDABLE).join('|');
// A noun in one of these belongs to the verb, and is no thing of its own.
const KEPT = [new RegExp(`\\b(?:holding|holds|carrying|carries|with) (?:a |an |the |his |her |some )?(?:cup of |glass of )?(?:${HANDLED})\\b`, 'g'), /\b(?:play(?:s|ing)?|beat(?:s|ing)?|fl(?:y|ies|ying)|read(?:s|ing)?|mend(?:s|ing)?|sew(?:s|ing)?|knit(?:s|ting)?|pick(?:s|ing)?|gather(?:s|ing)?|hang(?:s|ing)?|drink(?:s|ing)?)(?: (?:a|an|the|his|her|some|wild))? [a-z]+\b/g, /\blean(?:s|ing)? (?:back )?(?:on|over|at|against) (?:(?:the|a|an|his|her) )?[a-z]+\b/g];
/** What one is on or in, and the verb that goes without saying. */
const RIDDEN = [['ride', 'rides', /^(horse|donkey|cow|bicycle)$/], ['row', 'rows', /^boat$/], ['swing', 'swings', /^swing$/]];

/** Those who are known by name, by it in small letters: see addCharacter(). */
export const CHARACTERS = new Map();
/**
 * Someone who is the same in every picture, known to every sentence by name: addCharacter('Nell', { kind: 'girl', age: 8, ... }). `kind` is a word
 * of KINDS or an animal's. A person has `wear` and, for the wet and the cold, `out` (garments of WEAR); `colours` { skin, hair, dress, ... }; `head`, head()'s
 * numbers, `hair` among them; and `stout`. An animal has a `coat`, a `scarf` (colours), a `scale` and a `seed`. What is not said is as for anyone of that kind.
 */
export function addCharacter(name, who) {
    const word = name.toLowerCase(), kind = who?.kind;
    if (!/^[a-z]+$/.test(word)) throw new TypeError(`a name is one word of plain letters, not '${name}'`);
    if (!KINDS[kind] && !ANIMALS[kind]) throw new TypeError(`${name} is a '${kind}'; there can be ${Object.keys(KINDS).join(', ')}, and ${Object.keys(ANIMALS).join(', ')}`);
    CHARACTERS.delete(word);
    if (meaning(word).type !== 'part' || new RegExp(`^(?:${[PARTS, LIKE, LOOKS, AIR, WAY, ...[...WHERE, ...WHEN, ...SEASON].map(([, words]) => words)].join('|')})$`).test(word)) throw new TypeError(`'${name}' is a word with a meaning of its own here: another name`);
    CHARACTERS.set(word, { name, ...who });
}

/** What a noun is: { type, noun, name, many }. */
function meaning(word) {
    const known = CHARACTERS.get(word);
    if (known) return { type: KINDS[known.kind] ? 'person' : 'animal', noun: known.kind, name: word, many: false };
    const one = word.replace(/s$/, ''), person = MANY[word] ?? ALSO[word] ?? (KINDS[word] ? word : KINDS[one] ? one : ALSO[one]);
    if (person) return { type: 'person', noun: person, many: !!MANY[word] || (!KINDS[word] && !ALSO[word]) };
    const animal = HERDS[word] ?? (ANIMALS[word] ? word : ANIMALS[one] ? one : null);
    if (animal) return { type: 'animal', noun: animal, many: !!HERDS[word] || !ANIMALS[word] };
    const thing = Object.keys(THINGS).find((k) => new RegExp(`^(?:${wordsOf(k)})$`).test(word));
    return thing ? { type: 'thing', noun: thing, word, many: /s$/.test(word) && !/ss$/.test(word) } : { type: 'part', noun: word, word, many: false };
}

/**
 * What a sentence says: { place, hour, season, weather, lamplit, snow, wind, people, cast, assumed }. `cast` is everyone and everything in it, each
 * { id, type ('person', 'animal', 'thing'), noun, n, like, looks, does, rels, by }: `rels` say where it is, [{ how, to }] with `to` the id of
 * another, 'them', or a word for a part of the place; `by` is who acts on it. `people` are the persons one by one, { noun, like, does, group,
 * unit }; those who share a verb ('a mother and a child walk') are of one `group`. `assumed` tells what was not said and was filled in.
 */
export function readScene(sentence) {
    const raw = ` ${sentence.toLowerCase().replace(/é/g, 'e').replace(/[^a-z,;. ]+/g, ' ').replace(/ +/g, ' ')} `, assumed = [], has = (words) => new RegExp(`\\b(?:${words})\\b`).test(raw);
    const snow = has('snow|snowy'), wind = has('wind|windy|breeze'), season = SEASON.find(([, words]) => has(words))?.[0] ?? (snow ? 'winter' : 'summer'), weather = WEATHER.find(([, words]) => has(words))?.[0] ?? 'fair', lamplit = has('lamp ?light|lamp|candle ?light|candle'), place = WHERE.find(([, words]) => has(words))?.[0] ?? (assumed.push('the place: a street'), 'street'), hour = WHEN.find(([, words]) => has(words))?.[0] ?? (assumed.push('the hour: afternoon'), 'afternoon');
    let left = raw.replace(/\b(?:cherry|apple|bare|oak|pine) (?=trees?\b)/g, '').replace(/\bfishing (?=nets?\b|boats?\b)/g, '').replace(new RegExp(`\\b(?:a|an|the) ((?:(?:${LIKE})\\s+)*)couple\\b(?! of)`, 'g'), 'a $1man and a $1woman');
    for (const [, words] of [...WHERE, ...WHEN, ...SEASON, ...WEATHER, ['', 'wind|breeze|day']]) left = left.replace(phrase(words), ' ');
    left = left.replace(/ +/g, ' ');

    const { cast, does } = mentioned(left);
    if (!cast.some((u) => u.type !== 'thing')) throw new Error(`nobody is in '${sentence}'; there can be ${Object.keys(KINDS).join(', ')}, and ${Object.keys(ANIMALS).join(', ')}`);
    settled(cast, does);
    const people = cast.filter((u) => u.type === 'person').flatMap((u) => Array.from({ length: u.n }, () => ({ noun: u.noun, like: u.like, does: u.does, group: u.group, unit: u.id, name: u.name })));
    return { place, hour, season, weather, lamplit, snow, wind, people, cast, assumed };
}

/** The mentions of a sentence in turn, made a cast, and the pieces of text that belong to each. */
function mentioned(left) {
    const nouns = [...CHARACTERS.keys(), ...Object.keys(MANY), ...[...Object.keys(KINDS), ...Object.keys(ALSO)].map((k) => `${k}s?`), ...Object.keys(HERDS), ...Object.keys(ANIMALS).map((k) => `${k}s?`), ...Object.keys(THINGS).map(wordsOf), PARTS].join('|');
    const counts = Object.keys(COUNT).sort((a, b) => b.length - a.length).join('|'), found = [...left.matchAll(new RegExp(`\\b(?:(${counts}|the|his|her|their|its)\\s+)?((?:(?:${LIKE}|${LOOKS})\\s+)*)(${nouns})\\b`, 'g'))], kept = KEPT.flatMap((re) => [...left.matchAll(re)].map((m) => [m.index, m.index + m[0].length, m[0]]));
    const cast = [], does = [], waiting = [];
    let last = null, owner = null, from = 0, between = null;                    // (`between`: who is between the last noun and the next.)
    const give = (text) => { if (owner) does[owner.id] += ` ${text}`; };
    for (const m of found) {
        const what = meaning(m[3]), end = m.index + m[0].length, at = end - m[3].length, inside = kept.find(([a, b]) => at >= a && at < b), gap = left.slice(from, m.index), prep = gap.match(new RegExp(`(?:^|\\s)(${WAY})\\s+$`))?.[1], also = between && /^\s*and\s*$/.test(gap);
        const way = also ? 'between' : prep ? WAYS[prep] : null, words = m[2].trim().split(' ').filter(Boolean), pick = (list) => words.filter((w) => new RegExp(`^(?:${list})$`).test(w)).join(' ');
        // Leaned on, a part of the place is where they are too; the words stay with the verb.
        // A bare word right after someone is what they do ('a girl swings', 'a man rakes'), and one thing with no article is no thing.
        if (!m[1] && !m[2] && !what.name && what.type !== 'person' && ((last && last.type !== 'thing' && !gap.trim() && from > 0) || (what.type === 'thing' && !what.many && !/^(hay|straw|bread|firewood|luggage)$/.test(m[3])))) continue;
        if (inside && !what.name && !(last?.type === 'animal' && inside[2].startsWith('with'))) { if (/^lean/.test(inside[2]) && last && (what.type === 'part' || what.noun === 'tree')) last.rels.push({ how: 'beside', to: what.noun, word: what.word }); continue; }
        if (what.type === 'part' && (!way || way === 'with')) continue;
        const holder = also ? between : last;
        between = null;
        const n = COUNT[m[1]] ?? (what.many ? (what.type === 'person' ? 2 : 3) : 1), same = what.name ? cast.find((u) => u.name === what.name) ?? null : ['the', 'his', 'her', 'their', 'its'].includes(m[1]) ? cast.find((u) => u.noun === what.noun) : null;
        const add = (more = {}) => { const u = { id: cast.length, type: what.type, noun: what.noun, name: what.name ?? null, word: m[3], n, known: !!m[1] && !COUNT[m[1]], like: pick(LIKE), looks: pick(LOOKS), rels: [], by: null, joined: false, ...more }; cast.push(u); does.push(/\bsleeping\b/.test(m[2]) ? 'asleep' : ''); return u; };
        const text = prep && !also ? gap.slice(0, gap.lastIndexOf(prep)) : gap;
        from = end;
        if (way === 'of') { give(text); continue; }
        const next = left.slice(end).trim().split(' ').slice(0, 2).join(' '), acts = what.type === 'animal' && !/^(by|beside|under|in|on|at|and)\b/.test(next) && animalDoing(next, '') !== '';
        if (way && way !== 'with' && !(way === 'to' && what.type !== 'thing' && what.type !== 'part')) {
            // Where something is. Someone who is a landmark is still someone, and what follows is theirs.
            if (!also) give(text);
            const u = what.type === 'part' ? null : same ?? add({ target: true }), rel = { how: way === 'to' ? 'beside' : way, to: u ? u.id : what.noun, word: m[3] };
            if (holder && holder !== u) holder.rels.push(rel); else waiting.push(rel);
            between = rel.how === 'between' && !also ? holder : null;
            if (u && (u.type === 'person' || acts)) { last = u.type === 'person' ? u : last; owner = u; }
            continue;
        }
        const ended = !text.trim() || /(?:[,;.]|\b(?:and|while|as|when|but))\s*$/.test(text), beside = way === 'with' && last;
        give(text);
        if (last && last.type !== 'thing' && (beside || !ended)) {
            // Who or what the verb is done to; or, after 'with', who is there too.
            const u = same && same !== last ? same : add({ by: last.id, along: !!beside, joined: !!beside && what.type === 'person' && /^\s*$/.test(text) });
            if (u === same && u.by === null && !u.rels.length) u.by = last.id;
            if (u.type === 'person' || acts) { owner = u; if (u.type === 'person') last = u; }
            continue;
        }
        const u = same ?? add({ joined: /^(?:\s|,|and)*$/.test(text), and: /\band\s*$/.test(text) });
        u.rels.push(...waiting.splice(0));
        last = owner = u;
    }
    give(left.slice(from));
    return { cast, does };
}

/** What each does, cleaned; 'beside them' and the like made a relation; and those who are only named given the verb of those they are named with. */
function settled(cast, does) {
    const away = new RegExp(`\\b(${WAY}) (?:them|him|her|it|us)(?:self|selves)?\\b`, 'g');
    for (const u of cast) {
        let text = ` ${does[u.id]} `.replace(/ +/g, ' ');
        text = text.replace(/\bat (?:his|her|their|its) (?:feet|side|heels)\b/g, () => { u.rels.push({ how: 'beside', to: 'them' }); return ' '; }).replace(away, (all, way) => { const how = WAYS[way]; if (!['to', 'of', 'at'].includes(how)) u.rels.push({ how: how === 'with' ? 'beside' : how, to: 'them' }); return ' '; }).replace(/\b(?:far (?:away|off)|in the distance)\b/g, () => { u.rels.push({ how: 'far', to: null }); return ' '; });
        u.does = text.replace(/[.,;]|\b(and|while|as|when|but|who|which|that)\b/g, ' ').replace(PASSING, ' ').replace(/ +/g, ' ').trim().replace(/ ?\b(with|in|on|at|by|a|an|the)$/, '').trim();
        // On a horse one rides, though nobody says so.
        const on = u.type === 'person' && u.rels.find((r) => ['on', 'in'].includes(r.how) && Number.isInteger(r.to) && RIDDEN.some(([, , re]) => re.test(ANIMALS[cast[r.to].noun] ?? cast[r.to].noun)));
        if (on) { const to = cast[on.to], [, verb] = RIDDEN.find(([, , re]) => re.test(ANIMALS[to.noun] ?? to.noun)); u.rels = u.rels.filter((r) => r !== on); to.by = u.id; to.target = false; if (!/\b(rid|cycl|row|sail|swing)/.test(u.does)) u.does = `${u.does.replace(/\bsit(s|ting)?\b/, '')} ${verb}`.trim(); }
    }
    const verb = (u) => u.type === 'person' || (u.type === 'animal' && u.by === null && !u.target);
    for (const u of [...cast].reverse()) {
        u.group = u.id;
        const next = cast[u.id + 1], own = u.does;
        if (u.type === 'person' && next && verb(next) && next.joined && !own && (next.type === 'person' || next.and)) { u.does = next.does; if (next.type === 'person') u.group = next.group; if (!u.rels.length) u.rels = next.rels.filter((r) => r.to !== 'them'); } else if (u.type === 'animal' && verb(u) && !own && next?.and && next.type === 'animal') { u.does = next.does; if (!u.rels.length) u.rels = next.rels; }
        if (u.type === 'person' && !u.does) u.does = 'stands';
    }
    // One who is hugged hugs, whoever is danced with dances, and those who are with someone do as they do.
    for (const u of cast) if (u.type === 'person' && u.does === 'stands' && u.by !== null && cast[u.by].type === 'person') { const who = cast[u.by]; if (u.along || /\b(hug|danc|waltz|embrac|cuddl|shak|greet|meet|play)/.test(who.does)) { u.does = who.does; u.group = who.group; } }
}
