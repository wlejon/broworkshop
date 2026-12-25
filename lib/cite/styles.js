// styles.js — the styles of citing that are here without a file: CSL written as
// trees `[tag, attributes, ...children]` (csl.js). Any other is read from its
// .csl file with `readStyle`.

const v = (variable, a) => ['text', { variable, ...a }];
const macro = (name, a) => ['text', { macro: name, ...a }];
const term = (name, a) => ['text', { term: name, ...a }];
const group = (delimiter, ...kids) => ['group', { delimiter }, ...kids];
const wrapped = (a, ...kids) => ['group', a, ...kids];
const choose = (...branches) => ['choose', {}, ...branches];
const when = (a, ...kids) => ['if', { match: 'any', ...a }, ...kids];
const other = (...kids) => ['else', {}, ...kids];
const def = (name, ...kids) => ['macro', { name }, ...kids];
const year = (a) => ['date', { variable: 'issued', ...a }, ['date-part', { name: 'year' }]];
const names = (variable, name, ...rest) => ['names', { variable }, ['name', name], ...rest];
const label = (variable, a) => ['label', { variable, form: 'short', ...a }];
const by = (key) => ['key', { macro: key }];

/** What is published in something else. */
const PARTS = 'article article-journal article-magazine article-newspaper chapter paper-conference entry entry-dictionary entry-encyclopedia post-weblog';
const PERIODICAL = 'article-journal article-magazine article-newspaper';

const ITALIC = { 'font-style': 'italic' };
const link = choose(when({ variable: 'DOI' }, v('DOI', { prefix: 'https://doi.org/' })), other(v('URL')));
const pages = (a) => group(' ', label('page'), v('page', a));
const locator = group(' ', label('locator'), v('locator'));
const edition = choose(when({ 'is-numeric': 'edition' }, group(' ', ['number', { variable: 'edition', form: 'ordinal' }], term('edition', { form: 'short' }))), other(v('edition')));
/** What an item without people is listed and cited under. */
const instead = (...kids) => ['substitute', {}, ...kids];
const place = group(': ', v('publisher-place'), v('publisher'));

const style = (title, options, ...kids) => ['style', { class: 'in-text', ...options }, ['info', {}, ['title', {}, title]], ...kids];

// ── By author and date ─────────────────────────────────────────

const SHORT_TITLE = choose(when({ type: PARTS }, v('title', { form: 'short', quotes: 'true' })), other(v('title', { form: 'short', ...ITALIC })));

/** Names in a citation, or what stands for them. */
const cited = (and) => def('author-short', names('author', { form: 'short', and }, instead(['names', { variable: 'editor' }], ['names', { variable: 'translator' }], SHORT_TITLE)));

const NO_DATE = { form: 'short' };
const yearOr = def('year', choose(when({ variable: 'issued' }, year()), other(term('no date', NO_DATE))));

const apa = style('APA, 7th edition', {},
    cited('symbol'), yearOr,
    def('title', choose(when({ type: PARTS }, v('title')), other(v('title', ITALIC)))),
    def('author', names('author', { and: 'symbol', 'name-as-sort-order': 'all', 'initialize-with': '. ', 'delimiter-precedes-last': 'always' },
        label('', { prefix: ' (', suffix: ')', 'text-case': 'capitalize-first' }), instead(['names', { variable: 'editor' }], ['names', { variable: 'translator' }], macro('title')))),
    def('date', choose(
        when({ variable: 'issued' }, choose(
            when({ type: 'article-magazine article-newspaper webpage post post-weblog motion_picture speech' }, ['date', { variable: 'issued', prefix: '(', suffix: ')' }, ['date-part', { name: 'year' }], ['date-part', { name: 'month', prefix: ', ' }], ['date-part', { name: 'day', prefix: ' ' }]]),
            other(year({ prefix: '(', suffix: ')' })))),
        other(term('no date', { form: 'short', prefix: '(', suffix: ')' })))),
    def('editors', names('editor', { and: 'symbol', 'initialize-with': '. ' }, label('', { prefix: ' (', suffix: ')', 'text-case': 'capitalize-first' }))),
    def('details', wrapped({ delimiter: ', ', prefix: '(', suffix: ')' }, edition, choose(when({ type: PERIODICAL }), other(group(' ', label('volume', { 'text-case': 'capitalize-first' }), v('volume')))), choose(when({ type: PARTS }, choose(when({ type: PERIODICAL }), other(pages())))))),
    def('source', choose(
        when({ type: PERIODICAL }, group(', ', v('container-title', ITALIC), wrapped({}, v('volume', ITALIC), v('issue', { prefix: '(', suffix: ')' })), v('page'))),
        when({ type: PARTS }, group('. ', group(' ', term('in', { 'text-case': 'capitalize-first' }), group(', ', macro('editors'), group(' ', v('container-title', ITALIC), macro('details')))), v('publisher'))),
        when({ type: 'thesis' }, group('. ', v('genre', { prefix: '[', suffix: ']' }), v('publisher'))),
        when({ type: 'report' }, group('. ', v('number', { prefix: '(No. ', suffix: ')' }), v('publisher'))),
        when({ type: 'webpage' }, v('container-title')),
        other(v('publisher')))),
    ['citation', { 'et-al-min': '3', 'et-al-use-first': '1', 'disambiguate-add-year-suffix': 'true', collapse: 'year' }, ['sort', {}, by('author-short'), by('year')],
        ['layout', { prefix: '(', suffix: ')', delimiter: '; ' }, group(', ', macro('author-short'), macro('year'), locator)]],
    ['bibliography', { 'hanging-indent': 'true', 'et-al-min': '21', 'et-al-use-first': '19', 'et-al-use-last': 'true' }, ['sort', {}, by('author'), ['key', { variable: 'issued' }], by('title')],
        ['layout', {}, group(' ', wrapped({ delimiter: '. ', suffix: '.' }, group(' ', macro('author', { suffix: '.' }), macro('date')),
            choose(when({ variable: 'author editor translator' }, group(' ', macro('title'), choose(when({ type: PARTS }), other(macro('details')))))), macro('source')), link)]]);

const chicago = style('Chicago, author and date', {},
    cited('text'), yearOr,
    def('title', choose(when({ type: PARTS }, v('title', { quotes: 'true', 'text-case': 'title' })), other(v('title', { ...ITALIC, 'text-case': 'title' })))),
    def('author', names('author', { and: 'text', 'name-as-sort-order': 'first', 'delimiter-precedes-last': 'always' }, label('', { prefix: ', ' }), instead(['names', { variable: 'editor' }], ['names', { variable: 'translator' }], macro('title')))),
    def('helpers', group('. ', ...['editor', 'translator'].map((who) => ['names', { variable: who }, ['label', { form: 'verb', 'text-case': 'capitalize-first', suffix: ' ' }], ['name', { and: 'text' }]]))),
    def('source', choose(
        when({ type: PERIODICAL }, group(': ', group(' ', v('container-title', { ...ITALIC, 'text-case': 'title' }), v('volume'), choose(when({ variable: 'volume' }, v('issue', { prefix: '(', suffix: ')' })), other(v('issue', { prefix: 'no. ' })))), v('page'))),
        when({ type: PARTS }, group('. ', group(', ', group(' ', term('in', { 'text-case': 'capitalize-first' }), v('container-title', { ...ITALIC, 'text-case': 'title' })), ['names', { variable: 'editor' }, ['label', { form: 'verb', suffix: ' ' }], ['name', { and: 'text' }]]), v('publisher'))),
        other(group('. ', edition, choose(when({ variable: 'volume' }, v('volume', { prefix: 'Vol. ' }))), v('genre'), v('container-title'), v('publisher'))))),
    ['citation', { 'et-al-min': '3', 'et-al-use-first': '1', 'disambiguate-add-year-suffix': 'true', collapse: 'year' },
        ['layout', { prefix: '(', suffix: ')', delimiter: '; ' }, group(', ', group(' ', macro('author-short'), macro('year')), v('locator'))]],
    ['bibliography', { 'hanging-indent': 'true', 'et-al-min': '7', 'et-al-use-first': '3' }, ['sort', {}, by('author'), ['key', { variable: 'issued' }], by('title')],
        ['layout', { suffix: '.' }, group('. ', macro('author'), macro('year'), choose(when({ variable: 'author editor translator' }, macro('title'))),
            choose(when({ type: PARTS }), other(choose(when({ variable: 'author' }, macro('helpers'))))), macro('source'), link)]]);

const harvard = style('Harvard, Cite Them Right', {},
    cited('text'), yearOr,
    def('title', choose(when({ type: PARTS }, v('title', { prefix: '\u2018', suffix: '\u2019' })), other(v('title', ITALIC)))),
    def('author', names('author', { and: 'text', 'name-as-sort-order': 'all', 'initialize-with': '.', 'delimiter-precedes-last': 'never' }, label('', { prefix: ' (', suffix: ')' }), instead(['names', { variable: 'editor' }], ['names', { variable: 'translator' }], macro('title')))),
    def('seen', wrapped({ prefix: '(', suffix: ')', delimiter: ' ' }, term('accessed', { 'text-case': 'capitalize-first', suffix: ':' }), ['date', { variable: 'accessed' }, ['date-part', { name: 'day', suffix: ' ' }], ['date-part', { name: 'month', suffix: ' ' }], ['date-part', { name: 'year' }]])),
    def('web', choose(when({ variable: 'DOI URL' }, group(' ', term('available at', { 'text-case': 'capitalize-first', suffix: ':' }), link, choose(when({ variable: 'DOI' }), other(macro('seen'))))))),
    def('source', choose(
        when({ type: PERIODICAL }, group(', ', macro('title'), v('container-title', ITALIC), wrapped({}, v('volume'), v('issue', { prefix: '(', suffix: ')' })), pages())),
        when({ type: PARTS }, group('. ', group(', ', macro('title'), group(' ', term('in'), group(' ', names('editor', { and: 'text', 'initialize-with': '.' }, label('', { prefix: ' (', suffix: ')' })), v('container-title', ITALIC)))), group(', ', place, pages()))),
        other(group('. ', choose(when({ variable: 'author editor translator' }, macro('title'))), edition, v('genre'), v('container-title'), place)))),
    ['citation', { 'et-al-min': '4', 'et-al-use-first': '1', 'disambiguate-add-year-suffix': 'true', collapse: 'year' },
        ['layout', { prefix: '(', suffix: ')', delimiter: '; ' }, group(', ', macro('author-short'), macro('year'), locator)]],
    ['bibliography', { 'hanging-indent': 'true', 'et-al-min': '4', 'et-al-use-first': '1' }, ['sort', {}, by('author'), ['key', { variable: 'issued' }], by('title')],
        ['layout', { suffix: '.' }, group('. ', group(' ', macro('author'), macro('year', { prefix: '(', suffix: ')' }), macro('source')), macro('web'))]]);

const mla = style('MLA, 9th edition', {},
    cited('text'),
    def('title', choose(when({ type: PARTS }, v('title', { quotes: 'true', 'text-case': 'title' })), other(v('title', { ...ITALIC, 'text-case': 'title' })))),
    def('author', names('author', { and: 'text', 'name-as-sort-order': 'first', 'delimiter-precedes-last': 'always', 'delimiter-precedes-et-al': 'always' }, ['label', { form: 'long', prefix: ', ' }], instead(['names', { variable: 'editor' }], ['names', { variable: 'translator' }], macro('title')))),
    def('date', choose(when({ type: 'article-magazine article-newspaper webpage post post-weblog' }, ['date', { variable: 'issued' }, ['date-part', { name: 'day', suffix: ' ' }], ['date-part', { name: 'month', form: 'short', suffix: ' ' }], ['date-part', { name: 'year' }]]), other(year()))),
    ['citation', { 'et-al-min': '3', 'et-al-use-first': '1' }, ['layout', { prefix: '(', suffix: ')', delimiter: '; ' }, group(' ', macro('author-short'), v('locator'))]],
    ['bibliography', { 'hanging-indent': 'true', 'et-al-min': '3', 'et-al-use-first': '1' }, ['sort', {}, by('author'), by('title')],
        ['layout', { suffix: '.' }, group('. ', macro('author'), choose(when({ variable: 'author editor translator' }, macro('title'))),
            group(', ', v('container-title', { ...ITALIC, 'text-case': 'title' }), choose(when({ variable: 'author' }, ['names', { variable: 'editor' }, ['label', { form: 'verb', suffix: ' ' }], ['name', { and: 'text' }]])), edition,
                group(' ', label('volume'), v('volume')), group(' ', label('issue'), v('issue')), v('publisher'), macro('date'), pages(), link))]]);

// ── By number ──────────────────────────────────────────────────

const NUMBER = v('citation-number');

const ieee = style('IEEE', {},
    def('author', names('author', { and: 'text', 'initialize-with': '. ' }, label('', { prefix: ', ', 'text-case': 'capitalize-first' }), instead(['names', { variable: 'editor' }], ['names', { variable: 'translator' }]))),
    def('date', ['date', { variable: 'issued' }, ['date-part', { name: 'month', form: 'short', suffix: ' ' }], ['date-part', { name: 'year' }]]),
    def('numbers', group(', ', group(' ', label('volume'), v('volume')), group(' ', label('issue'), v('issue')))),
    ['citation', { collapse: 'citation-number' }, ['sort', {}, ['key', { variable: 'citation-number' }]], ['layout', { delimiter: ', ' }, wrapped({ prefix: '[', suffix: ']', delimiter: ', ' }, NUMBER, locator)]],
    ['bibliography', { 'second-field-align': 'flush', 'et-al-min': '7', 'et-al-use-first': '1' }, ['layout', {}, v('citation-number', { prefix: '[', suffix: ']' }), wrapped({ delimiter: ', ', suffix: '.' }, macro('author'), choose(
        when({ type: PERIODICAL }, group(', ', v('title', { quotes: 'true' }), v('container-title', ITALIC), macro('numbers'), pages(), macro('date'))),
        when({ type: PARTS }, group(', ', v('title', { quotes: 'true' }), group(' ', term('in'), v('container-title', ITALIC)), names('editor', { and: 'text', 'initialize-with': '. ' }, label('', { prefix: ', ', 'text-case': 'capitalize-first' })), place, macro('date'), pages())),
        other(group(', ', v('title', ITALIC), edition, v('genre'), v('container-title'), place, macro('date')))),
    choose(when({ variable: 'DOI' }, v('DOI', { prefix: 'doi: ' })), other(v('URL'))))]]);

const vancouver = style('Vancouver', {},
    def('author', names('author', { 'name-as-sort-order': 'all', 'sort-separator': ' ', 'initialize-with': '' }, ['label', { form: 'long', prefix: ', ' }], instead(['names', { variable: 'editor' }], ['names', { variable: 'translator' }]))),
    ['citation', { collapse: 'citation-number' }, ['sort', {}, ['key', { variable: 'citation-number' }]], ['layout', { prefix: '(', suffix: ')', delimiter: ',' }, group(' ', NUMBER, wrapped({ prefix: '(', suffix: ')' }, locator))]],
    ['bibliography', { 'second-field-align': 'flush', 'et-al-min': '7', 'et-al-use-first': '6' }, ['layout', {}, v('citation-number', { suffix: '.' }), wrapped({ delimiter: '. ', suffix: '.' }, macro('author'), v('title'), choose(
        when({ type: PERIODICAL }, group('. ', v('container-title'), wrapped({}, year(), wrapped({ prefix: ';' }, v('volume'), v('issue', { prefix: '(', suffix: ')' })), v('page', { prefix: ':' })))),
        when({ type: PARTS }, group('. ', group(' ', term('in', { 'text-case': 'capitalize-first', suffix: ':' }), group('. ', names('editor', { 'name-as-sort-order': 'all', 'sort-separator': ' ', 'initialize-with': '' }, ['label', { form: 'long', prefix: ', ' }]), v('container-title'))), group('; ', place, year()), pages())),
        other(group('. ', edition, v('genre'), v('container-title'), group('; ', place, year())))), link)]]);

const nature = style('Nature', {},
    def('author', names('author', { and: 'symbol', 'name-as-sort-order': 'all', 'initialize-with': '. ', 'delimiter-precedes-last': 'never' }, label('', { prefix: ' (', suffix: ')' }), instead(['names', { variable: 'editor' }], ['names', { variable: 'translator' }]))),
    ['citation', { collapse: 'citation-number' }, ['sort', {}, ['key', { variable: 'citation-number' }]], ['layout', { 'vertical-align': 'sup', delimiter: ',' }, group(' ', NUMBER, wrapped({ prefix: '(', suffix: ')' }, locator))]],
    ['bibliography', { 'second-field-align': 'flush', 'et-al-min': '6', 'et-al-use-first': '1' }, ['layout', {}, v('citation-number', { suffix: '.' }), wrapped({ delimiter: ' ', suffix: '.' }, macro('author'), choose(
        when({ type: PERIODICAL }, group(' ', v('title', { suffix: '.' }), group(', ', group(' ', v('container-title', ITALIC), v('volume', { 'font-weight': 'bold' })), v('page')))),
        when({ type: PARTS }, group(' ', v('title', { suffix: '.' }), group(' ', term('in'), group(' ', v('container-title', ITALIC), names('editor', { and: 'symbol', 'name-as-sort-order': 'all', 'initialize-with': '. ' }, label('', { prefix: ' (', suffix: ')' })), v('page'))))),
        other(v('title', { ...ITALIC, suffix: '.' }))),
    wrapped({ prefix: '(', suffix: ')', delimiter: ', ' }, choose(when({ type: PERIODICAL }), other(v('publisher'))), year()), choose(when({ variable: 'page' }), other(link)))]]);

/** The styles by name, in the order they are offered. */
export const STYLES = { apa, chicago, harvard, mla, ieee, vancouver, nature };
