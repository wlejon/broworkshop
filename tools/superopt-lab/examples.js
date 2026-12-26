// examples.js — something to begin with, for each question.

export const EXAMPLES = {
    same: {
        'Making a number positive': [`function careful(x) {
  if (x === -2147483648) return 2147483647;
  return x < 0 ? (-x | 0) : x;
}`, `function plain(x) {
  return x < 0 ? (-x | 0) : x;
}`],
        'The same without an if': [`function plain(x) {
  return x < 0 ? (-x | 0) : x;
}`, `function clever(x) {
  const m = x >> 31;
  return ((x ^ m) - m) | 0;
}`],
        'The middle of two numbers': [`function bits(x, y) {
  return (x & y) + ((x ^ y) >> 1);
}`, `function plain(x, y) {
  return (x + y) >> 1;
}`],
        'Halving': [`function divide(x) {
  return (x / 2) | 0;
}`, `function shift(x) {
  return x >> 1;
}`],
    },
    undo: {
        'Times three, then back': [`function encode(x) {
  return (x * 3) | 0;
}`, `function decode(y) {
  return (y / 3) | 0;
}`],
        'Scramble and back': [`function encode(x) {
  return ((x ^ 0x5A5A5A5A) + 12345) | 0;
}`, `function decode(y) {
  return ((y - 12345) | 0) ^ 0x5A5A5A5A;
}`],
    },
    wrong: {
        'A secret number': [`function gate(x, y) {
  if (x === 0x1337BEEF) {
    if (y > 100) return 1 / (y - 105);
    return 2;
  }
  const t = [1, 2, 3, 4];
  return t[x & 7];
}`],
        'Looking up in a list': [`function lookup(kind, off) {
  const table = [10, 20, 30, 40, 50, 60, 70, 80];
  if ((kind ^ 0x5EED) === 0x0BAD) {
    return table[off & 15];
  }
  if (kind === 7) return 100 / (off - 3);
  return table[kind & 7];
}`],
        'Adding, with limits': [`function add(a, b) {
  const s = a + b;
  if (s > 1000) return 1000;
  if (s < -1000) return -1000;
  return s | 0;
}`],
    },
    simple: {
        'Plus, minus or zero': [`function sign(x) {
  if (x > 0) return 1;
  if (x < 0) return -1;
  return 0;
}`],
        'Between 0 and 255': [`function clamp(x) {
  if (x < 0) return 0;
  if (x > 255) return 255;
  return x;
}`],
        'Which tile': [`function tile(x) {
  let u = x & 1023;
  let cell = Math.floor(u / 16);
  return cell + Math.pow(u, 2);
}`],
        'Adding twos': [`function twos(x) {
  let s = 0;
  for (let i = 0; i < (x & 7); i++) s += 2;
  return s;
}`],
    },
};
