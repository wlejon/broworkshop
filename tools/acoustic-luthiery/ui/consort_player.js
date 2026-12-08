// ui/consort_player.js — Guided Luthiery Missions (clear interactive purpose)
// and Playable Polyphonic Consort Keyboard + Melodic Phrase Player so every
// sculpted & inverse-tuned 3D resonator immediately becomes a real instrument.

import { $, h } from "/lib/kit/dom.js";
import { freqToNoteName } from "/app/ui/canvases.js";

const KEY_DEFS = [
  { semi: 0,  key: 'a', sharp: false },
  { semi: 1,  key: 'w', sharp: true  },
  { semi: 2,  key: 's', sharp: false },
  { semi: 3,  key: 'e', sharp: true  },
  { semi: 4,  key: 'd', sharp: false },
  { semi: 5,  key: 'f', sharp: false },
  { semi: 6,  key: 't', sharp: true  },
  { semi: 7,  key: 'g', sharp: false },
  { semi: 8,  key: 'y', sharp: true  },
  { semi: 9,  key: 'h', sharp: false },
  { semi: 10, key: 'u', sharp: true  },
  { semi: 11, key: 'j', sharp: false },
  { semi: 12, key: 'k', sharp: false },
];

export const KEY_TO_SEMI = Object.fromEntries(KEY_DEFS.map((k) => [k.key, k.semi]));

const PHRASES = {
  temple: {
    name: 'Two-Tone Ritual',
    bpm: 104,
    // [semitone (or array for dyad), beatDur, vel, strikeAxis?]
    steps: [
      { notes: [0],     dur: 1.0, vel: 0.85, axis: '0' },
      { notes: [3],     dur: 1.0, vel: 0.78, axis: '45' },
      { notes: [7],     dur: 1.0, vel: 0.82, axis: '0' },
      { notes: [5],     dur: 0.5, vel: 0.70, axis: '0' },
      { notes: [3],     dur: 0.5, vel: 0.72, axis: '45' },
      { notes: [0, 7],  dur: 1.5, vel: 0.80, axis: '0' },
      { notes: [10],    dur: 0.5, vel: 0.74, axis: '45' },
      { notes: [7],     dur: 1.0, vel: 0.78, axis: '0' },
      { notes: [12],    dur: 1.0, vel: 0.84, axis: '0' },
      { notes: [7],     dur: 0.5, vel: 0.72, axis: '0' },
      { notes: [3],     dur: 0.5, vel: 0.70, axis: '45' },
      { notes: [0],     dur: 2.0, vel: 0.86, axis: '0' },
    ],
  },
  marimba: {
    name: 'Marimba Prelude',
    bpm: 138,
    steps: [
      { notes: [0],     dur: 0.5, vel: 0.82 },
      { notes: [4],     dur: 0.5, vel: 0.74 },
      { notes: [7],     dur: 0.5, vel: 0.78 },
      { notes: [12],    dur: 0.5, vel: 0.84 },
      { notes: [7],     dur: 0.5, vel: 0.72 },
      { notes: [4],     dur: 0.5, vel: 0.70 },
      { notes: [2],     dur: 0.5, vel: 0.78 },
      { notes: [5],     dur: 0.5, vel: 0.72 },
      { notes: [9],     dur: 0.5, vel: 0.78 },
      { notes: [12],    dur: 0.5, vel: 0.82 },
      { notes: [9],     dur: 0.5, vel: 0.72 },
      { notes: [5],     dur: 0.5, vel: 0.70 },
      { notes: [0, 7],  dur: 1.0, vel: 0.84 },
      { notes: [4, 12], dur: 1.0, vel: 0.80 },
    ],
  },
  carillon: {
    name: 'Cathedral Chime',
    bpm: 92,
    steps: [
      { notes: [0],     dur: 1.0, vel: 0.84 },
      { notes: [7],     dur: 1.0, vel: 0.78 },
      { notes: [5],     dur: 1.0, vel: 0.76 },
      { notes: [4],     dur: 1.0, vel: 0.78 },
      { notes: [2],     dur: 1.0, vel: 0.74 },
      { notes: [7],     dur: 1.0, vel: 0.80 },
      { notes: [12],    dur: 1.5, vel: 0.85 },
      { notes: [7],     dur: 0.5, vel: 0.72 },
      { notes: [0, 4],  dur: 2.0, vel: 0.82 },
    ],
  },
  crystal: {
    name: 'Crystal Harmonics',
    bpm: 76,
    steps: [
      { notes: [0],     dur: 1.5, vel: 0.78 },
      { notes: [7],     dur: 1.5, vel: 0.74 },
      { notes: [12],    dur: 1.5, vel: 0.78 },
      { notes: [9],     dur: 1.5, vel: 0.72 },
      { notes: [5],     dur: 1.5, vel: 0.74 },
      { notes: [0, 7],  dur: 2.5, vel: 0.80 },
    ],
  },
};

export const MISSIONS = [
  {
    id: 'bianzhong',
    label: '1 · Two-Tone Bell',
    phrase: 'temple',
    story: 'Two-Tone Almond Bell: autodiff flattens the rim so one casting rings D4 (0° Front) and F4 (45° Side). Play A–K or strike front vs side!',
  },
  {
    id: 'marimba',
    label: '2 · Marimba Arch',
    phrase: 'marimba',
    story: 'Raw flat plank rings out-of-tune (1:2.76). Press Play Melody, then click Auto-Tune Shape to hear GPU autodiff carve the 1:4:10 arch live!',
  },
  {
    id: 'heal',
    label: '3 · Carve & Heal',
    phrase: 'marimba',
    story: 'A bore hole was carved into the bar, knocking its overtones off-pitch. Click Auto-Tune Shape so .bk autodiff reshapes the wood around the cut!',
  },
  {
    id: 'chamber',
    label: '4 · Room Baffles',
    phrase: 'crystal',
    story: 'Acoustic Chamber Focus: 8 curved vanes steer diffraction waves onto the gold Focus Zone (+12 dB) while silencing the indigo Quiet Zone.',
  },
];

export function createConsortPlayer({ onPlayNote, onRunMission, onHearRawBlank }) {
  let activeMission = 'bianzhong';
  let playing = false;
  let phraseKey = 'temple';
  let stepIdx = 0;
  let stepTimer = 0;
  const padButtons = new Map();
  const padTimers = new Map();
  const missionButtons = new Map();

  // Build Guided Mission Bar
  const missionBtnsEl = $('#mission-btns');
  const missionStoryEl = $('#mission-story');
  if (missionBtnsEl) {
    for (const m of MISSIONS) {
      const btn = h('button', {
        type: 'button',
        class: m.id === activeMission ? 'active' : '',
        onclick: () => selectMission(m.id),
      }, m.label);
      missionButtons.set(m.id, btn);
      missionBtnsEl.appendChild(btn);
    }
    const rawBtn = h('button', {
      type: 'button',
      class: 'raw-btn',
      title: 'Reset to an untuned flat/round raw blank casting to hear before-vs-after tuning',
      onclick: () => {
        if (onHearRawBlank) onHearRawBlank();
        if (missionStoryEl) {
          missionStoryEl.textContent = 'Listening to Raw Untuned Blank — hear the dissonant overtones! Click Auto-Tune Shape to reshape it into harmony.';
        }
      },
    }, 'Raw Blank');
    missionBtnsEl.appendChild(rawBtn);
  }

  // Build Playable Consort Keyboard
  const padsWrap = $('#consort-pads');
  const playBtn = $('#btn-play-phrase');
  const phraseSel = $('#sel-phrase');

  if (phraseSel) {
    for (const [k, ph] of Object.entries(PHRASES)) {
      phraseSel.appendChild(h('option', { value: k }, ph.name));
    }
    phraseSel.value = phraseKey;
    phraseSel.addEventListener('change', (e) => {
      phraseKey = e.target.value;
      stepIdx = 0;
      stepTimer = 0;
    });
  }

  if (playBtn) {
    playBtn.addEventListener('click', () => setPlaying(!playing));
  }

  if (padsWrap) {
    for (const def of KEY_DEFS) {
      const btn = h('button', {
        type: 'button',
        class: def.sharp ? 'l-pad sharp' : 'l-pad',
        'data-semi': String(def.semi),
        onpointerdown: (ev) => {
          ev.preventDefault();
          triggerPad(def.semi, 0.85, null);
        },
      }, '');
      padButtons.set(def.semi, { btn, keyChar: def.key.toUpperCase() });
      padsWrap.appendChild(btn);
    }
  }

  function selectMission(id) {
    const m = MISSIONS.find((x) => x.id === id) || MISSIONS[0];
    activeMission = m.id;
    for (const [k, b] of missionButtons) b.classList.toggle('active', k === m.id);
    if (missionStoryEl) missionStoryEl.textContent = m.story;
    phraseKey = m.phrase;
    if (phraseSel) phraseSel.value = phraseKey;
    stepIdx = 0;
    stepTimer = 0;
    if (onRunMission) onRunMission(m.id);
  }

  function triggerPad(semi, vel = 0.82, axis = null) {
    const entry = padButtons.get(semi);
    if (entry) {
      entry.btn.classList.add('lit');
      padTimers.set(semi, 0.24);
    }
    if (onPlayNote) onPlayNote(semi, vel, axis);
  }

  function setPlaying(on) {
    playing = !!on;
    if (playBtn) {
      playBtn.classList.toggle('playing', playing);
      playBtn.textContent = playing ? '■ Stop Melody' : '▶ Play Melody';
    }
    if (playing) {
      stepIdx = 0;
      stepTimer = 0.01;
    }
  }

  function setStory(text) {
    if (missionStoryEl) missionStoryEl.textContent = text;
  }

  function updatePadLabels(baseHz) {
    const f0 = Math.max(40, baseHz || 293.66);
    for (const def of KEY_DEFS) {
      const entry = padButtons.get(def.semi);
      if (!entry) continue;
      const hz = f0 * Math.pow(2, def.semi / 12);
      entry.btn.textContent = `${freqToNoteName(hz)}·${entry.keyChar}`;
    }
  }

  function step(dt) {
    for (const [semi, rem] of padTimers) {
      const next = rem - dt;
      if (next <= 0) {
        padTimers.delete(semi);
        const entry = padButtons.get(semi);
        if (entry) entry.btn.classList.remove('lit');
      } else {
        padTimers.set(semi, next);
      }
    }

    if (!playing) return;
    stepTimer -= dt;
    if (stepTimer <= 0) {
      const ph = PHRASES[phraseKey] || PHRASES.temple;
      const st = ph.steps[stepIdx % ph.steps.length];
      stepIdx = (stepIdx + 1) % ph.steps.length;
      const secPerBeat = 60.0 / ph.bpm;
      stepTimer = st.dur * secPerBeat;
      for (const semi of st.notes) {
        triggerPad(semi, st.vel, st.axis || null);
      }
    }
  }

  return {
    selectMission,
    triggerPad,
    setPlaying,
    setStory,
    updatePadLabels,
    step,
    get playing() { return playing; },
    get activeMission() { return activeMission; },
  };
}
