# lib/site

Websites made by code, and judged before a person sees them. Pages come from Markdown and data; out comes a folder of
semantic HTML, one style sheet and next to no script, which works in any browser and on any host. `judge()` lays every page
out in bro and says in sentences what would trouble a visitor.

```js
import { features, hero, judge, site, writeSite } from '/lib/site/index.js';

const s = site({
    name: 'Corner', url: 'https://corner.example', description: 'Bread, by hand.', design: { look: 'warm' },
    menu: [['Notes', '/notes/']],
    pages: { '/': { title: 'Bread, by hand', sections: [hero({ title: 'Bread, by hand', buttons: [['Notes', '/notes/']] })] } },
    collections: { notes: { title: 'Notes', feed: true, items: [{ title: 'First loaf', date: '2026-03-01', markdown: 'It was flat.' }] } },
});
const report = await judge(s);
console.log(report.text);
if (report.ok) writeSite(s.build(), 'D:/out/corner');
```

## A site

`site(options)` checks its options and gives `{ build(), change(more) }`. `build()` gives `{ files, pages, ... }`: `files` is a
Map from a path to text or bytes. An unknown option, layout or picture, a picture without `alt` and two pages at one address
throw with a sentence.

| Option | What |
|--------|------|
| `name`, `url`, `pages` | needed; `url` is the whole address, with the folder the site is under if there is one |
| `lang`, `description`, `author`, `currency`, `words` | the few words the layouts bring are there in English, German, French and Spanish; `words` goes over them |
| `languages` | [other languages](#languages) of the same site |
| `zone`, `today` | where the clocks of [events](#events) are, such as `Europe/Berlin`; the day the site is built for, else now |
| `design`, `css` | [the look](#design), and rules of your own after it |
| `menu`, `action`, `footer`, `logo`, `icon` | `[[text, path]]`; one button `[text, path]`; `{ parts: [{ title, text or links }], last }`; SVG text |
| `collections` | `{ name: { path, title, description, items, layout, order, feed, perPage, list, groups, zone, months } }`; `feed` is `'rss'` (or `true`), `'atom'` or `'both'` |
| `images`, `files` | [pictures](#pictures) by name; `{ '/x.pdf': bytes, text or { from: path } }` |
| `layouts`, `partials` | `(ctx, page) => markup`; `(args, ctx) => markup`, called by `{{name "a" key="b"}}` in Markdown |
| `redirects` | `{ '/old/': '/new/' }`: pages that send on, and a `_redirects` file |
| `search`, `themeButton` | a search page whose index is a script, without a server; a light and dark button |
| `relative` | links from file to file, for a folder that is opened from a disk |
| `organization`, `picture`, `alt`, `head`, `code`, `drafts` | structured data for who it is; the picture for shared links; markup for every head; `(code, language) => html`; drafts too |

A page has `title`, `description`, and `sections`, `markdown` or `html`; also `layout`, `lead`, `picture` with `alt`, `date`,
`updated`, `author`, `data` (structured data of its own), `hidden`. Layouts: `page`, `article` (day, author, reading time,
neighbours), `docs` (the collection at the side by `group`, the page's parts at the other), `product` (`price`, `amount`,
`button`). A collection gets a list of its pages, unless an item stands at its address or `list` is false.

`sitemap.xml`, `robots.txt`, `404.html`, `icon.svg`, canonical addresses, Open Graph and schema.org data come by themselves.

**Sections**: `hero features prices questions gallery quotes facts text call contact listing dates find`; each one's fields are in its
comment in [sections.js](sections.js). A section can also be markup, or `(ctx) => markup`. The menu is a popover on a phone
and the questions are `<details>`, so both work by keyboard without a script. Rows of cards are laid out so that none is left
alone.

**Markdown** also has `{#id}` on headings, notes (`> [!NOTE]`), footnotes, tasks, tables, code with a title (after its
language), and figures: a picture alone in its paragraph, with its title as the caption.

`readFolder(dir, { collections })` reads a folder of `.md` files with front matter as `{ pages, collections, files }`.
`filesIn(dir)` gives a folder as a Map of texts and bytes, and `readTexts(map, { collections })` and `siteOf(map)` do from such
a Map what `readFolder` and `readSite` do from the disk. `writeSite(built, dir)` writes what differs, and takes away only what it wrote itself.

## Design

`design: { look, hue, chroma, tint, heads, text, scale, size, corners, weight, width, measure, air, dark, colors, fonts }`, all
over one of the looks `plain warm crisp paper manual`. Text colours are solved in OKLCH until each has the contrast it needs
on every ground it stands on, light and dark; a colour given by `colors` is measured too, and the judge says so if it fails.
Everything is a custom property (`--accent`, `--t2`, `--s5`), for `css` of your own.

## Pictures

`images: { name: source }`: a file's path or bytes, SVG text, `{ width, height, pixels }`, or `{ width, height, draw(g, w, h) }`
for a canvas; `{ src, widths, quality }` to choose the sizes. Each is written in up to five widths with a `srcset`, and its
`width` and `height` keep its place. The first picture of a page is loaded at once, and the others when they are near.

Pictures are written as JPEG and, in a `<picture>`, as the smaller WebP (`webp: false` leaves that out); one with something
showing through is WebP alone. `bro.image` reads AVIF and does not write it, so AVIF files come from another program:
`{ src, avif: ['small.avif', 'large.avif'] }`, and they are offered first.

## Events

A collection with `layout: 'event'` has items with `title`, `start` (`2026-05-02T19:00`, or a day alone), `end` or `duration`,
`place`, `address`, `off: true` when cancelled, and `rule`, `except`, `also` for what comes again, as in `bro.calendar`. Each
gets a page and an `event.ics`; the list shows what comes by month and has `calendar.ics`, to load or to follow. `months` is
how far it looks (12). The dates are worked out when the site is built, so it is to be built again now and then. The section
`dates({ title, from: 'events', count })` shows the next ones anywhere.

## Languages

`languages: { de: { name, description, menu, pages, collections, footer, … } }` puts each language under `/de/`, with addresses
written as if it were alone (`/about/`). Design, pictures and code come from the first language. `files` are the first
language's, and every language can lead to them. Pages at the same path belong together, and `same: '/about/'` says so for one
with another path. They get `hreflang` addresses, and the menu leads to the same page in the other languages.

## Forms

`contact({ title, action, fields })` needs no script. `action: 'mailto:me@example.org'` opens the visitor's own mail program
and shows the address below. With `action: '/answers/join'` a small server takes it:

```js
const a = answers({ file: 'private/answers.jsonl', forms: formsOf(site), thanks: '/thanks/', onAnswer: (x) => tell(x) });
await a.listen({ port: 8090 });          // behind a web server that passes on /answers/ (proxy: true)
await serve(site, { answers: a });       // or while looking at the site
```

An answer is checked against the form's own fields and kept as a line of JSON with its time, without the sender's network
address. Spam is known by a field nobody sees, links, wording and repeats; it is kept, marked, and `list({ spam: true })` shows
it. `list()` gives the answers and `csv('join')` a table. `perHour` limits one sender by network
address; senders whose address is not known share ten times that. The file belongs outside the published
folder.

## Looking again

`watch(target, { file })` judges an address, a folder or a site, and compares with what `file` remembers from the last time:
`{ ok, down, broke, mended, still, pages: { new, gone, changed }, text }`. An address is gone through by its links and its
sitemap (`most: 100` pages), without running its scripts, and addresses that do not answer are faults. `others: true` also asks
the other sites it links to. An app needs the `net` permission for it.

## The judge

`judge(site, { widths, sides, pages, only, fine })` takes a site, what `build()` gives, or `readSite(dir)` for any folder of
HTML. Pages are laid out at 360, 768, 1280 and 1920 px, light and dark. It gives `{ ok, faults, text, weights }`; `ok` is no
error and no warning. A fault is `{ fault, severity, what, where, page, selector, more, pages, widths, sides }`, and one that
shows in many places is told once. `fine: ['spacing', { fault: 'contrast', selector: '.stamp' }]` says what is meant.

| Fault | What is found |
|-------|---------------|
| `sideways cut spill over` | what is wider than the window, text that is cut off, out of its box, or over other text |
| `target focus order` | under 24 px with another close by; an outline taken away or too pale; tabindex, and an order other than the eye's |
| `contrast small long` | WCAG 2.2 AA with a colour that would do, by pixels where a picture is behind; under 12 px; over 88 letters a line |
| `spacing orphan jump` | spaces off the design's scale; a card alone in a row; pictures without a size |
| `headings alt label id lang landmark` | the document as a screen reader has it |
| `link meta data` | addresses and parts that are not there, pages nobody can come to; the head; structured data |
| `weight unused` | heavy pages and pictures; rules no page has a use for |

It does not follow links to other sites, press anything, or say whether a page is beautiful or true. The focus is judged by
the sheet's rules, not by giving it.

`mend(site)` gives `{ built, did }`: sizes on pictures, language, viewport, charset, canonical, zooming, tabindex, links past
redirects, unused rules. What needs a choice, such as an alt or a colour, it leaves.

`compare(before, after, { widths, sides, dir })` says page by page how much looks different, where, and which words came and
went; each view has a `sheet` with both side by side, and with `dir` they are PNG files.

`serve(make, { port, watch })` shows a site at `http://127.0.0.1` while it is made, to this machine alone. Pages reload when
`update()` is called or something in the folder `watch` changes, and show the error when the site cannot be made.

| File | What |
|------|------|
| `site.js`, `layouts.js`, `sections.js`, `feeds.js` | building: pages, their insides, what machines read |
| `markdown.js`, `html.js`, `images.js`, `client.js` | text, markup, pictures, the two scripts |
| `design.js`, `color.js`, `style.js`, `sheet.js` | the look, the one sheet, sheets read and pruned |
| `events.js`, `words.js`, `answers.js` | dates and calendars, the layouts' words by language, what forms send |
| `folder.js`, `serve.js`, `mend.js`, `compare.js`, `watch.js` | the disk, the server, mending, comparing, looking again |
| `judge/` | `frame.js` lays out, `look.js` sees, `read.js` reads, `place.js` names, `index.js` reports |

Examples: `examples/bakery.js`, `manual.js`, `personal.js`, `club.js` (two languages, events, a form); `examples/make.js` judges
them and writes them to the temporary folder. Tests: `tests/test_site.js`, `tests/test_judge.js`, `tests/test_club.js`.
