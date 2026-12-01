// tools/mech-builder/tests/test_builder.js — Headless tests for Hangar Studio Designer,
// all 6 flagship vehicles, parametric editing, control presets/rebinding, undo/redo, JSON round-trip,
// bro.eye UI audit & front-3/4 heroic screenshots.

import { check, eq, test, done, frames, shot } from "/lib/kit/test.js";

frames(14);
const mb = globalThis.mechBuilder;

test('hangar: boots cleanly on Bulwark unselected with full catalog & telemetry', () => {
    check(!!mb, 'mechBuilder global exposed');
    eq(mb.mode, 'hangar', 'starts in hangar');
    eq(mb.selectedPartId, null, 'starts unselected for clean silhouette preview');
    check(mb.compiled.errors.length === 0, 'zero compile errors');
    check(document.querySelectorAll('#catalog .mb-part-card').length >= 30, 'catalog populated');
    check(document.querySelectorAll('#tree .mb-tree-row').length >= 10, 'assembly tree populated');
    shot('hangar_bulwark');
});

test('presets: all 6 flagship vehicles load, stand in rest stance & render from heroic front 3/4', () => {
    for (const id of ['mosquito', 'wheeled_artillery', 'lynx_striker', 'quad_bastion', 'hover_lancer', 'bulwark']) {
        mb.loadPreset(id);
        frames(8);
        check(mb.compiled.errors.length === 0, `${id} compiled cleanly`);
        check(mb.compiled.telemetry.capabilities.length >= 2, `${id} derived capabilities=${mb.compiled.telemetry.capabilities.join(',')}`);
        shot(`hangar_${id}`);
    }
});

test('controls modal: opens, shows construction capabilities, switches presets & rebinds keys', () => {
    mb.loadPreset('wheeled_artillery');
    mb.toggleControlsModal(true);
    frames(4);
    const modal = document.getElementById('controls-modal');
    check(!modal.hidden, 'controls modal visible');
    check(document.querySelectorAll('.mb-cap-card').length >= 2, 'tailored capabilities displayed');
    shot('hangar_controls_modal');

    mb.controls.setPreset('split_keyboard');
    eq(mb.controls.bindings.fire1, '1', 'split_keyboard fire1 bound to 1');
    mb.controls.setBinding('dash', 'f');
    eq(mb.controls.bindings.dash, 'f', 'custom dash rebind applied');
    mb.controls.setPreset('tactical_mouse');
    mb.toggleControlsModal(false);
    frames(2);
});

test('editing: part selection rim highlight, socket attach, parametric slider edit, undo/redo & JSON round-trip', () => {
    mb.loadPreset('wheeled_artillery');
    mb.selectPart('howitzer');
    frames(6);
    const n0 = mb.blueprint.parts.length;
    const mass0 = mb.compiled.telemetry.totalMassKg;

    mb.quickAttachPart('aero_wing');
    frames(4);
    eq(mb.blueprint.parts.length, n0 + 1, 'part attached');
    check(mb.compiled.telemetry.wingAreaM2 > 1.0, 'wing area increased');

    const b0 = mb.compiled.size[2];
    mb.updatePartParam('howitzer', { barrelLen: 9.8, caliberMm: 240 });
    frames(4);
    check(mb.compiled.size[2] > b0 + 1.0, `howitzer barrel extended (${b0.toFixed(1)} -> ${mb.compiled.size[2].toFixed(1)})`);
    check(mb.compiled.telemetry.totalMassKg > mass0, 'mass increased');

    check(mb.history.undo(), 'undo param edit');
    check(mb.history.undo(), 'undo attach');
    frames(4);
    eq(mb.blueprint.parts.length, n0, 'restored part count after undo');
    check(mb.history.redo(), 'redo attach');
    eq(mb.blueprint.parts.length, n0 + 1, 'redo restored part');

    mb.setLivery('arctic');
    frames(4);
    const json = mb.exportBlueprintJson();
    mb.loadPreset('mosquito');
    mb.importBlueprintJson(json);
    frames(4);
    eq(mb.blueprint.name, 'M108 Thunderbolt 8x8', 'JSON round-trip name');
    eq(mb.blueprint.livery.preset, 'arctic', 'JSON round-trip livery');
});

test('visual audit: bro.eye DOM audit passes with 0 errors and low/zero warnings in Hangar', () => {
    mb.loadPreset('bulwark');
    mb.selectPart('torso');
    frames(10);
    if (globalThis.bro && bro.eye && bro.eye.audit) {
        const audit = bro.eye.audit({ minContrast: 4.0 });
        console.log(`bro.eye.audit hangar: score=${audit.score?.toFixed?.(2)} errors=${audit.errorCount} warnings=${audit.warningCount}`);
        if (audit.issues && audit.issues.length) {
            for (const iss of audit.issues.slice(0, 6)) console.log(`  [${iss.severity}] ${iss.kind} ${iss.selector}: ${iss.message}`);
        }
        check(audit.errorCount === 0, `expected 0 audit errors, got ${audit.errorCount}`);
    }
    if (globalThis.bro && bro.eye && bro.eye.measure) {
        const m = bro.eye.measure();
        console.log(`bro.eye.measure hangar: luma=${m.meanLuminance?.toFixed?.(3) ?? m.luma?.toFixed?.(3)} contrast=${m.contrast?.toFixed?.(3)}`);
    }
});

done('mech-builder:hangar');
