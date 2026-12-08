// Headless Vulkan verification of the Physical Audio Foundry 3D showcase:
// 1. 3D Vulkan PBR stage renders cleanly
// 2. Box3D material drops & glass wall fracture produce physically distinct bro.ear signatures + spectrogram
// 3. Switchable enclosures (open < street_canyon < interior) + sliding corner wedge diffraction
// 4. 1,500-boulder GPU .bk avalanche (std::audio compaction, clusters, 0 pipelineLate, GPU occupancy scanner)

import { check, test, done, frames, shot } from "/lib/kit/test.js";
import {
    lab, dropMaterial, buildWall, smashWall, triggerAvalanche,
    ringBeacon, setEnvironment, setBarrier, setSpatialMode,
    resetArena, beginCapture, finishCaptureAndAnalyze,
} from "/app/lab.js";

frames(12);

function captureOverFrames(actionFn, opts) {
    beginCapture(opts);
    actionFn();
    frames(opts.steps || 48);
    return finishCaptureAndAnalyze(opts);
}

test('3D PBR foundry stage renders cleanly', () => {
    shot('stage-open');
    check(lab.frames >= 10 && lab.scene !== null, 'Vulkan PBR stage rendering live');
});

test('multi-archetype Box3D material drops & glass wall shatter + spectrogram', () => {
    resetArena();
    const steelRes = captureOverFrames(() => {
        dropMaterial('steel', { exact: true, height: 3.0 });
    }, { duration: 1.0, steps: 50, label: 'steel-drop' });

    resetArena();
    const concreteRes = captureOverFrames(() => {
        dropMaterial('concrete', { exact: true, height: 3.0 });
    }, { duration: 1.0, steps: 50, label: 'concrete-drop' });

    resetArena();
    const glassDropRes = captureOverFrames(() => {
        dropMaterial('glass', { exact: true, height: 3.0 });
    }, { duration: 1.0, steps: 50, label: 'glass-drop' });

    check(steelRes.cap.events.length > 0 && concreteRes.cap.events.length > 0 && glassDropRes.cap.events.length > 0,
          'physics drops produced automatic excitations');
    console.log('foundry drops ear:', JSON.stringify({
        steelRing: steelRes.meas.ringing.ringScore,
        concreteRing: concreteRes.meas.ringing.ringScore,
        steelCentroid: steelRes.meas.centroidHz,
        concreteCentroid: concreteRes.meas.centroidHz,
        glassCentroid: glassDropRes.meas.centroidHz,
    }));
    check(steelRes.meas.ringing.ringScore > concreteRes.meas.ringing.ringScore + 0.15,
          'steel slab rings significantly more than dry concrete masonry');
    check(glassDropRes.meas.centroidHz > concreteRes.meas.centroidHz * 1.6 && glassDropRes.meas.centroidHz > 800,
          'glass drop has bright crystalline spectrum vs concrete: ' +
          glassDropRes.meas.centroidHz.toFixed(0) + ' vs ' + concreteRes.meas.centroidHz.toFixed(0));

    // Smash a brittle glass wall and render spectrogram onto #spec
    resetArena();
    const glassRes = captureOverFrames(() => {
        buildWall('glass');
        smashWall();
    }, { duration: 1.1, steps: 52, label: 'glass-shatter' });

    const glassFracs = glassRes.cap.events.filter((e) => e.kind === 'fracture' && e.material === 'glass');
    console.log('glass wall smash:', JSON.stringify({
        totalEvents: glassRes.cap.events.length,
        glassFractures: glassFracs.length,
        centroidHz: glassRes.meas.centroidHz,
    }));
    check(glassFracs.length > 0, 'smashing glass wall produced automatic glass fracture excitations');
    check(glassRes.specImg && glassRes.specImg.width > 64 && glassRes.specImg.data.length > 0,
          'bro.ear.spectrogram rendered RGBA image');
    shot('glass-shatter');
});

test('enclosure reverb (open < street_canyon < interior) & corner edge diffraction', () => {
    resetArena();
    setEnvironment('open');
    setBarrier('off');
    for (let i = 0; i < 20; i++) { ringBeacon(0.5); frames(1); }
    const stOpen = bro.audio.acousticsStats();
    const occOpen = lab.gongEmitter.occlusion();

    setEnvironment('street_canyon');
    for (let i = 0; i < 25; i++) { ringBeacon(0.5); frames(1); }
    const stCanyon = bro.audio.acousticsStats();
    shot('street-canyon');

    setEnvironment('interior');
    for (let i = 0; i < 25; i++) { ringBeacon(0.5); frames(1); }
    const stInterior = bro.audio.acousticsStats();

    console.log('foundry environments:', JSON.stringify({
        open: { env: stOpen.environment, rev: stOpen.reverbSend, taps: stOpen.activeReflectionTaps },
        canyon: { env: stCanyon.environment, rev: stCanyon.reverbSend, taps: stCanyon.activeReflectionTaps },
        interior: { env: stInterior.environment, rev: stInterior.reverbSend, taps: stInterior.activeReflectionTaps },
    }));
    check(stOpen.environment === 'open', 'open classified: ' + stOpen.environment);
    check(stCanyon.environment === 'street_canyon', 'canyon classified: ' + stCanyon.environment);
    check(stInterior.environment === 'interior', 'interior classified: ' + stInterior.environment);
    check(stOpen.reverbSend < stCanyon.reverbSend && stCanyon.reverbSend < stInterior.reverbSend,
          'reverb send strictly ordered open < street_canyon < interior');

    // Sliding diffraction barrier: open (0) < corner diffraction < full wall
    setEnvironment('open');
    setBarrier('corner');
    for (let i = 0; i < 26; i++) { ringBeacon(0.5); frames(1); }
    const occCorner = lab.gongEmitter.occlusion();
    const stCorner = bro.audio.acousticsStats();
    shot('corner-diffraction');

    setBarrier('full');
    for (let i = 0; i < 26; i++) { ringBeacon(0.5); frames(1); }
    const occFull = lab.gongEmitter.occlusion();

    console.log('foundry diffraction:', JSON.stringify({ occOpen, occCorner, occFull, diff: stCorner.diffractedEmitters, delta: stCorner.meanDiffractionDeltaM }));
    check(occOpen < 0.08, 'unoccluded gong ~0: ' + occOpen);
    check(stCorner.diffractedEmitters >= 1 && stCorner.meanDiffractionDeltaM > 0,
          'corner barrier triggered Kurze-Anderson diffraction');
    check(occCorner < occFull - 0.10, `corner (${occCorner.toFixed(3)}) < full (${occFull.toFixed(3)})`);
    setBarrier('off');
});

test('1,500-boulder GPU .bk avalanche (std::audio + clusters + GPU occupancy + 0 late)', () => {
    if (!bro.kernel || !bro.kernel.gpu) {
        console.log('GPU compute unavailable, skipping GPU avalanche assertion');
        return;
    }
    resetArena();
    bro.audio.clearSyncTrace();
    check(triggerAvalanche(), 'GPU avalanche triggered');
    for (let i = 0; i < 45; i++) frames(1);
    shot('gpu-avalanche');

    const av = lab.avalanche.stats();
    const wa = bro.audio.stats();
    const tl = bro.audio.timelineStats();
    console.log('foundry avalanche:', JSON.stringify({ av, wa, late: tl.pipelineLateEvents }));

    check(av.stream && av.stream.harvestedBatches >= 1, 'GPU stream harvested async batches');
    check(av.stream.totalSubmittedGpu > 50, 'GPU boulders reported std::audio excitations: ' + av.stream.totalSubmittedGpu);
    check(wa.activeVoices <= 32, 'engine voice budget respected: ' + wa.activeVoices);
    check(av.occ && av.occ.harvestedScans >= 1 && av.occ.occupiedCells > 0,
          'GPU occupancy scanner synced boulder voxels into WorldAcoustics');
    check(tl.pipelineLateEvents === 0, 'simLead kept pipelineLateEvents === 0, got ' + tl.pipelineLateEvents);

    // Verify HRTF spatializer toggle
    check(setSpatialMode('head_shadow') === 'head_shadow', 'switched to head_shadow');
    check(setSpatialMode('hrtf') === 'hrtf', 'switched back to binaural hrtf');
});

done('physical-audio');
