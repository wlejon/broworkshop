// Curated bitvector synthesis challenges for CEGIS Forge.
// Each challenge starts from realistic buggy drafts that fail on subtle int32
// edge cases (signed overflow, odd truncation, negative inputs, boundary off-by-one)
// so BVSolver uncovers concrete counterexamples round-by-round before proving the repair.

export const CHALLENGES = [
    {
        id: 'midpoint',
        title: 'Overflow-Safe Midpoint',
        tag: 'int32 overflow',
        summary: 'Compute floor((a + b) / 2) without signed 32-bit addition overflow.',
        params: ['a', 'b'],
        domain: [0, 2000000000],
        bitWidth: 32,
        reference: '(a & b) + ((a ^ b) >> 1)',
        buggyNote: '(a + b) >> 1 overflows int32 when a + b > 2,147,483,647!',
        drafts: [
            {
                expr: '(a + b) >> 1',
                rationale: 'Naive average — overflows signed int32 when a + b exceeds INT32_MAX',
            },
            {
                expr: '(a >> 1) + (b >> 1)',
                rationale: 'Overflow-free split — drops carry bit when both a and b are odd',
            },
            {
                expr: '(a & b) + ((a ^ b) >> 1)',
                rationale: 'SWAR carry-save midpoint — exact & overflow-free across [0, 2e9]^2',
            },
        ],
        defaults: { a: 1500000000, b: 1800000000 },
        evalRef: (a, b) => ((a & b) + ((a ^ b) >> 1)) | 0,
        evalBuggy: (a, b) => (((a + b) | 0) >> 1) | 0,
    },
    {
        id: 'abs',
        title: 'Branchless abs(x)',
        tag: 'sign bit',
        summary: 'Compute exact absolute value over [-100,000, 100,000].',
        params: ['x'],
        domain: [-100000, 100000],
        bitWidth: 32,
        reference: 'x < 0 ? -x : x',
        buggyNote: 'Identity or zero-clamping drafts fail on negative inputs.',
        drafts: [
            {
                expr: 'x',
                rationale: 'Unpatched pass-through — negative inputs remain negative',
            },
            {
                expr: 'x < 0 ? 0 : x',
                rationale: 'ReLU clamp — zeroes out negative values instead of negating',
            },
            {
                expr: 'x < 0 ? -x : x',
                rationale: 'Verified piecewise negation over full signed domain',
            },
        ],
        defaults: { x: -42175 },
        evalRef: (x) => (x < 0 ? -x : x) | 0,
        evalBuggy: (x) => x | 0,
    },
    {
        id: 'max',
        title: 'Branchless max(a, b)',
        tag: 'comparison',
        summary: 'Return the larger of two signed integers in [-50,000, 50,000].',
        params: ['a', 'b'],
        domain: [-50000, 50000],
        bitWidth: 32,
        reference: 'a > b ? a : b',
        buggyNote: 'Wrong comparison or single-operand drafts fail whenever b > a.',
        drafts: [
            {
                expr: 'a',
                rationale: 'Stub returning first argument — fails whenever b > a',
            },
            {
                expr: 'a > 0 ? a : b',
                rationale: 'Sign heuristic — fails when both positive with b > a, or a <= 0 with a > b',
            },
            {
                expr: 'a > b ? a : b',
                rationale: 'Exact signed comparison selecting maximum over [-50k, 50k]^2',
            },
        ],
        defaults: { a: -12000, b: 28500 },
        evalRef: (a, b) => (a > b ? a : b) | 0,
        evalBuggy: (a, b) => a | 0,
    },
    {
        id: 'clamp255',
        title: 'Clamp to [0, 255]',
        tag: 'bounds',
        summary: 'Saturate signed pixel channel x in [-500, 500] into unsigned byte [0, 255].',
        params: ['x'],
        domain: [-500, 500],
        bitWidth: 32,
        reference: 'x < 0 ? 0 : (x > 255 ? 255 : x)',
        buggyNote: 'Missing lower or upper saturation leaks out-of-range channel values.',
        drafts: [
            {
                expr: 'x',
                rationale: 'Raw pass-through — fails for x < 0 and x > 255',
            },
            {
                expr: 'x < 0 ? 0 : x',
                rationale: 'Lower-clamped only — still overflows byte ceiling for x > 255',
            },
            {
                expr: 'x < 0 ? 0 : (x > 255 ? 255 : x)',
                rationale: 'Full two-sided saturation proven on [-500, 500]',
            },
        ],
        defaults: { x: 312 },
        evalRef: (x) => (x < 0 ? 0 : (x > 255 ? 255 : x)) | 0,
        evalBuggy: (x) => x | 0,
    },
    {
        id: 'lowestBit',
        title: 'Isolate Lowest Set Bit',
        tag: 'bitmask',
        summary: 'Extract the least significant 1-bit of positive integer x in [1, 65535].',
        params: ['x'],
        domain: [1, 65535],
        bitWidth: 32,
        reference: 'x & -x',
        buggyNote: 'x & 1 fails for every even number; (x ^ (x - 1)) sets lower bits too.',
        drafts: [
            {
                expr: 'x & 1',
                rationale: 'Parity mask — returns 0 for all even integers',
            },
            {
                expr: 'x ^ (x - 1)',
                rationale: 'Trailing mask — sets all bits at and below lowest set bit',
            },
            {
                expr: 'x & -x',
                rationale: 'Two’s-complement isolation — exact single lowest set bit',
            },
        ],
        defaults: { x: 40 },
        evalRef: (x) => (x & -x) | 0,
        evalBuggy: (x) => (x & 1) | 0,
    },
    {
        id: 'armor',
        title: 'Armor Damage Floor',
        tag: 'game math',
        summary: 'Apply armor mitigation while guaranteeing at least 1 scratch damage.',
        params: ['dmg', 'armor'],
        domain: [0, 1000],
        bitWidth: 32,
        reference: 'dmg > armor ? dmg - armor : 1',
        buggyNote: 'Raw subtraction goes negative; clamping at 0 violates the 1-damage floor.',
        drafts: [
            {
                expr: 'dmg - armor',
                rationale: 'Unclamped delta — produces negative healing when armor > dmg',
            },
            {
                expr: 'dmg > armor ? dmg - armor : 0',
                rationale: 'Zero-clamped mitigation — misses the guaranteed >= 1 chip-damage floor',
            },
            {
                expr: 'dmg > armor ? dmg - armor : 1',
                rationale: 'Verified mitigation with guaranteed minimum 1 damage',
            },
        ],
        defaults: { dmg: 120, armor: 185 },
        evalRef: (dmg, armor) => (dmg > armor ? dmg - armor : 1) | 0,
        evalBuggy: (dmg, armor) => (dmg - armor) | 0,
    },
];

export function formatArrow(params, expr) {
    const trimmed = String(expr || '').trim();
    if (trimmed.includes('=>')) return trimmed;
    return `(${params.join(', ')}) => ${trimmed}`;
}

/**
 * Compile a safe 32-bit integer evaluator for plotting discrepancy maps.
 * Used purely for canvas visualization of custom specs; formal verification
 * always runs inside native BVSolver via bro.lm.synthesizeVerifiedFunction.
 */
export function compilePlotEvaluator(params, expr) {
    try {
        let body = String(expr || '').trim();
        const arrowIdx = body.indexOf('=>');
        if (arrowIdx >= 0) body = body.slice(arrowIdx + 2).trim();
        const fn = new Function(...params, `return (${body}) | 0;`);
        return (...args) => {
            try { return fn(...args) | 0; } catch (_) { return 0; }
        };
    } catch (_) {
        return null;
    }
}
