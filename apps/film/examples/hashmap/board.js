// board.js — the board of "What a hash map does": dark, with one figure that grows from ten names to a thousand.

import { boardOf } from '/lib/film/explain/board.js';
import { bar, figure } from '/lib/figure/index.js';
import { looksInList, looksInMap } from './hash.js';

export const SOURCE = `
# What a hash map does

(2.6) Somewhere in this [list]list is Ada's number. You can read it from the [top]top, name by name.
    > list: row list "Ben" "Cleo" "Gus" "Eve" "Dan" "Ada"
    > top: mark list.0; mark list.1; mark list.2; mark list.3; mark list.4; mark list.5

(0.7) A hash map works out where [her]she is.
    > her: clear; mark; ada "Ada" amber

Her name goes into a [hash]hash function, and out comes a [sum]number: two hundred and sixty-two.
    > hash: hash "hash" blue pill; ada -> hash
    > sum: send ada -> hash; n "262"; hash -> n

There are only [four]four boxes. Divide by four, and [rest]two is left over.
    > four: row box 4
    > rest: r "2" amber circle; n -> r: rest of ÷ 4

So Ada goes into box [two]two, with her number.
    > two: clear but box ada; ada "Ada" "555 0142"; ada to box.2

(0.5) To [find]find her, do the same sum. It says two: you [look]open one box, not the whole list.
    > find: ask "Ada?" pill; hash "hash" blue pill; ask -> hash; r "2" amber circle; hash -> r
    > look: mark box.2 ask hash r

(0.5) [ben]Ben goes into one, and Cleo into [three]three. But [gus]Gus comes out as three [too]too.
    > ben: mark; clear but box; ben "Ben" "555 0117" blue; ben to box.1
    > three: cleo "Cleo" "555 0163" green; cleo to box.3
    > gus: gus "Gus" "555 0188" red
    > too: gus to box.3; mark box.3

That is a collision. They share the box, and you look at both.

(0.4) When the boxes fill up, the map [grows]grows, and works out every place [again]again.
    > grows: mark; row box 8
    > again: ada to box.6; ben to box.5; gus to box.7

(0.6) With [ten]ten names, all this hardly matters. With a [thousand]thousand, the list takes five hundred looks. The map takes one or two.
    > ten: clear; figure ten
    > thousand: figure ten becomes thousand
`;

const looks = (n) => (theme) => figure([{ way: 'list', looks: looksInList(n) }, { way: 'hash map', looks: looksInMap(n) }], {
    title: `Looks to find one of ${String(n).replace(/\B(?=(\d{3})+$)/g, ',')} names`, x: { value: 'looks', label: 'names looked at, on average', domain: [0, 600] }, y: { value: 'way', label: '' },
    // (Of a thousand it is 500.5; said and written as five hundred.)
    marks: [bar({ color: theme.base === 'dark' ? '#ffc94d' : '#d2452a', labels: (v) => (v < 100 ? v.toFixed(1) : String(Math.floor(v))) })], theme, size: { width: 1500, height: 640, text: 58 },
});

export const board = boardOf({ theme: 'slate', key: 'way', figures: { ten: looks(10), thousand: looks(1000) } });
export const draw = board.draw;
