// mason.js — works out what a thing comes to as a body among others: a Worker
// of the host's (host.js), told { n, recipe, place, course } and answering
// { n, solid, feet, size, triangles, hangs, shut, strays }. It is the same one for as long as the
// world goes on, so that its code is compiled once, and it runs nothing of
// anybody's: a recipe is plain data.
import { build } from "/app/make/kit.js";
import { tellAims } from "/app/world/aims.js";
import { astray, tellAstray } from "/app/world/astray.js";
import { setHills } from "/app/world/hills.js";
import { createLand } from "/app/world/land.js";
import { loose, tellLoose } from "/app/world/loose.js";
import { shutIn, tellShut } from "/app/world/shut.js";
import { feetOf, sizeOf, solidOf } from "/app/world/solid.js";

let land = null, of = null;

onmessage = ({ data: { n, recipe, place, course, heights, over } }) => {
    // (The hills come first of all.)
    if (heights) { setHills(heights, over); return; }
    try {
        const bed = JSON.stringify(course);
        if (bed !== of) { land = createLand(course); of = bed; }
        const { x, y, z, yaw } = place, c = Math.cos(yaw), s = Math.sin(yaw), made = build(recipe), size = sizeOf(made.groups);
        const hangs = recipe.beast || recipe.bird || !recipe.makes.length ? null : tellLoose(loose(recipe, (a, b) => land.landAt(x + a * c + b * s, z + b * c - a * s) - y, size, made), recipe);
        const shut = tellShut(shutIn(recipe, made.groups));
        postMessage({ n, got: { solid: solidOf(made.groups, place), feet: feetOf(made.groups, place), size, triangles: made.triangles, hangs, shut, strays: tellAstray(astray(recipe, made, place), place) ?? tellAims(recipe, made) } });
    } catch (e) { postMessage({ n, error: String(e?.message ?? e) }); }
};
