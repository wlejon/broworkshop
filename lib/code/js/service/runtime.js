// runtime.js — what the runtime has: the names every script can use and the members of the
// things they name, looked up in the runtime itself. A page and a Worker have different ones,
// so each describes its own and world.js puts them together.
//
//   describe()    // { globals: { Math: 'object', ... }, shapes: { Math: { abs: 1, PI: 'number' }, 'Array.prototype': { map: 1 } }, bases: { HTMLElement: 'Element' }, of: { document: 'HTMLDocument' } }
//
// A member is the number of a function's parameters, or the kind of its value; '' where asking
// would have to call something. Nothing here calls a getter.

const PLAIN = new Set(['number', 'string', 'boolean']);

function shapeOf(o) {
    const out = {};
    for (const name of Object.getOwnPropertyNames(o)) {
        if (name === 'constructor' || name === 'caller' || name === 'callee' || name === 'arguments') continue;
        let d;
        try { d = Object.getOwnPropertyDescriptor(o, name); } catch { continue; }
        out[name] = !d || !('value' in d) ? '' : typeof d.value === 'function' ? (/^[A-Z]/.test(name) && isClass(d.value) ? 'class' : d.value.length) : PLAIN.has(typeof d.value) ? typeof d.value : d.value && typeof d.value === 'object' ? 'object' : '';
    }
    return out;
}

const isClass = (f) => {
    const d = Object.getOwnPropertyDescriptor(f, 'prototype');
    return !!d && !!d.value && (!d.writable || Object.getOwnPropertyNames(d.value).length > 1);
};

const nameOf = (f) => { const d = typeof f === 'function' && Object.getOwnPropertyDescriptor(f, 'name'); return d && typeof d.value === 'string' ? d.value : ''; };

/** What this realm has. */
export function describe(realm = globalThis) {
    const globals = {}, shapes = {}, bases = {}, of = {};
    const add = (path, value, deep) => {
        if (typeof value === 'function') {
            shapes[path] = shapeOf(value);
            const p = Object.getOwnPropertyDescriptor(value, 'prototype');
            if (!p || !p.value) return;
            shapes[`${path}.prototype`] = shapeOf(p.value);
            const base = Object.getPrototypeOf(p.value), made = base && Object.getOwnPropertyDescriptor(base, 'constructor'), name = made && nameOf(made.value);
            if (name && name !== 'Object' && name !== path) {
                bases[path] = name;
                // One that has no name of its own, as what all typed arrays are made from.
                if (!(name in realm)) shapes[`${name}.prototype`] ||= shapeOf(base);
            }
            return;
        }
        shapes[path] = shapeOf(value);
        if (!deep) return;
        for (const [name, kind] of Object.entries(shapes[path])) if (kind === 'object' || kind === 'class') add(`${path}.${name}`, Object.getOwnPropertyDescriptor(value, name).value, deep - 1);
    };
    for (let o = realm; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) for (const name of Object.getOwnPropertyNames(o)) {
        if (name in globals || /^__brokit/.test(name)) continue;
        let d;
        try { d = Object.getOwnPropertyDescriptor(o, name); } catch { continue; }
        const value = d && 'value' in d ? d.value : undefined;
        globals[name] = typeof value === 'function' ? (isClass(value) ? 'class' : 'function') : value && typeof value === 'object' ? 'object' : PLAIN.has(typeof value) ? typeof value : '';
        if (!value || value === realm || (typeof value !== 'function' && typeof value !== 'object')) continue;
        if (typeof value === 'object') {
            const made = Object.getPrototypeOf(value) && Object.getOwnPropertyDescriptor(Object.getPrototypeOf(value), 'constructor'), kind = made && nameOf(made.value);
            if (kind && kind !== 'Object') of[name] = kind;
        }
        add(name, value, name === 'bro' ? 2 : 0);
    }
    return { globals, shapes, bases, of };
}

/** The members of one of the runtime's own modules, 'fs' say; null when there is none of that name. */
export function describeModule(name) {
    try { const m = require(name.replace(/^node:/, '')); return m && (typeof m === 'object' || typeof m === 'function') ? shapeOf(m) : null; } catch { return null; }
}

/** The names of the runtime's own modules. */
export function moduleNames() { try { return require('module').builtinModules.filter((n) => n[0] !== '_'); } catch { return []; } }
