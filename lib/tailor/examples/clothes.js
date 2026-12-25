// Things to wear, each from the sentence above it.

import { jumper, quilt, tailor } from '../index.js';

// "An apron with a bib and a pocket for the kitchen, in linen. I am 1.72 and wear a 40."
export const kitchen = () => tailor('apron', { kind: 'woman', height: 172, chest: 92, waist: 76, hip: 100 }, { name: 'Kitchen apron', fabric: 'linen' });

// "A full circle skirt to just under the knee, in something that swings." Half of it is 146 cm across: that takes a wide cloth.
export const circle = () => tailor('skirt', { kind: 'woman', height: 168, chest: 88, waist: 70, hip: 95 }, { name: 'Circle skirt', shape: 'circle', length: 60, fabric: { name: 'viscose', width: 160 } });

// "Trousers for a girl of five, 1.12 tall, that she can pull up herself, with room to climb."
export const climbing = () => tailor('trousers', { kind: 'child', height: 112, waist: 54, hip: 61 }, { name: 'Climbing trousers', fabric: 'corduroy', fit: 'loose', words: 'elastic waist, with pockets' });

// "A shirt for him: chest 102, neck 40, long arms (66), not tight, blue stripes that meet at the sides."
export const striped = () => tailor('shirt', { kind: 'man', height: 183, chest: 102, waist: 90, neck: 40, arm: 66 }, { name: 'Striped shirt', fabric: 'striped cotton', words: 'long sleeves, with pockets' });

// "Trousers with a proper fly, slanted pockets in front and one on each side behind. Waist 84, hip 100."
export const chinos = () => tailor('trousers', { kind: 'man', height: 180, chest: 98, waist: 84, hip: 100 }, { name: 'Chinos', words: 'with all pockets, with a fly' });

// "A lined jacket in wool with a stand collar, to wear over a jumper."
export const lined = () => tailor('jacket', { kind: 'woman', height: 170, chest: 92, waist: 76, hip: 100 }, { name: 'Lined jacket', words: 'stand collar, with pockets' });

// "A summer dress with a gathered skirt, and the darts not at the sides but at the waist."
export const summer = () => tailor('dress', { kind: 'woman', height: 168, chest: 92, waist: 75, hip: 99 }, { name: 'Summer dress', words: 'gathered skirt, the darts moved to the waist' });

export const CLOTHES = { kitchen, circle, climbing, striped, chinos, lined, summer };

// "A jumper for me, I get 21 stitches and 29 rows with this yarn."
export const pullover = () => jumper({ kind: 'woman', height: 170, chest: 92 }, { name: 'Pullover', yarn: 'dk', gauge: { stitches: 21, rows: 29 } });

// "A quilt with stars for a single bed, with strips between them and a dark border."
export const stars = () => quilt({ name: 'Stars', block: 'sawtooth star', size: 30, bed: 'single', sashing: 5, borders: [{ width: 10, colour: 'D' }], binding: 'D' });
