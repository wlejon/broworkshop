// Wrecking Lab: physical world audio capture + offline binaural replay + bro.ear
// measurement, and zero-copy bro.table Timeline time-travel rewind.
//
//   scripts/validate.sh demos/wrecking-lab
import { check, test, done, frames } from "/lib/kit/test.js";
import { lab, rebuild, launch, scrubToTick } from "/app/lab.js";

advanceTime(100);

test('physical world audio records impact excitations and renders audible stereo replay', () => {
    rebuild('tower');
    frames(6);
    check(lab.world.counts.bodies === 1, 'clean boot still has 1 body (ground)');

    bro.audio.startCapture();
    const ball = launch('wrecker', [3, 24, 40], [0, 0, -30]);
    const earlyTick = lab.simTick;
    frames(10);
    const earlyPose = lab.world.pose(ball).slice();
    frames(80);
    const latePose = lab.world.pose(ball).slice();
    const cap = bro.audio.stopCapture();

    check(cap && Array.isArray(cap.events) && cap.events.length > 0,
        'world audio captured physical impact/fracture events: ' + (cap ? cap.events.length : 0));

    const pcm = bro.audio.renderReplay(cap, { duration: 1.5, sampleRate: 48000, stereo: true, acoustics: true });
    check(pcm && pcm.samples && pcm.samples.length > 0 && pcm.channels === 2,
        'offline stereo acoustic replay rendered');
    const m = bro.ear.measure(pcm);
    check(m && Number.isFinite(m.rmsDb) && m.rmsDb > -70,
        'bro.ear measured audible replay (rmsDb=' + (m ? m.rmsDb.toFixed(1) : 'null') + ')');

    // Time-travel rewind through zero-copy bro.table Timeline
    check(lab.timeline && lab.timeline.tickCount > 20, 'timeline recorded ticks: ' + (lab.timeline ? lab.timeline.tickCount : 0));
    check(Math.abs(latePose[2] - earlyPose[2]) > 5.0,
        'ball travelled before rewind: z ' + earlyPose[2].toFixed(1) + ' -> ' + latePose[2].toFixed(1));

    const rewindTick = Math.min(lab.timeline.maxTick, earlyTick + 2);
    const restored = scrubToTick(rewindTick);
    check(restored >= 1, 'scrubToTick restored dynamic body count=' + restored);
    const rewoundPose = lab.world.pose(ball);
    check(rewoundPose[2] > latePose[2] + 4.0,
        'ball rewound back toward launch z=' + rewoundPose[2].toFixed(1) + ' (late=' + latePose[2].toFixed(1) + ')');
    check(lab.ghostNode && lab.ghostNode.visible === true, 'GPU ghost instanced mesh synced and visible');
});

done('wrecking-lab timeline + audio');
