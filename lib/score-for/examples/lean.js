// A cue for "The lean" (apps/film/examples/lean.js): forty seconds on why a day in June is
// longer than one in December. Two subjects, the Earth and a day, each with its theme; the
// day's is there at the beginning, over the chart, through the four short shots, and at the end.

import { pictureFrom, pictureOf, scoreFor } from '../index.js';

// The film's cuts, in its frames.
const FPS = 30, CUTS = [['Two days', 0], ['Title', 160], ['Globe', 240], ['Round the sun', 480], ['Chart', 640], ['June', 880], ['December', 920], ['June', 960], ['December', 1000], ['A year', 1040]];

export const LEAN = `
    title: The Lean
    mood: curious, warm
    tempo: 90
    key: D major
    instruments: Flute, Clarinet, Harp, Celesta, Violin, Viola, Cello, Double bass

    theme earth: D5:4. E5:8 F#5:4 A5 | G5:2 E5:4 F#5
    theme day: A4:4 D5:8 E5 F#5:4 E5 | D5:4. C#5:8 B4:2

    scene Two days: subject day; energy 0.25; instrument Clarinet
    scene Title: subject earth; energy 0.4; instrument Violin
    scene Globe: subject earth; mood wonder; tempo 90; energy 0.5; instrument Flute
    scene Round the sun: subject earth; energy 0.6; key G major; instrument Violin
    scene Chart: subject day; energy 0.7; instrument Flute
    scene June: subject day; energy 0.85; instrument Violin
    scene A year: subject day; energy 0.3; instrument Clarinet; slows

    # Upright until here, and then it leans.
    hit Globe+3.33: it leans`;

/** The film as music has to know it: read off the film when there is one, else as it is made. */
export const leanPicture = (film) => (film ? pictureOf(film, { track: 'Pictures' }) : pictureFrom({ seconds: 1200 / FPS, fps: FPS, scenes: CUTS.map(([name, at]) => ({ name, at: at / FPS })) }));
export const leanCue = (film) => scoreFor(leanPicture(film), LEAN, { seed: 3 });
