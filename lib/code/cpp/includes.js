// includes.js — the #includes of a C or C++ file against what it uses: those that nothing
// needs go, those that are missing come. It goes by names: a header counts as used when any name it declares
// is written in the file, so what is taken out is surely not used by its name.

import { doubt, line, lineStart, nameOfFile, refuse, Refusal } from '../js/refactor.js';
import { CppFiles, HEADER, included, isCpp, plannedCpp, sourceOf } from './project.js';
import { isLocal, RESERVED } from './read.js';

// What the headers of the standard library are for; '*' where they declare more than can be listed.
const STD = {};
for (const row of `algorithm: all_of any_of none_of for_each find find_if find_if_not count count_if copy copy_if copy_n copy_backward move_backward fill fill_n transform generate remove remove_if replace replace_if unique reverse rotate shuffle sample partition stable_partition sort stable_sort partial_sort nth_element lower_bound upper_bound equal_range binary_search merge inplace_merge set_union set_intersection set_difference includes min max minmax min_element max_element minmax_element clamp equal lexicographical_compare is_sorted next_permutation prev_permutation make_heap push_heap pop_heap sort_heap ranges search mismatch adjacent_find swap_ranges
any: any any_cast make_any bad_any_cast
array: array to_array
atomic: atomic atomic_ref atomic_bool atomic_int atomic_uint atomic_flag atomic_thread_fence atomic_signal_fence memory_order memory_order_relaxed memory_order_acquire memory_order_release memory_order_acq_rel memory_order_seq_cst memory_order_consume
barrier: barrier
bit: bit_cast bit_ceil bit_floor bit_width countl_zero countl_one countr_zero countr_one popcount has_single_bit rotl rotr endian byteswap
bitset: bitset
cassert: assert
charconv: from_chars to_chars from_chars_result to_chars_result chars_format
chrono: chrono
cmath: abs fabs fmod fma fmax fmin exp exp2 expm1 log log10 log2 log1p pow sqrt cbrt hypot sin cos tan asin acos atan atan2 sinh cosh tanh ceil floor trunc round lround llround nearbyint rint lrint frexp ldexp modf copysign isfinite isinf isnan signbit lerp sqrtf sinf cosf tanf powf expf logf floorf ceilf roundf fabsf fmodf atan2f acosf asinf atanf tanhf INFINITY NAN HUGE_VAL M_PI remainder erf tgamma
compare: strong_ordering weak_ordering partial_ordering compare_three_way
concepts: same_as derived_from convertible_to integral floating_point invocable constructible_from
condition_variable: condition_variable condition_variable_any cv_status
coroutine: coroutine_handle coroutine_traits suspend_always suspend_never noop_coroutine
cstdarg: va_list va_start va_end va_arg va_copy
cstddef: size_t ptrdiff_t nullptr_t max_align_t byte offsetof
cstdint: int8_t int16_t int32_t int64_t uint8_t uint16_t uint32_t uint64_t intptr_t uintptr_t intmax_t uintmax_t INT8_MAX INT16_MAX INT32_MAX INT64_MAX INT32_MIN INT64_MIN INT16_MIN UINT8_MAX UINT16_MAX UINT32_MAX UINT64_MAX SIZE_MAX int_fast32_t uint_fast32_t UINT64_C INT64_C UINT32_C
cstdio: printf fprintf sprintf snprintf vsnprintf vfprintf puts putchar fputs fputc fgets fgetc fopen fclose fread fwrite fseek ftell fflush rewind remove rename FILE stdin stdout stderr perror scanf sscanf EOF SEEK_SET SEEK_END SEEK_CUR getchar popen pclose
cstdlib: malloc calloc realloc free exit abort _Exit atexit getenv system atoi atof strtol strtoul strtoll strtoull strtod strtof rand srand qsort EXIT_SUCCESS EXIT_FAILURE setenv unsetenv quick_exit div aligned_alloc
cstring: memcpy memmove memset memcmp memchr strlen strcpy strncpy strcat strncat strcmp strncmp strchr strrchr strstr strtok strerror strdup strspn strcspn
ctime: time clock tm time_t localtime gmtime strftime mktime difftime CLOCKS_PER_SEC timespec localtime_r gmtime_r
deque: deque
exception: exception exception_ptr current_exception rethrow_exception make_exception_ptr terminate set_terminate uncaught_exceptions
expected: expected unexpected bad_expected_access
filesystem: filesystem
format: format format_to format_to_n vformat formatter make_format_args format_string
forward_list: forward_list
fstream: ifstream ofstream fstream filebuf
functional: function hash bind reference_wrapper ref cref less greater less_equal greater_equal equal_to not_equal_to plus minus multiplies invoke not_fn move_only_function mem_fn placeholders identity
future: future promise async packaged_task shared_future launch future_status
initializer_list: initializer_list
iomanip: setw setfill setprecision put_time get_time quoted
iostream: cout cerr cin clog wcout
iterator: iterator_traits back_inserter front_inserter inserter istream_iterator ostream_iterator istreambuf_iterator ostreambuf_iterator make_move_iterator reverse_iterator make_reverse_iterator advance distance next prev size data ssize begin end rbegin rend cbegin cend empty
latch: latch
limits: numeric_limits
list: list
map: map multimap
memory: unique_ptr shared_ptr weak_ptr make_unique make_shared allocator enable_shared_from_this static_pointer_cast dynamic_pointer_cast const_pointer_cast default_delete addressof align uninitialized_copy uninitialized_fill construct_at destroy_at destroy allocator_traits to_address
memory_resource: pmr
mutex: mutex recursive_mutex timed_mutex lock_guard unique_lock scoped_lock once_flag call_once lock defer_lock try_to_lock adopt_lock
new: bad_alloc nothrow launder align_val_t hardware_destructive_interference_size
numbers: numbers
numeric: accumulate iota reduce inner_product partial_sum gcd lcm midpoint transform_reduce adjacent_difference exclusive_scan inclusive_scan
optional: optional nullopt make_optional nullopt_t bad_optional_access
queue: queue priority_queue
random: mt19937 mt19937_64 random_device uniform_int_distribution uniform_real_distribution normal_distribution default_random_engine bernoulli_distribution discrete_distribution minstd_rand
ratio: ratio milli micro nano
regex: regex smatch cmatch regex_match regex_search regex_replace sregex_iterator regex_error
semaphore: counting_semaphore binary_semaphore
set: set multiset
shared_mutex: shared_mutex shared_lock shared_timed_mutex
source_location: source_location
span: span dynamic_extent as_bytes as_writable_bytes
sstream: stringstream ostringstream istringstream stringbuf
stack: stack
stdexcept: runtime_error logic_error invalid_argument out_of_range domain_error length_error range_error overflow_error underflow_error
stop_token: stop_token stop_source stop_callback
string: string wstring u8string u16string u32string basic_string to_string to_wstring stoi stol stoll stoul stoull stof stod getline char_traits string_literals literals
string_view: string_view wstring_view u8string_view basic_string_view string_view_literals literals
system_error: error_code error_category error_condition system_error system_category generic_category errc make_error_code
thread: thread jthread this_thread
tuple: tuple make_tuple tie get apply forward_as_tuple tuple_size tuple_element ignore
type_traits: is_same is_same_v is_base_of is_base_of_v enable_if enable_if_t decay decay_t remove_reference remove_reference_t remove_cv_t remove_cvref_t conditional conditional_t is_integral_v is_floating_point_v is_arithmetic_v is_enum_v is_pointer_v is_class_v is_trivially_copyable_v is_trivially_copyable is_void_v is_invocable_v is_invocable_r_v is_convertible_v is_constructible_v invoke_result_t underlying_type_t underlying_type make_unsigned_t make_signed_t true_type false_type integral_constant bool_constant void_t is_constant_evaluated add_const_t remove_pointer_t is_const_v is_signed_v is_unsigned_v is_array_v is_function_v is_standard_layout_v is_default_constructible_v is_move_constructible_v is_copy_constructible_v is_nothrow_move_constructible_v conjunction_v disjunction_v type_identity type_identity_t extent_v common_type_t is_lvalue_reference_v is_reference_v
typeindex: type_index
unordered_map: unordered_map unordered_multimap
unordered_set: unordered_set unordered_multiset
utility: move forward swap pair make_pair exchange declval index_sequence make_index_sequence integer_sequence index_sequence_for in_place in_place_t as_const cmp_less cmp_equal to_underlying unreachable piecewise_construct
variant: variant visit get get_if holds_alternative monostate variant_size_v variant_alternative_t bad_variant_access
vector: vector`.split('\n')) { const [name, list] = row.split(': '); STD[name] = new Set(list.split(' ')); }
// <stdint.h> is what <cstdint> is.
const C_HEADERS = { 'assert.h': 'cassert', 'math.h': 'cmath', 'stdarg.h': 'cstdarg', 'stddef.h': 'cstddef', 'stdint.h': 'cstdint', 'stdio.h': 'cstdio', 'stdlib.h': 'cstdlib', 'string.h': 'cstring', 'time.h': 'ctime' };
const standard = (source) => STD[C_HEADERS[source] || source] || null;
// <math.h> is the compiler's, also where the folder has a math.h of its own.
const meantBy = (project, file, i) => (i.angled && standard(i.source) ? '' : included(project, file, i.source));
// Names in several headers, or known through nearly any: not a reason to ask for one.
const LOOSE = new Set('get begin end size data swap move forward next prev empty literals string_literals hash remove abs min max lock search exchange size_t nullptr_t ref time div copy equal find count replace includes'.split(' '));

// The names a header gives to who includes it.
const given = (m) => new Set(m.decls.filter((c) => !isLocal(c) && c.scope.kind !== 'class' && !c.qualifier && c.kind !== 'namespace').map((c) => c.name));
// Every word of a file that may be of another one, with the first place of each.
function usedIn(d) {
    const { m } = d, out = new Map(), add = (name, pos) => { if (!RESERVED.has(name) && !out.has(name)) out.set(name, pos); };
    for (const t of m.t) if (t.type === 'word' && !/^(?:\.|->)$/.test(m.v(t.i - 1))) add(t.value, t.start);
    for (const x of m.directives) if (x.word !== 'include') for (const w of x.text.replace(/^#\s*\w+/, '').matchAll(/[A-Za-z_]\w*/g)) if (!(x.word === 'define' && !w.index)) add(w[0], x.start);
    return out;
}
const guarded = (m) => (m.directives[0] && m.directives[0].word === 'ifndef' && m.directives[1] && m.directives[1].word === 'define' ? 1 : 0);

/** The #includes of a file: [{ source, angled, file, line, uses }], `file` '' when it is not in the project, `uses` names of it that the file has, null when what it declares is not known. */
export async function includesOf(project, file) {
    const files = new CppFiles(project), d = await files.open(file), used = usedIn(d), out = [];
    for (const i of d.m.includes) {
        const target = meantBy(project, d.file, i), std = target ? null : standard(i.source), names = target ? given((await files.open(target)).m) : std;
        out.push({ source: i.source, angled: i.angled, file: target, line: line(d, i.start), uses: names ? [...names].filter((n) => used.has(n)) : null });
    }
    return out;
}

/**
 * A plan that takes out the #includes a file does not need and puts in those it lacks: what one that goes had passed on, and
 * what is used and comes from no header it has. `all` asks for a header for each thing that is used, also what comes by way of others.
 */
export function tidyIncludes(project, file, { all = false } = {}) {
    return plannedCpp(`The #includes of ${nameOfFile(file)}`, project, async (plan, files) => {
        const d = await files.open(file), { m, text } = d, used = usedIn(d), key = (f) => project.key(f), guard = guarded(m), stem = (f) => nameOfFile(f).replace(/\.\w+$/, '').toLowerCase();
        if (project.alone) refuse('Without an index of the folder what the headers declare is not known');
        const own = given(m), say = (i, why) => plan.unsure.push(doubt(d, i.start, why));

        // What a header passes on: itself and all that it includes.
        const open = async (f) => { try { return await files.open(f); } catch (e) { if (e instanceof Refusal) return null; throw e; } };
        const reached = async (first, seen = new Map(), std = new Set()) => {
            const queue = [first];
            while (queue.length && seen.size < 400) {
                const f = queue.shift();
                if (seen.has(key(f))) continue;
                const x = await open(f);
                seen.set(key(f), x);
                if (x) for (const i of x.m.includes) { const g = meantBy(project, x.file, i); if (g) queue.push(g); else std.add(C_HEADERS[i.source] || i.source); }
            }
            return { seen, std };
        };

        const list = [], had = new Set();
        for (const i of m.includes) {
            const target = meantBy(project, d.file, i), x = target ? await open(target) : null, names = x ? given(x.m) : target ? null : standard(i.source), k = target ? key(target) : i.source;
            const it = { i, target, x, names, stays: true, twice: had.has(k) };
            had.add(k);
            list.push(it);
            if (i.inside > guard) { if (names && ![...names].some((n) => used.has(n))) say(i, `inside an #if: nothing of ${i.source} is used by its name`); continue; }
            if (it.twice) { it.stays = false; continue; }
            if (!names || (target && stem(target) === stem(d.file))) continue;
            if ([...names].some((n) => used.has(n))) continue;
            // Operators and specialisations are used without being named.
            if (x && (!names.size || x.m.decls.some((c) => c.kind === 'operator') || /\btemplate\s*<\s*>/.test(x.text))) { say(i, `nothing of ${i.source} is used by its name, but it has things that are used without one`); continue; }
            it.stays = false;
        }
        const added = new Map(), kept = list.filter((it) => it.stays), gone = list.filter((it) => !it.stays && !it.twice);
        const direct = new Set(kept.flatMap((it) => (it.names ? [...it.names] : [])));
        const before = { seen: new Map(), std: new Set() }, after = { seen: new Map(), std: new Set() };
        for (const it of list) if (it.target) await reached(it.target, before.seen, before.std); else before.std.add(C_HEADERS[it.i.source] || it.i.source);
        for (const it of kept) if (it.target) await reached(it.target, after.seen, after.std); else after.std.add(C_HEADERS[it.i.source] || it.i.source);
        const passed = new Map();
        for (const [k, x] of before.seen) if (x) for (const n of given(x.m)) if (!passed.has(n) || after.seen.has(k)) passed.set(n, { x, still: after.seen.has(k) });
        const want = (k, it) => { if (!added.has(k)) added.set(k, { ...it, names: [] }); added.get(k).names.push(it.name); };

        // What a class that is known here has is meant by its name alone in its methods.
        const members = new Set([d, ...before.seen.values()].flatMap((x) => (x ? x.m.decls.filter((c) => c.scope.kind === 'class' || c.qualifier).map((c) => c.name) : [])));

        for (const [name, pos] of used) {
            if (own.has(name) || direct.has(name) || (m.top.names.has(name))) continue;
            const p = passed.get(name);
            if (p) { if ((!p.still || all) && key(p.x.file) !== key(d.file)) want(key(p.x.file), { file: p.x.file, name, pos }); continue; }
            const t = m.t.find((w) => w.start === pos), decl = t && m.lookup(name, pos);
            if (decl || !t) continue;
            const std = m.v(t.i - 1) === '::' && m.v(t.i - 2) === 'std';
            if (std) { const from = LOOSE.has(name) ? null : Object.keys(STD).find((h) => STD[h].has(name)); if (from && (all ? !list.some((it) => it.stays && (C_HEADERS[it.i.source] || it.i.source) === from) : !after.std.has(from))) want(`<${from}>`, { source: from, name, pos }); continue; }
            // Known in one header of the folder alone, and named as something that has to be declared.
            if (members.has(name)) continue;
            const having = project.having(name).filter((f) => HEADER.test(f) && key(f) !== key(d.file)), here = m.pathOf(m.scopeAt(pos)), at = [];
            // A word of half the folder is not looked into.
            if (having.length > 40) continue;
            for (const f of having) {
                const x = await open(f), c = x && x.m.decls.find((q) => q.name === name && !isLocal(q) && q.scope.kind !== 'class' && !q.qualifier && !q.forward && q.kind !== 'namespace');
                if (!c) continue;
                const o = x.m.ownerOf(c);
                if (!o.length || o.some((n) => here.includes(n) || used.has(n))) at.push(f);
            }
            if (at.length > 1) plan.unsure.push(doubt(d, pos, `${name} is declared in ${at.length} headers: ${at.slice(0, 4).map(nameOfFile).join(', ')}`));
            else if (at.length) want(key(at[0]), { file: at[0], name, pos });
        }

        // One line for each, beside its like.
        const lines = { true: [], false: [] }, there = new Set(kept.map((it) => it.i.source));
        for (const a of added.values()) { const source = a.file ? sourceOf(project, d, a.file, [d, ...[...after.seen.values()].filter(Boolean).slice(0, 40)]) : a.source; if (there.has(source)) continue; there.add(source); lines[!a.file].push({ text: `#include ${a.file ? `"${source}"` : `<${source}>`}`, a }); }
        for (const angled of [true, false]) {
            const fresh = lines[angled];
            if (!fresh.length) continue;
            const near = kept.map((it) => it.i).filter((i) => i.inside <= guard), like = near.filter((i) => i.angled === angled), last = like[like.length - 1] || near[near.length - 1], left = list.find((it) => !it.stays && it.i.angled === angled) || list.find((it) => !it.stays), rows = fresh.map((l) => l.text).sort().join('\n');
            // In the place of one that goes when no other is left.
            if (!like.length && left) { const at = lineStart(text, left.i.start); d.add(at, at, `${rows}\n`); } else if (last) { const nl = text.indexOf('\n', last.end), at = nl < 0 ? text.length : nl; d.add(at, at, `${like.length ? '\n' : '\n\n'}${rows}`); } else {
                const pragma = m.directives.find((x) => x.word === 'pragma' && /\bonce\b/.test(x.text)), top = pragma || (guard ? m.directives[1] : null), nl = top ? text.indexOf('\n', top.end) : 0, at = nl < 0 ? text.length : nl;
                d.add(at, at, top ? `\n\n${rows}` : `${rows}\n\n`);
            }
            for (const l of fresh) plan.unsure.push(doubt(d, l.a.pos, `${l.text} is added for ${l.a.names.slice(0, 5).join(', ')}`));
        }
        for (const it of list) if (!it.stays) { const a = lineStart(text, it.i.start), nl = text.indexOf('\n', it.i.end); d.add(a, nl < 0 ? text.length : nl + 1, ''); }
        // Who includes this header may have lived on what it passed on.
        if (gone.length && HEADER.test(d.file)) {
            const lost = new Map();
            for (const [k, x] of before.seen) if (x && !after.seen.has(k)) for (const n of given(x.m)) lost.set(n, x.file);
            for (const f of project.all()) {
                if (!isCpp(f) || key(f) === key(d.file)) continue;
                const x = await open(f);
                if (!x || !x.m.includes.some((i) => { const g = meantBy(project, x.file, i); return g && key(g) === key(d.file); })) continue;
                const { seen } = await reached(f, new Map([[key(d.file), null]])), w = [...usedIn(x)].find(([n]) => lost.has(n) && !seen.has(key(lost.get(n))) && !x.m.top.names.has(n));
                if (w) plan.unsure.push(doubt(x, w[1], `${w[0]} came here by way of ${nameOfFile(d.file)}, from ${nameOfFile(lost.get(w[0]))}`));
            }
        }
        Object.assign(plan, { removed: list.filter((it) => !it.stays).map((it) => it.i.source), added: [...lines.true, ...lines.false].map((l) => l.text.slice(9)) });
        if (project.left) plan.unsure.push({ file: '', line: 0, column: 0, text: '', why: `${project.left} files are not in the index` });
        if (!d.edits.length) refuse('Every #include is used, and none is missing that could be told');
    });
}
