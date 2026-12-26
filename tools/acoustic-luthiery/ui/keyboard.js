// An octave of keys that plays the instrument, and melodies played on them.

import { $, h } from "/lib/kit/dom.js";
import { hzOf, midiOf, noteName } from "/app/ui/words.js";

const KEYS = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k'];
export const KEY_TO_SEMI = Object.fromEntries(KEYS.map((k, i) => [k, i]));

// Each step: [semitones], beats, how hard, and for the bell which side ('0' front, '45' side).
const MELODIES = {
  temple: { name: 'Procession', bpm: 104, steps: [
    [[0], 1, 0.85, '0'], [[3], 1, 0.78, '45'], [[7], 1, 0.82, '0'], [[5], 0.5, 0.7, '0'], [[3], 0.5, 0.72, '45'], [[0, 7], 1.5, 0.8, '0'],
    [[10], 0.5, 0.74, '45'], [[7], 1, 0.78, '0'], [[12], 1, 0.84, '0'], [[7], 0.5, 0.72, '0'], [[3], 0.5, 0.7, '45'], [[0], 2, 0.86, '0'],
  ] },
  prelude: { name: 'Prelude', bpm: 138, steps: [
    [[0], 0.5, 0.82], [[4], 0.5, 0.74], [[7], 0.5, 0.78], [[12], 0.5, 0.84], [[7], 0.5, 0.72], [[4], 0.5, 0.7],
    [[2], 0.5, 0.78], [[5], 0.5, 0.72], [[9], 0.5, 0.78], [[12], 0.5, 0.82], [[9], 0.5, 0.72], [[5], 0.5, 0.7],
    [[0, 7], 1, 0.84], [[4, 12], 1, 0.8],
  ] },
  chime: { name: 'Chime', bpm: 92, steps: [
    [[0], 1, 0.84], [[7], 1, 0.78], [[5], 1, 0.76], [[4], 1, 0.78], [[2], 1, 0.74], [[7], 1, 0.8],
    [[12], 1.5, 0.85], [[7], 0.5, 0.72], [[0, 4], 2, 0.82],
  ] },
  slow: { name: 'Slow', bpm: 76, steps: [
    [[0], 1.5, 0.78], [[7], 1.5, 0.74], [[12], 1.5, 0.78], [[9], 1.5, 0.72], [[5], 1.5, 0.74], [[0, 7], 2.5, 0.8],
  ] },
};
const FITTING = { bell: 'temple', bar: 'prelude', plate: 'chime', vessel: 'slow' };

/** `play(semitones above its note, how hard, which side or null)` sounds one. */
export function createKeyboard(play) {
  const button = $('#btn-melody'), choice = $('#sel-melody'), lit = new Map();
  let playing = false, at = 0, wait = 0, named = 0;

  for (const [key, m] of Object.entries(MELODIES)) choice.appendChild(h('option', { value: key }, m.name));
  const keys = KEYS.map((letter, semi) => {
    const note = h('span'), el = h('button', { type: 'button' }, note, h('small', {}, letter.toUpperCase()));
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); press(semi); });
    $('#keys').appendChild(el);
    return { el, note };
  });

  function press(semi, vel = 0.84, side = null) {
    keys[semi].el.classList.add('lit');
    lit.set(semi, 0.24);
    play(semi, vel, side);
  }

  function setPlaying(on) {
    playing = on;
    at = wait = 0;
    button.classList.toggle('active', on);
    button.textContent = on ? '■ Stop' : '▶ Melody';
  }
  button.addEventListener('click', () => setPlaying(!playing));
  choice.addEventListener('change', () => { at = wait = 0; });

  return {
    press,
    setPlaying,
    get playing() { return playing; },
    suit(family) { choice.value = FITTING[family]; at = 0; },
    /** The keys go up from the note it rings. */
    name(hz) {
      const from = Math.round(midiOf(hz));
      if (from === named) return;
      named = from;
      keys.forEach((k, semi) => {
        k.note.textContent = noteName(hzOf(from + semi));
        k.el.classList.toggle('sharp', [1, 3, 6, 8, 10].includes((from + semi) % 12));
      });
    },
    step(dt) {
      for (const [semi, left] of lit) {
        if (left > dt) { lit.set(semi, left - dt); continue; }
        lit.delete(semi);
        keys[semi].el.classList.remove('lit');
      }
      if (!playing) return;
      wait -= dt;
      if (wait > 0) return;
      const { bpm, steps } = MELODIES[choice.value];
      const [notes, beats, vel, side = null] = steps[at];
      at = (at + 1) % steps.length;
      wait += beats * 60 / bpm;
      for (const semi of notes) press(semi, vel, side);
    },
  };
}
