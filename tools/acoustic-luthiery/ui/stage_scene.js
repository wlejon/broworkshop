// ui/stage_scene.js — 3D architectural stage, lighting, resonator mesh & CSG
// lifecycle, acoustic diffuser vanes, zone rings, and camera presets.

import { Camera, sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { quatFromEuler } from "/lib/kit/math3d.js";
import { MATERIALS } from "/app/kernels/modal_physics.js";
import {
  buildResonatorMesh, paintEigenmodeColors, buildCutterMesh, buildCurvedVaneMesh,
} from "/app/geometry/resonator_mesh.js";

export function createStageScene({ modalKernel, chamberKernel, scaleVis }) {
  const vp = sceneViewport('#stage3d', {
    orbit: {
      target: [0, 0.58, 0],
      dist: 3.85,
      fov: 40,
      near: 0.08,
      far: 120,
      rot: orbitRotation(-0.46, -0.32),
    },
    controls: { minDist: 1.5, maxDist: 16.0 },
  });
  const scene = vp.scene;
  scene.setAmbient([0.20, 0.23, 0.30]);
  scene.setToneMap({ mode: 'aces' });
  scene.setExposure({ compensation: 0.40 });

  scene.createLight({
    type: 'directional', direction: [-0.45, -0.82, -0.42],
    color: [1.0, 0.96, 0.88], intensity: 3.2, castsShadow: true, name: 'key',
  });
  scene.createLight({
    type: 'directional', direction: [0.68, -0.32, 0.58],
    color: [0.42, 0.72, 1.0], intensity: 1.55, name: 'fill',
  });
  scene.createLight({
    type: 'directional', direction: [0.05, 0.35, -0.92],
    color: [0.98, 0.66, 0.38], intensity: 1.25, name: 'rim',
  });

  // Architectural dark-slate stage plinth + brass reference rings (clear of vanes)
  scene.createMesh({
    mesh: Mesh.cylinder(4.2, 0.06, 64),
    color: '#1b2232', roughness: 0.74, metallic: 0.20,
    position: [0, -0.06, 0], receivesShadow: true, name: 'stage_plinth',
  });
  scene.createMesh({
    mesh: Mesh.torus(1.06, 0.010, 72, 10),
    color: '#9e7a3e', roughness: 0.30, metallic: 0.88,
    position: [0, 0.011, 0], name: 'ring_inner',
  });
  scene.createMesh({
    mesh: Mesh.torus(3.55, 0.012, 80, 10),
    color: '#3a4a64', roughness: 0.52, metallic: 0.5,
    position: [0, 0.013, 0], name: 'ring_outer',
  });

  // Sculptural luthier gantry (bell) & nodal cradles (marimba), zero mesh overlap
  const gantryCord = scene.createMesh({
    mesh: Mesh.cylinder(0.007, 0.20, 12),
    color: '#d8b678', roughness: 0.28, metallic: 0.92,
    position: [0, 1.15, 0], name: 'gantry_cord',
  });
  const bellStandPosts = [
    scene.createMesh({ mesh: Mesh.cylinder(0.020, 0.66, 16), color: '#3b3228', roughness: 0.58, metallic: 0.38, position: [-0.74, 0.67, 0], name: 'gantry_l' }),
    scene.createMesh({ mesh: Mesh.cylinder(0.020, 0.66, 16), color: '#3b3228', roughness: 0.58, metallic: 0.38, position: [0.74, 0.67, 0], name: 'gantry_r' }),
    scene.createMesh({ mesh: Mesh.box(0.80, 0.022, 0.026), color: '#ad8544', roughness: 0.28, metallic: 0.88, position: [0, 1.356, 0], name: 'gantry_bar' }),
    gantryCord,
  ];
  const marimbaCradles = [
    scene.createMesh({ mesh: Mesh.box(0.028, 0.20, 0.28), color: '#3f3024', roughness: 0.58, metallic: 0.25, position: [-0.30, 0.21, 0], visible: false, name: 'cradle_l' }),
    scene.createMesh({ mesh: Mesh.box(0.028, 0.20, 0.28), color: '#3f3024', roughness: 0.58, metallic: 0.25, position: [0.30, 0.21, 0], visible: false, name: 'cradle_r' }),
  ];

  const bowlStand = [
    scene.createMesh({ mesh: Mesh.cylinder(0.13, 0.5, 40), color: '#3f3024', roughness: 0.58, metallic: 0.25, visible: false, name: 'bowl_post' }),
    scene.createMesh({ mesh: Mesh.cylinder(0.20, 0.03, 40), color: '#7a2f38', roughness: 0.9, metallic: 0, visible: false, name: 'bowl_cushion' }),
  ];

  // Quiet Zone (indigo), Focus Zone (gold), Listener (cyan) & floor Strike Ripple
  const quietRingNode = scene.createMesh({
    mesh: Mesh.torus(0.65, 0.020, 48, 12),
    color: '#6366f1', emissive: 0.65, emissiveColor: '#818cf8',
    roughness: 0.3, metallic: 0.4, position: [-2.1, 0.022, 2.2], name: 'quiet_zone',
  });
  const focusRingNode = scene.createMesh({
    mesh: Mesh.torus(0.65, 0.022, 48, 12),
    color: '#f2b84b', emissive: 0.72, emissiveColor: '#fbbf24',
    roughness: 0.28, metallic: 0.5, position: [1.85, 0.024, 2.05], name: 'focus_zone',
  });
  const listenerNode = scene.createMesh({
    mesh: Mesh.sphere(0.11, 20, 14),
    color: '#38bdf8', emissive: 0.55, emissiveColor: '#7dd3fc',
    roughness: 0.25, metallic: 0.5, position: [1.85, 0.22, 2.05], name: 'listener_ear',
  });
  const strikeRingNode = scene.createMesh({
    mesh: Mesh.torus(0.28, 0.010, 48, 10),
    color: '#fef08a', emissive: 1.3, emissiveColor: '#f5b041',
    roughness: 0.2, metallic: 0.3, position: [0, 0.015, 0], visible: false, name: 'strike_ripple',
  });
  const contactMarkerNode = scene.createMesh({
    mesh: Mesh.sphere(0.030, 16, 12),
    color: '#fff7ed', emissive: 1.4, emissiveColor: '#fbbf24',
    roughness: 0.15, metallic: 0.2, position: [0, 0.58, 0], visible: false, name: 'strike_contact',
  });

  // Track stage plinth & rings so resonator-only picking never hits non-instrument geometry
  const stageStaticNodes = [
    scene.findByName('stage_plinth'),
    scene.findByName('ring_inner'),
    scene.findByName('ring_outer'),
  ].filter(Boolean);

  let resonatorMesh = null;
  let resonatorNode = null;
  let csgPreviewNode = null;
  const vaneNodes = [];
  let lastVaneCurve = NaN;

  // How far it stands above where its mesh is made (about 0.58 m up): a tall
  // one is raised clear of the floor, and the bell's bar with it.
  let lift = 0;

  function placeOnStand(familyKey) {
    const tall = modalKernel.values.SCALE_LEN * scaleVis;
    const bottom = 0.58 - tall * (familyKey === 'bell' ? 0.5 : 0.42);
    lift = familyKey === 'bell' || familyKey === 'vessel' ? Math.max(0, 0.10 - bottom) : 0;
    for (const n of [resonatorNode, csgPreviewNode]) if (n) n.position = [0, lift, 0];
    if (familyKey === 'bell') {
      const top = 0.58 + tall * 0.5 + lift + 0.015, bar = Math.max(1.356, top + 0.10), span = bar - 0.022 - top;
      for (const post of bellStandPosts.slice(0, 2)) {
        post.scale = [1, bar / 1.356, 1];
        post.position = [post.position[0], 0.67 * bar / 1.356, 0];
      }
      bellStandPosts[2].position = [0, bar, 0];
      gantryCord.position = [0, top + span * 0.5, 0];
      gantryCord.scale = [1, span / 0.40, 1];
    } else if (familyKey === 'vessel') {
      const under = bottom + lift + 0.02;
      bowlStand[0].position = [0, (under - 0.05) / 2, 0];
      bowlStand[0].scale = [1, Math.max(0.01, under - 0.05), 1];
      bowlStand[1].position = [0, under - 0.03, 0];
    } else if (familyKey === 'plate') {
      const under = 0.58 - modalKernel.values.WALL_BASE * scaleVis * 0.4;
      bowlStand[0].position = [0, under / 2, 0];
      bowlStand[0].scale = [0.3, under, 0.3];
    }
  }

  function syncStandVisibility(familyKey) {
    bowlStand[0].visible = familyKey === 'vessel' || familyKey === 'plate';
    bowlStand[1].visible = familyKey === 'vessel';
    placeOnStand(familyKey);
    const showBell = familyKey === 'bell';
    const showBar = familyKey === 'bar';
    for (const n of bellStandPosts) n.visible = showBell;
    for (const n of marimbaCradles) n.visible = showBar;
    if (showBar) {
      const halfSpan = Math.max(0.18, modalKernel.values.SCALE_LEN * scaleVis * 0.276);
      marimbaCradles[0].position = [-halfSpan, 0.21, 0];
      marimbaCradles[1].position = [halfSpan, 0.21, 0];
    }
  }

  function rebuildResonatorGeometry(state, familyId, updateColorsOnly = false) {
    const mat = MATERIALS[state.materialKey] || MATERIALS.bell_bronze;
    if (!updateColorsOnly || !resonatorMesh) {
      let mesh = buildResonatorMesh(modalKernel, familyId, modalKernel.values, scaleVis);
      for (const op of state.csgOps) {
        const cutter = buildCutterMesh(op);
        try {
          const next = op.op === 'union' ? mesh.booleanUnion(cutter) : mesh.booleanDifference(cutter);
          if (next && next.vertexCount > 0 && next.triangleCount > 0) {
            mesh = next;
            mesh.computeNormals();
          }
        } catch (e) {
          // Keep prior valid manifold if cutter misses or degenerates
        }
      }
      resonatorMesh = mesh;
    }

    paintEigenmodeColors(resonatorMesh, {
      familyId,
      knobs: modalKernel.values,
      materialKey: state.materialKey,
      modeAmps: state.liveModeAmps,
      soloMode: state.soloMode,
      phase: state.phase,
      heatmapMode: state.heatmapMode,
      vibrationBoost: Math.max(0.35, state.strikeFlash),
      scaleVis,
    });

    if (!resonatorNode) {
      resonatorNode = scene.createMesh({
        mesh: resonatorMesh,
        color: '#ffffff',
        vertexColorTint: true,
        metallic: mat.metallic,
        roughness: mat.roughness,
        castsShadow: true,
        receivesShadow: true,
        name: 'resonator',
      });
    } else {
      resonatorNode.updateMesh(resonatorMesh);
      resonatorNode.metallic = mat.metallic;
      resonatorNode.roughness = mat.roughness;
    }
    if (!updateColorsOnly) placeOnStand(state.familyKey);
    return resonatorMesh;
  }

  function syncVaneNodes() {
    const poses = chamberKernel.getVanePoses();
    const curveChanged = Math.abs(chamberKernel.values.VANE_CURVE - lastVaneCurve) > 0.008;
    const sharedMesh = (vaneNodes.length === 0 || curveChanged)
      ? buildCurvedVaneMesh(chamberKernel.values.VANE_CURVE, 0.38, 1.42, 0.055)
      : null;
    if (sharedMesh) lastVaneCurve = chamberKernel.values.VANE_CURVE;

    for (let i = 0; i < poses.length; i++) {
      const p = poses[i];
      const q = quatFromEuler(0, p.yaw, 0);
      if (!vaneNodes[i]) {
        vaneNodes[i] = scene.createMesh({
          mesh: sharedMesh,
          color: i % 2 === 0 ? '#a8804a' : '#856540',
          metallic: 0.42,
          roughness: 0.44,
          position: [p.x, 0.016, p.z],
          rotation: q,
          castsShadow: true,
          receivesShadow: true,
          name: `baffle_vane_${i}`,
        });
      } else {
        if (sharedMesh) vaneNodes[i].updateMesh(sharedMesh);
        vaneNodes[i].position = [p.x, 0.016, p.z];
        vaneNodes[i].rotation = q;
      }
    }
  }

  function syncZoneNodes(state, audio) {
    quietRingNode.position = [state.quietZone.x, 0.025, state.quietZone.z];
    focusRingNode.position = [state.focusZone.x, 0.025, state.focusZone.z];
    listenerNode.position = [state.listenerPos[0], 0.22, state.listenerPos[2]];
    audio.setListenerPose(state.listenerPos, [0, 0.58, 0]);
  }

  function syncCsgPreview(state) {
    if (!state.cutting) {
      if (csgPreviewNode) csgPreviewNode.visible = false;
      return;
    }
    const L = modalKernel.values.SCALE_LEN * scaleVis;
    const spec = {
      shape: state.csgSpec.shape,
      op: state.csgSpec.op,
      radius: state.csgSpec.radius,
      length: 0.95,
      x: state.familyKey === 'bar' ? state.csgSpec.pos * L : 0,
      y: state.familyKey === 'bar' ? 0.58 : 0.58 + state.csgSpec.pos * L,
      z: 0,
      axis: state.familyKey === 'bar' ? 'y' : 'z',
    };
    const cm = buildCutterMesh(spec);
    if (!csgPreviewNode) {
      csgPreviewNode = scene.createMesh({
        mesh: cm,
        color: [0.98, 0.45, 0.35, 0.38],
        roughness: 0.3,
        metallic: 0.1,
        name: 'csg_preview',
      });
    } else {
      csgPreviewNode.updateMesh(cm);
      csgPreviewNode.color = state.csgSpec.op === 'union' ? [0.25, 0.85, 0.62, 0.40] : [0.98, 0.42, 0.36, 0.40];
      csgPreviewNode.visible = true;
    }
    csgPreviewNode.position = [0, lift, 0];
  }

  /** The panels, the places in the room and who listens: only in the room's view. */
  function showRoom(on) {
    for (const n of [...vaneNodes, quietRingNode, focusRingNode, listenerNode]) n.visible = on;
  }

  function setCameraPreset(preset) {
    if (preset === 'chamber') {
      vp.reframe([0, 0.42, 0.45], 6.9, { yaw: -0.42, pitch: -0.58 });
    } else {
      vp.reframe([0, 0.58, 0], 3.85, { yaw: -0.46, pitch: -0.32 });
    }
    scene.setCamera(Camera.orbitViewOpts(vp.cam, vp.canvas));
  }

  // Pick strictly against the sculpted resonator mesh so foreground baffle vanes
  // never block striking and clicking empty stage floor never misfires a note.
  function pickResonator(localX, localY) {
    if (!resonatorNode) return null;
    const ray = scene.unprojectLocal(localX, localY);
    if (!ray) return null;
    const hideList = [
      ...stageStaticNodes,
      ...bellStandPosts,
      ...marimbaCradles,
      ...bowlStand,
      ...vaneNodes,
      quietRingNode,
      focusRingNode,
      listenerNode,
      strikeRingNode,
      contactMarkerNode,
      csgPreviewNode,
    ].filter(Boolean);
    const prevVis = hideList.map((n) => n.visible);
    for (const n of hideList) n.visible = false;
    const hit = scene.raycast(ray.origin, ray.dir, 40);
    for (let i = 0; i < hideList.length; i++) hideList[i].visible = prevVis[i];
    if (!hit || !hit.point) return null;
    if (hit.node && hit.node.name && hit.node.name !== 'resonator') return null;
    // `at` is the place on its mesh, `point` the one in the room.
    return { point: hit.point, at: [hit.point[0], hit.point[1] - lift, hit.point[2]] };
  }

  return {
    vp,
    scene,
    strikeRingNode,
    contactMarkerNode,
    getMesh: () => resonatorMesh,
    syncStandVisibility,
    rebuildResonatorGeometry,
    syncVaneNodes,
    syncZoneNodes,
    syncCsgPreview,
    showRoom,
    setCameraPreset,
    pickResonator,
  };
}
