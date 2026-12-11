// sound.js — what is heard on the shore.
export function createSound() {
    const sound = { muted: true, mute(on = !sound.muted) { sound.muted = on; }, update() {} };
    return sound;
}
