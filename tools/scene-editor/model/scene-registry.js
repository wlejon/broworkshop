import { Group } from "./scene-object.js";
import { Primitive } from "./primitive.js";
import { EdgePrimitive } from "./edge-primitive.js";
// =============================================================================
// SceneRegistry — owns the scene-editor's SceneObject tree.
//
// The registry holds one `root` Group; every Primitive, EdgePrimitive and
// nested Group lives somewhere under it. For picking + inference the registry
// flattens the tree to the list of visible leaves and runs world-space
// queries against them.
//
// An object that is removed is kept, out of the tree and out of sight, until
// clear(): undo puts the same object back, so that the steps recorded about it
// before still mean it.
//
// `primitives` is the flat depth-first list of every Primitive in the tree.
// =============================================================================

function SceneRegistry(opts) {
    this.scene  = opts.scene;
    this.root   = new Group({ id: 0, name: '<root>' });
    this.root._registry = this;
    this.active = null;
    // Ids chosen besides the active object (Shift-click), for what takes several.
    this.also = new Set();
    this._nextId = 1;
    this._away = new Set();        // removed objects that undo may put back
    this.onChange = null;

    // Edit context: the innermost Group whose children the user is
    // currently editing. Tools operate on primitives inside this context;
    // picking returns the outermost object-within-context for a clicked
    // leaf (SketchUp "enter group to edit its geometry" semantics).
    this.editContext = this.root;
}

SceneRegistry.prototype.nextId = function () {
    return this._nextId++;
};

SceneRegistry.prototype._reserve = function (id) {
    if (id >= this._nextId) this._nextId = id + 1;
};

// Flat depth-first list of every Primitive in the tree. Rebuilt on each
// read (cheap for our sizes); cache later if it becomes a hot path.
Object.defineProperty(SceneRegistry.prototype, 'primitives', {
    get() {
        const out = [];
        this.root.traverse(n => { if (n.kind === 'primitive') out.push(n); });
        return out;
    },
});

// Every top-level SceneObject directly under the root.
SceneRegistry.prototype.topLevel = function () {
    return this.root.children.slice();
};

// --- Primitive add helpers -------------------------------------------

SceneRegistry.prototype.add = function (object, parent) {
    (parent || this.editContext || this.root).addChild(object);
    if (!this.active) this.active = object;
    this._emit();
    return object;
};

SceneRegistry.prototype.create = function (spec) {
    return this.createWithId(spec, this.nextId());
};

SceneRegistry.prototype.createWithId = function (spec, id) {
    this._reserve(id);
    return this.add(new Primitive({
        id,
        name:        spec.name,
        color:       spec.color,
        scene:       this.scene,
        mesh:        buildMeshFromSpec(spec),
        translation: spec.position || spec.translation,
        rotation:    spec.rotation,
        scale:       spec.scale,
    }), spec.parent);
};

const typed = (Type, data) => data instanceof Type ? data : new Type(data);

// A Primitive over raw LOCAL-space buffers, not in the tree yet.
SceneRegistry.prototype._fromMesh = function (spec, meshData, id) {
    this._reserve(id);
    const prim = new Primitive({
        id,
        name:        spec.name,
        color:       spec.color,
        scene:       this.scene,
        mesh:        buildMeshFromSpec({ type: 'box' }),
        translation: spec.translation || spec.position,
        rotation:    spec.rotation,
        scale:       spec.scale,
    });
    prim.updateGeometry(typed(Float32Array, meshData.positions), typed(Uint32Array, meshData.indices),
        meshData.normals ? typed(Float32Array, meshData.normals) : null);
    return prim;
};

// Build from raw mesh buffers (used by drawing tools).
//   spec: { name, color, parent?, translation?, rotation?, scale? }
//   meshData: { positions, indices, normals? }  (LOCAL-space)
SceneRegistry.prototype.createFromMesh = function (spec, meshData, id) {
    return this.add(this._fromMesh(spec, meshData, id != null ? id : this.nextId()), spec.parent);
};

SceneRegistry.prototype._fromEdges = function (spec, data, id) {
    this._reserve(id);
    return new EdgePrimitive({
        id,
        name:        spec.name,
        color:       spec.color,
        scene:       this.scene,
        positions:   data.positions,
        edges:       data.edges,
        translation: spec.translation || spec.position,
        rotation:    spec.rotation,
        scale:       spec.scale,
    });
};

// Build an edge-only primitive from raw vertex + edge data.
//   spec: { name, color?, parent?, translation?, rotation?, scale? }
//   data: { positions: Float32Array|Array,
//           edges: [{a,b}]|[[a,b]]|flat indices }
SceneRegistry.prototype.createEdgePrimitive = function (spec, data, id) {
    return this.add(this._fromEdges(spec, data, id != null ? id : this.nextId()), spec.parent);
};

// --- Snapshots: an object as plain data, to make another from ---------

// Recursive: a Group's snapshot contains one for every child.
SceneRegistry.prototype.snapshotNode = function (node) {
    if (!node) return null;
    const snap = {
        kind:        node.kind,
        id:          node.id,
        name:        node.name,
        visible:     node.visible,
        parentId:    node.parent && node.parent !== this.root ? node.parent.id : null,
        index:       node.parent ? node.parent.children.indexOf(node) : -1,
        translation: node.translation.slice(),
        rotation:    node.rotation.slice(),
        scale:       node.scale.slice(),
    };
    if (node.kind === 'group') {
        snap.children = node.children.map(c => this.snapshotNode(c));
        return snap;
    }
    snap.color = node.color;
    snap.positions = new Float32Array(node.positions);
    if (node.kind === 'edge-primitive') snap.edges = node.edges.map(e => ({ a: e.a, b: e.b }));
    else {
        snap.indices = new Uint32Array(node.indices);
        snap.normals = node.normals ? new Float32Array(node.normals) : null;
    }
    return snap;
};

SceneRegistry.prototype.restoreNodeFromSnapshot = function (snap, explicitParent) {
    if (!snap) return null;
    let node;
    if (snap.kind === 'primitive') node = this._fromMesh(snap, snap, snap.id);
    else if (snap.kind === 'edge-primitive') node = this._fromEdges(snap, snap, snap.id);
    else {
        this._reserve(snap.id);
        node = new Group(snap);
    }
    const parent = explicitParent
        || (snap.parentId != null ? this._findById(snap.parentId) : null)
        || this.root;
    this._insert(node, parent, snap.index);
    if (!this.active) this.active = node;
    for (const c of snap.children || []) this.restoreNodeFromSnapshot(c, node);
    node.setVisible(snap.visible !== false);
    this._emit();
    return node;
};

// --- In and out of the tree -------------------------------------------

SceneRegistry.prototype._insert = function (node, parent, index) {
    const n = parent.children.length;
    parent.children.splice(index != null && index >= 0 ? Math.min(index, n) : n, 0, node);
    node.parent = parent;
    node._invalidateWorld();
};

// Take an object out of the tree; putBack() returns it to where it was.
SceneRegistry.prototype._takeOut = function (obj) {
    const parent = obj.parent;
    if (this.editContext.isWithin(obj)) this.editContext = parent;
    obj._was = { parent, index: parent.children.indexOf(obj) };
    parent.removeChild(obj);
    obj.setAway(true);
    this._away.add(obj);
};

SceneRegistry.prototype.remove = function (id) {
    const obj = this._findById(id);
    if (!obj || obj === this.root) return false;
    const chosen = this.active && this.active.isWithin(obj);
    this._takeOut(obj);
    if (chosen) this.active = null;
    this._emit();
    return true;
};

// Return a removed object, chosen, to where it was.
SceneRegistry.prototype.putBack = function (obj) {
    this._away.delete(obj);
    obj.setAway(false);
    this._insert(obj, obj._was.parent, obj._was.index);
    this._choose(obj);
    this._emit();
};

// Destroy everything, removed objects too. Does NOT reset _nextId — the
// project loader bumps it explicitly after restoring so ids don't collide.
SceneRegistry.prototype.clear = function () {
    for (const c of [...this.root.children, ...this._away]) c.destroy();
    this.root.children.length = 0;
    this._away.clear();
    this._choose(null);
    this.editContext = this.root;
    this._emit();
};

// --- What is chosen ----------------------------------------------------

SceneRegistry.prototype._choose = function (obj) {
    this.active = obj;
    this.also.clear();
};

SceneRegistry.prototype.setActive = function (id) {
    const obj = this._findById(id);
    if (!obj || (this.active === obj && !this.also.size)) return false;
    this._choose(obj);
    this._emit();
    return true;
};

SceneRegistry.prototype.chooseNone = function () {
    if (!this.active) return;
    this._choose(null);
    this._emit();
};

// Choose one more, or no longer. Only objects of one group go together.
SceneRegistry.prototype.chooseAlso = function (id) {
    const obj = this._findById(id);
    if (!obj) return;
    if (!this.active || obj.parent !== this.active.parent) this._choose(obj);
    else if (this.also.has(id)) this.also.delete(id);
    else if (obj !== this.active) this.also.add(id);
    else {
        const [next] = this.also;
        this.active = next != null ? this._findById(next) : null;
        this.also.delete(next);
    }
    this._emit();
};

// Everything chosen, in the order it has in the tree.
SceneRegistry.prototype.chosen = function () {
    if (!this.active || !this.active.parent) return [];
    return this.active.parent.children.filter(o => o === this.active || this.also.has(o.id));
};

SceneRegistry.prototype.setVisible = function (id, v) {
    const obj = this._findById(id);
    if (!obj) return false;
    obj.setVisible(v);
    this._emit();
    return true;
};

SceneRegistry.prototype.setName = function (id, name) {
    const obj = this._findById(id);
    if (!obj) return false;
    obj.setName(name);
    this._emit();
    return true;
};

SceneRegistry.prototype.getById = function (id) {
    return this._findById(id);
};

SceneRegistry.prototype._findById = function (id) {
    let found = null;
    this.root.traverse(n => { if (!found && n.id === id) found = n; });
    return found;
};

// Nearest-primitive world-space raycast. Walks visible leaves under the
// root (not just the edit context — picking sees everything but results
// are promoted to the outermost object within the current edit context).
SceneRegistry.prototype.pickAt = function (origin, dir, opts) {
    const excludeId = opts && opts.excludeId;
    let best = null;
    this.root.traverseLeaves(function (leaf) {
        if (!leaf.isEffectivelyVisible()) return;
        if (excludeId != null && leaf.id === excludeId) return;
        // A line has no surface: editor/transform-tools.js pickLine finds it.
        if (leaf.kind !== 'primitive') return;
        const hit = leaf.raycastWorld(origin, dir, 0);
        if (!hit) return;
        // A flat shape drawn on a face is in front of it, as it is on screen.
        const at = hit.distance - (leaf.isFlat() ? 1e-3 : 0);
        if (!best || at < best.at) best = { primitive: leaf, hit, at };
    });
    if (!best) return null;
    // Promote to outermost object inside the current edit context.
    best.object = best.primitive.ancestorInContext(this.editContext);
    return best;
};

// Every visible leaf's world-space inference geo. Used by Inference.findSnap.
SceneRegistry.prototype.collectInferenceGeos = function (opts) {
    const excludeId = opts && opts.excludeId;
    const out = [];
    this.root.traverseLeaves(function (leaf) {
        if (!leaf.isEffectivelyVisible()) return;
        if (excludeId != null && leaf.id === excludeId) return;
        out.push(leaf.getWorldInferenceGeo());
    });
    return out;
};

// --- Group / ungroup --------------------------------------------------

// Wrap the given objects in a Group parented where they currently live (uses
// the first object's parent). World transforms preserved. Returns the Group:
// a new one, or `opts.group`, one that was exploded before.
SceneRegistry.prototype.createGroup = function (members, opts) {
    if (!members || members.length === 0) return null;
    const o = opts || {};
    const parent = members[0].parent || this.editContext || this.root;
    const index = parent.children.indexOf(members[0]);
    let group = o.group;
    if (group) {
        this._away.delete(group);
        group.setAway(false);
    } else {
        const id = o.id != null ? o.id : this.nextId();
        this._reserve(id);
        group = new Group({ id, name: o.name || 'Group' });
    }
    this._insert(group, parent, index);
    for (const m of members) m.reparentPreservingWorld(group);
    this._choose(group);
    this._emit();
    return group;
};

// Unwrap a Group: each child takes its place in the group's parent, keeping
// its world transform, and the Group goes.
SceneRegistry.prototype.explodeGroup = function (group) {
    if (!group || group.kind !== 'group' || group === this.root) return false;
    const parent = group.parent || this.root;
    const freed = group.children.slice();
    for (const c of freed) c.reparentPreservingWorld(parent);
    const at = parent.children.indexOf(group);
    this._takeOut(group);
    const rest = parent.children.filter(c => !freed.includes(c));
    rest.splice(at, 0, ...freed);
    parent.children.splice(0, parent.children.length, ...rest);
    this._choose(freed[0] || null);
    for (const c of freed.slice(1)) this.also.add(c.id);
    this._emit();
    return true;
};

// --- Edit context ----------------------------------------------------

SceneRegistry.prototype.enterContext = function (obj) {
    if (!obj || obj.kind !== 'group') return false;
    this.editContext = obj;
    if (obj.children.length) this._choose(obj.children[0]);
    this._emit();
    return true;
};

SceneRegistry.prototype.exitContext = function () {
    if (this.editContext === this.root) return false;
    const left = this.editContext;
    this.editContext = left.parent || this.root;
    this._choose(left);
    this._emit();
    return true;
};

SceneRegistry.prototype._emit = function () {
    if (this.onChange) this.onChange();
};

// --- Mesh-from-spec factory ------------------------------------------

function buildMeshFromSpec(spec) {
    const type = spec.type;
    const p = spec.params || {};
    if (type === 'box') {
        return Mesh.box(p.sx || 1, p.sy || 1, p.sz || 1);
    }
    if (type === 'sphere') {
        return Mesh.sphere(p.r || 1, p.seg || 24, p.rings || 16);
    }
    if (type === 'cylinder') {
        return Mesh.cylinder(p.r || 1, p.h || 2, p.seg || 24);
    }
    if (type === 'plane') {
        return Mesh.plane(p.w || 2, p.d || 2, p.sx || 1, p.sz || 1);
    }
    throw new Error('SceneRegistry.create: unknown spec.type "' + type + '"');
}

SceneRegistry.buildMeshFromSpec = buildMeshFromSpec;
export { SceneRegistry };
