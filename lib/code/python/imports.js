// imports.js — the imports of a Python file against what it uses: those that nothing needs go, those that are
// missing come, each beside its like: what comes with Python, what is installed, what is of the folder.

import { doubt, line, lineStart, nameOfFile, refuse } from '../js/refactor.js';
import { cutLines } from '../reader/base.js';
import { isPython, moduleFile, moduleFor, plannedPython, STANDARD } from './project.js';
import { BUILTINS } from './read.js';

// Where names come from that are mostly imported by themselves.
const FROM = {};
for (const row of `abc: ABC abstractmethod
argparse: ArgumentParser Namespace
collections: defaultdict OrderedDict Counter deque namedtuple ChainMap
concurrent.futures: ThreadPoolExecutor ProcessPoolExecutor as_completed
contextlib: contextmanager asynccontextmanager suppress nullcontext closing
copy: deepcopy
dataclasses: dataclass field asdict astuple is_dataclass
datetime: timedelta timezone
decimal: Decimal
enum: Enum IntEnum StrEnum Flag IntFlag
fractions: Fraction
functools: partial lru_cache cached_property wraps reduce singledispatch total_ordering cmp_to_key
io: StringIO BytesIO
itertools: chain product permutations combinations groupby islice zip_longest accumulate starmap takewhile dropwhile
operator: itemgetter attrgetter
pathlib: Path PurePath PurePosixPath
textwrap: dedent
types: SimpleNamespace ModuleType TracebackType
typing: Any Optional Union Callable Iterable Iterator Sequence Mapping MutableMapping TypeVar Generic Protocol NamedTuple TypedDict Literal Final ClassVar cast overload TYPE_CHECKING Annotated NoReturn Generator Awaitable AsyncIterator Type List Dict Tuple Set FrozenSet Self TypeAlias
unittest.mock: MagicMock Mock patch AsyncMock
uuid: uuid4
urllib.parse: urlparse urlencode urljoin`.split('\n')) { const [module, names] = row.split(': '); for (const n of names.split(' ')) FROM[n] = module; }

const inside = (ranges, i) => ranges.some(([a, b]) => i >= a && i < b);

// The names of a file that some import has to give: { uses: Set of declarations, missing: Map name → token, chains: Map name → [paths] }.
function usedIn(m) {
    const uses = new Set(), missing = new Map(), chains = new Map(), add = (t, name = t.value, more = '') => {
        const decl = m.lookup(name, m.of[t.i]);
        if (!decl) { if (!missing.has(name)) missing.set(name, { t, attribute: more }); return; }
        if (decl.kind === 'import' || decl.scope.names.get(name).some((d) => d.kind === 'import')) for (const d of decl.scope.names.get(name)) uses.add(d);
        const path = [name];
        for (let k = t.i; m.v(k + 1) === '.' && m.word(k + 2); k += 2) path.push(m.v(k + 2));
        if (chains.has(name)) chains.get(name).push(path.join('.')); else chains.set(name, [path.join('.')]);
    };
    for (const t of m.t) {
        if (t.type === 'word' && !m.reserved.has(t.value)) { const q = m.meaning(t); if (q.how === 'name') add(t, t.value, m.v(t.i + 1) === '.' ? m.v(t.i + 2) : ''); else if (q.how === 'declares' && q.decl.again) add(t); }
        // A type may be written as a string, and `__all__` names what is given on.
        if (t.type === 'string' && (m.noted(t.i) || (m.v(t.i - 1) === '(' && m.v(t.i - 2) === 'cast'))) for (const w of t.value.replace(/^\w*["']+/, '').matchAll(/(?<![\w.])[A-Za-z_]\w*/g)) add(t, w[0]);
        if (m.all.includes(t.i)) { const list = m.top.names.get(t.value.replace(/^\w*["']+|["']+$/g, '')); for (const d of list || []) uses.add(d); }
    }
    return { uses, missing, chains };
}

const isUsed = (item, { uses, chains }) => {
    const { decl, im } = item;
    if (!uses.has(decl)) return false;
    // `import a.b` gives a: it is for a.b, when another import gives a too.
    if (!im.whole || item.as > 0 || !item.name.includes('.')) return true;
    const list = chains.get(decl.name) || [], others = decl.scope.names.get(decl.name).filter((d) => d !== decl && d.item);
    return !others.length || !list.length || list.some((c) => c === decl.name || `${c}.`.startsWith(`${item.name}.`) || `${item.name}.`.startsWith(`${c}.`));
};

/** The imports of a Python file: [{ module, name, as, line, file, uses }], `file` '' for what is not of the folder, `uses` how often. */
export async function importsOfPython(project, file) {
    const out = [];
    await plannedPython('', project, async (plan, files) => {
        const d = await files.open(file), { m } = d;
        for (const im of m.imports) for (const it of im.star ? [{ name: '*', as: -1 }] : im.names) out.push({ module: im.whole ? it.name : im.module, name: im.whole ? '' : it.name, as: it.as > 0 ? m.v(it.as) : '', line: line(d, m.t[im.a].start), file: moduleFile(project, d.file, im.whole ? it.name : im.module), uses: it.decl ? m.t.filter((t) => t.type === 'word' && t.value === it.decl.name && m.meaning(t).how === 'name' && m.lookup(t.value, m.of[t.i]) && m.lookup(t.value, m.of[t.i]).scope === it.decl.scope).length : null });
    });
    return out;
}

/** A plan that takes out the imports a Python file does not need and puts in those it lacks. */
export function tidyPython(project, file) {
    return plannedPython(`The imports of ${nameOfFile(file)}`, project, async (plan, files) => {
        const d = await files.open(file), { m, text } = d, used = usedIn(m), removed = [], added = [], say = (pos, why) => plan.unsure.push(doubt(d, pos, why));
        const comment = (im) => { const e = m.t[im.b - 1].end, nl = text.indexOf('\n', e); return m.comments.some((c) => c.start >= m.t[im.a].start && c.start <= (nl < 0 ? text.length : nl) && /\bnoqa\b|type:\s*ignore|pragma/.test(text.slice(c.start, c.end))); };

        // Whether another file has a name by way of this one.
        const passedOn = async (name) => { for (const f of project.having(name)) { if (!isPython(f) || project.key(f) === project.key(d.file)) continue; const x = await files.maybe(f); if (x && x.m.imports.some((im) => !im.whole && (im.star || im.names.some((n) => n.name === name)) && project.key(moduleFile(project, x.file, im.module)) === project.key(d.file))) return x; } return null; };

        // ── What goes ───────────────────────────────────────────────────────
        const had = new Set(), cut = [], package1 = /^__init__\.pyi?$/.test(nameOfFile(d.file));
        for (const im of m.imports) {
            if (im.module === '__future__' || !im.b) continue;
            const pos = m.t[im.a].start;
            if (im.star) { say(pos, 'what an import of * gives is not looked into'); continue; }
            const gone = [];
            for (const it of im.names) {
                const mark = `${m.scopes.indexOf(im.scope)} ${im.module} ${it.name} ${it.decl.name}`, twice = had.has(mark);
                had.add(mark);
                if (!twice && isUsed(it, used)) continue;
                if (comment(im) || (it.as > 0 && it.decl.name === it.name)) continue;
                if (inside(m.tries, im.a)) { if (!twice) say(pos, `${it.decl.name} is not used, but whether it can be imported is asked here`); continue; }
                if (!twice) {
                    if (package1) { say(pos, `${it.decl.name} is not used here: a package gives such names on`); continue; }
                    const x = await passedOn(it.decl.name);
                    if (x) { say(pos, `${it.decl.name} is not used here, but ${nameOfFile(x.file)} has it from this file`); continue; }
                    if (im.whole && moduleFile(project, d.file, it.name)) say(pos, `${it.name} is taken out: if it was there for what it does when it is imported, keep it`);
                }
                gone.push(it);
                removed.push(im.whole ? it.name : `${im.module}.${it.name}`);
            }
            if (gone.length) cut.push({ im, gone, whole: gone.length === im.names.length });
        }

        // ── What comes ──────────────────────────────────────────────────────
        const star = m.imports.some((im) => im.star), wanted = [];
        for (const [name, { t, attribute }] of star ? [] : used.missing) {
            if (BUILTINS.has(name) || name === '_') continue;
            const from = await origin(name, attribute, t);
            if (from) wanted.push({ ...from, name, t });
        }
        // Where a name comes from: as other files here have it, else from Python, else from the file that declares it.
        async function origin(name, attribute, t) {
            const votes = new Map(), having = project.having(name).filter((f) => isPython(f) && project.key(f) !== project.key(d.file)), defs = [];
            for (const f of having.slice(0, 60)) {
                const x = await files.maybe(f), decl = x && (x.m.top.names.get(name) || [])[0];
                if (!decl) continue;
                if (decl.kind !== 'import') { if (decl.scope === x.m.top && (decl.kind !== 'variable' || /^[A-Z_\d]+$/.test(name)) && decl.kind !== 'param') defs.push(x); continue; }
                const { item } = decl, target = moduleFile(project, x.file, item.im.whole ? item.name : item.im.module), key = JSON.stringify([target || (item.im.whole ? item.name : item.im.module), item.im.whole, item.name, item.as > 0]);
                if (!votes.has(key)) votes.set(key, { n: 0, item, target });
                votes.get(key).n++;
            }
            const sorted = [...votes.values()].sort((a, b) => b.n - a.n);
            if (sorted.length && (sorted.length === 1 || sorted[0].n > sorted[1].n)) {
                const { item, target } = sorted[0];
                if (target && project.key(target) === project.key(d.file)) return null;
                if (item.im.whole) return { module: item.name, whole: true, as: item.as > 0 ? name : '' };
                return { module: target ? moduleFor(project, d, target) : item.im.module, of: item.name, as: item.name !== name ? name : '', target };
            }
            if (attribute && STANDARD.has(name)) return { module: name, whole: true, as: '' };
            if (sorted.length || defs.length > 1) { say(t.start, `${name} may come from ${[...sorted.map((s) => s.item.im.module || s.item.name), ...defs.map((x) => nameOfFile(x.file))].slice(0, 4).join(' or ')}`); return null; }
            if (defs.length) return { module: moduleFor(project, d, defs[0].file), of: name, as: '', target: defs[0].file };
            if (FROM[name]) return { module: FROM[name], of: name, as: '' };
            say(t.start, `${name} is not declared, and where it comes from is not known`);
            return null;
        }

        // ── Writing it ──────────────────────────────────────────────────────
        const kindOf = (module, target) => (module === '__future__' ? 0 : STANDARD.has(module.split('.')[0]) ? 1 : module[0] === '.' ? 4 : target || moduleFile(project, d.file, module) ? 3 : 2);
        const stays = m.imports.filter((im) => im.scope === m.top && !inside(m.tries, im.a) && text.slice(lineStart(text, m.t[im.a].start), m.t[im.a].start) === '' && !cut.some((c) => c.im === im && c.whole)).map((im) => ({ im, module: im.whole ? im.names[0].name : im.module }));
        // Those above the first other code; an import further down is there for a reason.
        const near = [];
        for (const s of stays) { const last = near[near.length - 1]; if (last && line(d, m.t[s.im.a].start) - line(d, m.t[last.im.b - 1].end) > 12) break; near.push(s); }
        const endOf = (im) => { const nl = text.indexOf('\n', m.t[im.b - 1].end); return nl < 0 ? text.length : nl + 1; }, startOf = (im) => lineStart(text, m.t[im.a].start), puts = new Map();
        const into = new Map(), rows = new Map();
        for (const w of wanted) {
            const there = !w.whole && near.find((s) => !s.im.whole && s.module === w.module), key = w.whole ? `import ${w.module}${w.as ? ` as ${w.as}` : ''}` : w.module, said = w.as ? `${w.of} as ${w.as}` : w.of;
            if (there) { if (!into.has(there.im)) into.set(there.im, []); into.get(there.im).push(said); } else { if (!rows.has(key)) rows.set(key, { ...w, names: [] }); if (!w.whole) rows.get(key).names.push(said); }
            added.push(w.whole ? key : `from ${w.module} import ${said}`);
        }
        const byName = (a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1);
        // The list of an import written again where it is on one line, else what goes and comes one by one.
        for (const im of new Set([...cut.filter((c) => !c.whole).map((c) => c.im), ...into.keys()])) {
            const gone = (cut.find((c) => c.im === im) || { gone: [] }).gone, fresh = into.get(im) || [], kept = im.names.filter((n) => !gone.includes(n)), [first] = im.names, last = im.names[im.names.length - 1], a = m.t[first.a].start, b = m.t[last.b - 1].end, own = (n) => m.textOf(n.a, n.b);
            if (!text.slice(a, b).includes('\n')) { const list = kept.map(own), sorted = list.every((s, i) => !i || byName(list[i - 1], s) < 0); d.add(a, b, (sorted ? [...list, ...fresh].sort(byName) : [...list, ...fresh.sort(byName)]).join(', ')); continue; }
            for (const n of gone) { const i = im.names.indexOf(n), next = im.names[i + 1]; if (kept.some((k) => k.a > n.a)) d.add(m.t[n.a].start, m.t[next.a].start, ''); }
            const tail = kept[kept.length - 1];
            if (tail !== last) d.add(m.t[tail.b - 1].end, b, '');
            if (fresh.length) { const at = m.t[tail.b - 1].end, own1 = text.slice(lineStart(text, m.t[tail.a].start), m.t[tail.a].start), sep = own1.trim() ? ', ' : `,\n${own1}`; if (tail !== last) d.edits[d.edits.length - 1].text = fresh.sort(byName).map((f) => sep + f).join(''); else d.add(at, at, fresh.sort(byName).map((f) => sep + f).join('')); }
        }
        const put = (pos, row, kind, before = '', after = '') => { if (!puts.has(pos)) puts.set(pos, []); puts.get(pos).push({ row, kind, before, after }); };
        for (const [key, w] of [...rows].sort((a, b) => kindOf(a[1].module, a[1].target) - kindOf(b[1].module, b[1].target) || byName(a[1].module, b[1].module))) {
            const row = w.whole ? key : `from ${w.module} import ${w.names.sort(byName).join(', ')}`, kind = kindOf(w.module, w.target), group = near.filter((s) => kindOf(s.module) === kind);
            if (group.length) {
                // `import x` before or after `from x`, as it is done there; in the order of the names where they are in one.
                const like = group.filter((s) => s.im.whole === !!w.whole), of = like.length ? like : group, sorted = of.every((s, i) => !i || of[i - 1].module.toLowerCase() <= s.module.toLowerCase()), next = sorted && of.find((s) => s.module.toLowerCase() > w.module.toLowerCase());
                put(next ? startOf(next.im) : endOf(of[of.length - 1].im), row, kind);
                continue;
            }
            const above = near.filter((s) => kindOf(s.module) < kind).pop(), below = near.find((s) => kindOf(s.module) > kind);
            if (above) put(endOf(above.im), row, kind, '\n'); else if (below) put(startOf(below.im), row, kind, '', '\n'); else put(beginning(), row, kind, '', '\n\n');
        }
        // After what a file begins with: its comments and what it says of itself.
        function beginning() {
            const [first, second] = m.lines, alone = first && first.to - first.from === 1 && m.type(first.from) === 'string';
            if (alone) return second ? second.start : text.length;
            return first ? first.start : 0;
        }
        for (const [pos, list] of puts) {
            // One empty line round each group, however many are new in it.
            const { before } = list[0], { after } = list[list.length - 1], start = pos === text.length && pos && text[pos - 1] !== '\n' ? '\n' : '';
            d.add(pos, pos, `${start}${before}${list.map((x, i) => `${i && x.kind !== list[i - 1].kind ? '\n' : ''}${x.row}\n`).join('')}${after}`);
        }
        const ranges = [];
        for (const { im } of cut.filter((c) => c.whole)) {
            const a = m.t[im.a].start, b = m.t[im.b - 1].end, from = lineStart(text, a), indent = text.slice(from, a), k = m.lines.findIndex((l) => l.from <= im.a && l.to >= im.b), l = m.lines[k];
            if (indent.trim() || l.from !== im.a || l.to !== im.b) { const semi = m.v(im.b) === ';'; if (semi) d.add(a, m.t[im.b + 1] ? m.t[im.b + 1].start : m.t[im.b].end, ''); else if (m.v(im.a - 1) === ';') d.add(m.t[im.a - 1].start, b, ''); else d.add(a, b, 'pass'); continue; }
            // The only thing in its block.
            const gone = (j) => cut.some((c) => c.whole && m.lines[j] && c.im.a === m.lines[j].from);
            if (indent) {
                let x = k, y = k;
                while (x > 0 && m.lines[x - 1].indent >= l.indent && gone(x - 1)) x--;
                while (m.lines[y + 1] && m.lines[y + 1].indent >= l.indent && gone(y + 1)) y++;
                if (m.lines[x - 1] && m.lines[x - 1].indent < l.indent && (!m.lines[y + 1] || m.lines[y + 1].indent < l.indent)) { if (x === k) { d.add(a, b, 'pass'); continue; } }
            }
            const nl = text.indexOf('\n', b);
            ranges.push([from, nl < 0 ? text.length : nl + 1]);
        }
        cutLines(d, ranges);
        Object.assign(plan, { removed, added });
        if (!d.edits.length) refuse(plan.unsure.length ? `Nothing was changed; ${plan.unsure[0].why}` : 'Every import is used, and none is missing');
    });
}
