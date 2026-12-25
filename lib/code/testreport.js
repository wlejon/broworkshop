// testreport.js — what a test runner or a compiler printed, as failures with the lines
// they are at. It knows no runner by name: a failure is a line that looks like the head
// of one, and its places are the file:line that follow it. Printed forms of bro's own
// tests, pytest, go, cargo, node, jest, ctest, gcc, clang, msvc and tsc are read.

const ESCAPES = /\x1b\[[0-9;?]*[A-Za-z]/g;
const LOG = /^\[[^\]]*\] \[(?:INFO|WARN|ERROR|DEBUG)\] ?|^\[(?:INFO|WARN|ERROR)\] ?/;

// How the head of a failure looks: the first group is its name, the second a message.
const HEADS = [
    /^\s*FAILED (\S+::\S+)(?: - (.*))?$/,
    /^\s*FAIL(?:ED)?:? +([^:\s][^:]*)(?::\s*(.*))?$/,
    /^\s*--- FAIL: (\S+)/,
    /^\s*not ok \d+(?: - |\s+)(.+)/,
    /^\s*[●✕✖×]\s+(.+)/,
    /^\s*\d+(?:\/\d+)? (?:Test\s+#\d+: |- )(\S+).*(?:\(Failed\)|\*\*\*(?:Failed|Exception|Timeout))/,
    /^---- (\S+) (?:stdout|stderr) ----/,
    /^_{3,} (\S.*?) _{3,}$/,
];
const PROBLEM = /^\s*(.+?)(?::(\d+)(?::(\d+))?|\((\d+)(?:,(\d+))?\))\s*(?::|-)\s*(?:fatal |internal compiler )?(error|warning)\b\s*:?\s*(.*)$/i;
const PLACE = /((?:[A-Za-z]:)?[^\s:()"'<>|*?]*[\w)-]\.[A-Za-z]\w{0,9})(?::(\d+)(?::(\d+))?|\((\d+)(?:,(\d+))?\)|", line (\d+))/g;
const PASSED = /(\d+)\/(\d+) passed|(\d+) passed|(\d+) tests? passed|test result: \w+\. (\d+) passed/i;
const FAILED = /(\d+) (?:tests? )?failed/i;
const MOST = 200;

const number = (...all) => Number(all.find((n) => n !== undefined)) || 0;

/** The file:line places in a line of print: [{ file, line, column }]. */
export function placesIn(text) {
    const out = [];
    for (const m of text.matchAll(PLACE)) out.push({ file: m[1], line: number(m[2], m[4], m[6]), column: number(m[3], m[5]) });
    return out;
}

/**
 * { passed, failed, failures: [{ name, message, places }], problems: [{ file, line, column,
 * severity, message }] }. `passed` and `failed` are what it said, null where it did not. A
 * failure's `message` is its head and what follows it, up to 12 lines.
 */
export function readReport(text) {
    const failures = [], problems = [];
    let passed = null, failed = null, now = null, room = 0;
    for (const raw of text.replace(ESCAPES, '').split(/\r?\n/)) {
        const line = raw.replace(LOG, '');
        const p = PASSED.exec(line), f = FAILED.exec(line);
        if (p) {
            passed = number(p[1], p[3], p[4], p[5]);
            if (p[2] !== undefined) failed = Number(p[2]) - passed;
        }
        if (f) failed = Number(f[1]);
        const problem = PROBLEM.exec(line);
        if (problem && /[\w)]\.\w+$/.test(problem[1])) {
            if (problems.length < MOST) problems.push({ file: problem[1], line: number(problem[2], problem[4]), column: number(problem[3], problem[5]), severity: problem[6].toLowerCase(), message: problem[7] });
            continue;
        }
        const head = HEADS.map((re) => re.exec(line)).find(Boolean);
        if (head && failures.length < MOST) {
            const name = head[1].trim();
            // Runners name a failure again in their summary.
            now = failures.find((x) => x.name === name || name.endsWith('::' + x.name));
            if (!now) failures.push(now = { name, message: '', places: [] });
            if (head[2] && !now.message) now.message = head[2];
            room = 12;
            now.places.push(...placesIn(line).filter((x) => x.line));
            continue;
        }
        if (!now) continue;
        // One that passed ends what is said of the one that did not.
        if (/^\s*(?:ok\b|PASS|✓|✔)/.test(line)) { now = null; continue; }
        now.places.push(...placesIn(line).filter((x) => x.line));
        if (line.trim() && room-- > 0) now.message += (now.message ? '\n' : '') + line;
    }
    for (const x of failures) { const seen = new Set(); x.places = x.places.filter((q) => { const k = `${q.file}:${q.line}`; return !seen.has(k) && seen.add(k); }).slice(0, 20); }
    return { passed, failed, failures, problems };
}
