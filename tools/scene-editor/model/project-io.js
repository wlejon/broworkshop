// Project file format (lib/kit/project.js bundles: my-scene.bro/project.json).
//
// The whole SceneObject tree: every node's id, name, visibility, kind and
// local TRS; primitives add their local mesh buffers as plain arrays (JSON-safe,
// fine at the sizes the editor targets), groups nest children.
//
//   { tree: { children: [...] }, activeId, ...extra }

export const PROJECT_SCHEMA = 2;

const plain = (node) => {
    const out = { ...node };
    for (const k in out) if (ArrayBuffer.isView(out[k])) out[k] = Array.from(out[k]);
    if (out.children) out.children = out.children.map(plain);
    return out;
};

/** Registry -> project data. `extra` fields are merged in (editor state). */
export function serializeScene(registry, extra) {
    return Object.assign({
        tree: { children: registry.root.children.map((n) => plain(registry.snapshotNode(n))) },
        activeId: registry.active ? registry.active.id : null,
    }, extra);
}

/** Replace the registry's contents with project data. Returns `data`. */
export function deserializeScene(registry, data) {
    registry.clear();
    registry._nextId = 1;
    for (const c of (data.tree && data.tree.children) || []) registry.restoreNodeFromSnapshot(c, registry.root);
    registry.active = data.activeId != null ? registry.getById(data.activeId) : null;
    registry._emit();
    return data;
}
