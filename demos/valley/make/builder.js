// builder.js — makes the meshes of things off the page's own thread: a Worker
// of things.js's, told { id, recipe, place, hide } and answering { id, groups,
// solid, beast }: `beast`, if the thing is an animal, its body at each level of
// detail, in the skin `hide` (worn.js) if it is given one.
import { skinned } from "/lib/nature/beast.js";
import { kindOf } from "/app/make/bodies.js";
import { unpackSkin } from "/creatureworks/lib/skins.js";
import { build } from "/app/make/kit.js";
import { wornBody, wornBy } from "/app/make/worn.js";
import { solidOf } from "/app/world/solid.js";

/** How much coarser its cells are at each level, and out to how far it is drawn (m, for one 1 m high). */
const LEVELS = [[1, 16], [2, 50], [4, Infinity]];

function body(b) {
    const kind = kindOf(b), frame = kind.frame(b), parts = kind.parts(b, frame), opts = kind.opts(b, frame);
    return {
        hair: opts.hair,
        lods: LEVELS.map(([k, far]) => {
            const { mesh, skin } = skinned(frame, parts, { ...opts, cell: opts.cell * k, melt: opts.melt * Math.sqrt(k) });
            return {
                maxDist: far * Math.max(0.5, Math.min(2.5, b.high)), boneCount: frame.at.length,
                mesh: { positions: mesh.positions, normals: mesh.normals, colors: mesh.colors, uvs: mesh.uvs, indices: mesh.indices },
                skin: { boneWeights: skin.boneWeights, boneIndices: skin.boneIndices, inverseBindMatrices: skin.inverseBindMatrices },
            };
        }),
    };
}

onmessage = async ({ data: { id, recipe, place, hide } }) => {
    try {
        const { groups } = build(recipe), solid = solidOf(groups, place), b = recipe.beast;
        const beast = !b ? null : hide ? wornBody(wornBy(b), b, await unpackSkin(hide.json, hide.gz)) : body(b);
        const all = [...groups.map(({ data }) => data), ...(beast?.lods ?? []).flatMap(({ mesh, skin }) => [mesh, skin])];
        postMessage({ id, groups, solid, beast }, all.flatMap((o) => Object.values(o).map((a) => a.buffer)));
    } catch (e) { postMessage({ id, error: String(e?.stack ?? e) }); }
};
