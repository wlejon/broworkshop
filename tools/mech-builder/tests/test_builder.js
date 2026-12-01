// tools/mech-builder/tests/test_builder.js — the hangar: every starter design
// loads clean, the catalog and budgets show, a piece placed by clicking a
// surface mounts on what was clicked (mirrored across x), shaping a piece
// moves mass, cost and power, undo/redo and JSON round-trip, the controls
// modal, and a bro.eye audit of the panels.

import { check, eq, test, done, frames, shot } from "/lib/kit/test.js";
import { DESIGN_ORDER } from "/lib/mech/designs.js";
import { PIECE_LIST } from "/lib/mech/pieces.js";

frames(14);
const mb = globalThis.mechBuilder;
const partByLabel = (label) => mb.blueprint.parts.find((p) => p.label === label);

test('hangar: boots on the Warden, unselected, with the catalog, tree and budgets', () => {
    check(!!mb, 'mechBuilder global exposed');
    eq(mb.mode, 'hangar', 'starts in the hangar');
    eq(mb.selectedPartId, null, 'starts unselected');
    eq(mb.compiled.errors.length, 0, 'no compile errors');
    eq(document.querySelectorAll('#catalog .mb-part-card').length, PIECE_LIST.length, 'a card per piece');
    check(document.querySelectorAll('#tree .mb-tree-row').length >= 10, 'assembly tree populated');
    check(document.querySelectorAll('#telemetry .mb-budget').length >= 3, 'cost, power and balance bars');
    shot('hangar_warden');
});

test('designs: every starter design compiles clean, can move, and renders', () => {
    for (const id of DESIGN_ORDER) {
        mb.loadPreset(id);
        frames(8);
        const t = mb.compiled.telemetry;
        eq(mb.compiled.errors.length, 0, `${id} compiles (${mb.compiled.errors.join('; ')})`);
        check(mb.compiled.readiness.mobile, `${id} can move: ${t.capabilities.join(',')}`);
        check(t.supplyMW > 0 && t.cost > 0, `${id} has power (${t.supplyMW} MW) and a cost (${t.cost} cr, ${t.costClassLabel})`);
        shot(`hangar_${id}`);
    }
});

test('placing: a click on the hull mounts a plate on it, standing on the surface, with its twin', () => {
    mb.loadPreset('bastion');
    frames(6);
    const n0 = mb.blueprint.parts.length, i0 = mb.compiled.instances.length;
    mb.setPlaceType('plate');
    // The canvas point over the hull's right flank, found from the mech: project a point on it.
    const hull = mb.compiled.instances.find((i) => i.label === 'Hull');
    const b = hull.piece.bounds;
    const target = [b.max[0] * 0.98, hull.restPose.pos[1] + (b.min[1] + b.max[1]) * 0.5, 0];
    const sc = mb.vp.toScreen(target);
    check(sc && !sc.behind, 'the hull flank is on screen');
    const pl = mb.hangar.placementAt(sc.x, sc.y);
    check(!!pl, 'a placement under the cursor');
    eq(pl.parentInst.label, 'Hull', 'it mounts on the hull');
    const r = mb.vp.canvas.getBoundingClientRect();
    mb.vp.canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: r.left + sc.x, clientY: r.top + sc.y, bubbles: true }));
    frames(4);
    eq(mb.blueprint.parts.length, n0 + 1, 'one part added');
    const added = mb.blueprint.parts[mb.blueprint.parts.length - 1];
    eq(added.parentId, partByLabel('Hull').id, 'mounted on the hull');
    check(added.mirror, 'mirrored (placed off the centre line)');
    eq(mb.compiled.instances.length, i0 + 2, 'it and its twin');
    mb.setPlaceType(null);
});

test('editing: shaping a piece moves mass, cost and power; undo/redo; JSON round-trip', () => {
    mb.loadPreset('thunderbolt');
    frames(4);
    const gun = partByLabel('Main gun');
    const n0 = mb.blueprint.parts.length;
    const t0 = { ...mb.compiled.telemetry };
    mb.selectPart(gun.id);
    mb.updatePartParam(gun.id, { caliber: 180, length: 6 });
    frames(4);
    const t1 = mb.compiled.telemetry;
    check(t1.totalMassKg > t0.totalMassKg, `a bigger gun is heavier (${t0.totalMassKg} -> ${t1.totalMassKg} kg)`);
    check(t1.cost > t0.cost, `and dearer (${t0.cost} -> ${t1.cost} cr)`);
    check(t1.combatMW > t0.combatMW, `and draws more firing (${t0.combatMW.toFixed(1)} -> ${t1.combatMW.toFixed(1)} MW)`);

    mb.quickAttachPart('vent');
    frames(2);
    eq(mb.blueprint.parts.length, n0 + 1, 'quick attach adds a part');
    check(mb.history.undo(), 'undo attach');
    check(mb.history.undo(), 'undo param edit');
    frames(2);
    eq(mb.blueprint.parts.length, n0, 'part count restored');
    eq(mb.compiled.telemetry.totalMassKg, t0.totalMassKg, 'mass restored');
    check(mb.history.redo(), 'redo param edit');
    check(mb.compiled.telemetry.totalMassKg > t0.totalMassKg, 'redo reapplies it');

    mb.setLivery('arctic');
    frames(2);
    const json = mb.exportBlueprintJson();
    mb.loadPreset('mosquito');
    mb.importBlueprintJson(json);
    frames(4);
    eq(mb.blueprint.name, 'Thunderbolt', 'JSON round-trip name');
    eq(mb.blueprint.livery.preset, 'arctic', 'JSON round-trip livery');
});

test('controls modal: shows the capabilities, switches schemes and rebinds', () => {
    mb.loadPreset('mosquito');
    mb.toggleControlsModal(true);
    frames(4);
    check(!document.getElementById('controls-modal').hidden, 'modal visible');
    check(document.querySelectorAll('.mb-cap-card').length >= 2, `capabilities shown (${mb.compiled.telemetry.capabilities.join(',')})`);
    shot('hangar_controls_modal');
    mb.controls.setPreset('split_keyboard');
    eq(mb.controls.bindings.fire1, '1', 'split_keyboard fires group 1 on 1');
    mb.controls.setBinding('boost', 'f');
    eq(mb.controls.bindings.boost, 'f', 'rebind applied');
    mb.controls.setPreset('tactical_mouse');
    mb.toggleControlsModal(false);
    frames(2);
});

test('visual audit: bro.eye finds no errors in the hangar', () => {
    mb.loadPreset('warden');
    mb.selectPart(partByLabel('Torso').id);
    frames(10);
    shot('hangar_warden_selected');
    if (globalThis.bro && bro.eye && bro.eye.audit) {
        const audit = bro.eye.audit({ minContrast: 4.0 });
        for (const iss of (audit.issues || []).slice(0, 6)) console.log(`  [${iss.severity}] ${iss.kind || iss.rule} ${iss.selector}: ${iss.message}`);
        eq(audit.errorCount, 0, 'audit errors');
    }
});

done('mech-builder:hangar');
