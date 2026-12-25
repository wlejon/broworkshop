// asks.js — questions about code in plain words, and their answers as data and as text.
// ask.js puts them from a command line, agent.js from a running app.

import { isTest } from '/lib/diagram/from-code/sources.js';
import { breaksOf, wayTo } from './breaks.js';
import { explain, explainText } from './explain.js';
import { ago } from './history.js';
import { circlesText, overviewText, touchText } from './report.js';

export const QUESTIONS = [
    'what uses X', 'what does X use', 'what does a change to X touch', 'which tests reach X', 'path from A to B', 'circles',
    'what changes with X', 'what changes together', 'what changes most', 'explain X', 'where is X', 'overview',
];
/** Each kind of question: how it is put, the first that fits being meant. `git` says that its answer needs the commits. */
const FORMS = [
    ['touch', /^(?:what (?:does|do|would|could|will|can) (?:a |any )?changes? (?:to|of|in) (.+?) (?:touch|break|affect|reach|change)(?:es)?|what breaks (?:if|when) (?:i change )?(.+?)(?: changes)?|(?:touch|touches|impact of|reach of) (.+))$/i, true],
    ['tests', /^(?:(?:which|what) tests? (?:reach|reaches|cover|covers|use|uses|test|to run for|should i run for|are there for) (.+)|tests? (?:for|of) (.+))$/i],
    ['path', /^(?:(?:what is )?(?:the |a )?(?:shortest )?(?:path|way|route) (?:from|between) (.+?) (?:to|and) (.+)|how does (.+?) (?:reach|get to|lead to|come to|depend on|use|call) (.+))$/i],
    ['uses', /^(?:(?:what|who|which \w+) (?:uses?|calls?|imports?|includes?|links?|needs?|depends? on|leans? on) (.+)|(?:uses|users|callers) of (.+)|where is (.+) used)$/i],
    ['needs', /^(?:what (?:does|do) (.+?) (?:use|call|import|include|link|need|depend on|lean on|link to)|what is used by (.+)|needs of (.+))$/i],
    ['circles', /^(?:(?:what |which |are there |show |list )?(?:the |any )?(?:import |include )?(?:circles?|cycles?)(?: (?:of|in) (?:the )?(?:imports|includes))?(?: are there)?|circular (?:imports|includes|dependencies))$/i],
    ['pairs', /^(?:(?:what|which files) (?:is |are )?changes?d? together|files that (?:are )?changed? together)$/i, true],
    ['together', /^(?:(?:what|which files) (?:is |are |gets? )?changes?d? (?:together )?with (.+)|files changed with (.+))$/i, true],
    ['most', /^(?:(?:(?:what|which files?) (?:is |are |has |have )?(?:been )?(?:changes?d? (?:the )?(?:most|often)|(?:the )?most(?:[- ]often)?[- ]changed))|(?:the )?most[- ]changed(?: files)?)(?: in (.+))?$/i, true],
    ['overview', /^(?:overview|summary|what is here|what is this|explain)$/i],
    ['explain', /^(?:explain|describe|tell me about|what is(?: in)?)(?: (?:the )?(?:folder|file))? (.+)$/i, true],
    ['where', /^(?:where is|find|locate|which file has) (.+)$/i],
];

/** What a question means: { kind, names, git }; throws with the forms there are when it is none. */
export function meant(question) {
    const q = question.trim().replace(/\s+/g, ' ').replace(/[?.!]+$/, '');
    for (const [kind, form, git = false] of FORMS) { const m = form.exec(q); if (m) return { kind, git, names: m.slice(1).filter((n) => n !== undefined).map((n) => n.replace(/^(?:the )?(?:file|folder|function|class|method|target|table) (?=\S)/i, '').replace(/^["'`]|["'`]$/g, '').replace(/\(\)$/, '')) }; }
    throw new Error(`"${question}" is no question that is understood here. There are: ${QUESTIONS.join('; ')}`);
}

const named = (s) => ({ id: s.id, kind: s.kind, at: `${s.file}${s.kind === 'folder' ? '' : `:${s.line}`}` });
const place = (l) => ({ id: l.id, at: `${l.file}:${l.line}`, what: l.what, count: l.count });
/** A thing by its name, or a folder. */
function thing(atlas, name) { const f = atlas.folder(name); if (f && !atlas.src.has(name)) return f; try { return atlas.one(name); } catch (e) { if (f) return f; const w = atlas.tests ? null : quiet(() => atlas.whole.one(name)); if (w) return w; throw e; } }
const quiet = (make) => { try { return make(); } catch { return null; } };

/** What is joined to a thing from outside: to a folder by the imports of its files. */
function joined(atlas, s, way) {
    const book = s.kind !== 'folder' && isTest(s.file) ? atlas.whole : atlas;
    if (s.kind !== 'folder') return book[way](s).map(place);
    const own = (id) => id.startsWith(`${s.id}/`), [at, other] = way === 'uses' ? ['to', 'from'] : ['from', 'to'], out = new Map();
    for (const l of atlas.importing) if (own(l[at]) && !own(l[other])) { const had = out.get(l[other]); if (had) had.count++; else out.set(l[other], { id: l[other], at: `${l.from}:${l.line}`, what: 'imports', count: 1 }); }
    return [...out.values()].sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : 1));
}
/** The shortest way between two things, each step with where it is written: calls between functions, imports between files. */
function between(atlas, a, b) {
    const flat = (s) => s.kind === 'folder' || s.kind === 'file', files = flat(a) || flat(b), picture = files ? 'modules' : a.kind === 'target' ? 'targets' : a.picture === 'tables' ? 'tables' : 'calls';
    const ends = (s) => { if (picture === 'modules' && !flat(s)) return new Set([s.file]); return null; }, links = picture === 'modules' ? atlas.graph.links : picture === 'calls' ? atlas.calling.concat(atlas.classy.links) : atlas.linksOf(picture);
    // A folder or a class is all that is in it: one step of no length joins them.
    const within = (s) => { const own = ends(s); return (id) => (own ? own.has(id) : id === s.id || ((s.kind === 'folder' || s.picture === 'classes') && id.startsWith(`${s.id}/`))); }, from = within(a), to = within(b), all = links.map((l) => ({ ...l, from: from(l.from) ? '\0from' : to(l.from) ? '\0to' : l.from, to: to(l.to) ? '\0to' : from(l.to) ? '\0from' : l.to, old: l }));
    const steps = (way) => way && way.slice(1).map((id, i) => { const l = all.find((q) => q.from === way[i] && q.to === id).old, p = atlas.placeOf(picture, l.from); return { from: l.from, to: l.to, at: `${l.file || (p ? p.file : l.from)}:${l.line || (p ? p.line : 1)}`, what: l.kind || 'call' }; });
    const there = steps(wayTo('\0from', '\0to', all));
    return { steps: there || [], back: there ? [] : steps(wayTo('\0to', '\0from', all)) || [] };
}

const LONG = 60;
const list = (rows, say, most = LONG) => [...rows.slice(0, most).map((r) => `- ${say(r)}`), ...(rows.length > most ? [`- and ${rows.length - most} more`] : [])];
const joins = (l) => `${l.id} (${l.at})${l.what ? ` ${l.what}` : ''}${l.count > 1 ? ` x${l.count}` : ''}`;
const steps = (l) => l.map((s) => `- ${s.from} -> ${s.to} (${s.at}) ${s.what}`);

/** The answer to a question: { question, kind, ...data, text }. `history` may be null; what needs it says so. */
export function answer(atlas, question, history = null) {
    const { kind, names } = meant(question), out = { question, kind }, say = (rows) => `${rows.join('\n')}\n`, need = () => { if (!history) throw new Error('This folder is in no git repository, or git could not be asked'); return history; };
    const here = (p) => atlas.src.has(p);
    if (kind === 'uses' || kind === 'needs') {
        const s = thing(atlas, names[0]), links = joined(atlas, s, kind);
        return { ...out, of: named(s), links, text: say([`# ${kind === 'uses' ? `What uses ${s.id}` : `What ${s.id} uses`}`, '', `${named(s).at}, a ${s.kind}. ${links.length ? `${links.length} in all:` : kind === 'uses' ? 'Nothing here uses it, as far as the code says.' : 'It uses nothing of here, as far as the code says.'}`, ...list(links, joins, 200)]) };
    }
    if (kind === 'touch' || kind === 'tests') {
        const s = thing(atlas, names[0]), t = atlas.touch(s), targets = atlas.targetsOf([...t.tests, ...(isTest(s.file) ? [s.file] : [])]).map((q) => ({ name: q.name, files: q.files })), together = history && kind === 'touch' ? history.together(s.kind === 'folder' ? atlas.among(s.id) : [s.file]).filter((k) => here(k.path)).slice(0, 12) : [];
        const data = { ...out, of: named(s), tests: t.tests, targets, text: '' }, run = targets.length ? ['', 'Built into these targets of CMake:', ...list(targets, (q) => `${q.name}: ${q.files.join(', ')}`)] : [];
        if (kind === 'tests') return { ...data, text: say([`# Tests that reach ${s.id}`, '', ...(t.tests.length ? list(t.tests, (f) => f, 200) : ['None, as far as the code says.']), ...run]) };
        return { ...data, files: t.files, reached: t.rows.map((r) => ({ id: r.id, at: `${r.file}:${r.line}`, distance: r.distance, via: r.via })), together, text: `${touchText(t, together)}${run.length ? say(run) : ''}` };
    }
    if (kind === 'path') {
        const a = thing(atlas, names[0]), b = thing(atlas, names[1]), way = between(atlas, a, b);
        return { ...out, from: named(a), to: named(b), ...way, text: say([`# From ${a.id} to ${b.id}`, '', ...(way.steps.length ? steps(way.steps) : [`No way leads from the one to the other, as far as the code says.${way.back.length ? ' The other way round there is one:' : ''}`, ...steps(way.back)])]) };
    }
    if (kind === 'circles') { const c = breaksOf(atlas); return { ...out, circles: c, text: say(circlesText(c)) }; }
    if (kind === 'together') {
        const s = thing(atlas, names[0]), files = need().together(s.kind === 'folder' ? atlas.among(s.id) : [s.file]).filter((t) => here(t.path));
        return { ...out, of: named(s), files, text: say([`# Changed with ${s.kind === 'folder' ? s.id : s.file}`, '', ...(files.length ? list(files, (t) => `${t.path}: ${t.both} of ${t.of} commits`) : ['No file more than once.'])]) };
    }
    if (kind === 'pairs') {
        const code = new Set(atlas.whole.among('')), linked = new Set(atlas.whole.graph.links.flatMap((l) => [`${l.from}\n${l.to}`, `${l.to}\n${l.from}`])), pairs = need().pairs((p) => code.has(p)).map((p) => ({ ...p, joined: linked.has(`${p.a}\n${p.b}`) }));
        return { ...out, pairs, text: say(['# Files that are changed together', '', ...(pairs.length ? list(pairs, (p) => `${p.a} and ${p.b}: ${p.both} commits, ${Math.round(p.share * 100)}% of those of the one${p.joined ? '' : ', though neither imports the other'}`) : ['None often enough to say so.'])]) };
    }
    if (kind === 'most') {
        const s = names[0] ? thing(atlas, names[0]) : null, some = new Set(atlas.whole.among(s ? s.id : '')), files = need().most((p) => some.has(p), 30);
        return { ...out, files, text: say([`# Changed most${s ? ` in ${s.id}` : ''}`, '', ...list(files, (f) => `${f.path}: ${f.count} commits, the last ${ago(f.last, history.now)}`)]) };
    }
    if (kind === 'explain') {
        // A function or class is told of by its place and what is joined to it, a folder or file by a page.
        const s = names[0] === '.' ? { id: '', kind: 'folder' } : thing(atlas, names[0]);
        if (s.kind === 'folder' || s.kind === 'file') { const e = explain(isTest(s.id) || isTest(`${s.id}/x`) ? atlas.whole : atlas, s.id, history); return { ...out, ...e, kind, what: e.kind, text: explainText(e) }; }
        const uses = joined(atlas, s, 'uses'), needs = joined(atlas, s, 'needs');
        return { ...out, of: named(s), uses, needs, text: say([`# ${s.id}`, '', `${s.file}:${s.line}, a ${s.kind}${s.picture === 'calls' || s.picture === 'classes' ? ` of ${atlas.span(s)} lines` : ''}.`, '', 'Used by:', ...(uses.length ? list(uses, joins) : ['- nothing here']), '', 'Uses:', ...(needs.length ? list(needs, joins) : ['- nothing here'])]) };
    }
    if (kind === 'where') {
        const found = atlas.whole.find(names[0], { limit: 20 }).map((s) => ({ name: s.of ? `${s.of}.${s.name}` : s.name, ...named(s) }));
        return { ...out, found, text: say(found.length ? list(found, (f) => `${f.name}, ${f.kind}, ${f.at}`) : [`Nothing here is called "${names[0]}"`]) };
    }
    const o = atlas.overview();
    return { ...out, overview: o, text: overviewText(o) };
}
