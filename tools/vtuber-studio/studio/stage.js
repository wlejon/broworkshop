// Live 3D VTuber Studio Environments, Camera Rig, Lighting & Vulkan Post-FX
// Environments: 'loft' | 'sunset' | 'starlight' | 'transparent' | 'chroma'

export const CAMERA_PRESETS = {
    bust:    { yaw: 0.0,   pitch: 0.04, dist: 1.04, targetY: 1.34, fov: 32, label: 'Bust' },
    closeup: { yaw: 0.04,  pitch: 0.03, dist: 0.62, targetY: 1.43, fov: 28, label: 'Close-Up' },
    hero34:  { yaw: 0.34,  pitch: 0.06, dist: 1.12, targetY: 1.34, fov: 31, label: '3/4 Hero' },
    upper:   { yaw: -0.06, pitch: 0.05, dist: 1.48, targetY: 1.22, fov: 34, label: 'Upper' },
    wide:    { yaw: 0.14,  pitch: 0.07, dist: 2.05, targetY: 1.24, fov: 36, label: 'Wide Set' },
};

export const RIM_PRESETS = {
    cyber:   { color: [0.24, 0.86, 1.0],  strength: 0.72, mix: 0.68, label: 'Neon Cyan' },
    violet:  { color: [0.76, 0.42, 1.0],  strength: 0.72, mix: 0.68, label: 'Synth Violet' },
    sunset:  { color: [1.0,  0.54, 0.28], strength: 0.72, mix: 0.68, label: 'Golden Hour' },
    emerald: { color: [0.24, 0.96, 0.62], strength: 0.65, mix: 0.62, label: 'Emerald Glow' },
    neutral: { color: [0.95, 0.96, 1.0],  strength: 0.34, mix: 0.20, label: 'Studio White' },
    auto:    { color: [0.24, 0.86, 1.0],  strength: 0.72, mix: 0.70, label: 'Auto Game-Match' },
};

export class StudioStage {
    constructor(scene, stageWrapEl, avatar) {
        this.scene = scene;
        this.stageWrap = stageWrapEl;
        this.avatar = avatar;

        this.envMode = 'loft';
        this.rimPreset = 'cyber';
        this.postFx = {
            bloom: true,
            bloomIntensity: 0.36,
            dof: false,
            ssao: true,
        };
        this.keyAngleDeg = 32;

        // Smooth camera rig
        this.cam = { ...CAMERA_PRESETS.bust };
        this.camTarget = { ...CAMERA_PRESETS.bust };

        // Core scene lighting & post-FX setup
        this.scene.setToneMap({ mode: 'agx', gamma: 2.2 });
        this.scene.setExposure({ mode: 'fixed', compensation: 0.05 });
        this.scene.setMSAA(4);
        this.scene.setFXAA(true);
        this.scene.setAmbient({ color: [0.26, 0.30, 0.42], intensity: 0.9 });

        this.keyLight = this.scene.createLight({
            type: 'directional',
            direction: [-0.38, -0.50, -0.78],
            color: [1.0, 0.98, 0.96],
            intensity: 1.08,
            castsShadow: false,
        });
        this.rimLightL = this.scene.createLight({
            type: 'point',
            position: [-1.15, 1.55, -0.75],
            color: [0.25, 0.85, 1.0],
            intensity: 2.4,
            range: 5.0,
        });
        this.rimLightR = this.scene.createLight({
            type: 'point',
            position: [1.15, 1.50, -0.75],
            color: [0.78, 0.38, 1.0],
            intensity: 2.2,
            range: 5.0,
        });

        this.loftNodes = [];
        this.starNodes = [];
        this.neonL = null;
        this.neonR = null;
        this.haloRing = null;
        this.bokehParticles = null;
        this.emoteParticles = null;

        this._buildLoftSet();
        this._buildStarlightSet();
        this._buildParticles();
        this.applyPostFx();
        this.setEnvironment('loft');
        this.setRimPreset('cyber');
        this._applyCameraImmediate();
    }

    _buildLoftSet() {
        const add = (opts) => {
            const n = this.scene.createMesh(opts);
            this.loftNodes.push(n);
            return n;
        };

        // Main architectural studio backdrop wall
        add({
            mesh: Mesh.box(6.4, 4.2, 0.12),
            position: [0, 1.45, -1.65],
            color: [0.032, 0.038, 0.062, 1.0],
            roughness: 0.88,
            metallic: 0.08,
        });

        // Glossy dark studio floor
        add({
            mesh: Mesh.box(6.4, 0.08, 4.4),
            position: [0, -0.04, 0.1],
            color: [0.025, 0.030, 0.048, 1.0],
            roughness: 0.32,
            metallic: 0.18,
        });

        // Vertical fluted acoustic studio slats across backdrop for clean depth rhythm
        for (let i = -7; i <= 7; i++) {
            const x = i * 0.24;
            if (Math.abs(x) < 0.72) continue; // keep center clean behind silhouette
            add({
                mesh: Mesh.box(0.085, 3.2, 0.06),
                position: [x, 1.55, -1.56],
                color: [0.052, 0.062, 0.098, 1.0],
                roughness: 0.78,
                metallic: 0.15,
            });
        }

        // Subtle recessed hexagonal / circular halo ring behind Seed-san
        this.haloRing = add({
            mesh: Mesh.torus(0.56, 0.011, 48, 12),
            position: [0, 1.38, -1.42],
            rotation: [Math.PI * 0.5, 0, 0],
            color: [0.22, 0.82, 1.0, 1.0],
            emissive: 1.65,
            emissiveColor: [0.22, 0.82, 1.0],
            roughness: 0.2,
        });

        // Outer soft architectural dark frame ring
        add({
            mesh: Mesh.torus(0.64, 0.024, 48, 12),
            position: [0, 1.38, -1.46],
            rotation: [Math.PI * 0.5, 0, 0],
            color: [0.06, 0.075, 0.12, 1.0],
            roughness: 0.55,
            metallic: 0.5,
        });

        // Left & Right vertical studio LED light tubes (HDR emissive -> blooms!)
        this.neonL = add({
            mesh: Mesh.cylinder(0.018, 1.85, 16),
            position: [-0.96, 1.38, -1.36],
            color: [0.22, 0.88, 1.0, 1.0],
            emissive: 2.35,
            emissiveColor: [0.22, 0.88, 1.0],
            roughness: 0.15,
        });
        this.neonR = add({
            mesh: Mesh.cylinder(0.018, 1.85, 16),
            position: [0.96, 1.38, -1.36],
            color: [0.76, 0.36, 1.0, 1.0],
            emissive: 2.35,
            emissiveColor: [0.76, 0.36, 1.0],
            roughness: 0.15,
        });

        // Sleek floating wall shelf + subtle studio accent bar on upper left/right
        add({
            mesh: Mesh.box(0.55, 0.025, 0.16),
            position: [-1.36, 1.55, -1.48],
            color: [0.08, 0.095, 0.145, 1.0],
            roughness: 0.45,
            metallic: 0.35,
        });
        add({
            mesh: Mesh.box(0.55, 0.025, 0.16),
            position: [1.36, 1.55, -1.48],
            color: [0.08, 0.095, 0.145, 1.0],
            roughness: 0.45,
            metallic: 0.35,
        });

        // Creator studio desk surface (visible in Upper / Wide shots)
        add({
            mesh: Mesh.box(1.9, 0.04, 0.65),
            position: [0, 0.78, 0.42],
            color: [0.045, 0.052, 0.080, 1.0],
            roughness: 0.38,
            metallic: 0.22,
        });
        // Desk front edge subtle cyan light strip
        add({
            mesh: Mesh.box(1.86, 0.008, 0.012),
            position: [0, 0.79, 0.10],
            color: [0.25, 0.88, 1.0, 1.0],
            emissive: 1.5,
            emissiveColor: [0.25, 0.88, 1.0],
        });
    }

    _buildStarlightSet() {
        const add = (opts) => {
            const n = this.scene.createMesh(opts);
            this.starNodes.push(n);
            return n;
        };
        this.orbitRing1 = add({
            mesh: Mesh.torus(0.86, 0.006, 64, 10),
            position: [0, 1.40, -1.32],
            rotation: [Math.PI * 0.42, 0.24, 0],
            color: [0.42, 0.76, 1.0, 1.0],
            emissive: 1.85,
            emissiveColor: [0.42, 0.76, 1.0],
        });
        this.orbitRing2 = add({
            mesh: Mesh.torus(1.14, 0.005, 64, 10),
            position: [0, 1.40, -1.42],
            rotation: [Math.PI * 0.58, -0.28, 0.3],
            color: [0.82, 0.45, 1.0, 1.0],
            emissive: 1.75,
            emissiveColor: [0.82, 0.45, 1.0],
        });
    }

    _buildParticles() {
        try {
            // Subtle floating ambient studio bokeh motes
            this.bokehParticles = this.scene.createParticles3D({
                maxParticles: 64,
                rate: 7,
                lifetime: { min: 4.5, max: 8.0 },
                size: { start: 0.018, end: 0.004 },
                color: { start: [0.45, 0.88, 1.0, 0.55], end: [0.75, 0.45, 1.0, 0.0] },
                blend: 'additive',
                space: 'world',
                position: [0, 0.9, -0.85],
                velocity: { direction: [0, 1, 0], spread: 70, speed: 0.14, speedSpread: 0.08 },
            });
            // On-demand 3D emote / bonk spark emitter
            this.emoteParticles = this.scene.createParticles3D({
                maxParticles: 160,
                rate: 0,
                lifetime: { min: 0.65, max: 1.25 },
                size: { start: 0.042, end: 0.005 },
                color: { start: [1.4, 1.2, 0.5, 0.95], end: [1.0, 0.4, 0.8, 0.0] },
                blend: 'additive',
                space: 'world',
                position: [0, 1.45, 0],
                velocity: { direction: [0, 1, 0], spread: 140, speed: 0.75, speedSpread: 0.35 },
            });
        } catch (err) {
            console.warn('[stage] Particles3D unavailable:', err.message);
        }
    }

    burstEmote(kind, headPos = [0, 1.45, 0]) {
        if (!this.emoteParticles?.emit) return;
        const palettes = {
            happy:     { tint: [1.6, 1.25, 0.45, 1.0], count: 22, speed: 0.65, spread: 120 },
            surprised: { tint: [0.45, 1.5, 1.8, 1.0],  count: 26, speed: 0.95, spread: 160 },
            angry:     { tint: [1.9, 0.32, 0.25, 1.0], count: 24, speed: 1.05, spread: 130 },
            sad:       { tint: [0.35, 0.75, 1.7, 1.0], count: 16, speed: 0.35, spread: 90 },
            bonk:      { tint: [1.8, 0.92, 0.35, 1.0], count: 32, speed: 1.25, spread: 170 },
        };
        const p = palettes[kind] || palettes.happy;
        this.emoteParticles.emit({
            count: p.count,
            position: [headPos[0], headPos[1] + 0.14, headPos[2] + 0.05],
            direction: [0, 1, 0.25],
            spread: p.spread,
            speed: p.speed,
            speedSpread: p.speed * 0.45,
            sizeScale: 1.0,
            lifeScale: 1.0,
            tint: p.tint,
        });
    }

    setEnvironment(mode) {
        this.envMode = mode;
        this.stageWrap.classList.remove('chroma', 'transparent');

        const showLoft = mode === 'loft';
        const showStars = mode === 'starlight';
        for (const n of this.loftNodes) n.visible = showLoft;
        for (const n of this.starNodes) n.visible = showStars;
        if (this.bokehParticles) {
            this.bokehParticles.visible = showLoft || showStars;
        }

        // Clear sky features first
        this.scene.setAtmosphere(null);
        this.scene.setStarfield(null);

        if (mode === 'loft') {
            this.scene.setAmbient({ color: [0.28, 0.32, 0.44], intensity: 0.9 });
            this._updateKeyLight([1.0, 0.98, 0.96], 1.08);
            this.avatar.setLookdev({ keyWarmth: 0.05 });
        } else if (mode === 'sunset') {
            this.scene.setAtmosphere({
                enabled: true,
                turbidity: 16,
                sunDirection: [0.36, 0.16, -0.92],
                sunColor: [1.0, 0.68, 0.42],
                sunIntensity: 48.0,
                groundAlbedo: [0.24, 0.14, 0.18],
            });
            this.scene.setAmbient({ color: [0.52, 0.34, 0.38], intensity: 0.92 });
            this._updateKeyLight([1.0, 0.80, 0.62], 1.10);
            this.avatar.setLookdev({ keyWarmth: 0.45 });
            this.setRimPreset('sunset');
        } else if (mode === 'starlight') {
            this.scene.setStarfield({ enabled: true, starCount: 1800, starSize: 1.35 });
            this.scene.setAmbient({ color: [0.22, 0.26, 0.45], intensity: 0.85 });
            this._updateKeyLight([0.90, 0.94, 1.0], 1.05);
            this.avatar.setLookdev({ keyWarmth: -0.25 });
            this.setRimPreset('violet');
        } else if (mode === 'transparent') {
            this.stageWrap.classList.add('transparent');
            this.scene.setAmbient({ color: [0.40, 0.42, 0.48], intensity: 0.9 });
            this._updateKeyLight([1.0, 0.98, 0.96], 1.05);
            this.avatar.setLookdev({ keyWarmth: 0.0 });
        } else if (mode === 'chroma') {
            this.stageWrap.classList.add('chroma');
            this.scene.setAmbient({ color: [0.40, 0.42, 0.48], intensity: 0.9 });
            this._updateKeyLight([1.0, 0.98, 0.96], 1.05);
            this.avatar.setLookdev({ keyWarmth: 0.0 });
        }
    }

    setKeyAngle(deg) {
        this.keyAngleDeg = deg;
        const rad = (deg * Math.PI) / 180;
        const dir = [-Math.sin(rad) * 0.85, -0.48, -Math.cos(rad) * 0.85];
        if (this.keyLight?.setDirection) this.keyLight.setDirection(dir[0], dir[1], dir[2]);
        else if (this.keyLight) this.keyLight.direction = dir;
    }

    _updateKeyLight(color, intensity) {
        if (!this.keyLight) return;
        this.keyLight.color = color;
        this.keyLight.intensity = intensity;
        this.setKeyAngle(this.keyAngleDeg);
    }

    setAvatar(avatar) {
        this.avatar = avatar;
        this.setRimPreset(this.rimPreset);
    }

    setRimPreset(presetKey) {
        this.rimPreset = presetKey;
        const p = RIM_PRESETS[presetKey] || RIM_PRESETS.cyber;
        this.avatar.setAdaptiveRimTint(p.color[0], p.color[1], p.color[2], p.strength, p.mix);
        if (this.rimLightL) this.rimLightL.color = p.color;
    }

    applyPostFx(patch = null) {
        if (patch) Object.assign(this.postFx, patch);
        if (this.postFx.bloom) {
            this.scene.setBloom({ threshold: 1.02, intensity: this.postFx.bloomIntensity, radius: 0.72 });
        } else {
            this.scene.setBloom(null);
        }
        if (this.postFx.ssao) {
            this.scene.setSSAO({ radius: 0.24, bias: 0.015, intensity: 0.42 });
        } else {
            this.scene.setSSAO(null);
        }
        if (this.postFx.dof) {
            this.scene.setDepthOfField({
                focusDistance: Math.max(0.5, this.cam.dist),
                focalLength: 0.85,
                maxBlur: 0.55,
            });
        } else {
            this.scene.setDepthOfField(null);
        }
    }

    setCameraPreset(key) {
        const p = CAMERA_PRESETS[key];
        if (!p) return;
        Object.assign(this.camTarget, p);
    }

    orbitBy(dx, dy) {
        this.camTarget.yaw = Math.max(-1.45, Math.min(1.45, this.camTarget.yaw - dx * 0.006));
        this.camTarget.pitch = Math.max(-0.42, Math.min(0.62, this.camTarget.pitch + dy * 0.005));
    }

    zoomBy(deltaSign) {
        this.camTarget.dist = Math.max(0.45, Math.min(2.65, this.camTarget.dist + deltaSign * 0.08));
    }

    _applyCameraImmediate() {
        const cy = Math.cos(this.cam.pitch);
        this.scene.setCamera({
            position: [
                Math.sin(this.cam.yaw) * cy * this.cam.dist,
                this.cam.targetY + Math.sin(this.cam.pitch) * this.cam.dist,
                Math.cos(this.cam.yaw) * cy * this.cam.dist,
            ],
            target: [0.0, this.cam.targetY, 0.0],
            fov: this.cam.fov,
        });
    }

    step(dt, audioEnergy = 0) {
        // Smooth camera damping
        const k = 1.0 - Math.exp(-Math.max(dt, 0.001) * 9.5);
        let moved = false;
        for (const prop of ['yaw', 'pitch', 'dist', 'targetY', 'fov']) {
            const diff = this.camTarget[prop] - this.cam[prop];
            if (Math.abs(diff) > 1e-4) {
                this.cam[prop] += diff * k;
                moved = true;
            }
        }
        if (moved) {
            this._applyCameraImmediate();
            if (this.postFx.dof) {
                this.scene.setDepthOfField({
                    focusDistance: Math.max(0.5, this.cam.dist),
                    focalLength: 0.85,
                    maxBlur: 0.55,
                });
            }
        }

        const t = performance.now() * 0.001;
        // Gentle celestial ring rotation in Starlight mode
        if (this.envMode === 'starlight' && this.orbitRing1 && this.orbitRing2) {
            this.orbitRing1.setRotation(Math.PI * 0.42 + Math.sin(t * 0.4) * 0.08, t * 0.25, 0);
            this.orbitRing2.setRotation(Math.PI * 0.58, -t * 0.18, 0.3 + Math.cos(t * 0.3) * 0.1);
        }

        // Subtle audio-reactive studio halo pulse & Auto Game-Match adaptive rim
        if (this.rimPreset === 'auto') {
            const hue = (t * 0.12) % 1.0;
            const r = 0.5 + 0.5 * Math.cos(6.28318 * (hue + 0.00));
            const g = 0.5 + 0.5 * Math.cos(6.28318 * (hue + 0.33));
            const b = 0.5 + 0.5 * Math.cos(6.28318 * (hue + 0.67));
            const boost = 0.65 + Math.min(0.45, audioEnergy * 0.8);
            this.avatar.setAdaptiveRimTint(r, g, b, boost, 0.72);
            if (this.rimLightL) this.rimLightL.color = [r, g, b];
        } else if (audioEnergy > 0.05) {
            const p = RIM_PRESETS[this.rimPreset] || RIM_PRESETS.cyber;
            const boost = p.strength + Math.min(0.35, audioEnergy * 0.65);
            this.avatar.setAdaptiveRimTint(p.color[0], p.color[1], p.color[2], boost, p.mix);
        }
    }
}
