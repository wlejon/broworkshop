// lib/model/errors.js — how this library fails: always a ModelError, whose
// message names the component and the equation, and whose fields say the same
// for a program to read.
//
//   try { circuit.op(); } catch (e) { e.kind; e.component; e.equation; e.detail; }

export class ModelError extends Error {
    /** @param {string} kind 'singular' | 'diverged' | 'structure' | 'step' | 'input' | 'parse' | 'infeasible' | 'unbounded' */
    constructor(kind, message, { component = null, equation = null, ...detail } = {}) {
        super(message);
        this.name = 'ModelError';
        this.kind = kind;
        this.component = component;
        this.equation = equation;
        this.detail = detail;
    }
}

export function fail(kind, message, detail) { throw new ModelError(kind, message, detail); }

/** Throws unless every key of `given` is one of `known`: a misspelt option is an error, not a silence. */
export function only(what, given, known) {
    for (const k in given) if (!known.includes(k)) fail('input', `${what}: no option "${k}"; there are ${known.join(', ')}`, { component: what });
}

/** A number for a message: short, with its size kept. */
export function show(x) {
    if (typeof x !== 'number') return String(x);
    if (x === 0 || !Number.isFinite(x)) return String(x);
    const a = Math.abs(x);
    return a >= 1e-3 && a < 1e6 ? String(+x.toPrecision(5)) : x.toExponential(2);
}
