// builder.js — makes the meshes of things off the page's own thread: a Worker
// of things.js's, told { id, recipe, place } and answering { id, groups, solid }.
import { build } from "/app/make/kit.js";
import { solidOf } from "/app/world/solid.js";

onmessage = ({ data: { id, recipe, place } }) => {
    try {
        const { groups } = build(recipe), solid = solidOf(groups, place);
        postMessage({ id, groups, solid }, groups.flatMap(({ data }) => Object.values(data).map((a) => a.buffer)));
    } catch (e) { postMessage({ id, error: String(e?.message ?? e) }); }
};
