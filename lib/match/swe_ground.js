// swe_ground.js — 2.5D GPU Shallow-Water Equations + viscoplastic mud/sand
// track deformation coupled two-way with `bro.dynamics` (`box3d`) & `GaitController`.

let cachedMod = null;
let cachedSrc = null;

export async function loadSweGroundKernel() {
    if (cachedMod) return { mod: cachedMod, src: cachedSrc };
    const src = await (await fetch('/lib/match/swe_ground.bk')).text();
    const mod = bro.kernel.compile(src, { file: '/lib/match/swe_ground.bk', runtimeKnobs: true });
    cachedSrc = src;
    cachedMod = mod;
    return { mod, src };
}

/**
 * GPU 2.5D Shallow-Water + viscoplastic soil bed solver coupled two-way to
 * `bro.dynamics` rigid bodies and `GaitController` footfalls.
 */
export class SweGround {
    constructor(mod, opts = {}) {
        this.mod = mod;
        this.nx = opts.nx ?? 48;
        this.nz = opts.nz ?? 48;
        this.minX = opts.minX ?? -4.0;
        this.maxX = opts.maxX ?? 4.0;
        this.minZ = opts.minZ ?? -4.0;
        this.maxZ = opts.maxZ ?? 4.0;
        this.dx = (this.maxX - this.minX) / Math.max(1, this.nx - 1);
        this.dz = (this.maxZ - this.minZ) / Math.max(1, this.nz - 1);
        this.nCells = this.nx * this.nz;

        this.knobs = {
            GRAVITY: opts.gravity ?? 9.81,
            MANNING_N: opts.manningN ?? 0.035,
            SOIL_YIELD: opts.soilYield ?? 380.0,
            SOIL_COMPACT: opts.soilCompact ?? 0.00055,
            RIM_BERM: opts.rimBerm ?? 0.55,
            WATER_RHO: opts.waterRho ?? 1000.0,
            DRAG_CD: opts.dragCd ?? 1.15,
        };

        this.baseBedHost = new Float32Array(this.nCells);
        this.bedHost = new Float32Array(this.nCells);
        this.hHost = new Float32Array(this.nCells);
        this.huHost = new Float32Array(this.nCells);
        this.hvHost = new Float32Array(this.nCells);

        const bedFn = opts.bedHeight ?? (() => 0.0);
        const waterFn = opts.waterDepth ?? (() => 0.0);
        for (let iz = 0; iz < this.nz; iz++) {
            const wz = this.minZ + iz * this.dz;
            for (let ix = 0; ix < this.nx; ix++) {
                const wx = this.minX + ix * this.dx;
                const i = iz * this.nx + ix;
                const b = bedFn(wx, wz);
                this.baseBedHost[i] = b;
                this.bedHost[i] = b;
                this.hHost[i] = Math.max(0.0, waterFn(wx, wz, b));
            }
        }

        const bytes = this.nCells * 4;
        this.bufBaseBed = bro.kernel.createBuffer(bytes);
        this.bufBaseBed.write(this.baseBedHost);
        this.bufBed = bro.kernel.createBuffer(bytes);
        this.bufBed.write(this.bedHost);

        this.bufH = [bro.kernel.createBuffer(bytes), bro.kernel.createBuffer(bytes)];
        this.bufHu = [bro.kernel.createBuffer(bytes), bro.kernel.createBuffer(bytes)];
        this.bufHv = [bro.kernel.createBuffer(bytes), bro.kernel.createBuffer(bytes)];
        this.bufH[0].write(this.hHost);
        this.bufH[1].write(this.hHost);
        this.bufHu[0].write(this.huHost);
        this.bufHu[1].write(this.huHost);
        this.bufHv[0].write(this.hvHost);
        this.bufHv[1].write(this.hvHost);
        this.ping = 0;

        this.maxContacts = 64;
        this.contactsHost = new Float32Array(this.maxContacts * 8);
        this.bufContacts = bro.kernel.createBuffer(this.contactsHost.byteLength);

        this.maxBodies = 32;
        this.bodiesHost = new Float32Array(this.maxBodies * 10);
        this.forcesHost = new Float32Array(this.maxBodies * 4);
        this.bufBodies = bro.kernel.createBuffer(this.bodiesHost.byteLength);
        this.bufForces = bro.kernel.createBuffer(this.forcesHost.byteLength);

        this.kStamp = mod.kernel('swe_stamp_contacts');
        this.kStep = mod.kernel('swe_step');
        this.kForces = mod.kernel('swe_body_forces');
        this.kPackTerrain = mod.kernel('swe_pack_terrain_vertices');
        this.kPackWater = mod.kernel('swe_pack_water_vertices');
        this.setKnobs(this.knobs);

        this.bufTerrainVerts = bro.kernel.createBuffer(this.nCells * 64);
        this.bufWaterVerts = bro.kernel.createBuffer(this.nCells * 64);
        this.boundTerrainNode = null;
        this.boundWaterNode = null;
        this.vertexReadbackBytesLastStep = 0;

        this.packGpuVertices();
        this.coupledBodies = [];
    }

    static async create(opts = {}) {
        const { mod } = await loadSweGroundKernel();
        return new SweGround(mod, opts);
    }

    setKnobs(vals) {
        Object.assign(this.knobs, vals);
        this.kStamp.setKnobs(this.knobs);
        this.kStep.setKnobs(this.knobs);
        this.kForces.setKnobs(this.knobs);
    }

    /** Pack both terrain bed & water free-surface 64-byte PackedVertex buffers on GPU. */
    packGpuVertices() {
        this.kPackTerrain.dispatch(
            this.nCells,
            this.nx, this.nz, this.minX, this.minZ, this.dx, this.dz,
            this.bufBaseBed, this.bufBed, this.bufH[this.ping],
            this.bufTerrainVerts,
        );
        this.kPackWater.dispatch(
            this.nCells,
            this.nx, this.nz, this.minX, this.minZ, this.dx, this.dz,
            this.bufBed, this.bufH[this.ping], this.bufHu[this.ping], this.bufHv[this.ping],
            this.bufWaterVerts,
        );
    }

    /**
     * Bind the GPU-resident terrain and/or water 64-byte PackedVertex KernelBuffers
     * directly to `MeshNode`s via `setVertexBuffer` (zero CPU vertex readbacks).
     */
    bindMeshNodes({ terrainNode = null, waterNode = null, bounds = null } = {}) {
        let minY = Infinity, maxY = -Infinity;
        for (let i = 0; i < this.nCells; i++) {
            const b = this.bedHost[i];
            const e = b + this.hHost[i];
            if (b < minY) minY = b;
            if (e > maxY) maxY = e;
        }
        const bb = bounds ?? {
            min: [this.minX, minY - 0.5, this.minZ],
            max: [this.maxX, maxY + 0.5, this.maxZ],
        };
        this.packGpuVertices();
        if (terrainNode && typeof terrainNode.setVertexBuffer === 'function') {
            this.boundTerrainNode = terrainNode;
            terrainNode.setVertexBuffer(this.bufTerrainVerts, bb);
        }
        if (waterNode && typeof waterNode.setVertexBuffer === 'function') {
            this.boundWaterNode = waterNode;
            waterNode.setVertexBuffer(this.bufWaterVerts, bb);
        }
        return this;
    }

    /** Register a dynamic `bro.dynamics` body for two-way buoyancy, drag, and mud stamping. */
    attachBody(world, bodyId, opts = {}) {
        const halfExtents = opts.halfExtents ?? [0.25, 0.25, 0.25];
        this.coupledBodies.push({
            world,
            bodyId,
            halfExtents,
            mass: opts.mass ?? 20.0,
            stampMud: opts.stampMud ?? true,
            maxRut: opts.maxRut ?? 0.10,
        });
    }

    /** Stamp external contacts (e.g. `GaitController` stance feet) into the mud bed & water. */
    stampContacts(contacts, dt = 1 / 60) {
        const n = Math.min(contacts.length, this.maxContacts);
        if (n <= 0) return;
        for (let i = 0; i < n; i++) {
            const c = contacts[i];
            const o = i * 8;
            this.contactsHost[o + 0] = c.pos[0];
            this.contactsHost[o + 1] = c.pos[1];
            this.contactsHost[o + 2] = c.pos[2];
            this.contactsHost[o + 3] = c.radius ?? 0.12;
            this.contactsHost[o + 4] = c.force ? (c.force[1] ?? Math.hypot(...c.force)) : (c.normalForce ?? 200);
            this.contactsHost[o + 5] = c.vel ? (c.vel[0] ?? 0) : 0;
            this.contactsHost[o + 6] = c.vel ? (c.vel[2] ?? 0) : 0;
            this.contactsHost[o + 7] = c.maxRut ?? 0.08;
        }
        this.bufContacts.write(this.contactsHost);
        this.kStamp.dispatch(
            this.nCells,
            this.bufContacts, n,
            this.nx, this.nz, this.minX, this.minZ, this.dx, this.dz, dt,
            this.bufBaseBed, this.bufBed,
            this.bufH[this.ping], this.bufHu[this.ping], this.bufHv[this.ping],
        );
    }

    /** Advance GPU SWE + mud tracks + two-way `box3d` buoyancy/drag forces. */
    step(dt, opts = {}) {
        const substeps = opts.substeps ?? Math.max(2, Math.ceil(dt / 0.008));
        const subDt = dt / substeps;

        if (opts.contacts && opts.contacts.length > 0) {
            this.stampContacts(opts.contacts, dt);
        }

        // Read dynamic box3d bodies, apply buoyancy/drag forces, and stamp heavy sinking bodies
        const nBodies = Math.min(this.coupledBodies.length, this.maxBodies);
        const bodyStamps = [];
        if (nBodies > 0) {
            for (let i = 0; i < nBodies; i++) {
                const b = this.coupledBodies[i];
                const pose = b.world.pose(b.bodyId);
                const vel = b.world.velocity(b.bodyId);
                const o = i * 10;
                this.bodiesHost[o + 0] = pose[0];
                this.bodiesHost[o + 1] = pose[1];
                this.bodiesHost[o + 2] = pose[2];
                this.bodiesHost[o + 3] = b.halfExtents[0];
                this.bodiesHost[o + 4] = b.halfExtents[1];
                this.bodiesHost[o + 5] = b.halfExtents[2];
                this.bodiesHost[o + 6] = vel[0];
                this.bodiesHost[o + 7] = vel[1];
                this.bodiesHost[o + 8] = vel[2];
                this.bodiesHost[o + 9] = b.mass;
                if (b.stampMud) {
                    bodyStamps.push({
                        pos: [pose[0], pose[1] - b.halfExtents[1], pose[2]],
                        radius: Math.max(b.halfExtents[0], b.halfExtents[2]),
                        normalForce: b.mass * this.knobs.GRAVITY,
                        vel: [vel[0], 0, vel[2]],
                        maxRut: b.maxRut,
                    });
                }
            }
            this.bufBodies.write(this.bodiesHost);
            this.kForces.dispatch(
                nBodies,
                this.bufBodies,
                this.nx, this.nz, this.minX, this.minZ, this.dx, this.dz,
                this.bufBed, this.bufH[this.ping], this.bufHu[this.ping], this.bufHv[this.ping],
                this.bufForces,
            );
            this.bufForces.read(this.forcesHost);
            for (let i = 0; i < nBodies; i++) {
                const b = this.coupledBodies[i];
                const fx = this.forcesHost[i * 4 + 0];
                const fy = this.forcesHost[i * 4 + 1];
                const fz = this.forcesHost[i * 4 + 2];
                if (Math.abs(fx) + Math.abs(fy) + Math.abs(fz) > 1e-6) {
                    b.world.applyForce(b.bodyId, [fx, fy, fz]);
                }
            }
            if (bodyStamps.length > 0) this.stampContacts(bodyStamps, dt);
        }

        for (let s = 0; s < substeps; s++) {
            const src = this.ping;
            const dst = 1 - src;
            this.kStep.dispatch(
                this.nCells,
                this.nx, this.nz, this.dx, this.dz, subDt,
                this.bufBed,
                this.bufH[src], this.bufHu[src], this.bufHv[src],
                this.bufH[dst], this.bufHu[dst], this.bufHv[dst],
            );
            this.ping = dst;
        }

        if (this.boundTerrainNode || this.boundWaterNode || opts.packVertices) {
            this.packGpuVertices();
        }
        this.vertexReadbackBytesLastStep = 0;
    }

    syncHost() {
        this.bufBed.read(this.bedHost);
        this.bufH[this.ping].read(this.hHost);
        return { bed: this.bedHost, h: this.hHost };
    }

    bedHeightAt(wx, wz) {
        const fx = Math.max(0, Math.min(this.nx - 1.001, (wx - this.minX) / this.dx));
        const fz = Math.max(0, Math.min(this.nz - 1.001, (wz - this.minZ) / this.dz));
        const ix = fx | 0, iz = fz | 0;
        const tx = fx - ix, tz = fz - iz;
        const b00 = this.bedHost[iz * this.nx + ix];
        const b10 = this.bedHost[iz * this.nx + ix + 1];
        const b01 = this.bedHost[(iz + 1) * this.nx + ix];
        const b11 = this.bedHost[(iz + 1) * this.nx + ix + 1];
        return (b00 * (1 - tx) + b10 * tx) * (1 - tz) + (b01 * (1 - tx) + b11 * tx) * tz;
    }

    waterSurfaceAt(wx, wz) {
        const ix = Math.max(0, Math.min(this.nx - 1, Math.round((wx - this.minX) / this.dx)));
        const iz = Math.max(0, Math.min(this.nz - 1, Math.round((wz - this.minZ) / this.dz)));
        const i = iz * this.nx + ix;
        return this.bedHost[i] + this.hHost[i];
    }

    waterDepthAt(wx, wz) {
        const ix = Math.max(0, Math.min(this.nx - 1, Math.round((wx - this.minX) / this.dx)));
        const iz = Math.max(0, Math.min(this.nz - 1, Math.round((wz - this.minZ) / this.dz)));
        return this.hHost[iz * this.nx + ix];
    }

    diagnostics() {
        this.syncHost();
        let vol = 0, minH = Infinity, maxH = -Infinity;
        let minDeltaBed = 0, maxDeltaBed = 0;
        const cellArea = this.dx * this.dz;
        for (let i = 0; i < this.nCells; i++) {
            const hi = this.hHost[i];
            vol += hi * cellArea;
            if (hi < minH) minH = hi;
            if (hi > maxH) maxH = hi;
            const db = this.bedHost[i] - this.baseBedHost[i];
            if (db < minDeltaBed) minDeltaBed = db;
            if (db > maxDeltaBed) maxDeltaBed = db;
        }
        return { waterVolume: vol, minH, maxH, minDeltaBed, maxDeltaBed };
    }

    /** Build a world-space `bro.mesh.Mesh` of the deformed mud/terrain bed. */
    buildTerrainMesh() {
        this.syncHost();
        return this._buildGridMesh((i) => this.bedHost[i]);
    }

    /** Build a world-space `bro.mesh.Mesh` of the free water surface `bed + h`. */
    buildWaterMesh() {
        this.syncHost();
        return this._buildGridMesh((i) => this.bedHost[i] + (this.hHost[i] > 0.002 ? this.hHost[i] : -0.02));
    }

    _buildGridMesh(heightOf) {
        const nx = this.nx, nz = this.nz;
        const positions = new Float32Array(nx * nz * 3);
        const uvs = new Float32Array(nx * nz * 2);
        for (let iz = 0; iz < nz; iz++) {
            const wz = this.minZ + iz * this.dz;
            for (let ix = 0; ix < nx; ix++) {
                const wx = this.minX + ix * this.dx;
                const i = iz * nx + ix;
                positions[i * 3 + 0] = wx;
                positions[i * 3 + 1] = heightOf(i);
                positions[i * 3 + 2] = wz;
                uvs[i * 2 + 0] = ix / Math.max(1, nx - 1);
                uvs[i * 2 + 1] = iz / Math.max(1, nz - 1);
            }
        }
        const indices = new Uint32Array((nx - 1) * (nz - 1) * 6);
        let k = 0;
        for (let iz = 0; iz < nz - 1; iz++) {
            for (let ix = 0; ix < nx - 1; ix++) {
                const a = iz * nx + ix;
                const b = a + 1;
                const c = a + nx;
                const d = c + 1;
                indices[k++] = a; indices[k++] = c; indices[k++] = b;
                indices[k++] = b; indices[k++] = c; indices[k++] = d;
            }
        }
        const mesh = new bro.mesh.Mesh({ positions, uvs, indices });
        mesh.computeNormals();
        return mesh;
    }

    destroy() {
        if (this.boundTerrainNode && typeof this.boundTerrainNode.setVertexBuffer === 'function') {
            this.boundTerrainNode.setVertexBuffer(null);
        }
        if (this.boundWaterNode && typeof this.boundWaterNode.setVertexBuffer === 'function') {
            this.boundWaterNode.setVertexBuffer(null);
        }
        this.bufBaseBed.destroy();
        this.bufBed.destroy();
        this.bufH[0].destroy(); this.bufH[1].destroy();
        this.bufHu[0].destroy(); this.bufHu[1].destroy();
        this.bufHv[0].destroy(); this.bufHv[1].destroy();
        this.bufTerrainVerts.destroy();
        this.bufWaterVerts.destroy();
        this.bufContacts.destroy();
        this.bufBodies.destroy();
        this.bufForces.destroy();
    }
}
