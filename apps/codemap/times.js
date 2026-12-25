// times.js — how long tests take, from the logs of those who ran them: tests/run_tests.sh of bro,
// scripts/validate.sh of broworkshop, and ctest.
//
// run_tests.sh writes the seconds of a test only when several run at once, and then only of one that took two
// seconds or failed; one without them in such a log took less. A log of tests one after another says no times.

const KEPT = 7;
const median = (v) => { const s = v.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

/** A log as { tests: Map of name -> { seconds, under, failed } }: `seconds` null where it does not say, `under` that it was less. */
export function parseLog(text) {
    const tests = new Map(), put = (name, more) => tests.set(name, { seconds: null, under: false, failed: false, ...tests.get(name), ...more });
    let timed = false;
    for (const row of String(text).replace(/\x1b\[[\d;]*m/g, '').split(/\r?\n/)) {
        let m;
        if ((m = /^\s{2}\.\.\s{2,}(\S+)\s{2}(\d+(?:\.\d+)?)s(\s+\(failed\))?/.exec(row))) { timed = true; put(m[1], { seconds: Number(m[2]), ...(m[3] ? { failed: true } : {}) }); } else if ((m = /^\s{2}(PASS|FAIL)\s{2,}(\S+)(?:\s+\(TIMEOUT after (\d+)s\))?/.exec(row))) put(m[2], { failed: m[1] === 'FAIL', ...(m[3] ? { seconds: Number(m[3]) } : {}) });
        else if ((m = /^(PASS|FAIL|TIMEOUT)\s+(\w+)\s+(\S+)\s+(\d+)s\b/.exec(row))) put(m[3], { seconds: Number(m[4]), failed: m[1] !== 'PASS' }); else if ((m = /^\s*\d+\/\d+ Test\s+#\d+:\s+(\S+)\s+\.*\s*(\**\w[\w ]*?)\s+(\d+(?:\.\d+)?) sec/.exec(row))) put(m[1], { seconds: Number(m[3]), failed: !/Passed/.test(m[2]) });
    }
    if (timed) for (const t of tests.values()) if (t.seconds === null) { t.seconds = 2; t.under = true; }
    return { tests };
}

export class Times {
    /** `kept` is what data() gave before: name -> [[seconds, under, failed], ...], the newest first. */
    constructor(kept = {}) { this.tests = new Map(Object.entries(kept.tests || {})); this.seen = new Set(kept.seen || []); this.logs = 0; }
    /** Takes a log in; the newest has to come last. `key` says which it is, so that none counts twice. Answers how many tests it had. */
    add(text, key = '') {
        if (key && this.seen.has(key)) return 0;
        const { tests } = parseLog(text);
        if (!tests.size) return 0;
        if (key) this.seen.add(key);
        this.logs++;
        for (const [name, t] of tests) { const had = this.tests.get(name) || []; had.unshift([t.seconds, t.under ? 1 : 0, t.failed ? 1 : 0]); this.tests.set(name, had.slice(0, KEPT)); }
        return tests.size;
    }
    data() { return { tests: Object.fromEntries(this.tests), seen: [...this.seen].slice(-200) }; }

    /** How long a test takes: { seconds, under, failed }, `failed` when it did the last time; `seconds` null when nobody knows. */
    of(name) {
        const list = this.tests.get(name);
        if (!list) return { seconds: null, under: false, failed: false };
        const known = list.filter((t) => t[0] !== null), long = known.filter((t) => !t[1]), some = long.length * 2 >= known.length ? long : known;
        return { seconds: some.length ? median(some.map((t) => t[0])) : null, under: !!some.length && some !== long, failed: !!list[0][2] };
    }
    get size() { return this.tests.size; }
}

/** Seconds in words: `under 2 s`, `12 s`, `3 min`. */
export function lasting({ seconds, under }) { return seconds === null ? 'time unknown' : under ? `under ${seconds} s` : seconds >= 100 ? `${Math.round(seconds / 60)} min` : `${seconds < 10 ? Number(seconds.toFixed(1)) : Math.round(seconds)} s`; }
