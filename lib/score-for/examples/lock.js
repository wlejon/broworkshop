// A cue for "How a lock keeps out" (apps/film/examples/lock.js): a minute that is spoken
// over nearly all the way, so the music is thin and lets the words be. Its theme is the key:
// five notes, each as high as a cut. While the wrong key is shown the second note is wrong.

import { pictureFrom, pictureOf, scoreFor, timed } from '../index.js';

// What is said in it, with its cues; and which cue each shot begins at.
const SCRIPT = `
    (1.9) A key is a row of [heights]heights, cut into metal.

    [open]Here is its lock, cut in half.

    The round part is the [plug]plug. It has to turn. Five stacks of [pins]pins will not let it.

    [stack]Each stack is in two pieces: a [red]red pin below, a [green]green one above, and a [spring]spring that pushes both down.

    [cross]With no key, the green pins reach into the plug. It [blocked]cannot turn.

    (0.5) [enter]The right key lifts each stack by its own height.

    Now every cut lies on one [edge]line: the edge of the plug.

    [free]Nothing crosses it, and the plug [turn]turns.

    (0.9) [wrong]Now change one cut, by [little]less than a millimetre.

    [again]One pin crosses the line. [held]One is enough.

    (0.4) [count]Five pins, with ten heights for each: a [hundred]hundred thousand keys.

    The lock turns for [one]one.
`;
const SHOTS = [['Key', null], ['Cut open', 'open'], ['One stack', 'stack'], ['Held', 'cross'], ['The key', 'enter'], ['It turns', 'free'], ['Another key', 'wrong'], ['How many', 'count']], AFTER = 2.2;

export const LOCK = `
    title: How a Lock Keeps Out
    mood: curious
    tempo: 92
    key: A minor
    metre: 4/4
    instruments: Glockenspiel, Clarinet, Marimba, Viola, Cello, Double bass

    theme key: G4:8 C4 B4:4 E4 A4
    theme wrong: G4:8 E4 B4:4 E4 A4

    scene Key: subject key; energy 0.35; instrument Marimba
    scene Cut open: subject key; energy 0.4; instrument Clarinet
    scene One stack: subject key; energy 0.3; instrument Viola
    scene Held: subject key; mood tense; tempo 92; energy 0.45; instrument Cello
    scene The key: subject key; energy 0.5; instrument Clarinet
    scene It turns: subject key; mood bright; tempo 92; energy 0.7; instrument Clarinet
    scene Another key: subject wrong; mood tense; tempo 92; energy 0.45; instrument Marimba
    scene How many: subject key; energy 0.5; instrument Clarinet; slows

    hit "cannot turn": the plug is held
    hit "turns": it turns
    hit "is enough": one pin holds it
    hit "turns for one": it turns for its own`;

/** The film's shots and speech: read off the film when it is made, else as long as the words would take to say. */
export function lockPicture(film) {
    if (film) return pictureOf(film, { track: 'Paper', voices: 'Narrator' });
    const said = timed(SCRIPT, { gap: 0.45 });
    return pictureFrom({ seconds: said.end + AFTER, fps: 30, scenes: SHOTS.map(([name, cue]) => ({ name, at: cue ? said.cues[cue] : 0 })), speech: said.speech, words: said.words, cues: said.cues });
}
export const lockCue = (film) => scoreFor(lockPicture(film), LOCK, { seed: 5 });
