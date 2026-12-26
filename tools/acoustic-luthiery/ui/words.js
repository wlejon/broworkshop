// What the page calls the instruments, their materials, the parts of their
// shape and their ways of ringing.

export const INSTRUMENTS = { bell: 'Bell', bar: 'Marimba bar', plate: 'Plate', vessel: 'Bowl' };

export const MATERIAL_NAMES = { bell_bronze: 'Bronze', rosewood: 'Rosewood', fused_quartz: 'Glass', spring_steel: 'Steel' };

// The overtones each can be given (of CHORD_PRESETS): the others are out of
// its shape's reach.
export const CHARACTERS = {
  bell: { bianzhong_dual: 'Two notes', just_major: 'Major', minor_cathedral: 'Church bell', gamelan_slendro: 'Shimmering' },
  bar: { marimba_harmonic: 'Marimba' },
  plate: { flat_plate: 'Plate' },
  vessel: { singing_bowl: 'Singing bowl', bianzhong_dual: 'Bell', gamelan_slendro: 'Shimmering' },
};

// The first sliders of each, and the rest behind "Finer shape".
export const SHAPES = {
  bell: {
    first: { SCALE_LEN: 'Height', RAD_BASE: 'Width', WALL_BASE: 'Thickness', FLARE_1: 'Flare' },
    more: { ARCH_DEPTH: 'Thin waist', ARCH_SPAN: 'Waist length', TAPER_1: 'Rim or top', TAPER_2: 'Ends or middle', ELLIPTICITY: 'Oval', LOBE_4: 'Square' },
  },
  bar: {
    first: { SCALE_LEN: 'Length', RAD_BASE: 'Width', WALL_BASE: 'Thickness', ARCH_DEPTH: 'Hollow' },
    more: { ARCH_SPAN: 'Hollow length', TAPER_1: 'Ends or middle', TAPER_2: 'Quarters', FLARE_1: 'Swell' },
  },
  plate: {
    first: { SCALE_LEN: 'Length', RAD_BASE: 'Width', WALL_BASE: 'Thickness', ARCH_DEPTH: 'Dish' },
    more: { ARCH_SPAN: 'Dish width', TAPER_1: 'Middle or edge', TAPER_2: 'Ring', FLARE_1: 'Swell', ELLIPTICITY: 'Oval', LOBE_4: 'Square' },
  },
  vessel: {
    first: { SCALE_LEN: 'Height', RAD_BASE: 'Width', WALL_BASE: 'Thickness', FLARE_1: 'Flare' },
    more: { ARCH_DEPTH: 'Thin belly', ARCH_SPAN: 'Belly height', TAPER_1: 'Foot or rim', TAPER_2: 'Ends or middle', ELLIPTICITY: 'Oval', LOBE_4: 'Square' },
  },
};

const NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const midiOf = (hz) => 69 + 12 * Math.log2(hz / 440);
export const hzOf = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
export const centsOff = (hz, wanted) => 1200 * Math.log2(Math.max(24, hz) / Math.max(24, wanted));

export function noteName(hz) {
  if (!(hz > 16)) return '';
  const midi = Math.round(midiOf(hz));
  return `${NOTES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

/** How well it is tuned: its lowest note first, then the overtones together (`rms`, in cents). */
export function tuning(cents, rms) {
  const off = Math.abs(cents);
  if (off > 60) return { says: cents > 0 ? 'Much too high' : 'Much too low', kind: 'err' };
  if (off > 18) return { says: cents > 0 ? 'A little high' : 'A little low', kind: 'warn' };
  if (rms > 60) return { says: 'Overtones out of tune', kind: 'warn' };
  return { says: 'In tune', kind: 'ok' };
}
