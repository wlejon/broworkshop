// modules.js — a fitted generator as a brokernel module a scene hook imports:
// the generator's section of its .bk (from its first knob to its grid, the
// statistics left out), the knobs fixed at the fit's values, every constant
// and function public, under a module name of its own. Two fits of one
// generator (a rock and a soil from material.bk) sit side by side as two
// modules; a hook given them in `modules` reaches each as `name::material`.

/** The module `name` of generator source `src` with its knobs at `knobs`. */
export function generatorModule(src, knobs, name) {
    const from = src.indexOf('@knob const');
    const to = src.indexOf('// The grid:');
    if (from < 0 || to < 0) throw new Error(`${name}: no generator section`);
    const body = src.slice(from, to)
        .replace(/@knob const (\w+): f32 = [^;]+;/g, (_, k) => {
            const v = knobs[k];
            if (v === undefined) throw new Error(`${name}: no value for ${k}`);
            return `pub const ${k}: f32 = ${Number(v).toPrecision(8)};`;
        })
        .replace(/^(pub )?fn /gm, 'pub fn ');
    return `module ${name};\nimport std::noise::*;\nimport std::fuzzy;\n\n${body}`;
}
