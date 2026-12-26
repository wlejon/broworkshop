import { Mat4Lib } from "./mat4.js";
// =============================================================================
// SceneObject — base for the scene-editor's object hierarchy.
//
// Every entity the user can select, transform, or organize is a SceneObject:
//   - Primitive        (leaf, geometry; defined in primitive.js)
//   - Group            (container, children)
//   - EdgePrimitive    (leaf, a polyline; defined in edge-primitive.js)
//
// Each object owns a local TRS (translation + quaternion rotation + scale) and
// a parent pointer. World matrices are computed lazily from the parent chain
// and invalidated down the subtree whenever a transform changes. No scene-
// graph parenting is used for rendering — each Primitive drives its own
// meshNode via decompose(worldMatrix) so we own the composition explicitly.
//
// The registry holds the root SceneObject; tools and UI walk the tree.
// =============================================================================

const M = Mat4Lib;

// --- SceneObject ------------------------------------------------------

function SceneObject(opts) {
    opts = opts || {};
    this.id        = opts.id != null ? opts.id : 0;
    this.name      = opts.name || ('object-' + this.id);
    this.visible   = opts.visible !== false;
    this.kind      = opts.kind || 'object';

    this.parent    = null;
    this.children  = [];

    this.translation = opts.translation ? opts.translation.slice() : [0, 0, 0];
    this.rotation    = opts.rotation    ? opts.rotation.slice()    : [0, 0, 0, 1];
    this.scale       = opts.scale       ? opts.scale.slice()       : [1, 1, 1];

    this._worldMatrix = M.identity();
    this._worldInverse = M.identity();
    this._worldDirty   = true;
    this._worldInverseDirty = true;
}

SceneObject.prototype.setTranslation = function (t) {
    this.translation[0] = t[0];
    this.translation[1] = t[1];
    this.translation[2] = t[2];
    this._invalidateWorld();
};
SceneObject.prototype.setRotation = function (q) {
    this.rotation[0] = q[0];
    this.rotation[1] = q[1];
    this.rotation[2] = q[2];
    this.rotation[3] = q[3];
    this._invalidateWorld();
};
SceneObject.prototype.setScale = function (s) {
    this.scale[0] = s[0];
    this.scale[1] = s[1];
    this.scale[2] = s[2];
    this._invalidateWorld();
};
SceneObject.prototype.setTRS = function (t, q, s) {
    this.translation[0]=t[0]; this.translation[1]=t[1]; this.translation[2]=t[2];
    this.rotation[0]=q[0]; this.rotation[1]=q[1]; this.rotation[2]=q[2]; this.rotation[3]=q[3];
    this.scale[0]=s[0]; this.scale[1]=s[1]; this.scale[2]=s[2];
    this._invalidateWorld();
};

// Mark this object's world matrix dirty and cascade to descendants.
// `_onWorldInvalidated` (optional per-object hook) fires once per call for
// subclasses that cache world-space derived data (e.g. Primitive's
// inference cache).
SceneObject.prototype._invalidateWorld = function () {
    if (this._worldDirty && this._worldInverseDirty) {
        // Already dirty — still fire the hook so subclasses can mark
        // their own caches (inference, etc.) even on repeat invalidation
        // during tool drags.
        if (this._onWorldInvalidated) this._onWorldInvalidated();
        for (const c of this.children) c._invalidateWorld();
        return;
    }
    this._worldDirty = true;
    this._worldInverseDirty = true;
    if (this._onWorldInvalidated) this._onWorldInvalidated();
    for (const c of this.children) c._invalidateWorld();
};

SceneObject.prototype.getLocalMatrix = function () {
    return M.fromTRS(this.translation, this.rotation, this.scale);
};

SceneObject.prototype.getWorldMatrix = function () {
    if (!this._worldDirty) return this._worldMatrix;
    const local = this.getLocalMatrix();
    if (this.parent) {
        M.multiplyInto(this._worldMatrix, this.parent.getWorldMatrix(), local);
    } else {
        this._worldMatrix.set(local);
    }
    this._worldDirty = false;
    return this._worldMatrix;
};

SceneObject.prototype.getWorldInverse = function () {
    if (!this._worldInverseDirty) return this._worldInverse;
    const w = this.getWorldMatrix();
    const inv = M.invertTRS(w);
    this._worldInverse.set(inv);
    this._worldInverseDirty = false;
    return this._worldInverse;
};

SceneObject.prototype.worldToLocalPoint = function (p) {
    return M.transformPoint(this.getWorldInverse(), p);
};
SceneObject.prototype.worldToLocalDir = function (d) {
    return M.transformDir(this.getWorldInverse(), d);
};
SceneObject.prototype.localToWorldPoint = function (p) {
    return M.transformPoint(this.getWorldMatrix(), p);
};
SceneObject.prototype.localToWorldDir = function (d) {
    return M.transformDir(this.getWorldMatrix(), d);
};
SceneObject.prototype.localToWorldNormal = function (n) {
    return M.transformNormal(this.getWorldMatrix(), n);
};

// --- Hierarchy --------------------------------------------------------

SceneObject.prototype.addChild = function (child) {
    if (child === this) throw new Error('SceneObject.addChild: cycle');
    if (child.parent === this) return child;
    if (child.parent) child.parent.removeChild(child);
    child.parent = this;
    this.children.push(child);
    child._invalidateWorld();
    return child;
};

SceneObject.prototype.removeChild = function (child) {
    const i = this.children.indexOf(child);
    if (i < 0) return false;
    this.children.splice(i, 1);
    child.parent = null;
    child._invalidateWorld();
    return true;
};

// Reparent child into `newParent` while preserving its world transform.
// The new local = inv(newParent.world) * (child.world). Needed when
// moving primitives into/out of groups so the user doesn't see them jump.
SceneObject.prototype.reparentPreservingWorld = function (newParent) {
    const world = new Float32Array(this.getWorldMatrix());
    if (this.parent) this.parent.removeChild(this);
    if (newParent) {
        newParent.children.push(this);
        this.parent = newParent;
    } else {
        this.parent = null;
    }
    // Rebuild local TRS so world stays the same.
    let newLocal;
    if (newParent) {
        const inv = M.invertTRS(newParent.getWorldMatrix());
        newLocal = M.multiply(inv, world);
    } else {
        newLocal = world;
    }
    const dec = M.decomposeTRS(newLocal);
    this.translation = dec.translation;
    this.rotation    = dec.rotation;
    this.scale       = dec.scale;
    this._invalidateWorld();
};

// Is this `other`, or somewhere inside it?
SceneObject.prototype.isWithin = function (other) {
    for (let n = this; n; n = n.parent) if (n === other) return true;
    return false;
};

// Visit every leaf in the subtree (recursive, depth-first). Used by picking +
// inference to flatten the tree into the set of geometry it can hit.
SceneObject.prototype.traverseLeaves = function (fn) {
    if (this.kind === 'primitive' || this.kind === 'edge-primitive') {
        fn(this); return;
    }
    for (const c of this.children) c.traverseLeaves(fn);
};

// The box around everything in the subtree along this object's own axes, before
// its own scale: [min, max], or null for an empty group.
SceneObject.prototype.localBox = function () {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const inv = this.getWorldInverse();
    this.traverseLeaves((leaf) => {
        const at = leaf.getWorldInferenceGeo().positions;
        for (let i = 0; i < at.length; i += 3) {
            const p = M.transformPoint(inv, [at[i], at[i + 1], at[i + 2]]);
            for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
        }
    });
    return lo[0] <= hi[0] ? [lo, hi] : null;
};

// Visit every object in the subtree (inclusive), pre-order.
SceneObject.prototype.traverse = function (fn) {
    fn(this);
    for (const c of this.children) c.traverse(fn);
};

SceneObject.prototype.setVisible = function (v) {
    v = !!v;
    if (this.visible === v) return;
    this.visible = v;
    this._refreshVisibility();
};

// Everything below keeps its own flag, but whether it is drawn depends on the
// chain above it.
SceneObject.prototype._refreshVisibility = function () {
    this.traverse(n => { if (n._onVisibilityChanged) n._onVisibilityChanged(); });
};

// Out of the tree, and so not drawn, until it is put back.
SceneObject.prototype.setAway = function (away) {
    this.away = away;
    this._refreshVisibility();
};

SceneObject.prototype.setName = function (name) {
    this.name = name;
};

// Effective visibility: any ancestor hidden or away ⇒ hidden.
SceneObject.prototype.isEffectivelyVisible = function () {
    let n = this;
    while (n) {
        if (!n.visible || n.away) return false;
        n = n.parent;
    }
    return true;
};

// Root-most ancestor, distinct from scene root. Useful for picking in a
// given edit context — we promote a picked leaf to the outermost wrapper
// within the context.
SceneObject.prototype.ancestorInContext = function (context) {
    let n = this;
    while (n && n.parent && n.parent !== context) n = n.parent;
    return n;
};

// --- Group ------------------------------------------------------------
//
// A Group is a SceneObject that contains other SceneObjects. No geometry
// of its own. Transforms compose through children.

function Group(opts) {
    opts = opts || {};
    opts.kind = 'group';
    SceneObject.call(this, opts);
}
Group.prototype = Object.create(SceneObject.prototype);
Group.prototype.constructor = Group;

Group.prototype.destroy = function () {
    // Destroy children (they're owned by this group for lifetime purposes).
    for (let i = this.children.length - 1; i >= 0; i--) {
        const c = this.children[i];
        if (c.destroy) c.destroy();
    }
    this.children.length = 0;
    if (this.parent) this.parent.removeChild(this);
};

export { SceneObject, Group };
