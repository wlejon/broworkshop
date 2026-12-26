// Document edits: every change to the scene tree that is not a tool drag
// goes through here, and each one is a single undoable history entry.
// Tools call addMesh / addEdges to create what they drew; the panels and the
// keyboard call the rest.

import { Mat4Lib } from "../model/mat4.js";
import { polylineData, withoutFaceGroup } from "../model/mesh-ops.js";

/** The colours an object can have; the first is what everything starts in. */
export const COLORS = [
    ['#b8bcc2', 'Grey'], ['#f2efe8', 'White'], ['#4a4f57', 'Charcoal'], ['#c0563b', 'Brick'], ['#d9a441', 'Ochre'],
    ['#6f8f4e', 'Moss'], ['#3f7fa6', 'Blue'], ['#8a5a3c', 'Wood'],
];

// The plain shapes that can be added: what each is made with, its name, and
// how far its middle is above what it stands on.
const SHAPES = {
    box:      { name: 'Box',      lift: 1, params: { sx: 1, sy: 1, sz: 1 } },
    sphere:   { name: 'Ball',     lift: 1, params: { r: 1, seg: 24, rings: 16 } },
    cylinder: { name: 'Cylinder', lift: 1, params: { r: 0.8, h: 1, seg: 24 } },
    plane:    { name: 'Sheet',    lift: 0, params: { w: 2, d: 2, sx: 1, sz: 1 } },
};

const trsOf = (o) => ({ t: o.translation.slice(), r: o.rotation.slice(), s: o.scale.slice() });

/** ed: { registry, history, release(obj), viewport }. */
export function createCommands(ed) {
    const reg = ed.registry;
    // Added shapes stand in a row along +X so they don't stack on the first
    // box. Deletions don't reclaim slots: each add lands in fresh space.
    // Saved with the project.
    let nextAddX = 3;

    // "Box", then "Box 2": the base name, with a number once it is taken.
    const freshName = (base) => {
        const taken = new Set();
        reg.root.traverse((n) => taken.add(n.name));
        if (!taken.has(base)) return base;
        let i = 2;
        while (taken.has(base + ' ' + i)) i++;
        return base + ' ' + i;
    };

    // What is drawn is in world space; inside a group that has been moved, the
    // new object undoes the group's place so that it stays where it was drawn.
    const asDrawn = () => {
        if (reg.editContext === reg.root) return {};
        return Mat4Lib.decomposeTRS(reg.editContext.getWorldInverse());
    };

    // Make an object as one step. Undo takes it out of the tree and redo puts
    // the same one back, so later steps about it still mean it.
    const addRecorded = (label, create) => {
        const before = reg.active, made = create();
        reg.setActive(made.id);
        ed.history.record(label, () => reg.putBack(made), () => {
            ed.release(made);
            reg.remove(made.id);
            if (before) reg.setActive(before.id);
        });
        ed.viewport.keepInSight(made, reg.root);
        return made;
    };

    const leavesOf = (obj) => { const out = []; obj.traverseLeaves((l) => out.push(l)); return out; };

    const cmd = {
        get nextAddX() { return nextAddX; },
        set nextAddX(x) { nextAddX = x; },

        /** A new document: one box standing on the ground, or centred on the origin. */
        resetScene(centred = false) {
            reg.clear();
            nextAddX = 3;
            reg.create({ type: 'box', name: 'Box', color: COLORS[0][0], params: SHAPES.box.params, position: [0, centred ? 0 : SHAPES.box.lift, 0] });
        },

        /** One of the plain shapes. */
        addPrimitive(type) {
            const { name, lift, params } = SHAPES[type];
            const spec = { type, name: freshName(name), color: COLORS[0][0], position: [nextAddX, lift, 0], params };
            nextAddX += 2.5;
            return addRecorded('Add ' + spec.name, () => reg.create(spec));
        },

        /** A face primitive from world-space mesh buffers ("Rectangle 2"). Returns it. */
        addMesh(baseName, data) {
            const spec = { name: freshName(baseName), color: COLORS[0][0], ...asDrawn() };
            return addRecorded('Add ' + spec.name, () => reg.createFromMesh(spec, data));
        },

        /** A free-standing polyline (EdgePrimitive) through world points. */
        addEdges(points, baseName) {
            if (!points || points.length < 2) return null;
            const data = polylineData(points, false);
            const spec = { name: freshName(baseName || 'Line'), color: COLORS[0][0], ...asDrawn() };
            addRecorded('Add ' + spec.name, () => reg.createEdgePrimitive(spec, data));
            return spec.name;
        },

        /** Delete an object and what is in it. */
        deleteObject(obj) {
            if (!obj || !obj.parent) return;
            ed.history.do('Delete ' + obj.name,
                () => { ed.release(obj); reg.remove(obj.id); },
                () => reg.putBack(obj));
        },

        /** Delete everything that is chosen, as one step. */
        deleteChosen() {
            ed.history.transaction('Delete', () => { for (const o of reg.chosen()) cmd.deleteObject(o); });
        },

        /** The same again, beside it. */
        duplicate(obj = reg.active) {
            if (!obj || !obj.parent) return null;
            const snap = reg.snapshotNode(obj);
            const fresh = (s, parentId) => {
                s.id = reg.nextId();
                s.parentId = parentId;
                for (const c of s.children || []) fresh(c, s.id);
            };
            fresh(snap, snap.parentId);
            snap.name = freshName(obj.name.replace(/ \d+$/, ''));
            snap.index += 1;
            const [lo, hi] = ed.viewport.boundsOf(obj) || [[0, 0, 0], [1, 0, 0]];
            const step = obj.parent.worldToLocalDir([hi[0] - lo[0] + 0.5, 0, 0]);
            snap.translation = snap.translation.map((v, i) => v + step[i]);
            return addRecorded('Duplicate ' + obj.name, () => reg.restoreNodeFromSnapshot(snap));
        },

        /** The one colour of everything in it, or '' when they differ. */
        colorOf(obj) {
            const all = new Set(leavesOf(obj).map((l) => l.color));
            return all.size === 1 ? [...all][0] : '';
        },

        setColor(obj, color) {
            if (!obj || cmd.colorOf(obj) === color) return;
            const before = leavesOf(obj).map((l) => [l.id, l.color]);
            const paint = (pairs) => { for (const [id, c] of pairs) reg.getById(id)?.setColor(c); reg._emit(); };
            ed.history.do('Colour ' + obj.name, () => paint(before.map(([id]) => [id, color])), () => paint(before));
        },

        /** Erase one face group; erasing the last face deletes the primitive. */
        eraseFace(prim, gIdx) {
            if (!prim || !prim.faceGroups || !prim.faceGroups.groups[gIdx]) return;
            if (prim.faceGroups.groups.length === 1) { cmd.deleteObject(prim); return; }
            const before = {
                positions: new Float32Array(prim.positions),
                indices:   new Uint32Array(prim.indices),
                normals:   prim.normals ? new Float32Array(prim.normals) : null,
            };
            const after = withoutFaceGroup(prim, gIdx);
            ed.release(prim);
            ed.history.do('Erase face on ' + prim.name,
                () => prim.updateGeometry(after.positions, after.indices, after.normals),
                () => prim.updateGeometry(before.positions, before.indices, before.normals));
        },

        rename(obj, name) {
            const prev = obj.name;
            if (!name || name === prev) return false;
            ed.history.do('Rename', () => reg.setName(obj.id, name), () => reg.setName(obj.id, prev));
            return true;
        },

        /** Put what is chosen in a new Group (Ctrl+G). */
        group(name = freshName('Group')) {
            const members = reg.chosen();
            if (!members.length) return null;
            // Going in and out of a group keeps world transforms and rewrites
            // the local ones; undo gives back the local ones and the order.
            const { parent } = members[0], order = parent.children.slice(), places = members.map(trsOf);
            let group = null;
            ed.history.do('Group',
                () => { group = reg.createGroup(members, { name, group }); },
                () => {
                    reg.explodeGroup(group);
                    parent.children.splice(0, order.length, ...order);
                    members.forEach((m, i) => m.setTRS(places[i].t, places[i].r, places[i].s));
                    reg._emit();
                });
            return group;
        },

        /** Dissolve the chosen Group into its parent (Ctrl+Shift+G). */
        ungroup() {
            const group = reg.active;
            if (!group || group.kind !== 'group') return;
            const members = group.children.slice(), places = members.map(trsOf);
            ed.history.do('Ungroup',
                () => reg.explodeGroup(group),
                () => {
                    reg.createGroup(members, { group });
                    members.forEach((m, i) => m.setTRS(places[i].t, places[i].r, places[i].s));
                    reg._emit();
                });
        },
    };
    return cmd;
}
