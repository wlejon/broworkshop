// The order in which Fresh Eyes shows things to a person.
import { check, done, eq, test } from '/lib/kit/test.js';
import { queue } from '../tools/fresh-eyes/core.js';

const brief = (id, kind, n, alike = false) => ({ id, kind, alike, items: Array.from({ length: n }, (_, i) => ({ id: id + i })) });
const briefs = [brief('comic', 'image', 4), brief('film', 'clip', 1), brief('cards', 'app', 1), brief('map', 'app', 1), brief('pages', 'image', 3), brief('posters', 'image', 12, true)];
const saw = (person, item) => ({ person, items: [item], values: { made: 3 } });

test('the things of a brief follow each other, in the order they were added', () => {
    for (const person of ['a', 'b', 'c', 'd']) {
        const seen = queue(briefs, [], person), names = seen.map((c) => c.brief);
        eq(names.filter((b, i) => b !== names[i - 1]).length, briefs.length, 'no brief comes back');
        eq(seen.filter((c) => c.brief === 'comic').map((c) => c.items[0]).join(), 'comic0,comic1,comic2,comic3');
    }
});

test('a brief that was begun is finished first', () => {
    for (const person of ['a', 'b', 'c', 'd']) eq(queue(briefs, [saw(person, 'pages0')], person).slice(0, 2).map((c) => c.items[0]).join(), 'pages1,pages2');
});

test('kinds take turns while there is another', () => {
    for (const person of ['a', 'b', 'c', 'd']) {
        const kinds = queue(briefs, [], person).map((c) => briefs.find((b) => b.id === c.brief)).filter((b, i, all) => b !== all[i - 1]).map((b) => b.kind);
        check(kinds.slice(0, 4).every((k, i) => k !== kinds[i - 1]), kinds.join());
    }
});

test('versions of one thing share a card, up to ten', () => {
    eq(queue(briefs, [], 'a').filter((c) => c.brief === 'posters').map((c) => c.items.length).join(), '10,2');
});

done('test_fresh_eyes');
