// Headless verification of broworkshop/demos/physical-audio
assert(window.physicalAudioDemo, 'physicalAudioDemo mounted');

bro.audio.startCapture();
window.physicalAudioDemo.dropObject('steel', -2.2, 0.22);
window.physicalAudioDemo.slideBlock();
for (let i = 0; i < 60; i++) {
    advanceTime(16.67);
}
const cap = bro.audio.stopCapture();
assert(cap.events.length > 0, 'demo produced physical audio excitations, count=' + cap.events.length);

const clip = bro.audio.renderReplay(cap, { duration: 1.2, sampleRate: 48000 });
const m = bro.ear.measure(clip);
console.log('physical-audio demo measure:', JSON.stringify({
    loudness: m.loudness, centroidHz: m.centroidHz, tailTime: m.tailTime, events: cap.events.length,
}));
assert(m.peakDb > -40, 'demo replay is clearly audible, peakDb=' + m.peakDb);
console.log('PASS: test_physical_audio');
