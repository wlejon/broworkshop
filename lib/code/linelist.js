// linelist.js — one value a line, for a million lines, with sums over runs of them.
//
// A list in chunks of about a thousand. Lines go in and out of the middle
// cheaply, and each chunk keeps the sum of its values (made when it is asked
// for), so "how many rows are above this line" and "which line is at this row"
// step over chunks and not over lines.
//
//   const rows = new LineList({ zero: 0, of: (v) => v, add: (a, b) => a + b });
//   rows.reset(1000000, 1);  rows.splice(5, 1, [1, 1]);  rows.before(500);

const CHUNK = 1024;

export class LineList {
    /** `of(value)` is a value's part in the sum, `add` joins two parts in order, `zero` is no lines. */
    constructor({ zero = 0, of = () => 0, add = (a, b) => a + b } = {}) {
        this.zero = zero;
        this.of = of;
        this.add = add;
        this.chunks = [];
        this.length = 0;
        this.at = 0;        // the chunk found last, and its first line
        this.base = 0;
    }

    reset(length, value) {
        this.chunks = [];
        this.length = length;
        this.at = this.base = 0;
        for (let n = length; n > 0; n -= CHUNK) this.chunks.push({ items: new Array(Math.min(n, CHUNK)).fill(value), sum: undefined });
    }

    // The chunk that holds a line, from the one found last.
    find(line) {
        const { chunks } = this;
        let at = Math.min(this.at, chunks.length - 1), base = at === this.at ? this.base : 0;
        if (at !== this.at) at = 0;
        while (at > 0 && line < base) base -= chunks[--at].items.length;
        while (at < chunks.length - 1 && line >= base + chunks[at].items.length) base += chunks[at++].items.length;
        this.at = at;
        this.base = base;
        return chunks[at];
    }

    get(line) {
        return line >= 0 && line < this.length ? this.find(line).items[line - this.base] : undefined;
    }

    set(line, value) {
        if (line < 0 || line >= this.length) return;
        const chunk = this.find(line);
        chunk.items[line - this.base] = value;
        chunk.sum = undefined;
    }

    /** Take `remove` lines out at `line` and put `items` in their place. */
    splice(line, remove, items) {
        remove = Math.min(remove, this.length - line);
        this.length += items.length - remove;
        if (!this.chunks.length) this.chunks.push({ items: [], sum: undefined });
        this.find(line);
        const first = this.at;
        const start = line - this.base;
        let left = remove, k = first;
        const head = this.chunks[first].items;
        // What the first chunk keeps after the cut, or later chunks do.
        let tail = head.slice(start + left);
        left -= Math.min(left, head.length - start);
        while (left > 0 && ++k < this.chunks.length) {
            const c = this.chunks[k].items;
            if (c.length > left) tail = c.slice(left);
            left -= Math.min(left, c.length);
        }
        const kept = head.slice(0, start);
        const all = kept.length + items.length + tail.length;
        const made = [];
        if (all <= CHUNK * 2) {
            const whole = kept.concat(items, tail);
            if (whole.length) made.push({ items: whole, sum: undefined });
        } else {
            const whole = kept.concat(items, tail);
            for (let i = 0; i < whole.length; i += CHUNK) made.push({ items: whole.slice(i, i + CHUNK), sum: undefined });
        }
        this.chunks.splice(first, k - first + 1, ...made);
        this.at = this.base = 0;
    }

    sumOf(chunk) {
        if (chunk.sum === undefined) {
            let sum = this.zero;
            for (const v of chunk.items) sum = this.add(sum, this.of(v));
            chunk.sum = sum;
        }
        return chunk.sum;
    }

    /** The sum over the lines before `line`. */
    before(line) {
        let sum = this.zero, base = 0;
        for (const chunk of this.chunks) {
            if (line >= base + chunk.items.length) {
                sum = this.add(sum, this.sumOf(chunk));
                base += chunk.items.length;
                continue;
            }
            for (let i = 0; i < line - base; i++) sum = this.add(sum, this.of(chunk.items[i]));
            break;
        }
        return sum;
    }

    get total() { return this.before(this.length); }

    /**
     * Going back from the line before `from`: the first line where `has(acc, sum
     * of the line)` is true, as { line, acc }. `acc` goes on as step(acc, sum);
     * the same questions asked of a chunk's sum pass over it whole.
     */
    seekBack(from, acc, has, step) {
        let base = this.length;
        for (let c = this.chunks.length - 1; c >= 0; c--) {
            const chunk = this.chunks[c], n = chunk.items.length;
            base -= n;
            if (base >= from) continue;
            if (base + n <= from && !has(acc, this.sumOf(chunk))) { acc = step(acc, this.sumOf(chunk)); continue; }
            for (let i = Math.min(n, from - base) - 1; i >= 0; i--) {
                const part = this.of(chunk.items[i]);
                if (has(acc, part)) return { line: base + i, acc };
                acc = step(acc, part);
            }
        }
        return null;
    }

    /**
     * The first line at or after `from` where `test(sum before it, value)` is
     * true, as { line, sum }, or null. `skip(sum, chunkSum)` true passes over a
     * whole chunk. `limit` ends the search after that many lines.
     */
    seek(from, start, test, skip, limit = Infinity) {
        let sum = start, base = 0;
        for (const chunk of this.chunks) {
            const n = chunk.items.length;
            if (base + n <= from) { base += n; continue; }
            if (base - from > limit) return null;
            if (base >= from && skip(sum, this.sumOf(chunk))) {
                sum = this.add(sum, this.sumOf(chunk));
                base += n;
                continue;
            }
            for (let i = Math.max(0, from - base); i < n; i++) {
                if (test(sum, chunk.items[i])) return { line: base + i, sum };
                sum = this.add(sum, this.of(chunk.items[i]));
            }
            base += n;
        }
        return null;
    }
}
