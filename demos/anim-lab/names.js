// names.js — what the moves and the parts of the body are called on the page.

export const MOVES = [
    ['idle', 'Stand'], ['walk', 'Walk'], ['run', 'Run'], ['walkBack', 'Backwards'],
    ['walkStrafeL', 'Left'], ['walkStrafeR', 'Right'], ['crouchIdle', 'Crouch'], ['crouchWalk', 'Creep'],
    ['jump', 'Jump'], ['wave', 'Wave'], ['point', 'Point'], ['nod', 'Nod'],
];

const byClip = new Map(MOVES);
export const moveName = (clip) => byClip.get(clip) || clip;

/** Mask presets, by what they are of the body. */
export const PARTS = [
    ['right arm', 'right arm'], ['left arm', 'left arm'], ['arms only', 'both arms'],
    ['head only', 'head'], ['upper body', 'upper body'], ['full body', 'whole body'],
];
