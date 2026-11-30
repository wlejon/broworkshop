// DOM Lab — the matchMedia & @media, border-image and Compression Streams tabs.
//
//   scripts/validate.sh demos/dom-lab
//
// Everything here is MEASURED, because all three features are easy to
// fake-pass:
//
//   - A media query that "returned a boolean" proves nothing. So every query is
//     cross-checked against the cascade's own answer for the same query, and
//     the listener counts are asserted per registration KIND after a known
//     number of flips.
//   - A border-image that "rendered" proves nothing. So the fixture's nine
//     regions are nine distinct flat colours and a painted probe box is
//     sampled with getPixel() at nine contracted coordinates.
//   - A compressor that "round-tripped" proves nothing (identity round-trips
//     too). So the output must be strictly smaller for compressible input,
//     strictly NOT smaller for noise, byte-identical after decompression, and
//     carry the right container bytes on the wire.

// The panel modules are imported directly, never main.js: importing the entry
// module would boot the app a second time.
import {
    mqState, evaluateAll, resetListeners, abortListeners, removePlainListener,
    removeCaptureListenerWrongly, removeCaptureListenerProperly,
    setScheme, darkQuery, LISTENER_QUERY, listenerMql,
} from '/app/mediaquery.js';
import { biState, longhandsFor, refreshLonghands, applyLive, LONGHANDS } from '/app/borderimage.js';
import {
    compress, decompress, roundTripPiped, bytesEqual, inspectContainer,
    compressibleBytes, incompressibleBytes, unicodeBytes,
    loadCompressed, runBench, probeErrors, demoStorage, FORMATS,
} from '/app/compression.js';
import { q as $, text as readText, clickOn, frames, shot } from '/lib/kit/test.js';

// Known viewport, so the border-image probe coordinates and every width query
// have a fixed answer.
resize(1600, 1000);
advanceTime(64);
flush();

// =============================================================================
// 1. matchMedia / MediaQueryList / @media
// =============================================================================

clickOn('#tabs [data-tab="media"]');

// ── matchMedia and the cascade agree, query by query ───────────────────────
//
// Both columns are recomputed at three different viewport sizes. The agreement
// has to hold at every one of them, not just the boot size, because a stale
// cache on either side would only show up after a change.

for (const [w, h] of [[1600, 1000], [700, 900], [1100, 700]]) {
    resize(w, h);
    flush();
    const { agreements, disagreements } = evaluateAll();
    assert(disagreements === 0,
        `at ${w}x${h}: matchMedia and @media disagree on ${disagreements} queries`);
    assert(agreements === 9,
        `at ${w}x${h}: 9 queries have a CSS counterpart to compare, got ${agreements}`);
}

// ── the actual truth values, at a known size ───────────────────────────────
//
// Agreement alone would be satisfied by both sides being wrong identically, so
// pin the answers too.

resize(1600, 1000);
flush();
evaluateAll();

const q = (s) => matchMedia(s).matches;
assert(q('(min-width: 800px)') === true, '1600px wide matches min-width:800px');
assert(q('(max-width: 700px)') === false, 'and does not match max-width:700px');
assert(q('(min-width: 1700px)') === false, 'nor min-width:1700px');
assert(q('(orientation: landscape)') === true, '1600x1000 is landscape');
assert(q('(orientation: portrait)') === false, 'and not portrait');
assert(q('(400px <= width <= 1200px)') === false, 'range syntax excludes 1600');
assert(q('(400px <= width <= 1800px)') === true, 'range syntax includes 1600');
assert(q('(width > 500px)') === true, 'range comparison syntax works');
assert(q('screen and (min-width: 500px)') === true, 'media type + feature');
assert(q('print') === false, 'bro is a screen, never print');
assert(q('all') === true, 'media type "all" matches');
assert(q('complete garbage') === false, 'a garbage query is false, not a throw');
assert(q('(min-width: 3000px), (orientation: landscape)') === true,
    'comma-separated query list is any-of');
assert(q('not all') === false, '"not all" is false');
assert(q('not print') === true, '"not print" is true on a screen');

// .media reflects the input string, trimmed; "" becomes "all".
assert(matchMedia('  (min-width: 640px)  ').media === '(min-width: 640px)',
    'media is trimmed, got "' + matchMedia('  (min-width: 640px)  ').media + '"');
assert(matchMedia('').media === 'all', 'an empty query reports media "all"');
assert(matchMedia('complete garbage').media === 'complete garbage',
    'a garbage query still reflects its input string (no "not all" normalisation)');

// ── .matches is live: correct BEFORE the change event lands ────────────────

{
    const narrow = matchMedia('(max-width: 800px)');
    assert(narrow.matches === false, 'narrow query false at 1600px');
    resize(600, 900);
    assert(narrow.matches === true, '.matches is live — true immediately after resize()');
    resize(1600, 1000);
    assert(narrow.matches === false, 'and back to false');
    flush();
}

// ── listener counts per registration kind, after a known number of flips ───
//
// The tab's six listeners all watch (min-width: 900px). Driving the viewport
// across that boundary N times must fire each one a predictable number of
// times, and the numbers differ per kind — which is the whole experiment.

const mql = listenerMql;
assert(mql.media === LISTENER_QUERY, 'the listener list watches ' + LISTENER_QUERY);

// Re-arm from a known state at a WIDE viewport, so the first flip below is
// wide→narrow. The re-arm is necessary rather than tidy: the {once} listener
// installed at boot was already consumed by the resizes above, and a consumed
// once-listener cannot demonstrate that it fires exactly once.
resize(1600, 1000);
flush();
const mql2 = resetListeners();
flush();
assert(mql2.media === LISTENER_QUERY, 'the re-armed list watches ' + LISTENER_QUERY);
assert(mql2.matches === true, 'listener query matches at 1600px');

// Flip 1: wide → narrow.
resize(700, 900);
flush();
assert(mql2.matches === false, 'listener query stopped matching at 700px');
assert(mqState.plainFires === 1, 'plain listener fired once, got ' + mqState.plainFires);
assert(mqState.onceFires === 1, 'once listener fired, got ' + mqState.onceFires);
assert(mqState.captureFires === 1, 'capture listener fired once, got ' + mqState.captureFires);
assert(mqState.signalFires === 1, 'signal listener fired once, got ' + mqState.signalFires);
assert(mqState.legacyFires === 1, 'addListener alias fired once, got ' + mqState.legacyFires);
assert(mqState.onchangeFires === 1, 'onchange fired once, got ' + mqState.onchangeFires);

// The event payload's shape, checked once on a real delivery.
{
    const ev = mqState.lastEvent;
    assert(ev !== null, 'the app captured the change event');
    assert(ev.type === 'change', 'event.type is "change", got ' + ev.type);
    assert(ev.matches === false, 'event.matches carries the flip value, got ' + ev.matches);
    assert(ev.media === LISTENER_QUERY, 'event.media is the query, got ' + ev.media);
    assert(ev.targetIsMql === true, 'event.target is the MediaQueryList');
    assert(ev.currentTargetIsMql === true, 'event.currentTarget is the MediaQueryList');
}

// A resize that does NOT cross the boundary must fire nothing.
resize(600, 900);
flush();
assert(mqState.plainFires === 1,
    'a resize that does not flip .matches fires nothing, got ' + mqState.plainFires);

// Flip 2: narrow → wide. `once` must NOT fire again; everything else must.
resize(1600, 1000);
flush();
assert(mql2.matches === true, 'back to matching');
assert(mqState.plainFires === 2, 'plain fired twice, got ' + mqState.plainFires);
assert(mqState.onceFires === 1,
    'ONCE listener still at 1 after a second flip, got ' + mqState.onceFires);
assert(mqState.captureFires === 2, 'capture fired twice, got ' + mqState.captureFires);
assert(mqState.signalFires === 2, 'signal fired twice, got ' + mqState.signalFires);
assert(mqState.legacyFires === 2, 'legacy fired twice, got ' + mqState.legacyFires);
assert(mqState.onchangeFires === 2, 'onchange fired twice, got ' + mqState.onchangeFires);

// Duplicate registration de-duplicates: installListeners() added onPlain twice,
// so if that were broken plain would now read 4 against capture's 2.
assert(mqState.plainFires === mqState.captureFires,
    `registering the same function twice registers it ONCE: plain ${mqState.plainFires} ` +
    `vs capture ${mqState.captureFires}`);

// ── AbortSignal removes the listener ───────────────────────────────────────

abortListeners();
resize(700, 900);
flush();
assert(mqState.signalFires === 2,
    'after abort() the signal listener is detached, got ' + mqState.signalFires);
assert(mqState.plainFires === 3,
    'while the others keep firing, got plain ' + mqState.plainFires);

// ── removeEventListener identity includes the capture flag ─────────────────

removeCaptureListenerWrongly();     // no capture flag — must NOT remove
resize(1600, 1000);
flush();
assert(mqState.captureFires === 4,
    'removeEventListener without {capture:true} does NOT remove a capture listener, got ' +
    mqState.captureFires);

removeCaptureListenerProperly();    // with the flag — must remove
resize(700, 900);
flush();
assert(mqState.captureFires === 4,
    'removeEventListener with {capture:true} removed it, got ' + mqState.captureFires);
assert(mqState.plainFires === 5, 'the plain listener is unaffected, got ' + mqState.plainFires);

removePlainListener();
const plainAtRemoval = mqState.plainFires;
resize(1600, 1000);
flush();
assert(mqState.plainFires === plainAtRemoval,
    'removeEventListener detached the plain listener, got ' + mqState.plainFires);
assert(mqState.legacyFires > 0, 'the legacy listener is still attached');

// ── a listener-less list still evaluates ───────────────────────────────────

{
    let dropped = matchMedia('(min-width: 1000px)');
    assert(dropped.matches === true, 'a fresh list evaluates immediately');
    dropped = null;   // no listeners: eligible for GC, and that is fine
    assert(matchMedia('(min-width: 1000px)').matches === true,
        'a new list for the same query agrees');
}

// ── prefers-color-scheme flips through the setting, and CSS follows ────────

{
    const dark = darkQuery();
    let schemeFires = 0;
    let lastSchemeEv = null;
    dark.addEventListener('change', (ev) => { schemeFires++; lastSchemeEv = ev; });

    setScheme('light');
    flush(); advanceTime(16); flush();
    assert(dark.matches === false, 'colorScheme light → dark query false');
    // The cascade must agree: style.css has a real @media
    // (prefers-color-scheme: dark) probe rule.
    assert(getComputedStyle(document.getElementById('mqProbeDark')).order === '0',
        'the @media dark probe is off in light mode');

    const firesBeforeDark = schemeFires;
    setScheme('dark');
    flush(); advanceTime(16); flush();
    assert(dark.matches === true, 'colorScheme dark → dark query true');
    assert(getComputedStyle(document.getElementById('mqProbeDark')).order === '1',
        'and the @media dark probe turned on — matchMedia and the cascade agree on scheme too');
    assert(schemeFires === firesBeforeDark + 1,
        `the scheme flip fired change exactly once, got ${schemeFires - firesBeforeDark}`);
    assert(lastSchemeEv.matches === true, 'the scheme change event carried matches:true');
    assert(lastSchemeEv.media === '(prefers-color-scheme: dark)',
        'and the right media string, got ' + lastSchemeEv.media);

    // The whole page moved, not just a probe: the light-mode override in
    // style.css sets the kit's colours, so body's computed background differs.
    const darkBg = getComputedStyle(document.body).backgroundColor;
    setScheme('light');
    flush(); advanceTime(16); flush();
    const lightBg = getComputedStyle(document.body).backgroundColor;
    assert(darkBg !== lightBg,
        `the @media scheme rule restyles the document: dark ${darkBg} vs light ${lightBg}`);

    setScheme('system');
    flush(); advanceTime(16); flush();
}

// A non-function assigned to onchange silently CLEARS rather than throwing.
{
    const list = matchMedia('(min-width: 1200px)');
    let fired = 0;
    list.onchange = () => { fired++; };
    list.onchange = undefined;   // documented: clears, does not throw
    resize(700, 900); flush();
    resize(1600, 1000); flush();
    assert(fired === 0, 'assigning a non-function to onchange unsubscribes, got ' + fired);
}

resize(1600, 1000);
flush();
console.log('  ✓ matchMedia / @media');

// =============================================================================
// 2. CSS border-image
// =============================================================================

clickOn('#tabs [data-tab="border-image"]');

// ── the shorthand expands into all five longhands ──────────────────────────

refreshLonghands();

{
    const lh = longhandsFor('biStretch');
    assert(lh, 'the stretch sample exists');
    for (const prop of LONGHANDS) {
        assert(lh[prop] !== undefined && lh[prop] !== '',
            `shorthand produced ${prop}, got "${lh[prop]}"`);
    }
    assert(lh['border-image-source'].indexOf('nine.png') >= 0,
        'source longhand names the image, got ' + lh['border-image-source']);
    assert(lh['border-image-slice'].indexOf('16') >= 0,
        'slice longhand is 16, got ' + lh['border-image-slice']);
    assert(lh['border-image-width'].indexOf('24px') >= 0,
        'width longhand is 24px, got ' + lh['border-image-width']);
    assert(lh['border-image-repeat'].indexOf('stretch') >= 0,
        'repeat longhand is stretch, got ' + lh['border-image-repeat']);
}

// The slash slots: slice / width / outset, in that order.
{
    const lh = longhandsFor('biOutset');
    assert(lh['border-image-width'].indexOf('20px') >= 0,
        'second slash slot is the WIDTH, got ' + lh['border-image-width']);
    assert(lh['border-image-outset'].indexOf('8px') >= 0,
        'third slash slot is the OUTSET, got ' + lh['border-image-outset']);
}

// `fill` belongs to the slice component wherever it appears in the shorthand.
{
    const filled = longhandsFor('biFill');
    assert(filled['border-image-slice'].indexOf('fill') >= 0,
        '`fill` attached to border-image-slice, got ' + filled['border-image-slice']);
    const unfilled = longhandsFor('biStretch');
    assert(unfilled['border-image-slice'].indexOf('fill') < 0,
        'and is absent when not written, got ' + unfilled['border-image-slice']);
}

// Two-value repeat: horizontal then vertical.
{
    const lh = longhandsFor('biMixedRepeat');
    assert(lh['border-image-repeat'].indexOf('round') >= 0 &&
           lh['border-image-repeat'].indexOf('space') >= 0,
        'both repeat keywords survived, got ' + lh['border-image-repeat']);
}

// Four-value border-image-width in top/right/bottom/left order.
{
    const lh = longhandsFor('biAsymmetric');
    for (const v of ['40px', '12px', '8px', '28px']) {
        assert(lh['border-image-width'].indexOf(v) >= 0,
            `asymmetric width kept ${v}, got ` + lh['border-image-width']);
    }
}

// A gradient source parses as a source (it is just not painted per-region).
{
    const lh = longhandsFor('biGradient');
    assert(lh['border-image-source'].indexOf('gradient') >= 0,
        'a gradient parses into border-image-source, got ' + lh['border-image-source']);
}

// The live control rebuilds a valid shorthand.
{
    const css = applyLive();
    assert(css.indexOf('border-image') < 0, 'applyLive returns the value, not the declaration');
    const lh = longhandsFor('biLiveBox');
    assert(lh['border-image-source'].indexOf('nine.png') >= 0,
        'the live box took the generated source, got ' + lh['border-image-source']);
}

assert(biState.expansions >= 10,
    'at least 10 samples expanded to a real source, got ' + biState.expansions);

// ── the PAINTER: nine known pixels, nine known slices ──────────────────────
//
// The probe is a 200x120 box at (400,400) with 24px borders and
// `border-image: url(nine.png) 16 fill / 24px / 0 stretch`, fixed above the
// page. The fixture's nine 16x16 regions are nine distinct flat colours, so
// each read names exactly which slice the painter placed at that coordinate.
// This is the only assertion in the file that tests the RENDERER rather than
// the cascade. Contracted points:
//   corners   tl(410,410) tr(590,410) bl(410,506) br(590,506)
//   edges     tc(500,410) bc(500,506) ml(410,460) mr(590,460)
//   middle    mc(500,460)           (only painted because of `fill`)

const probe = document.createElement('div');
probe.id = 'biProbe';
probe.style.cssText = 'position: fixed; left: 400px; top: 400px; width: 200px; height: 120px; ' +
    'z-index: 9999; border: 24px solid transparent; background: transparent; ' +
    'border-image: url(/app/assets/nine.png) 16 fill / 24px / 0 stretch;';
document.body.appendChild(probe);
advanceTime(64);
flush();
waitForImages();
advanceTime(64);
flush();

const REGION = {
    tl: [255, 32, 32],   tc: [255, 176, 32],  tr: [248, 240, 48],
    ml: [32, 200, 96],   mc: [40, 44, 60],    mr: [48, 168, 255],
    bl: [128, 64, 224],  bc: [232, 48, 200],  br: [255, 255, 255],
};

// getPixel() takes document coordinates (docs/headless.md), the same space as
// getBoundingClientRect with the page unscrolled, so the probe's contracted
// coordinates are read directly. Confirm the contract before relying on it.
{
    const r = probe.getBoundingClientRect();
    assert(r.left === 400 && r.top === 400 && r.width === 200 && r.height === 120,
        `the probe sits at its contracted rect, got ${r.left},${r.top} ${r.width}x${r.height}`);
}

// Nearest-neighbour sampling plus GL readback means an exact match is the
// expectation, but a small tolerance keeps the test about "which slice" rather
// than about colour-space arithmetic.
function assertPixel(x, y, region, what) {
    const p = getPixel(x, y);
    const [r, g, b] = REGION[region];
    const dist = Math.abs(p.r - r) + Math.abs(p.g - g) + Math.abs(p.b - b);
    assert(dist <= 24,
        `border-image ${what} at (${x},${y}): got rgb(${p.r},${p.g},${p.b}), ` +
        `expected the "${region}" slice rgb(${r},${g},${b})`);
}

assertPixel(410, 410, 'tl', 'top-left corner');
assertPixel(590, 410, 'tr', 'top-right corner');
assertPixel(410, 506, 'bl', 'bottom-left corner');
assertPixel(590, 506, 'br', 'bottom-right corner');
assertPixel(500, 410, 'tc', 'top edge');
assertPixel(500, 506, 'bc', 'bottom edge');
assertPixel(410, 460, 'ml', 'left edge');
assertPixel(590, 460, 'mr', 'right edge');
// `fill` is what makes the middle region paint at all — without it this pixel
// would show whatever is behind the box.
assertPixel(500, 460, 'mc', 'middle region (only painted because of `fill`)');

// The corners are NOT all the same colour — which is what makes the eight reads
// above independent evidence rather than one fact restated.
{
    const at = (x, y) => getPixel(x, y);
    const corners = [at(410, 410), at(590, 410), at(410, 506), at(590, 506)];
    const keys = corners.map((p) => `${p.r},${p.g},${p.b}`);
    assert(new Set(keys).size === 4,
        'the four corners painted four DIFFERENT slices: ' + keys.join(' | '));
}

probe.remove();
flush();
console.log('  ✓ CSS border-image');

// =============================================================================
// 3. CompressionStream / DecompressionStream
// =============================================================================

clickOn('#tabs [data-tab="compression"]');

assert(typeof CompressionStream === 'function', 'CompressionStream is a constructor');
assert(typeof DecompressionStream === 'function', 'DecompressionStream is a constructor');
{
    const cs = new CompressionStream('gzip');
    assert(cs.readable instanceof ReadableStream, 'cs.readable is a ReadableStream');
    assert(cs.writable instanceof WritableStream, 'cs.writable is a WritableStream');
}

// ── round-trip is byte-identical AND the compressed form is smaller ────────
//
// Round-trip alone would pass for an identity transform, so both halves are
// required: exact bytes back, and strictly fewer bytes in between.

const text = compressibleBytes(64 * 1024);

for (const format of FORMATS) {
    const packed = await compress(text, format);
    const back = await decompress(packed.bytes, format);

    assert(bytesEqual(back.bytes, text),
        `${format}: round-trip is byte-identical (${back.bytes.length} vs ${text.length})`);
    assert(packed.bytes.length < text.length,
        `${format}: compressed form is SMALLER — ${packed.bytes.length} < ${text.length}`);
    // Repetitive English through DEFLATE should be well under 10%; anything
    // near 100% would mean the codec stored rather than compressed.
    assert(packed.bytes.length < text.length * 0.1,
        `${format}: repetitive text compressed hard — ratio ` +
        (packed.bytes.length / text.length).toFixed(4));
}

// ── the three formats are genuinely different on the wire ──────────────────

{
    const gz = (await compress(text, 'gzip')).bytes;
    const zl = (await compress(text, 'deflate')).bytes;
    const raw = (await compress(text, 'deflate-raw')).bytes;

    const gzi = inspectContainer(gz, 'gzip');
    assert(gzi.gzipMagic, `gzip starts 1f 8b, got ${gz[0].toString(16)} ${gz[1].toString(16)}`);
    assert(gzi.deflateMethod, 'gzip CM byte is 8 (deflate), got ' + gz[2]);
    assert(gzi.isize === text.length,
        `gzip ISIZE footer is the uncompressed length: ${gzi.isize} vs ${text.length}`);

    const zli = inspectContainer(zl, 'deflate');
    assert(zli.cm === 8, 'zlib CM nibble is 8 (deflate), got ' + zli.cm);
    assert(zli.zlibHeaderValid,
        `zlib CMF/FLG is a multiple of 31, got ${(zl[0] << 8) | zl[1]}`);

    assert(!(raw[0] === 0x1f && raw[1] === 0x8b), 'deflate-raw has no gzip magic');
    assert(!(((raw[0] << 8) | raw[1]) % 31 === 0 && (raw[0] & 0x0f) === 8),
        'deflate-raw has no zlib header either');

    // Raw is the smallest: no container overhead. gzip carries the most.
    assert(raw.length < zl.length,
        `deflate-raw < deflate (no zlib header): ${raw.length} vs ${zl.length}`);
    assert(zl.length < gz.length,
        `deflate < gzip (smaller container): ${zl.length} vs ${gz.length}`);
    assert(gz.length - raw.length >= 12,
        'the gzip container costs at least its 10-byte header + footer, got ' +
        (gz.length - raw.length));
}

// ── incompressible input must NOT shrink ───────────────────────────────────
//
// The other half of the compression claim: a real codec cannot beat entropy,
// and one that reported a win on random bytes would be lying.

{
    const noise = incompressibleBytes(256 * 1024);
    const packed = await compress(noise, 'gzip', 4096);
    const back = await decompress(packed.bytes, 'gzip', 4096);

    assert(bytesEqual(back.bytes, noise), 'noise round-trips byte-identically');
    assert(packed.bytes.length >= noise.length,
        `random bytes do NOT compress: ${packed.bytes.length} vs ${noise.length}`);
    assert(packed.bytes.length < noise.length * 1.01,
        'and the stored-block overhead is under 1%, got ' +
        ((packed.bytes.length / noise.length - 1) * 100).toFixed(3) + '%');

    // Multi-chunk in BOTH directions — this is what makes it a stream test.
    assert(packed.chunkCount > 1,
        'compressing 256 KB emitted multiple chunks, got ' + packed.chunkCount);
    assert(back.chunkCount > 1,
        'decompressing emitted multiple chunks too, got ' + back.chunkCount);
}

// ── chunk boundaries do not corrupt multi-byte data ────────────────────────
//
// Writing UTF-8 in pieces that split codepoints is the classic way to break a
// naive streaming codec, so the input is deliberately astral-plane text.

{
    const uni = unicodeBytes();
    for (const size of [1, 7, 1024]) {
        const round = await roundTripPiped(uni, 'deflate', size);
        assert(bytesEqual(round.bytes, uni),
            `chained compress|>decompress with ${size}-byte writes is exact ` +
            `(${round.bytes.length} vs ${uni.length})`);
    }
    // The decoded text really is the original, not just equal-length bytes.
    const round = await roundTripPiped(uni, 'gzip', 64);
    assert(new TextDecoder().decode(round.bytes) === new TextDecoder().decode(uni),
        'astral-plane text survives a 64-byte-chunked gzip pipeline');
}

// ── empty input is valid ───────────────────────────────────────────────────

{
    const empty = new Uint8Array(0);
    for (const format of FORMATS) {
        const packed = await compress(empty, format);
        assert(packed.bytes.length > 0,
            `${format} of empty input still emits a container, got ${packed.bytes.length} bytes`);
        const back = await decompress(packed.bytes, format);
        assert(back.bytes.length === 0,
            `${format} empty round-trip is empty, got ${back.bytes.length}`);
    }
}

// ── cross-format decoding must fail, not silently succeed ──────────────────

{
    const gz = (await compress(text, 'gzip')).bytes;
    let threw = null;
    try { await decompress(gz, 'deflate-raw'); } catch (e) { threw = e; }
    assert(threw !== null, 'gzip bytes fed to a deflate-raw decoder must error');
}

// ── the error surface, driven through the tab's own prober ─────────────────

{
    const results = await probeErrors();
    for (const r of results) {
        assert(r.threw === true, `error case "${r.case}" rejected as it must`);
    }
    // Unknown formats specifically must be TypeError at CONSTRUCTION.
    const ctorCases = results.filter((r) => r.case.indexOf('Stream("') >= 0);
    assert(ctorCases.length === 8, 'eight bad-format constructor cases, got ' + ctorCases.length);
    for (const r of ctorCases) {
        assert(r.isTypeError, `${r.case} threw a TypeError, got ${r.name}`);
    }
}

// ── the tab's bench and storage demo, end to end ───────────────────────────

{
    const runs = await runBench();
    assert(runs.length === 5, 'the bench ran 5 payloads, got ' + runs.length);
    assert(runs.every((r) => r.ok), 'every bench run round-tripped byte-identically');
    const textRuns = runs.filter((r) => r.label.indexOf('repetitive') >= 0);
    assert(textRuns.length === 3, 'the repetitive payload ran in all 3 formats');
    assert(textRuns.every((r) => r.ratio < 0.1), 'and compressed hard in all 3');
    const noiseRun = runs.find((r) => r.label.indexOf('noise') >= 0);
    assert(noiseRun.ratio >= 1, 'while the noise payload did not shrink, ratio ' + noiseRun.ratio);
    assert(noiseRun.chunksOut > 1, 'and came out in multiple chunks');
}

{
    const s = await demoStorage();
    assert(s.ok, 'the compressed-localStorage round-trip returned the exact string');
    assert(s.packedBytes < s.rawBytes,
        `gzip shrank the note: ${s.packedBytes} < ${s.rawBytes}`);
    // base64 gives back a third of what gzip saved — worth asserting so the
    // tab's claim about it is verified rather than asserted in prose.
    assert(s.storedChars > s.packedBytes,
        `base64 inflates the stored form: ${s.storedChars} > ${s.packedBytes}`);
    assert(s.storedChars < s.rawBytes,
        `but it is still a net win over storing raw: ${s.storedChars} < ${s.rawBytes}`);
    assert(await loadCompressed('pl.missing.key') === null,
        'loading a missing key returns null rather than throwing');
}

console.log('  ✓ Compression Streams');

// =============================================================================
// 4. The UI: readouts reflect the same state
// =============================================================================

{
    frames(6);
    assert(readText('#mqDisagree') === '0', 'disagreement counter reads 0');
    assert(readText('#mqAgree') === String(mqState.agreements), 'agreement counter matches state');
    assert(/×/.test(readText('#mqViewport')), 'viewport chip filled: ' + readText('#mqViewport'));
    assert(document.querySelectorAll('#mqTable .mq-row').length === 11, 'one table row per query');
    assert(document.querySelectorAll('#biGrid .bi-cell').length === biState.samples.length,
        'one border-image card per sample');
    assert(document.querySelectorAll('#cmpTable .cmp-row').length >= 6, 'bench rows rendered under the header');
    assert(readText('#cmpAvailable') === 'available', 'compression availability readout');
    shot('compression');
    clickOn('#tabs [data-tab="border-image"]');
    frames(2);
    shot('border-image');
    clickOn('#tabs [data-tab="media"]');
    frames(2);
    shot('media');
}

assert(mqState.disagreements === 0, 'no matchMedia/@media disagreement accumulated');

localStorage.removeItem('pl.note');
setScheme('system');
resize(1600, 1000);
flush();

console.log('dom-lab platform tabs: all assertions passed');
