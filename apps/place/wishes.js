// wishes.js: what one says to a town without knowing what ask.js takes: the change put in last as "it" ("move it to
// the market", "make it 60 m high"), several things at once, how many there are of something, how long a street is.
// `hearing` is what the app hears; it goes on to ask.js with all that is not found here.

import { KINDS, kindNamed } from '/lib/place/index.js';
import { heard, Lost, metric, numbered, plainly } from '/lib/kit/plainly.js';
import { building, placeIn, understand } from './ask.js';
import { oneOf, stretch, TAGS, titleOf } from './changes.js';

/** Something is still to be said: `begun` is the sentence that a place is to be put after. */
export class Where extends RangeError { constructor(message, begun) { super(message); this.name = 'Where'; this.begun = begun; } }

const CANNOT = [
    [/\b(?:park|parking) (?:my |the |a )?(?:car|bike|van)|\bwhere can (?:i|we|one) park\b|\bcar parks?\b|\bparking\b/, 'Parking is not on this map'],
    [/\b(?:is|how) (?:it |this |the way )?safe\b|\b(?:crime|dangerous)\b/, 'How safe it is is not known here; “Where can one walk?” shows the streets with fast cars beside them'],
    [/\b(?:rent|prices?|cheap|expensive|cost)\b/, 'There are no prices on a map'],
    [/^who (?:lives|owns|works|is)\b/, 'Who lives where is not on a map'],
    [/\b(?:casts?|throws?) (?:a |its )?(?:shade|shadows?)\b/, 'Shade is told by streets: “Which streets are in shade at 5 pm?”; the shadows themselves are seen “in 3D”'],
    [/^(?:close|shut) .+ (?:on (?:(?:sat|sun|mon|tues|wednes|thurs|fri)days?|weekends?)|at night|every \w+)$/, 'A street is closed at all hours here, or not at all; leave the days out'],
    [/^(?:build|add|make|dig|put up|put|we need) (?:an? |the |some |new |more |another |\d+ )*(?:[\p{L}]+ )?(?:bridge|tunnel|roundabout|road|street|motorway|cycle ?(?:lane|path)|bike (?:lane|path)|tram|railway|river)s?(?=$| (?:to|from|over|under|in|at|across|between|near|along|on)\b)/u, 'New roads, bridges and lanes cannot be made here; a path can: “A path from … to …”'],
    [/^(?:widen|narrow|straighten|pave|repair|light) /, 'A street can be closed or made slower here, not rebuilt'],
];
// What one wants, and where it is had.
const BUYS = [[/\b(?:bread|rolls|cakes?|croissants?)\b/, 'bakery'], [/\b(?:medicine|aspirin|pills|plasters)\b/, 'pharmacy'], [/\b(?:food|groceries|milk|fruit|vegetables|water)\b/, 'food'], [/\b(?:coffee|tea|lunch|dinner|breakfast|something to (?:eat|drink)|beer|eat|drink|ice cream)\b/, 'cafe'], [/\b(?:stamps?|parcels?|letters?|money|cash)\b/, 'post'], [/\b(?:bus|tram)\b/, 'stop'], [/\bbooks?\b/, 'library'], [/\b(?:play|swings?)\b/, 'playground'], [/\b(?:sit(?: down)?|rest)$/, 'bench'], [/\bfootball\b/, 'sport']];

const HIGH = /\b(tower|high-?rise|sky-?scraper|building|block|house|hall|chimney|flats|hotel|office|church)\b/, SPOT = String.raw`along|in front of|outside|next to|close to|opposite|across from|at|by|near|beside|on|in|to|around`;
const said = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`), capital = (s) => s[0].toUpperCase() + s.slice(1), number = (n) => n.toLocaleString('en-US');
const many = (n, kind) => (n === 1 ? oneOf(kind).replace(/^an? /, '1 ') : `${number(n)} ${KINDS[kind].many}`);
const singular = (s) => s.replace(/\b(bench|crossing|playground|bus stop|stop|school|shop|grocer|caf[eé]|house|tower|tree|block|building|park|supermarket|doctor|pitch|kindergarten)(?:e?s)\b/g, '$1');

/** The street that is nearest to a place, for those that lie beside none: { at, name }. */
function streetBeside(place, here, which) {
    const [x, y] = here.surface.xy(place.at), q = here.ways.near(x, y, { within: 200, which });
    return q && { at: here.surface.place(q.x, q.y), name: q.piece.name };
}
/** `n` places along a street, evenly. */
function spread(name, n, here) {
    const pieces = here.ways.pieces.filter((s) => s.name === name), i = here.base.named ? here.base.named.indices((p) => p.name === name)[0] : undefined;
    const line = i === undefined ? pieces.map((s) => here.surface.place(s.x, s.y)) : here.base.named.geometry(i).coordinates, steps = line.map((p, k) => (k ? bro.geo.distance(line[k - 1], p) : 0)), long = steps.reduce((a, b) => a + b, 0);
    return Array.from({ length: n }, (_, k) => {
        let left = (k + 0.5) / n * long, j = 1;
        while (j < line.length - 1 && left > steps[j]) left -= steps[j++];
        const f = steps[j] ? Math.min(1, left / steps[j]) : 0, a = line[j - 1], b = line[j] || a;
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    });
}
/** A height that is said: metres, or storeys of 3 m; null where none is. */
function heightIn(t) {
    const storeys = /(\d+)[ -]?(?:storeys?|stories|story|floors?|levels?)\b/.exec(t), m = /(\d+(?:\.\d+)?) ?(cm|m|metres?|meters?)\b/.exec(t);
    return storeys ? Number(storeys[1]) * 3 : m ? Math.round(Number(m[1]) / (m[2] === 'cm' ? 100 : 1) * 10) / 10 : null;
}

// ---- putting things in --------------------------------------------------------------------------------

/** One kind of thing at a place, as changes: { changes, note }. */
function putting(words, place, ctx, notes) {
    const { here } = ctx, count = /^(\d+) /.exec(words), what = singular(words.replace(/^(?:\d+|an?|the|some|more|another|new|a few|several|lots of|many|a lot of) /, '').replace(/^(?:more|new|other|nice|row of|avenue of) /, '')), few = /^(?:some|a few|several|more|lots of|many|a lot of) /.test(words), n = count ? Number(count[1]) : 1;
    if (!n || n > 500) throw new RangeError('That is too many at once');
    if (/\btrees?\b/.test(what)) {
        const one = !count && /^(?:an?|another) tree$/.test(words);
        if (place.street && !one) {
            const [i] = here.base.named ? here.base.named.indices((p) => p.name === place.street) : [];
            if (i !== undefined) return [{ kind: 'trees', line: here.base.named.geometry(i).coordinates, aside: 5.5, ...(count ? { count: n } : {}) }];
        }
        if (one || n === 1 && count) return [{ kind: 'trees', line: [place.at, bro.geo.destination(place.at, 90, 4)], count: 1 }];
        return [{ kind: 'trees', line: [place.at, bro.geo.destination(place.at, 90, count ? n * 8 : 40)], ...(count ? { count: n } : {}) }];
    }
    const kind = kindNamed(what), high = heightIn(what), spots = n > 1 ? (place.street ? spread(place.street, n, here) : Array.from({ length: n }, (_, k) => bro.geo.destination(place.at, 90, k * 6))) : [place.at];
    if (few && !place.street) notes.push('One was put; say a number for more.');
    if (kind && TAGS[kind] && !HIGH.test(what)) return spots.map((at) => ({ kind: 'thing', what: kind, at }));
    const noun = HIGH.exec(what);
    if (!noun) throw new RangeError(`${capital(oneWord(what))} cannot be put here; trees, a bench, a playground, a shop or a house can`);
    const tall = /tower|high-?rise|scraper|chimney/.test(noun[1]) ? 40 : 9;
    if (high === null) notes.push(`It was taken as ${tall} m high.`);
    if (high !== null && !(high >= 2 && high <= 1000)) throw new RangeError(`A building of ${high} m cannot stand here`);
    const first = building({ at: spots[0], high: high ?? tall, name: `the new ${noun[1]}` }, here);
    return n > 1 ? spots.map((at) => building({ at, high: high ?? tall, name: `the new ${noun[1]}` }, here)) : [first];
}
const oneWord = (s) => (/^(?:an?|the) /.test(s) ? s : `${/^[aeiou]/.test(s) ? 'an' : 'a'} ${s}`);
/** Where something is to go: a street, a thing, or the street in front of it. */
function spotIn(how, words, ctx, notes) {
    const place = placeIn(words, ctx);
    if (!/front|outside|opposite|across/.test(how) || place.street) return place;
    const s = streetBeside(place, ctx.here, () => true);
    if (!s) return place;
    if (s.name) notes.push(`That is on ${s.name}.`);
    return { at: s.at, name: place.name };
}

// ---- what was put in before ------------------------------------------------------------------------------

const NOUN = { trees: /\btrees?\b/, path: /\b(?:path|footpath|shortcut)\b/ };
/** The changes that words mean: "it" is the last one, "the benches" all of them. [] where there is none such. */
function mine(words, ctx, all = false) {
    const { changes = [], topic, here } = ctx, w = words.trim().replace(/^(?:the|my|that|this|those|these|all|new|last|both)(?: (?:the|new|last|of|those|these))* /, ''), last = changes.find((c) => topic && c.id === topic.id) || changes[changes.length - 1];
    if (/^(?:it|that|this|them|one|thing|change|again|last one|last thing)$/.test(w)) return last ? (/^them$/.test(w) && topic && topic.ids ? changes.filter((c) => topic.ids.includes(c.id)) : [last]) : [];
    const [, what, where] = new RegExp(`^(.+?)(?: (?:${SPOT}) (.+))?$`).exec(w), one = singular(what), kind = kindNamed(one);
    let list = changes.filter((c) => (NOUN[c.kind] ? NOUN[c.kind].test(one) : c.kind === 'thing' ? c.what === kind : c.kind === 'building' ? c.name.replace(/^the new /, '').replace(/ \d+$/, '') === one || c.name === words.trim() || /^(?:building|house)$/.test(one) && changes.filter((k) => k.kind === 'building').length === 1 : (c.name || '').toLowerCase() === one));
    if (where && list.length > 1) { let near = null; try { near = placeIn(where, ctx); } catch { /* all of them then */ } const at = (c) => c.at || (c.line || c.segments[0])[0]; if (near) list = [list.sort((a, b) => bro.geo.distance(at(a), near.at) - bro.geo.distance(at(b), near.at))[0]]; }
    return all || one !== what || list.length < 2 ? list : list.slice(-1);
}
const none = (words, ctx, does) => { let there = null; try { there = placeIn(words, ctx); } catch { /* there is no such thing at all */ } return new RangeError(there ? `${capital(there.name)} is on the map itself; only what you put in can be ${does}` : (ctx.changes || []).length ? `You have put in no ${words.replace(/^(?:the|my|an?) /, '')}` : 'Nothing was changed yet'); };

// ---- sentences ---------------------------------------------------------------------------------------------

/** What a sentence is here, or null for ask.js. */
function wish(sentence, ctx) {
    const { here, changes = [], topic } = ctx, notes = [], t = sentence.toLowerCase().replace(/[?!]+/g, ' ').replace(/\s+/g, ' ').trim();
    let m;
    const is = (form) => (m = new RegExp(`^(?:${form})$`).exec(t)), place = (w) => placeIn(w, ctx), set = (next, text, id) => ({ act: 'set', changes: next, say: text, ...(id ? { id } : {}) }), tell = (text, at = null) => ({ act: 'tell', say: text, place: at });
    for (const [re, hint] of CANNOT) if (re.test(t)) throw new RangeError(hint);

    // ---- the map, and all changes ----
    if (is('zoom in|closer|nearer|(?:make (?:it|the map) )?bigger|zoom in (?:more|again|further)|(?:show )?more detail')) return { act: 'zoom', by: 1 };
    if (is('zoom out|farther|further away|zoom out (?:more|again|further)')) return { act: 'zoom', by: -1 };
    if (is('(?:show |see |zoom (?:out )?to )?(?:me )?(?:the )?(?:whole|entire|full) (?:town|map|place|city|village)|(?:show )?everything|zoom out all the way|zoom to fit')) return { act: 'whole' };
    if (is('start (?:over|again|afresh)|reset|(?:remove|delete|undo|clear|take out) (?:all(?: (?:the|my|of (?:the|my)))? ?(?:changes?)?|everything|the changes|my changes)|back to the (?:start|beginning)')) { if (!changes.length) throw new RangeError('Nothing was changed yet'); return set([], 'All changes are taken out; “undo” brings them back'); }

    // ---- what was put in before ----
    if (is('(?:please )?(?:remove|delete|take away|take out|get rid of|demolish|tear down|pull down|cut down|fell|cancel) (.+?)(?: again)?')) {
        const list = mine(m[1], ctx); if (!list.length) throw none(m[1], ctx, 'taken out');
        return set(changes.filter((c) => !list.includes(c)), `Taken out: ${list.length > 3 ? `${list.length} of your changes` : list.map((c) => titleOf(c).replace(/^New: /, '')).join(', ')}`);
    }
    if (is('(?:re-?open|open) (.+?)(?: again)?(?: (?:to|for) (?:cars|traffic|all|everyone))?(?: again)?')) {
        const name = /^(?:it|that|this)$/.test(m[1]) ? null : place(m[1]), shut = changes.filter((c) => c.kind === 'close' && (name ? c.name === name.street || !name.street && bro.geo.distance(c.segments[0][0], name.at) < 200 : true)).slice(name ? 0 : -1);
        if (!shut.length) throw new RangeError(`${name ? capital(name.name) : 'It'} is open already`);
        return set(changes.filter((c) => !shut.includes(c)), `${shut[0].name || 'The street'} is open to cars again`);
    }
    if (is(`(?:move|put|shift|bring) (it|that|this|the .+?) (?:(${SPOT}|over to|up to) (.+)|(here|there))`) && !/^put the new /.test(t)) {
        const [, words, how = 'at', to, spot] = m, [c] = mine(words, ctx);
        if (!c && !/^put/.test(t)) throw none(words, ctx, 'moved');
        if (c) {
            if (!c.at) throw new RangeError(`${titleOf(c)}: take it out and put in another`);
            const p = spotIn(how, spot || to, ctx, notes), next = c.kind === 'building' ? { ...building({ ...c, at: p.at }, here), id: c.id } : { ...c, at: p.at };
            return { ...set(changes.map((k) => (k === c ? next : k)), `${capital(c.kind === 'building' ? c.name : `the ${wordOf(c)}`)} is ${c.kind === 'building' ? 'by' : 'at'} ${p.name} now${notes.length ? `. ${notes.join(' ')}` : ''}`, c.id) };
        }
    }
    if (is('(?:make |raise |lower |set )?(it|that|this|the .+?) ?(?:to |be |is )?(?:(\\d[\\d.]*) (cm|m|metres?|meters?|storeys?|stories|floors?)(?: (high|tall|wide|higher|taller|lower|shorter|less|more))?|((?:much |a (?:bit|little|lot) )?(?:higher|taller|lower|shorter|smaller|bigger)|twice as (?:high|tall)|half as (?:high|tall)|half the height))') || is('(?:raise|lower) (it|that|the .+)')) {
        const [c] = mine(m[1], ctx).filter((k) => k.kind === 'building');
        if (!c) throw mine(m[1], ctx).length ? new RangeError('Only a building has a height here') : none(m[1], ctx, 'changed');
        let v = m[2] ? heightIn(`${m[2]} ${m[3]}`) : null; const how = m[5] || m[4] || (/^lower/.test(t) ? 'lower' : /^raise/.test(t) && !m[2] ? 'higher' : '');
        if (/wide/.test(how)) return set(changes.map((k) => (k === c ? { ...c, wide: v } : k)), `${capital(c.name)} is ${v} m wide`, c.id);
        if (/twice/.test(how)) v = c.high * 2; else if (/half/.test(how)) v = c.high / 2;
        else if (/higher|taller|bigger|more/.test(how)) v = c.high + (v ?? Math.max(3, Math.round(c.high * 0.25))); else if (/lower|shorter|smaller|less/.test(how)) v = c.high - (v ?? Math.max(3, Math.round(c.high * 0.25)));
        if (!(v >= 2 && v <= 1000)) throw new RangeError(`${capital(c.name)} is ${c.high} m high; ${v < 2 ? 'less would be nothing' : 'that is too high'}`);
        v = Math.round(v * 10) / 10;
        return set(changes.map((k) => (k === c ? { ...c, high: v } : k)), `${capital(c.name)} is ${v} m high now, before ${c.high} m`, c.id);
    }

    // ---- slower cars ----
    const v = /\b(\d+) ?(km\/?h|kph|mph)?\b/.exec(t), KMH = String.raw`(?:\d+ ?(?:km\/?h|kph|mph)?)`;
    if (is(`(?:slow(?: down)?|calm) (.+?)(?: down)?(?: to (${KMH}))?`) || is(`(?:make|set|limit) (.+?) (?:slower|to (${KMH})|(${KMH}))`) || is(`(?:a |the |set (?:a |the )?|make (?:a |the )?)?(?:speed limit|limit)(?: of| to)? ${KMH} (?:on|in|for|along) (.+)`) || is(`${KMH} (?:on|in|for|along) (.+)`) && /km|mph|kph/.test(t)) {
        const words = m[1].replace(/^(?:the )?(?:traffic|cars|speed(?: limit)?)(?: (?:on|in|along))? ?/, '').trim(), fast = v ? Math.round(Number(v[1]) * (v[2] === 'mph' ? 1.609 : 1)) : 30;
        if (!words) throw new Where('In which street?', `${v ? v[0] : '30'} km/h`.replace(/(km\/?h|kph|mph) km\/h/, '$1'));
        const p = placeIn(words, ctx), run = stretch(ctx.parts.streets, p.at, p.street);
        if (!run) throw new RangeError(`${capital(p.name)} is no street`);
        if (!(fast >= 5 && fast <= 130)) throw new RangeError(`${fast} km/h is no speed limit`);
        if (!v) notes.push('30 km/h was taken.');
        return { act: 'change', changes: [{ kind: 'slow', speed: fast, ...run }], notes };
    }
    if (is('make (.+?) (?:quieter|less (?:noisy|loud|busy)|calmer|safer)')) { const p = place(m[1]), name = p.street || (streetBeside(p, here, (s) => s.name && s.cars) || {}).name || p.name; throw new RangeError(`“30 km/h on ${name}” or “close ${name} to cars” makes it quieter`); }

    // ---- new things ----
    if (/^(?:add|put|plant|build) (?:another|one more)(?: one)?(?= |$)/.test(t) && !/^\w+ (?:another|one more) (?!one|at|in|on|near|by|next|here|there|along)/.test(t)) {
        const c = changes[changes.length - 1]; if (!c || !['thing', 'trees', 'building'].includes(c.kind)) throw new RangeError('Another what? Say “add a bench at the …”');
        return wish(t.replace(/(?:another|one more)(?: one)?/, c.kind === 'thing' ? `a ${wordOf(c)}` : c.kind === 'trees' ? 'a tree' : `a ${c.high} m ${c.name.replace(/^the new /, '').replace(/ \d+$/, '')}`), ctx);
    }
    // "I would like a bench at the market" comes without its verb.
    const noun = new RegExp(`^(?:an?|some|\\d+) (.+?) (?:(?:${SPOT}) .+|here|there)$`).exec(t);
    if (noun && (/\btrees?$/.test(noun[1]) || HIGH.test(noun[1]) || TAGS[kindNamed(singular(noun[1]))]) && !/\b(?:for|to|way|walk|minutes?)\b/.test(noun[1])) return wish(`put ${t}`, ctx);
    if ((m =/^(?:plant|add|build|put up|put in|put|place(?! (?:for|to)\b)|set up|install|erect|create|we need|there should be|(?=(?:some |\d+ )?more )) ?(.+)$/.exec(t)) && !/\b(?:foot)?paths?\b|\bfootway\b|\bshortcut\b/.test(m[1]) && !/^path /.test(m[1])) {
        const w = new RegExp(`^(.+?) (?:(${SPOT}) (.+)|(here|there))$`).exec(m[1]), what = w ? w[1] : m[1], how = w && w[2] || 'at';
        const items = what.split(/,? and (?:also )?|, ?/).filter(Boolean), known = (s) => /\btrees?\b/.test(s) || HIGH.test(s) || TAGS[kindNamed(singular(s))];
        for (const s of items) if (!known(s)) putting(s, { at: here.middle }, ctx, []);
        if (!w) throw new Where(`Where? Say a street, “at the …”, or “here” for the mark A${changes.length ? '' : ', which a click on the map sets'}`, t);
        const p = spotIn(how, w[4] || w[3], ctx, notes), list = items.flatMap((s, i) => putting(s, i ? { ...p, at: p.street ? p.at : bro.geo.destination(p.at, 90 * i, 6) } : p, ctx, notes));
        if (/nearest of/.test(p.note)) notes.unshift(p.note);
        return { act: 'change', changes: list, notes, at: p.name };
    }

    // ---- what there is ----
    if (is('(?:what (?:is|\'s) this (?:town|place|city)(?: called)?|where am i|what (?:town|place|city|map) is this|what is (?:it|the town|the place) called)')) return tell(`This is ${here.name || 'a place without a name'}`);
    if (is('how (?:big|large|wide) is (?:it|(?:this|the) (?:town|map|place|city|village|area)|[a-z ]+)') && !/how (?:big|large|wide) is (?!it$|this|the (?:town|map|place|city|village|area)$)/.test(t.replace(String(here.name).toLowerCase(), 'it'))) {
        const [x0, y0, x1, y1] = here.box; return tell(`The map is ${said(bro.geo.distance([x0, y0], [x1, y0]))} by ${said(bro.geo.distance([x0, y0], [x0, y1]))}, with ${number(here.homeCount)} homes in ${number(here.buildings.length)} buildings`);
    }
    if (is('how many (.+?)(?: (?:are|is|does|do|live|has|have)(?: there| we| it| the town)?(?: here| have)?)?(?: (?:here|in (?:this|the) (?:town|place|city|village|map)|in total|there))?')) {
        const w = m[1];
        if (/^trees$/.test(w)) return tell(here.treeCount ? `${number(here.treeCount)} trees are on the map` : 'There are no trees on the map');
        if (/^(?:streets|roads)$/.test(w)) return tell(`${number(here.byStreet(here.ways.pieces).length)} streets with a name`);
        if (/^(?:buildings)$/.test(w)) return tell(`${number(here.buildings.length)} buildings`);
        if (/^(?:people|homes?|houses|inhabitants|residents|flats)$/.test(w)) return tell(`There are ${number(here.homeCount)} homes here${/people|inhab|resid/.test(w) ? '; the map does not say how many live in them' : ''}`);
        const kind = kindNamed(w); if (kind) { const l = here.of(kind), names = l.map((x) => x.name).filter(Boolean); return tell(l.length ? `${many(l.length, kind)} on the map${names.length && names.length < 4 ? `: ${names.join(', ')}` : ''}` : `There is ${oneOf(kind).replace(/^an? /, 'no ')} on the map`); }
        throw new RangeError(`How many ${w} there are is not on the map`);
    }
    if (is('(?:is|are) there (?:an?|any|some) (.+?)(?: (?:(near|close to|next to|at|in|on|by) (.+)|here|nearby|around here|in town))?') && kindNamed(m[1]) && !/shade|sun|noise/.test(m[1])) {
        const kind = kindNamed(m[1]), near = m[3] && !/^(?:this|the) (?:town|place|city|village)$/.test(m[3]) ? place(m[3]) : null, from = near ? near.at : ctx.marks && ctx.marks.a || here.middle, l = here.of(kind).sort((a, b) => bro.geo.distance(from, a.at) - bro.geo.distance(from, b.at));
        if (!l.length) return tell(`No, there is ${oneOf(kind).replace(/^an? /, 'no ')} on the map`);
        const far = bro.geo.distance(from, l[0].at), name = l[0].name || oneOf(kind);
        return tell(`${near && far > 150 ? 'Not very near' : 'Yes'}: ${name}${l[0].name && here.spot(l[0].x, l[0].y).includes(l[0].name) ? '' : `, ${here.spot(l[0].x, l[0].y)}`}${near ? `, ${said(far)} from ${near.name} as the crow flies` : l.length > 1 ? `, and ${l.length - 1} more` : ''}`, { at: l[0].at, name });
    }
    if (is('(?:what|which)(?: is|\'s)? (?:the )?(?:longest|biggest) (?:street|road)')) { const e = here.byStreet(here.ways.pieces)[0]; return tell(`${e.name}, ${said(e.metres)}`, { at: null, street: e.name, name: e.name }); }
    if (is('(?:what|which)(?: is|\'s)? (?:the )?(?:tallest|highest|biggest) (?:building|house|tower|thing)')) { const b = here.buildings.filter((x) => x.at).reduce((p, q) => (!p || q.high > p.high ? q : p), null); if (b) return tell(`${b.name ? capital(b.name) : `A house at ${here.spot(b.x, b.y)}`}, about ${Math.round(b.high)} m high`, { at: b.at, name: b.name || 'the tallest building' }); }
    if (is('how long is (.+)') && !/^it$/.test(m[1])) { let p = null; try { p = place(m[1]); } catch { p = null; } const e = p && p.street && here.byStreet(here.ways.pieces).find((x) => x.name === p.street); if (e) return tell(`${e.name} is ${said(e.metres)} long`, { at: null, street: e.name, name: e.name }); }
    if (is('how (?:high|tall) is (.+)')) { const p = place(m[1]), b = here.buildings.filter((x) => x.at).reduce((a, q) => (bro.geo.distance(q.at, p.at) < (a ? bro.geo.distance(a.at, p.at) : 25) ? q : a), null); if (!b) throw new RangeError(`${capital(p.name)} is no building`); return tell(`${capital(b.name || p.name)} is about ${Math.round(b.high)} m high`, { at: b.at, name: b.name || p.name }); }
    const hill = is('(?:what|which)(?: is|\'s)? (?:the )?steepest (?:street|road|hill)|how steep (?:is|are) (?:it|the streets?|the town)(?: here)?|(?:is|are) (?:it|the town|the streets?) (?:very )?(?:steep|hilly)(?: here)?|where is it (?:very )?(?:steep|hilly|too steep|steepest)|how hilly is it') ? '' : is('how steep is (.+)|is (.+) (?:very )?steep') ? place(m[1] || m[2]).street : undefined;
    if (hill !== undefined) {
        if (!here.heights) throw new RangeError('There are no heights here, so nothing is known of slopes');
        const top = (e) => Math.max(...e.pieces.map((s) => (s.steps ? 0 : Math.abs(s.slope)))), l = here.byStreet(here.ways.pieces).filter((e) => !hill || e.name === hill).sort((a, b) => top(b) - top(a)), [e] = l;
        if (e) return tell(`${hill ? '' : 'Steepest: '}${e.name}, up to ${Math.round(top(e) * 100)}%${!hill && l[1] ? `; then ${l[1].name}, ${Math.round(top(l[1]) * 100)}%` : ''}`, { at: null, street: e.name, name: e.name });
    }

    if (is('(?:where (?:is|are)|where\'s|show(?: me)?|find|zoom to|look at) (?:the |my |our |an? )?((?!nearest|closest)\\S+(?: \\S+){0,3})') && !/\b(?:it|nois[ey]|loud|quiet|shad\w*|sun\w*|rain|flood\w*|steep|missing|best|not?|ways?|streets|in 3 ?d|3d)\b/.test(m[1])) { let p = null; try { p = place(m[1]); } catch { p = null; } if (p) return { act: 'go', place: p }; const kind = m[1].split(' ').length < 3 && kindNamed(m[1]); if (kind && !here.of(kind).length) return tell(`There is ${oneOf(kind).replace(/^an? /, 'no ')} on the map`); }

    // ---- where to go, in the words of ask.js ----
    const on = (text) => ({ act: null, text });
    if (is('(?:turn|make|change) (.+?) (?:in)?to an? (?:pedestrian|car[- ]free|walking) (?:street|zone|area|road)')) return on(`close ${m[1]} to cars`);
    if (is('what (?:does|will|would) (?:it|that|this|the .+) look like')) return { act: '3d' };
    if (is('(?:is|does|did|has) (?:it|that|this) (?:any )?(?:better|worse|help|helped|helping|work|worked|make (?:it better|a difference|any difference))(?: now)?|what (?:difference|good) (?:does|did) (?:it|that) (?:make|do)')) return { act: 'difference' };
    if (is('(?:can|could|do) (?:i|we|one) (?:walk|get|go) to (.+?) (?:in|within|under) \\d+ min\\w*')) return on(`the way to ${m[1]}`);
    if (/^where\b.*\b(?:old people|the elderly|elderly people|pushchairs?)\b/.test(t)) return on('where can a wheelchair not go');
    if (is('(?:take|bring|lead|show|get|guide) (?:me |us )?(?:the way )?to (?!see\\b)(.+)|(?:directions|walk|go|walking) to (.+)') && !/ from /.test(t)) return on(`the way to ${m[1] || m[2]}`);
    if (is('(?:take|bring|lead|guide|directions|walk|go)(?: me| us)? from (.+) to (.+)')) return on(`the way from ${m[1]} to ${m[2]}`);
    if (is('where (?:should|could|can|would) (?:i|we|one) (?:best )?live|where is it (?:good|nice|best) to live|(?:the )?best place to live|where (?:should|could) (?:i|we) buy a house')) return on('the best place for a home');
    if (is('where (?:can|could|do|should) (?:i|we|one) (?:go to )?(?:buy|get|eat|drink|find|have|see|catch|take|post|send|borrow|play|sit|rest|draw)?(.*)')) {
        const want = `${t.replace(/^where (?:can|could|do|should) (?:i|we|one) /, '')}`, kind = /\b(?:shade|sun|shady|sunny|quiet)\b|^(?:walk|put|build|place|go)\b/.test(want) ? null : (BUYS.find(([r]) => r.test(want)) || [])[1] || kindNamed(want);
        if (kind) { const from = ctx.marks && ctx.marks.a || here.middle, [x] = here.of(kind).sort((a, b) => bro.geo.distance(from, a.at) - bro.geo.distance(from, b.at)); if (!x) return tell(`There is ${oneOf(kind).replace(/^an? /, 'no ')} on the map`); return tell(`${x.name ? `${x.name}, ` : `${capital(oneOf(kind))}, `}${here.spot(x.x, x.y)}`, { at: x.at, name: x.name || oneOf(kind) }); }
    }
    // "It" and "there" are what was put in, or gone to, last.
    if (topic && topic.name && (m = /\b(see|sees|seen|to|from|near|at|by|of|beside|around) (?:it|that|there)\b(?! (?:is|has|\w+ing\b))/.exec(t) || /\b(get|walk|go) there\b/.exec(t))) {
        const spot = topic.named ? topic.name : `${topic.at[1].toFixed(6)}, ${topic.at[0].toFixed(6)}`;
        return on(t.replace(m[0], /^(?:get|walk|go)$/.test(m[1]) ? `${m[1]} to ${spot}` : `${m[1]} ${spot}`));
    }
    return null;
}
const wordOf = (c) => oneOf(c.what).replace(/^an? /, '');
// What asks for a deed is no question, whatever words are in it.
const DEED = /^(?:make|build|add|put|remove|delete|move|open|slow|plant|raise|lower|widen|create|change|turn|set|paint|dig|fix|stop|clean|draw(?! the))\b/;

/** What a sentence means: as `understand` in ask.js gives it, or { act: 'change', changes, notes }, { act: 'set', changes, say }, { act: 'tell', say, place }, { act: 'zoom', by }, { act: 'whole' }; with `took`, what was read into it, and `again`, a question as it is to be asked another time. */
export function hearing(sentence, ctx) {
    const { here, begun } = ctx, only = plainly(sentence), whole = begun && new RegExp(`^(?:${SPOT}|here|there)\\b`, 'i').test(only) ? `${begun} ${only}` : begun && !/\?$/.test(only) && !DEED.test(only.toLowerCase()) && !/^(?:close|shut|undo|redo|where|what|how|who|which|is|are|show|find|a path)\b/i.test(only) && only.split(' ').length < 5 && placeOnly(only, ctx) ? `${begun} ${/km\/?h|mph|kph/.test(begun) ? 'on' : 'at'} ${only}` : sentence;
    const known = () => [...here.byStreet(here.ways.pieces).map((e) => e.name), ...here.things.map((t) => t.name).filter(Boolean), ...Object.values(KINDS).map((k) => k.many), 'street road trees bench playground wheelchair shade noise quiet tower building house church market water rain close plant remove move higher'];
    const { got, took } = heard(whole, (s) => {
        const t = numbered(s), own = wish(metric(t, { of: ['length'] }), ctx), now = own && own.act === null ? own.text : t;
        if (own && own.act) return own;
        const again = now === t && s === plainly(whole) ? null : now, deed = DEED.test(now.toLowerCase()), hint = `Ask about shade, noise or a way, or say “plant trees along ${(here.byStreet(here.ways.pieces)[0] || { name: 'the street' }).name}”`;
        try {
            const h = understand(now, ctx);
            if (deed && !['change', 'undo', 'redo'].includes(h.act)) throw new Lost(s, hint);
            return { ...h, ...(h.act === 'change' ? { changes: [h.change], notes: h.notes || [] } : {}), again };
        } catch (e) { throw /^Not understood/.test(e.message) ? new Lost(s, hint) : e; }
    }, { known });
    return { ...got, took };
}
function placeOnly(words, ctx) { try { return !!placeIn(words, ctx); } catch { return false; } }
