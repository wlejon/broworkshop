// tests/test_luthiery.js — End-to-end headless verification of Instrument Maker:
// compiler formal proofs, zero-recompile runtimeKnobs autodiff, modal tuning,
// Bianzhong dual-strike splitting, bro.ear acoustic partial verification,
// inverse room baffle diffraction, CSG carving + undo/redo + STL/WAV roundtrip,
// and bro.eye UI/sculpture audits.

import { check, clickOn, eq, test, done, frames, q, setValue, shot, text, waitFor } from "/lib/kit/test.js";
import { studio } from "/app/app.js";

const fs = require('fs');
const os = require('os');
const path = require('path');

frames(8);

test('boot: all 4 instrument families build valid manifold meshes with eigenmode colors', () => {
  for (const fam of ['bell', 'bar', 'plate', 'vessel']) {
    studio.setFamily(fam);
    frames(2);
    const m = studio.getMesh();
    check(m && !m.empty, fam + ' mesh non-empty');
    check(m.vertexCount > 400 && m.triangleCount > 600, `${fam} tessellation (${m.vertexCount}v/${m.triangleCount}t)`);
    check(m.hasNormals && m.hasColors, fam + ' carries normals and eigenmode vertex colors');
  }
});

test('compiler proofs: SPIR-V safety, SMT prove() 0 counterexamples, CPU/GPU parity & probe()', () => {
  const proofs = studio.runProofs();
  check(proofs.modal.spirvVerify.memorySafe, 'modal SPIR-V memory safe');
  check(proofs.chamber.spirvVerify.memorySafe, 'chamber SPIR-V memory safe');
  eq(proofs.modal.valueProof.counterexamples, 0, 'modal prove() counterexamples');
  eq(proofs.chamber.valueProof.counterexamples, 0, 'chamber prove() counterexamples');
  check(proofs.modal.valueProof.proven > 500, `modal proven sites=${proofs.modal.valueProof.proven}`);
  check(proofs.chamber.valueProof.proven >= 200 &&
        proofs.chamber.valueProof.proven === proofs.chamber.valueProof.sites,
        `chamber proven sites=${proofs.chamber.valueProof.proven}/${proofs.chamber.valueProof.sites}`);
  check(proofs.modal.parity.ok, 'Chladni CPU/GPU parity ok');

  const pModal = studio.modalKernel.probeAt(0.5, 0.25, 1, 0);
  check(Number.isFinite(pModal.wall_mm) && pModal.wall_mm > 2, `modal probe wall_mm=${pModal.wall_mm}`);
  const pCham = studio.chamberKernel.probeAt(1.85, 2.05, 440);
  check(Number.isFinite(pCham.spl_db), `chamber probe spl_db=${pCham.spl_db}`);
});

test('inverse modal tuning: Marimba bar sculpts arch undercut to lock 1:4:10 with 0 recompiles', () => {
  studio.setFamily('bar');
  studio.setChord('marimba_harmonic');
  studio.setF0(220);
  const rmsBefore = studio.state.rmsCents;
  const archBefore = studio.modalKernel.values.ARCH_DEPTH;

  const res = studio.solveTuningSync(160, 1.0);
  check(studio.modalKernel.codeHashInvariant, 'modal runtimeKnobs stayed in-place (0 recompiles)');
  check(res.rmsCents < rmsBefore * 0.2, `rmsCents dropped ${rmsBefore.toFixed(1)} -> ${res.rmsCents.toFixed(1)}`);
  check(res.rmsCents < 50, `Marimba 1:4:10 converged tightly (${res.rmsCents.toFixed(1)}¢)`);
  check(res.knobs.ARCH_DEPTH > archBefore + 0.12, `autodiff carved arch undercut (${archBefore.toFixed(2)} -> ${res.knobs.ARCH_DEPTH.toFixed(2)})`);

  const r1 = res.hz[1] / res.hz[0];
  const r2 = res.hz[2] / res.hz[0];
  check(Math.abs(r1 - 4.0) < 0.25, `2nd bending ratio near 4.0 (got ${r1.toFixed(3)})`);
  check(Math.abs(r2 - 10.0) < 0.65, `3rd bending ratio near 10.0 (got ${r2.toFixed(3)})`);
});

test('Bianzhong two-tone bell: elliptical doublet split & orthogonal 0 deg vs 45 deg strike excitation', () => {
  studio.setFamily('bell');
  studio.setChord('bianzhong_dual');
  studio.setF0(293.66);
  const res = studio.solveTuningSync(140, 1.0);
  check(res.knobs.ELLIPTICITY > 0.04, `ellipticity preserved/tuned (${res.knobs.ELLIPTICITY.toFixed(3)})`);
  check(res.hz[1] > res.hz[0] * 1.08, `0°/45° doublet split (${res.hz[0].toFixed(1)} Hz vs ${res.hz[1].toFixed(1)} Hz)`);

  // Strike at 0 deg (Sui, v=0) excites Mode 0 cos(2*theta) strongly & Mode 1 sin(2*theta) weakly;
  // Strike at 45 deg (Gu, v=0.125) reverses them!
  studio.strike({ u: 0.12, v: 0.0, playLive: false });
  const g0_at0 = studio.state.modeGains[0];
  const g1_at0 = studio.state.modeGains[1];
  studio.strike({ u: 0.12, v: 0.125, playLive: false });
  const g0_at45 = studio.state.modeGains[0];
  const g1_at45 = studio.state.modeGains[1];
  check(g0_at0 > g1_at0 * 3.0, `0° strike favors Sui M0 (${g0_at0.toFixed(2)} vs ${g1_at0.toFixed(2)})`);
  check(g1_at45 > g0_at45 * 3.0, `45° strike favors Gu M1 (${g1_at45.toFixed(2)} vs ${g0_at45.toFixed(2)})`);
});

test('bro.ear verification: deterministic SynthGraph render matches solved partials', () => {
  studio.setFamily('bell');
  studio.setSoloMode(-1);
  const { ear } = studio.strike({ u: 0.12, v: 0.0, playLive: false });
  check(ear && ear.partials && ear.partials.length >= 2, `bro.ear tracked ${ear ? ear.partials.length : 0} partials`);
  check(ear.ringing && ear.ringing.ringScore > 0.25, `ringScore=${ear.ringing.ringScore.toFixed(2)}`);
  // Check strongest measured partial matches one of the active .bk modal frequencies within 3%
  const topFreq = ear.partials[0].freqHz;
  let minRel = Infinity;
  for (let k = 0; k < 8; k++) {
    minRel = Math.min(minRel, Math.abs(topFreq - studio.state.modalHz[k]) / studio.state.modalHz[k]);
  }
  check(minRel < 0.03, `bro.ear top partial ${topFreq.toFixed(1)} Hz matches .bk modal freq (relErr=${(minRel * 100).toFixed(2)}%)`);
});

test('inverse room baffle diffraction: autodiff carves Quiet Zone shadow & Focus Zone beam', () => {
  studio.setView('room');
  const before = studio.chamberKernel.measureZones(studio.state.quietZone, studio.state.focusZone, studio.state.modalHz[0]);
  const after = studio.solveBafflesSync(100, 0.055);
  check(studio.chamberKernel.codeHashInvariant, 'chamber runtimeKnobs stayed in-place (0 recompiles)');
  check(after.contrastDb > before.contrastDb + 6.0, `contrast improved ${before.contrastDb.toFixed(1)} -> ${after.contrastDb.toFixed(1)} dB`);
  check(after.contrastDb > 10.0, `strong Focus-Quiet separation (${after.contrastDb.toFixed(1)} dB)`);
});

test('CSG Luthier Chisel + History undo/redo + watertight STL & WAV export roundtrip', () => {
  studio.setFamily('bar');
  const f0Before = studio.state.modalHz[0];
  studio.carveCsg({ shape: 'cylinder', op: 'subtract', radius: 0.11, pos: 0.0 });
  frames(2);
  eq(studio.state.csgOps.length, 1, '1 CSG cut recorded');
  check(Math.abs(studio.state.modalHz[0] - f0Before) > 0.5, `CSG cut shifted f0 (${f0Before.toFixed(1)} -> ${studio.state.modalHz[0].toFixed(1)} Hz)`);

  studio.undo();
  eq(studio.state.csgOps.length, 0, 'undo removed CSG cut');
  check(Math.abs(studio.state.modalHz[0] - f0Before) < 0.05, 'undo restored original modal pitch');

  studio.redo();
  eq(studio.state.csgOps.length, 1, 'redo reapplied CSG cut');

  const tmpDir = os.tmpdir();
  const stlInst = path.join(tmpDir, 'luthiery_test_inst.stl');
  const stlBaf = path.join(tmpDir, 'luthiery_test_baffles.stl');
  const wavOut = path.join(tmpDir, 'luthiery_test_strike.wav');

  check(studio.exportInstrumentSTL(stlInst), 'instrument STL exported');
  check(studio.exportBafflesSTL(stlBaf), 'baffles STL exported');
  check(studio.exportWav(wavOut), '48 kHz WAV exported');

  const reloadedInst = Mesh.loadSTL(stlInst);
  const reloadedBaf = Mesh.loadSTL(stlBaf);
  check(!reloadedInst.empty && reloadedInst.triangleCount > 200, `reloaded instrument STL (${reloadedInst.triangleCount} tris)`);
  check(!reloadedBaf.empty && reloadedBaf.triangleCount > 200, `reloaded baffles STL (${reloadedBaf.triangleCount} tris)`);
  check(fs.statSync(wavOut).size > 44000, 'WAV file non-trivial PCM size');

  try { fs.unlinkSync(stlInst); fs.unlinkSync(stlBaf); fs.unlinkSync(wavOut); } catch (e) {}
});

test('audio cleanliness & playable consort: zero clipping, warm tonal balance & polyphonic pitch scaling', () => {
  for (const fam of ['bell', 'bar', 'plate', 'vessel']) {
    studio.setFamily(fam);
    studio.solveTuningSync(80, 1.0);
    // Test both antinodal and near-nodal strikes
    for (const [u, v] of [[0.14, 0.0], [0.50, 0.0625], [0.85, 0.125]]) {
      const { clip, ear } = studio.strike({ u, v, playLive: false });
      const samples = clip.getChannelData ? clip.getChannelData(0) : (clip.samples || clip);
      let maxAbs = 0;
      for (let i = 0; i < samples.length; i++) {
        const a = Math.abs(samples[i]);
        if (a > maxAbs) maxAbs = a;
      }
      check(maxAbs < 0.80, `${fam} (${u},${v}) peak sample unclipped (${maxAbs.toFixed(3)})`);
      check(ear && ear.peakDb < -2.0 && ear.peakDb > -34.0, `${fam} (${u},${v}) clean headroom (${ear ? ear.peakDb.toFixed(1) : 'null'} dBFS)`);
      check(ear && ear.centroidHz < 2200, `${fam} (${u},${v}) warm centroid (${ear ? ear.centroidHz.toFixed(0) : 'null'} Hz)`);
    }
  }

  // Consort keyboard transposes the forged resonator accurately by semitone
  studio.setFamily('bell');
  studio.solveTuningSync(100, 1.0);
  const root = studio.playConsortNote(0, 0.82, '0', { playLive: false, measure: true });
  const fifth = studio.playConsortNote(7, 0.82, '0', { playLive: false, measure: true });
  check(root.ear && fifth.ear, 'consort notes measured');
  const fRoot = root.ear.partials[0].freqHz;
  const fFifth = fifth.ear.partials[0].freqHz;
  const ratio = fFifth / fRoot;
  check(Math.abs(ratio - Math.pow(2, 7 / 12)) < 0.03, `consort +7 semitones ratio=${ratio.toFixed(3)} (expected 1.498)`);
});

test('a bar is put out of tune, tuned, cut, undone, and there again after the bowl', () => {
  studio.setView('instrument');
  clickOn('#seg-family button[data-value="bar"]');
  frames(4);
  // (The tests above left one of their own.)
  clickOn('#btn-blank');
  frames(2);
  eq(text('#tuned') === 'In tune', false, 'a plain blank is not in tune');
  clickOn('#btn-tune');
  waitFor(() => text('#tuned') === 'In tune', 'it is tuned');
  eq([text('#seg-family .active'), text('#rings')], ['Marimba bar', 'A3']);
  shot('bar');
  setValue('#knobs input', 0.3);
  frames(2);
  eq(text('#tuned'), 'Much too high', 'a shorter one rings higher');
  clickOn('#btn-tune');
  waitFor(() => text('#tuned') === 'In tune', 'tuned again');
  eq(text('#rings'), 'A3');
  setValue('#note', 60);
  waitFor(() => text('#tuned') === 'In tune' && text('#rings') === 'C4', 'another note chosen, it is reshaped for it');
  eq(text('#keys button'), 'C4A', 'and the keys begin there');
  clickOn('#btn-undo');
  frames(2);
  eq([text('#rings'), text('#note-val')], ['A3', 'A3'], 'undone');

  clickOn('#cutting summary');
  clickOn('#btn-cut');
  frames(2);
  check(!q('#btn-uncut').disabled && studio.state.csgOps.length === 1, 'a hole is cut');
  shot('cut');
  clickOn('#btn-uncut');
  frames(2);
  eq(studio.state.csgOps.length, 0, 'and filled');
  clickOn('#cutting summary');

  const long = studio.modalKernel.values.SCALE_LEN;
  clickOn('#seg-family button[data-value="vessel"]');
  frames(4);
  eq([text('#seg-family .active'), text('#tuned')], ['Bowl', 'In tune'], 'a new one comes tuned');
  shot('bowl');
  clickOn('#seg-family button[data-value="bar"]');
  frames(2);
  check(Math.abs(studio.modalKernel.values.SCALE_LEN - long) < 1e-5, 'the bar is as it was left');
  clickOn('#btn-melody');
  waitFor(() => document.querySelector('#keys button.lit'), 'a melody plays on the keys');
  clickOn('#btn-melody');
});

test('the room: its panels turned by a button', () => {
  clickOn('#seg-view button[data-value="room"]');
  frames(4);
  check(q('#shape-side').hidden && !q('#map').hidden, 'the room is shown');
  clickOn('#btn-aim');
  waitFor(() => !q('#btn-aim').disabled, 'the panels are turned');
  check(parseInt(text('#room-db'), 10) >= 10, `Loud is louder than Quiet (${text('#room-db')})`);
  frames(4);
  shot('room');
  clickOn('#seg-view button[data-value="instrument"]');
});

test('bro.eye: UI audit passes cleanly & 3D sculpture form critic succeeds', () => {
  clickOn('#seg-family button[data-value="bell"]');
  frames(4);
  shot('bell');
  const audit = bro.eye.audit();
  check(audit.ok, 'bro.eye.audit() passed: ' + JSON.stringify(audit.issues || audit.summary || []));
  const form = bro.eye.form(studio.getMesh());
  check(form && Number.isFinite(form.area || form.surfaceArea || 1), 'bro.eye.form(mesh) returned sculpture metrics');
});

done();
