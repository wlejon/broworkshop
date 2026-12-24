// Retro Portable CRT TV VTuber Avatar (`CrtAvatar`)
// Sculpted with bro's native `SDFGraph` + `surfaceNets`, curved pillow CRT glass
// with live GPU phosphor shader (`shaders/crt_screen.bk`), animated rotary tuning
// dial, burnt-orange power rocker switch (`| / O`), circular side speaker louvers,
// and 2-axis spring-physics telescoping chrome whip antenna!
//
// Note: `Mesh.box(halfW, halfH, halfD)` takes HALF-EXTENTS;
//       `SceneNode.setRotation(degX, degY, degZ)` takes DEGREES!

const fs = require('fs');
const { fileURLToPath } = require('url');
const RAD2DEG = 180 / Math.PI;

function buildCurvedCrtScreenMesh(halfW, halfH, zBase, bulge, segX = 28, segY = 24) {
    const nx = segX + 1, ny = segY + 1;
    const positions = new Float32Array(nx * ny * 3);
    const normals = new Float32Array(nx * ny * 3);
    const uvs = new Float32Array(nx * ny * 2);
    const indices = new Uint32Array(segX * segY * 6);

    const k = 0.80;
    for (let j = 0; j < ny; j++) {
        const tv = j / segY;
        const v = 1.0 - tv * 2.0;
        for (let i = 0; i < nx; i++) {
            const tu = i / segX;
            const u = tu * 2.0 - 1.0;
            const idx = j * nx + i;

            const x = u * halfW;
            const y = v * halfH;
            const fu = 1.0 - k * u * u;
            const fv = 1.0 - k * v * v;
            const z = zBase + bulge * fu * fv;

            positions[idx * 3 + 0] = x;
            positions[idx * 3 + 1] = y;
            positions[idx * 3 + 2] = z;

            const dzdx = (bulge * (-2 * k * u) * fv) / halfW;
            const dzdy = (bulge * fu * (-2 * k * v)) / halfH;
            const len = Math.hypot(-dzdx, -dzdy, 1.0) || 1.0;
            normals[idx * 3 + 0] = -dzdx / len;
            normals[idx * 3 + 1] = -dzdy / len;
            normals[idx * 3 + 2] = 1.0 / len;

            uvs[idx * 2 + 0] = tu;
            uvs[idx * 2 + 1] = tv;
        }
    }

    let p = 0;
    for (let j = 0; j < segY; j++) {
        for (let i = 0; i < segX; i++) {
            const a = j * nx + i;
            const b = a + 1;
            const c = a + nx;
            const d = c + 1;
            indices[p++] = a; indices[p++] = c; indices[p++] = b;
            indices[p++] = b; indices[p++] = c; indices[p++] = d;
        }
    }
    return new Mesh({ positions, normals, uvs, indices });
}

function makePowerSwitchTexture() {
    // Crisp glossy burnt-orange rocker face: '|' on TOP, 'O' on BOTTOM (Mesh.box UV y=0 is bottom!)
    const W = 64, H = 96;
    const data = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) {
        const ny = y / (H - 1); // 0 = bottom on Mesh.box front face, 1 = top
        const shade = 0.84 + 0.18 * ny;
        for (let x = 0; x < W; x++) {
            const nx = x / (W - 1);
            let r = Math.min(255, Math.round(234 * shade));
            let g = Math.min(255, Math.round(90 * shade));
            let b = Math.min(255, Math.round(18 * shade));

            if (x < 3 || x >= W - 3 || y < 3 || y >= H - 3) {
                r = Math.round(r * 0.65);
                g = Math.round(g * 0.65);
                b = Math.round(b * 0.65);
            }
            // Crisp white '|' mark in upper half (ny in 0.64..0.82)
            if (Math.abs(nx - 0.5) < 0.045 && ny > 0.64 && ny < 0.82) {
                r = 252; g = 248; b = 240;
            }
            // Crisp white 'O' ring in lower half (ny around 0.28)
            const dx = (nx - 0.5);
            const dy = (ny - 0.28) * (H / W);
            const dist = Math.hypot(dx, dy);
            if (dist > 0.085 && dist < 0.145) {
                r = 252; g = 248; b = 240;
            }
            const o = (y * W + x) * 4;
            data[o + 0] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
        }
    }
    return { width: W, height: H, data };
}

export class CrtAvatar {
    constructor(scene, opts = {}) {
        this.scene = scene;
        this.isVrm1 = false;
        this.isCrt = true;
        this.meta = { name: 'Retro CRT-84' };

        const baseDir = opts.shaderDir || fileURLToPath(new URL('../shaders', import.meta.url));
        this.crtShaderSrc = fs.readFileSync(baseDir + '/crt_screen.bk', 'utf8');

        this.renderables = [];
        this.morphedPrims = [];
        this.outlineNodes = [];
        this.springBones = {
            joints: [{ name: 'antenna_base' }, { name: 'antenna_mid' }, { name: 'antenna_tip' }],
            colliders: [],
            stiffnessScale: 1.0,
            breezeStrength: 0.0,
        };
        this.autoBlink = true;
        this.idleMotion = true;
        this.poseGain = 1.0;
        this.lookdev = { hairSpec: 0.95, termWarmth: 0.85, blush: 0.12, keyWarmth: 0.05 };
        this.adaptiveTint = [0.24, 0.86, 1.0, 0.55];
        this.adaptiveMix = 0.55;
        this.outlineWidth = 0.0020;
        this.visible = true;

        this._blinkTimer = 2.6;
        this._blinkPhase = 0;
        this._smoothManual = { happy: 0, surprised: 0, angry: 0, sad: 0, blink: 0 };
        this._antenna = { pitch: 0, yaw: 0, vp: 0, vy: 0, prevHeadP: 0, prevHeadY: 0, prevHeadR: 0 };
        this._glitch = 0;
        this._knobAngle = 32; // degrees
        this._knobTarget = 32;
        this._phosphorColor = [0.14, 1.0, 0.34]; // Rich classic P31 emerald phosphor
        this._baseY = 1.33;

        this.rootNode = this.scene.createNode({ name: 'crt_avatar_root', position: [0, this._baseY, 0] });
        this.bodyNode = this.scene.createNode({ name: 'crt_body' });
        this.rootNode.add(this.bodyNode);

        this._buildChassis();
        this._buildBezelAndScreen();
        this._buildFrontControls();
        this._buildSideAndBottomVents();
        this._buildChromeAntenna();

        this.update(1 / 60, null, null);
    }

    _addPart(parent, opts) {
        const node = this.scene.createMesh(opts);
        parent.add(node);
        this.renderables.push({ node, outlineNode: null, skIdx: -1, useMToon: false });
        return node;
    }

    _buildChassis() {
        const g = Mesh.createSDF();
        // Main front cabinet block with soft rounded chamfers
        const mainBox = g.translate(g.roundedBox([0.205, 0.148, 0.102], 0.022), [0, 0.0, 0.022]);
        // Tapered rear CRT tube housing hump
        const rearHump = g.translate(g.roundedBox([0.146, 0.108, 0.088], 0.020), [-0.008, -0.006, -0.092]);
        let shell = g.opSmoothUnion(mainBox, rearHump, 0.014);

        // Integrated sculpted top carrying handle arch
        const handleOuter = g.translate(g.roundedBox([0.122, 0.044, 0.026], 0.012), [-0.012, 0.172, 0.018]);
        const handleHole = g.translate(g.roundedBox([0.084, 0.024, 0.060], 0.007), [-0.012, 0.164, 0.018]);
        const handle = g.opSubtraction(handleOuter, handleHole);
        shell = g.opSmoothUnion(shell, handle, 0.010);

        // Bottom recessed foot skirt
        const skirt = g.translate(g.roundedBox([0.168, 0.022, 0.118], 0.007), [0, -0.154, -0.008]);
        shell = g.opUnion(shell, skirt);

        // Recessed front CRT bezel bay cutout
        const crtBay = g.translate(g.roundedBox([0.132, 0.112, 0.048], 0.014), [-0.048, 0.003, 0.126]);
        shell = g.opSubtraction(shell, crtBay);

        // Recessed circular dish behind the rotary tuning dial
        const dialDish = g.translate(g.sphere(0.025), [0.144, 0.062, 0.137]);
        shell = g.opSubtraction(shell, dialDish);

        g.setRoot(shell);
        const mesh = g.surfaceNets({
            dims: [92, 84, 80],
            bounds: { min: [-0.25, -0.20, -0.22], max: [0.25, 0.25, 0.16] },
        });
        mesh.computeNormals();

        this.chassisNode = this._addPart(this.bodyNode, {
            name: 'crt_chassis',
            mesh,
            color: [0.72, 0.65, 0.53, 1.0], // Warm 1980s cream-beige molded plastic
            roughness: 0.44,
            metallic: 0.02,
        });
    }

    _buildBezelAndScreen() {
        const g = Mesh.createSDF();
        const outer = g.roundedBox([0.136, 0.116, 0.022], 0.014);
        const inner = g.translate(g.roundedBox([0.116, 0.095, 0.044], 0.013), [0, 0, 0.006]);
        g.setRoot(g.opSubtraction(outer, inner));
        const bezelMesh = g.surfaceNets({
            dims: [64, 56, 24],
            bounds: { min: [-0.16, -0.14, -0.04], max: [0.16, 0.14, 0.04] },
        });
        bezelMesh.computeNormals();

        this._addPart(this.bodyNode, {
            name: 'crt_bezel',
            mesh: bezelMesh,
            position: [-0.048, 0.003, 0.112],
            color: [0.046, 0.050, 0.056, 1.0],
            roughness: 0.34,
            metallic: 0.08,
        });

        const screenMesh = buildCurvedCrtScreenMesh(0.118, 0.097, 0.0, 0.022, 28, 24);
        this.screenNode = this._addPart(this.bodyNode, {
            name: 'crt_screen',
            mesh: screenMesh,
            position: [-0.048, 0.003, 0.104],
            color: [0.015, 0.03, 0.02, 1.0],
            roughness: 0.15,
            metallic: 0.05,
        });
        this.screenNode.setShader(this.crtShaderSrc, 'crt_screen.bk');
        this._pushScreenUniforms(0, 0, 0, 0, 0, 0, 0, 0, 0.036, 11.0, 0, 0, 0, 0);
    }

    _buildFrontControls() {
        const panelX = 0.144;
        const panelZ = 0.123;

        // Tiny top indicator dot & horizontal dash above the tuning dial
        this._addPart(this.bodyNode, {
            name: 'crt_top_dot',
            mesh: Mesh.sphere(0.0028, 10, 8),
            position: [panelX - 0.012, 0.102, panelZ],
            color: [0.22, 0.20, 0.18, 1.0],
            roughness: 0.5,
        });
        this._addPart(this.bodyNode, {
            name: 'crt_top_dash',
            mesh: Mesh.box(0.007, 0.0014, 0.002),
            position: [panelX + 0.003, 0.102, panelZ],
            color: [0.22, 0.20, 0.18, 1.0],
            roughness: 0.5,
        });

        // Rotary Tuning Dial Knob (rotates cleanly with expressions!)
        this.knobNode = this.scene.createNode({ name: 'crt_knob_pivot', position: [panelX, 0.062, panelZ - 0.002] });
        this.bodyNode.add(this.knobNode);

        this._addPart(this.bodyNode, {
            name: 'crt_knob_ring',
            mesh: Mesh.torus(0.022, 0.0028, 28, 10),
            position: [panelX, 0.062, panelZ - 0.001],
            rotation: [Math.PI * 0.5, 0, 0],
            color: [0.16, 0.16, 0.18, 1.0],
            roughness: 0.38,
            metallic: 0.25,
        });
        this._addPart(this.knobNode, {
            name: 'crt_knob_cyl',
            mesh: Mesh.cylinder(0.0185, 0.016, 24),
            position: [0, 0, 0.006],
            rotation: [Math.PI * 0.5, 0, 0],
            color: [0.38, 0.39, 0.41, 1.0],
            roughness: 0.30,
            metallic: 0.58,
        });
        // Diagonal tactile grip bar cleanly sized INSIDE the dial radius
        this._addPart(this.knobNode, {
            name: 'crt_knob_ridge',
            mesh: Mesh.box(0.0155, 0.0028, 0.0045),
            position: [0, 0, 0.0155],
            color: [0.64, 0.65, 0.67, 1.0],
            roughness: 0.22,
            metallic: 0.62,
        });

        // Front Horizontal Speaker Louvers (11 crisp slots, half-width 0.022 -> 4.4cm wide!)
        for (let i = 0; i < 11; i++) {
            const y = 0.022 - i * 0.0056;
            this._addPart(this.bodyNode, {
                name: `crt_front_louver_${i}`,
                mesh: Mesh.box(0.022, 0.0012, 0.002),
                position: [panelX, y, panelZ + 0.001],
                color: [0.05, 0.05, 0.055, 1.0],
                roughness: 0.85,
            });
        }

        // Small status LED indicator between speaker grille and power switch
        this.statusLedNode = this._addPart(this.bodyNode, {
            name: 'crt_status_led',
            mesh: Mesh.box(0.008, 0.0038, 0.0025),
            position: [panelX, -0.050, panelZ + 0.001],
            color: [0.18, 0.22, 0.20, 1.0],
            emissive: 0.9,
            emissiveColor: [0.16, 1.0, 0.36],
            roughness: 0.28,
        });

        // Iconic Burnt-Orange Rocker Power Switch in Dark Charcoal Housing (half-extents!)
        this._addPart(this.bodyNode, {
            name: 'crt_switch_frame',
            mesh: Mesh.box(0.018, 0.026, 0.005),
            position: [panelX, -0.090, panelZ - 0.001],
            color: [0.045, 0.048, 0.052, 1.0],
            roughness: 0.42,
        });
        const swTex = makePowerSwitchTexture();
        this._addPart(this.bodyNode, {
            name: 'crt_power_rocker',
            mesh: Mesh.box(0.0125, 0.0195, 0.006),
            position: [panelX, -0.090, panelZ + 0.003],
            rotation: [-0.14, 0, 0],
            color: [1.0, 1.0, 1.0, 1.0],
            texture: swTex,
            roughness: 0.26,
            metallic: 0.04,
        });
    }

    _buildSideAndBottomVents() {
        // Right-side circular speaker grille (9 chord-length flush dark slots!)
        const rCircle = 0.060;
        const cy = -0.008;
        const cz = -0.004;
        for (let i = -4; i <= 4; i++) {
            const dy = i * 0.013;
            const halfChord = Math.sqrt(Math.max(0.0001, rCircle * rCircle - dy * dy)) * 0.92;
            this._addPart(this.bodyNode, {
                name: `crt_side_vent_r_${i + 4}`,
                mesh: Mesh.box(0.0025, 0.0024, halfChord),
                position: [0.205, cy + dy, cz],
                color: [0.05, 0.05, 0.055, 1.0],
                roughness: 0.88,
            });
            this._addPart(this.bodyNode, {
                name: `crt_side_vent_l_${i + 4}`,
                mesh: Mesh.box(0.0025, 0.0022, halfChord * 0.85),
                position: [-0.205, cy + dy, cz],
                color: [0.06, 0.06, 0.065, 1.0],
                roughness: 0.88,
            });
        }

        // Bottom front 4 tiny vent notches on the recessed skirt
        for (let i = 0; i < 4; i++) {
            this._addPart(this.bodyNode, {
                name: `crt_bottom_notch_${i}`,
                mesh: Mesh.box(0.0018, 0.006, 0.0025),
                position: [0.066 + i * 0.0085, -0.156, 0.111],
                color: [0.07, 0.065, 0.06, 1.0],
                roughness: 0.85,
            });
        }
    }

    _buildChromeAntenna() {
        const basePos = [0.145, 0.148, -0.036];
        this._addPart(this.bodyNode, {
            name: 'crt_ant_grommet',
            mesh: Mesh.cylinder(0.011, 0.008, 16),
            position: basePos,
            color: [0.12, 0.12, 0.13, 1.0],
            roughness: 0.45,
            metallic: 0.4,
        });
        this._addPart(this.bodyNode, {
            name: 'crt_ant_collar',
            mesh: Mesh.cylinder(0.0085, 0.018, 16),
            position: [basePos[0], basePos[1] + 0.009, basePos[2]],
            color: [0.84, 0.86, 0.90, 1.0],
            roughness: 0.14,
            metallic: 0.95,
        });

        this.antennaPivot = this.scene.createNode({
            name: 'crt_antenna_pivot',
            position: [basePos[0], basePos[1] + 0.018, basePos[2]],
        });
        this.bodyNode.add(this.antennaPivot);

        this._addPart(this.antennaPivot, {
            name: 'crt_ant_knuckle',
            mesh: Mesh.sphere(0.0085, 14, 10),
            position: [0, 0, 0],
            color: [0.86, 0.88, 0.92, 1.0],
            roughness: 0.12,
            metallic: 0.96,
        });
        // 3 stepped chrome telescoping segments
        this._addPart(this.antennaPivot, {
            name: 'crt_ant_seg1',
            mesh: Mesh.cylinder(0.0052, 0.088, 14),
            position: [0, 0.046, 0],
            color: [0.86, 0.88, 0.92, 1.0],
            roughness: 0.12,
            metallic: 0.96,
        });
        this._addPart(this.antennaPivot, {
            name: 'crt_ant_seg2',
            mesh: Mesh.cylinder(0.0038, 0.088, 14),
            position: [0, 0.130, 0],
            color: [0.88, 0.90, 0.94, 1.0],
            roughness: 0.11,
            metallic: 0.96,
        });
        this._addPart(this.antennaPivot, {
            name: 'crt_ant_seg3',
            mesh: Mesh.cylinder(0.0026, 0.088, 12),
            position: [0, 0.214, 0],
            color: [0.90, 0.92, 0.96, 1.0],
            roughness: 0.10,
            metallic: 0.97,
        });
        this._addPart(this.antennaPivot, {
            name: 'crt_ant_tip',
            mesh: Mesh.cylinder(0.0062, 0.014, 14),
            position: [0, 0.262, 0],
            color: [0.90, 0.92, 0.96, 1.0],
            roughness: 0.12,
            metallic: 0.96,
        });
        // Sweeping 56-degree up-left diagonal just like the reference image! (DEGREES!)
        this.antennaPivot.setRotation(5.0, 0.0, 56.0);
    }

    _pushScreenUniforms(blinkL, blinkR, gazeX, gazeY, happy, surprised, angry, sad, amp, freq, smileCurve, time, glitch, audioEnergy, pucker = 0, gazeLR = null) {
        if (!this.screenNode) return;
        this.screenNode.setShaderUniform('eye_state', [blinkL, blinkR, gazeX, gazeY]);
        this.screenNode.setShaderUniform('expr_a', [happy, surprised, angry, sad]);
        this.screenNode.setShaderUniform('mouth', [amp, freq, smileCurve, time]);
        this.screenNode.setShaderUniform('fx', [glitch, 1.15, audioEnergy, pucker]);
        this.screenNode.setShaderUniform('phosphor', [
            this._phosphorColor[0], this._phosphorColor[1], this._phosphorColor[2], this.adaptiveMix,
        ]);
        const gl = gazeLR || [gazeX, gazeY, gazeX, gazeY];
        this.screenNode.setShaderUniform('gaze_lr', gl);
    }

    setVisible(vis) {
        this.visible = Boolean(vis);
        this.rootNode.visible = this.visible;
    }

    setAdaptiveRimTint(r, g, b, strength = 0.55, mix = 0.55) {
        this.adaptiveTint = [r, g, b, strength];
        this.adaptiveMix = mix;
        // Keep iconic vibrant P31 retro emerald green primary!
        this._phosphorColor = [
            0.14 * (1 - mix * 0.14) + r * (mix * 0.14),
            1.00 * (1 - mix * 0.08) + g * (mix * 0.08),
            0.34 * (1 - mix * 0.14) + b * (mix * 0.14),
        ];
    }

    setLookdev(patch) {
        Object.assign(this.lookdev, patch);
    }

    setOutlineWidth(w) {
        this.outlineWidth = w;
    }

    getHeadWorldPosition() {
        return [0, this._baseY + 0.02, 0];
    }

    update(dt, tracking, manualOverride = null) {
        const h = Math.min(Math.max(dt, 1 / 240), 1 / 20);
        const now = performance.now() * 0.001;
        const ease = 1.0 - Math.exp(-h * 14.0);

        for (const k of Object.keys(this._smoothManual)) {
            const target = manualOverride?.[k] ?? 0;
            this._smoothManual[k] += (target - this._smoothManual[k]) * ease;
        }

        const recoilPitch = manualOverride?.recoilPitch ?? 0;
        const recoilYaw = manualOverride?.recoilYaw ?? 0;
        const recoilEnergy = Math.abs(recoilPitch) + Math.abs(recoilYaw);
        if (recoilEnergy > 0.22) {
            this._glitch = Math.min(1.0, Math.max(this._glitch, recoilEnergy * 1.4));
        }
        this._glitch = Math.max(0, this._glitch - h * 1.85);

        let autoBlinkVal = 0;
        if (this.autoBlink) {
            this._blinkTimer -= h;
            if (this._blinkTimer <= 0) {
                this._blinkPhase += h * 8.0;
                if (this._blinkPhase >= Math.PI) {
                    this._blinkPhase = 0;
                    this._blinkTimer = 2.4 + Math.random() * 3.0;
                } else {
                    autoBlinkVal = Math.sin(this._blinkPhase);
                }
            }
        }

        const bs = tracking?.blendshapeMap || {};
        const vis = tracking?.visemes || {};
        const audioRms = tracking?.audioRms || 0;
        const hoverY = this.idleMotion ? (Math.sin(now * 2.1) * 0.015 + Math.min(0.018, audioRms * 0.14)) : 0;
        const hoverTilt = this.idleMotion ? Math.sin(now * 1.25) * 0.025 : 0;
        this.rootNode.setPosition(0, this._baseY + hoverY, 0);

        // Live head tracking pose -> DEGREES for SceneNode.setRotation!
        const g = this.poseGain;
        const pitch = (tracking?.headPitch ?? 0) * g * 0.72 + recoilPitch;
        const yaw   = (tracking?.headYaw   ?? 0) * g * 0.78 + recoilYaw;
        const roll  = (tracking?.headRoll  ?? 0) * g * 0.65 + hoverTilt;
        this.bodyNode.setRotation(pitch * RAD2DEG, yaw * RAD2DEG, roll * RAD2DEG);

        // 2-axis Spring-Damped Chrome Whip Antenna physics!
        const ant = this._antenna;
        const dp = (pitch - ant.prevHeadP) / h;
        const dy = (yaw - ant.prevHeadY) / h;
        const dr = (roll - ant.prevHeadR) / h;
        ant.prevHeadP = pitch; ant.prevHeadY = yaw; ant.prevHeadR = roll;

        const stiff = 42.0 * (this.springBones.stiffnessScale || 1.0);
        const damp = 4.6;
        const breeze = (this.springBones.breezeStrength || 0) * Math.sin(now * 2.3) * 0.25;
        ant.vp += (-stiff * ant.pitch - damp * ant.vp - dp * 0.30) * h;
        ant.vy += (-stiff * ant.yaw   - damp * ant.vy - (dy + dr) * 0.30 + breeze * 8.0) * h;
        ant.pitch = Math.max(-0.55, Math.min(0.55, ant.pitch + ant.vp * h));
        ant.yaw   = Math.max(-0.55, Math.min(0.55, ant.yaw   + ant.vy * h));
        if (this.antennaPivot) {
            this.antennaPivot.setRotation(
                5.0 + ant.pitch * RAD2DEG,
                ant.yaw * 0.35 * RAD2DEG,
                56.0 + ant.yaw * RAD2DEG,
            );
        }

        // Rotary tuning dial snaps smoothly in DEGREES for active expression mode!
        if (this._smoothManual.happy > 0.3) this._knobTarget = 52;
        else if (this._smoothManual.surprised > 0.3) this._knobTarget = 95;
        else if (this._smoothManual.angry > 0.3) this._knobTarget = -42;
        else if (this._smoothManual.sad > 0.3) this._knobTarget = -15;
        else this._knobTarget = 32;
        this._knobAngle += (this._knobTarget - this._knobAngle) * ease;
        if (this.knobNode) this.knobNode.setRotation(0, 0, this._knobAngle);

        const clamp01 = (x) => Math.max(0, Math.min(1, x || 0));
        const blinkL = clamp01(Math.max((bs.eyeBlinkLeft || 0) * 1.15, autoBlinkVal, this._smoothManual.blink));
        const blinkR = clamp01(Math.max((bs.eyeBlinkRight || 0) * 1.15, autoBlinkVal, this._smoothManual.blink));
        const gazeX = tracking?.gazeX ?? 0;
        const gazeY = tracking?.gazeY ?? 0;

        const smile = 0.5 * ((bs.mouthSmileLeft || 0) + (bs.mouthSmileRight || 0));
        const frown = 0.5 * ((bs.mouthFrownLeft || 0) + (bs.mouthFrownRight || 0));
        const browDown = 0.5 * ((bs.browDownLeft || 0) + (bs.browDownRight || 0));
        const browUp = (bs.browInnerUp || 0) * 0.7 + 0.15 * ((bs.browOuterUpLeft || 0) + (bs.browOuterUpRight || 0));

        const happy = clamp01(Math.max(smile * 0.65, this._smoothManual.happy));
        const surprised = clamp01(Math.max(browUp * 0.9, this._smoothManual.surprised));
        const angry = clamp01(Math.max(browDown * 0.95, this._smoothManual.angry));
        const sad = clamp01(Math.max(frown * 0.95, this._smoothManual.sad));

        const jaw = bs.jawOpen || 0;
        const visPeak = Math.max(vis.aa || 0, vis.oh || 0, vis.ee || 0, vis.ou || 0, vis.ih || 0);
        const speech = clamp01(Math.max(jaw * 1.15, visPeak, audioRms * 5.5));
        const mouthAmp = 0.036 + speech * 0.072;
        const mouthFreq = 11.5 + (vis.ee || 0) * 6.5 + (vis.ih || 0) * 5.0 - (vis.oh || 0) * 2.5 + angry * 5.0;
        const smileCurve = happy * 0.9 - sad * 0.6;
        const pucker = clamp01(Math.max(bs.mouthPucker || 0, vis.ou || 0));

        const glx = tracking?.gazeLeft?.[0] ?? gazeX;
        const gly = tracking?.gazeLeft?.[1] ?? gazeY;
        const grx = tracking?.gazeRight?.[0] ?? gazeX;
        const gry = tracking?.gazeRight?.[1] ?? gazeY;

        this._pushScreenUniforms(
            blinkL, blinkR, gazeX, gazeY,
            happy, surprised, angry, sad,
            mouthAmp, mouthFreq, smileCurve, now,
            this._glitch, speech, pucker,
            [glx, gly, grx, gry],
        );
    }
}
