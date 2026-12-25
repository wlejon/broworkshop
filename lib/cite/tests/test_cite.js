// Works read from BibTeX, RIS and JSON, and written in every style.
import { check, eq, test, throws, done } from '/lib/kit/test.js';
import { STYLES, citing, findSources, htmlOf, idOf, nameOf, dateOf, readSources, styleName, textOf } from '/lib/cite/index.js';

const BIB = `
% a comment
@string{jp = "Journal of Physics"}
@article{smith2020, author = {Smith, John and M{\\"u}ller, Anna}, title = {On the {DNA} of things}, journal = jp, year = 2020, volume = {12}, number = 3, pages = {1--20}, doi = {10.1000/xyz}}
@book{jones2018, author = "Mary Jones", title = "A Book", publisher = {Big Press}, address = {London}, year = "2018", edition = {Second}}
@inbook{beethoven, author = {Ludwig van Beethoven}, editor = {Lee, Ann and Park, Bo}, title = {A part}, booktitle = {The whole}, publisher = {Small}, year = {2001}, pages = {5-9}}
@misc{who, author = {{World Health Organization}}, title = {Facts}, howpublished = {\\url{https://who.int/facts}}, year = {2020}, month = mar}
@article{smith2020b, author = {Smith, John and M{\\"u}ller, Anna}, title = {Another}, journal = jp, year = 2020}
@article{many, author = {A, B and C, D and E, F and G, H}, title = {Many}, journal = {J}, year = {2010}}
@article{broken, title = {no end
@book{after, title = {After it}, year = 1999}
`;
const { items, problems } = readSources(BIB), byId = (id) => items.find((i) => i.id === id);
const write = (style, clusters) => citing({ items, style }).run(clusters);
const cite = (style, ...ids) => textOf(write(style, [{ items: ids.map((i) => (typeof i === 'string' ? { id: i } : i)) }]).cites[0]);
const entry = (style, id) => textOf(write(style, [{ items: [{ id }] }]).entries[0].runs);

test('BibTeX', () => {
    eq(items.map((i) => i.id), ['smith2020', 'jones2018', 'beethoven', 'who', 'smith2020b', 'many', 'after']);
    eq([problems.length, /broken/.test(problems[0])], [1, true]);
    const s = byId('smith2020');
    eq([s.type, s.title, s['container-title'], s.volume, s.issue, s.page, s.DOI], ['article-journal', 'On the DNA of things', 'Journal of Physics', '12', '3', '1-20', '10.1000/xyz']);
    eq(s.author, [{ given: 'John', family: 'Smith' }, { given: 'Anna', family: 'M\u00fcller' }]);
    eq(byId('beethoven').author, [{ given: 'Ludwig', 'non-dropping-particle': 'van', family: 'Beethoven' }]);
    eq([byId('jones2018').edition, byId('who').author, byId('who').URL, byId('who').issued['date-parts']], ['2', [{ literal: 'World Health Organization' }], 'https://who.int/facts', [[2020, 3]]]);
});

test('RIS, JSON, names and dates', () => {
    const ris = readSources('TY  - JOUR\nAU  - Doe, Jane\nAU  - Roe, R.\nTI  - A title\nJO  - Nature\nPY  - 2015/04/02/\nVL  - 5\nSP  - 10\nEP  - 12\nER  - \n').items;
    eq([ris[0].id, ris[0].page, ris[0].issued['date-parts'], ris[0].author.length], ['doe2015', '10-12', [[2015, 4, 2]], 2]);
    const json = readSources(JSON.stringify([{ type: 'book', title: 'T', author: [{ family: 'X' }], issued: { 'date-parts': [['1999']] } }, null]));
    eq([json.items[0].id, json.items[0].issued['date-parts'], json.problems.length], ['x1999', [[1999]], 1]);
    eq(nameOf('King, Jr, Martin Luther'), { given: 'Martin Luther', suffix: 'Jr', family: 'King' });
    eq([dateOf('March 5, 2020'), dateOf('2019/2020'), dateOf('in press')], [{ 'date-parts': [[2020, 3, 5]] }, { 'date-parts': [[2019], [2020]] }, { literal: 'in press' }]);
    eq(idOf({ title: 'The thing' }), 'the');
    eq(readSources('hello').problems.length, 1);
});

test('citations by author and date', () => {
    eq(cite('apa', { id: 'smith2020', at: '12-14' }), '(Smith & M\u00fcller, 2020, pp. 12\u201314)');
    eq(cite('apa', 'jones2018', 'many'), '(A et al., 2010; Jones, 2018)');
    eq(cite('chicago', { id: 'jones2018', at: '7' }), '(Jones 2018, 7)');
    eq(cite('harvard', { id: 'jones2018', at: '7' }), '(Jones, 2018, p. 7)');
    eq(cite('mla', { id: 'smith2020', at: '7' }), '(Smith and M\u00fcller 7)');
    eq(cite('apa', { id: 'jones2018', before: 'see' }), '(see Jones, 2018)');
    const { cites, missing } = write('apa', [{ items: [{ id: 'smith2020' }, { id: 'smith2020b' }] }, { items: [{ id: 'jones2018' }], as: 'name' }, { items: [{ id: 'nobody' }] }]);
    eq(textOf(cites[0]), '(Smith & M\u00fcller, 2020b, 2020a)');
    eq([textOf(cites[1]), missing], ['Jones (2018)', ['nobody']]);
    check(textOf(cites[2]).includes('nobody?'), textOf(cites[2]));
});

test('citations by number', () => {
    const all = [{ items: [{ id: 'smith2020' }] }, { items: [{ id: 'jones2018' }] }, { items: [{ id: 'who' }] }, { items: [{ id: 'who' }, { id: 'smith2020' }, { id: 'jones2018' }] }];
    eq(write('ieee', all).cites.map(textOf), ['[1]', '[2]', '[3]', '[1]\u2013[3]']);
    eq(textOf(write('vancouver', all).cites[3]), '(1\u20133)');
    const nature = write('nature', all).cites[3];
    eq([textOf(nature), nature.every((r) => r.sup)], ['1\u20133', true]);
    eq(write('ieee', all).entries.map((e) => [e.id, textOf(e.label)]), [['smith2020', '[1]'], ['jones2018', '[2]'], ['who', '[3]']]);
});

test('the list of works', () => {
    eq(entry('apa', 'smith2020'), 'Smith, J., & M\u00fcller, A. (2020). On the DNA of things. Journal of Physics, 12(3), 1\u201320. https://doi.org/10.1000/xyz');
    eq(entry('apa', 'jones2018'), 'Jones, M. (2018). A Book (2nd ed.). Big Press.');
    eq(entry('apa', 'beethoven'), 'van Beethoven, L. (2001). A part. In A. Lee & B. Park (Eds.), The whole (pp. 5\u20139). Small.');
    eq(entry('apa', 'who'), 'World Health Organization. (2020, March). Facts. https://who.int/facts');
    eq(entry('chicago', 'smith2020'), 'Smith, John, and Anna M\u00fcller. 2020. \u201cOn the DNA of Things.\u201d Journal of Physics 12 (3): 1\u201320. https://doi.org/10.1000/xyz.');
    eq(entry('mla', 'smith2020'), 'Smith, John, and Anna M\u00fcller. \u201cOn the DNA of Things.\u201d Journal of Physics, vol. 12, no. 3, 2020, pp. 1\u201320, https://doi.org/10.1000/xyz.');
    eq(entry('harvard', 'jones2018'), 'Jones, M. (2018) A Book. 2nd edn. London: Big Press.'.replace('edn.', 'ed.'));
    eq(entry('ieee', 'smith2020'), 'J. Smith and A. M\u00fcller, \u201cOn the DNA of things,\u201d Journal of Physics, vol. 12, no. 3, pp. 1\u201320, 2020, doi: 10.1000/xyz.');
    eq(entry('vancouver', 'smith2020'), 'Smith J, M\u00fcller A. On the DNA of things. Journal of Physics. 2020;12(3):1\u201320. https://doi.org/10.1000/xyz.');
    eq(entry('nature', 'smith2020'), 'Smith, J. & M\u00fcller, A. On the DNA of things. Journal of Physics 12, 1\u201320 (2020).');
    const html = htmlOf(write('apa', [{ items: [{ id: 'smith2020' }] }]).entries[0].runs);
    check(html.includes('<i>Journal of Physics</i>') && html.includes('<a href="https://doi.org/10.1000/xyz">'), html);
});

test('every style says every work', () => {
    for (const style of Object.keys(STYLES)) {
        const { entries, cites } = write(style, items.map((i) => ({ items: [{ id: i.id }] })));
        eq(entries.length, items.length);
        for (const e of entries) {
            const said = textOf(e.runs);
            check(said.length > 8 && !/undefined|\.\.|,,| [,.]|\(\)/.test(said), `${style}: ${said}`);
        }
        for (const c of cites) check(textOf(c).length > 0, `${style} cites nothing`);
        check(styleName(style).length > 2);
    }
});

test('a style from a file', () => {
    const csl = `<?xml version="1.0" encoding="utf-8"?><style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"><info><title>Small</title></info>
        <locale><terms><term name="page" form="short"><single>S.</single><multiple>SS.</multiple></term></terms></locale>
        <macro name="who"><names variable="author"><name form="short" and="text"/></names></macro>
        <citation><layout prefix="[" suffix="]" delimiter="; "><group delimiter=" "><text macro="who"/><date variable="issued"><date-part name="year"/></date><group delimiter=" "><label variable="locator" form="short"/><text variable="locator"/></group></group></layout></citation>
        <bibliography><sort><key variable="title"/></sort><layout suffix="."><text variable="title" font-style="italic"/></layout></bibliography></style>`;
    eq(styleName(csl), 'Small');
    const out = write(csl, [{ items: [{ id: 'smith2020', at: '3' }] }, { items: [{ id: 'jones2018' }] }]);
    eq(textOf(out.cites[0]), '[Smith and M\u00fcller 2020 S. 3]');
    eq(out.entries.map((e) => textOf(e.runs)), ['A Book.', 'On the DNA of things.']);
    throws(() => write('<style xmlns="http://purl.org/net/xbiblio/csl"><info><title>D</title><link rel="independent-parent" href="http://x/apa"/></info></style>', []));
    throws(() => write('no-such', []));
});

test('finding a work', () => {
    eq(findSources(items, 'muller dna').map((i) => i.id), ['smith2020']);
    eq(findSources(items, '').length, items.length);
});

done('cite');
