// apps/circuit/recipes.js: circuits that can be asked for in a sentence. Each is a function of what it is fed from and
// of a few choices, and gives { text, program, main, uses, probes, about }: the circuit as lib/circuit reads it, what runs
// in its chip, and the nets to look at first.

import { mark, nearest, show } from '/lib/circuit/index.js';
import { EXAMPLES } from '/lib/circuit/examples/circuits.js';
import { COUNTER, DIMMER, IN_C, NIGHT, SERVO, THERMOMETER, TOGGLE } from './programs.js';

const error = (text) => new Error(text), ohms = (x, way = 'up') => mark(nearest(x, 'E12', way), '\u03a9');
const DROP = { red: 1.9, yellow: 2, green: 2.1, blue: 3, white: 3 };
export const COLORS = Object.keys(DROP);

/** What a circuit is fed from, by its words: { volts, plug, says }. */
export function sourceOf(words = '') {
    const w = words.trim().toLowerCase().replace(/^(?:the|a|an) /, '').replace(/[.!]$/, ''), m = /^(\d+(?:\.\d+)?) ?v(?:olts?)?(?: (?:battery|plug|supply|adapter|power supply))?$/.exec(w);
    if (!w || /^usb(?:[- ]c)?(?: (?:plug|port|charger|socket|cable))?$/.test(w)) return { volts: 5, plug: 'USB-5V', says: 'a USB plug' };
    if (/^(?:three|3) (?:aa|aaa)(?: (?:batteries|cells))?$/.test(w)) return { volts: 4.5, plug: 'screw-2', says: 'three batteries' };
    if (/^battery$/.test(w)) return { volts: 9, plug: 'screw-2', says: 'a battery of 9 V' };
    if (m) return { volts: Number(m[1]), plug: 'screw-2', says: show(Number(m[1]), 'V') };
    throw error(`"${words}" is no source that is known here. There are a USB plug, three AA batteries, a battery, or a voltage as in "from 12 V"`);
}

const cap = (ref, value, net, volts) => `${ref} ${value} ${net} GND fp=1206 V=${[16, 25, 35, 50].find((v) => v >= 1.5 * volts) || 50}`;
/** The supply VCC for a chip of 5 V: straight from the source, or behind a regulator. */
function chipFed({ volts, plug }) {
    if (volts >= 4.5 && volts <= 5.5) return [`supply VCC ${volts}V`, `J1 ${plug} VCC GND`, cap('C1', '10u', 'VCC', volts)];
    if (volts >= 7.5 && volts <= 20) return [`supply VIN ${volts}V`, `J1 ${plug} VIN GND`, cap('C8', '10u', 'VIN', volts), 'U9 LM7805 IN=VIN OUT=VCC GND=GND', cap('C1', '10u', 'VCC', 5)];
    throw error(`The chip wants 5 V. From ${show(volts, 'V')} it would need ${volts < 4.5 ? 'a converter upwards, which is not among these circuits' : volts > 20 ? 'a switching regulator, which is not among these circuits' : 'a regulator of low drop, which is not among these circuits'}. Take 4.5 to 5.5 V, or 7.5 to 20 V`);
}
const plain = ({ volts, plug }, [least, most]) => { if (volts < least || volts > most) throw error(`This circuit works from ${show(least, 'V')} to ${show(most, 'V')}, not from ${show(volts, 'V')}`); return [`supply VCC ${volts}V`, `J1 ${plug} VCC GND`]; };
const lamp = (volts, color, amps = 8e-3) => ohms((volts - DROP[color]) / amps);
const tiny = (pins) => [`U1 ATtiny85 VCC=VCC GND=GND RESET=reset ${pins} nc=*`, 'C2 100n VCC GND', 'R1 10k VCC reset'];
const mega = (pins) => [`U1 ATmega328P VCC=VCC AVCC=VCC GND=GND AREF=aref RESET=reset ${pins} nc=*`, 'C2 100n VCC GND', 'C3 100n aref GND', 'R1 10k VCC reset'];
/** Three LEDs that a pulse width at the net `lamp` drives through a MOSFET. */
const strong = (color) => ['R3 100 lamp gate', 'R4 100k gate GND', 'M1 AO3400 D=low G=gate S=GND', ...[1, 2, 3].flatMap((k) => [`R${k + 4} ${lamp(5, color, 0.013)} VCC a${k}`, `D${k} LED-${color} a${k} low`])];
const shown = ['U2 OLED-128x64 GND=GND VCC=VCC SCL=scl SDA=sda', 'C4 100n VCC GND', 'R2 4k7 VCC sda', 'R3 4k7 VCC scl'];
const text = (title, ...lines) => [`title ${title}`, ...lines.flat()].join('\n');

export const RECIPES = {
    night: ({ source, color = 'white' }) => ({ text: text('Lamp for the dark', chipFed(source), tiny('PB0=lamp PB4=light'), 'LDR1 10k VCC light', 'R2 10k light GND', strong(color)), program: NIGHT, main: IN_C.night, uses: { lamp: 'pwm' }, probes: ['light', 'lamp'], about: 'The light sensor LDR1 and R2 divide the supply; the ATtiny85 measures that, and drives three LEDs by a pulse width through M1. They come up below about 10 lux, over a second.' }),
    nightPlain: ({ source, color = 'white' }) => ({ text: text('Lamp for the dark, without a chip', plain(source, [4, 15]), cap('C1', '10u', 'VCC', source.volts), `R1 ${ohms(10e3 * (source.volts / 0.65 - 1), '')} VCC base`, 'LDR1 10k base GND', 'Q1 2N3904 low base GND', `R2 ${lamp(source.volts, color, 0.012)} VCC a`, `D1 LED-${color} a low`), probes: ['base', 'low'], about: 'In the light LDR1 keeps the base of Q1 low. The darker it gets, the more current goes into the base, and the LED comes up.' }),
    dimmer: ({ source, color = 'white' }) => ({ text: text('Dimmer', chipFed(source), tiny('PB0=lamp PB4=level'), 'RV1 10k VCC level GND', strong(color)), program: DIMMER, main: IN_C.dimmer, uses: { lamp: 'pwm' }, probes: ['level', 'lamp'], about: 'The ATtiny85 measures the knob RV1 and drives three LEDs by a pulse width through M1.' }),
    toggle: ({ source, color = 'red' }) => ({ text: text('Lamp with a button', chipFed(source), tiny('PB0=lamp PB3=button'), 'SW1 button button GND', `R2 ${lamp(5, color, 0.01)} lamp a`, `D1 LED-${color} a GND`), program: TOGGLE, main: IN_C.toggle, uses: {}, probes: ['button', 'lamp'], about: 'Each press of SW1 turns the lamp on or off. The pull-up of the button is inside the ATtiny85.' }),
    blink: ({ source, color = 'red', hertz = 1 }) => {
        if (!(hertz >= 0.05 && hertz <= 50)) throw error(`A blinker for the eye goes from once in 20 s to 50 times a second, not ${show(hertz, 'Hz')}`);
        // 1.44 / ((R1 + 2 R2) C), with R1 a tenth of R2 for even halves.
        const c = hertz < 0.4 ? 47e-6 : hertz < 4 ? 10e-6 : 1e-6, r2 = nearest(1.44 / (2.1 * hertz * c), 'E24'), r1 = nearest(Math.max(1e3, r2 / 10), 'E24');
        return { text: text('Blinker', plain(source, [4.5, 15]), 'U1 NE555 GND=GND TRIG=cap OUT=out RESET=VCC CTRL=ctrl THRES=cap DISCH=dis VCC=VCC', `R1 ${mark(r1, '\u03a9')} VCC dis`, `R2 ${mark(r2, '\u03a9')} dis cap`, c > 5e-6 ? `C1 ${mark(c, 'F')} cap GND type=CP` : `C1 ${mark(c, 'F')} cap GND`, 'C2 10n ctrl GND', 'C3 100n VCC GND', `R3 ${lamp(source.volts - 1.3, color, 0.006)} out led`, `D1 LED-${color} led GND`), probes: ['cap', 'out'], about: `The timer loads C1 through R1 and R2 and empties it through R2, ${show(1.44 / ((r1 + 2 * r2) * c), 'Hz')}.` };
    },
    light: ({ source, color = 'red' }) => { const { volts } = source; if (volts < DROP[color] + 0.5 || volts > 48) throw error(`One ${color} LED with a resistor works from ${show(DROP[color] + 0.5, 'V')} to 48 V`); const amps = Math.min(8e-3, 0.08 / (volts - DROP[color])); return { text: text(`A ${color} light`, `supply VCC ${volts}V`, `J1 ${source.plug} VCC GND`, `R1 ${lamp(volts, color, amps)} VCC a`, `D1 LED-${color} a GND`), probes: ['a'], about: `R1 lets some ${show(amps, 'A', 2)} through the LED.` }; },
    thermometer: ({ source }) => ({ text: text('Thermometer', chipFed(source), mega('PD4=dq PC4=sda PC5=scl'), shown, 'U3 DS18B20 GND=GND DQ=dq VDD=VCC', 'C5 100n VCC GND', 'R4 4k7 VCC dq'), program: THERMOMETER, uses: {}, probes: ['dq', 'sda'], about: 'The ATmega328P asks the DS18B20 over one wire, and writes on the display. A measurement takes 0.75 s.' }),
    counter: ({ source }) => ({ text: text('Counter', chipFed(source), mega('PD2=button PC4=sda PC5=scl'), shown, 'SW1 button button GND'), program: COUNTER, uses: {}, probes: ['button', 'sda'], about: 'Each press of SW1 counts one more on the display.' }),
    servo: ({ source }) => ({ text: text('Servo with a knob', chipFed(source), mega('PB1=sig PC0=level'), 'RV1 10k VCC level GND', 'U2 servo GND=GND V+=VCC SIG=sig', 'C4 100u VCC GND type=CP'), program: SERVO, uses: {}, probes: ['level', 'sig'], about: 'The ATmega328P measures the knob RV1 and gives the servo a pulse of 0.5 to 2.4 ms every 20 ms.' }),
    supply: ({ source, volts = 3.3 }) => {
        const part = { 3.3: 'AMS1117-3.3', 5: 'LM7805', 1.8: 'AMS1117-1.8' }[volts];
        if (!part) throw error(`There are supplies for 1.8, 3.3 and 5 V, not for ${show(volts, 'V')}`);
        const least = volts === 5 ? 7 : volts + 1.2, most = volts === 5 ? 30 : 12, net = String(volts).includes('.') ? String(volts).replace('.', 'V') : `${volts}V`;
        if (source.volts < least || source.volts > most) throw error(`${part} makes ${show(volts, 'V')} of ${show(least, 'V')} to ${show(most, 'V')}, not of ${show(source.volts, 'V')}`);
        return { text: text(`${volts} V supply`, `supply VIN ${source.volts}V`, `J1 ${source.plug} VIN GND`, cap('C1', '10u', 'VIN', source.volts), `U1 ${part} IN=VIN OUT=${net} GND=GND`, `C2 22u ${net} GND fp=1206 V=16`, `C3 100n ${net} GND`, volts > 2.5 ? [`R1 ${ohms((volts - 1.6) / 0.003)} ${net} led`, 'D1 LED-red led GND'] : [], `J2 header-2 ${net} GND`), probes: [net], about: `${part} makes ${show(volts, 'V')} at J2${volts > 2.5 ? '; D1 says that it is there' : ''}.` };
    },
    amplifier: () => ({ text: EXAMPLES.amplifier.text, probes: ['A.up', 'outL'], about: 'Two channels for headphones of 32 ohms, 4.9 times each, from plus and minus 9 V.' }),
    filter: () => ({ text: EXAMPLES.filter.text, probes: ['b', 'out'], about: 'What is above 3 kHz stays out; it wants plus and minus 9 V.' }),
    avr: () => ({ text: EXAMPLES.micro.text, program: null, probes: ['light', 'button'], about: 'An ATmega328P with a crystal, a reset, and plugs for its programmer, the two-wire bus and the serial line. It has no program yet.' }),
};

const COLOR = `(?:(${COLORS.join('|')}) )?`, LAMP = '(?:lamps?|lights?|leds?)', num = (n) => ({ once: 1, twice: 2, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 }[n] ?? Number(n));
// What is asked for, from beginning to end: each form gives the recipe and its choices.
const FORMS = [
    [`${COLOR}${LAMP} (?:that|which) (?:fades?(?: in| up)?|comes? (?:on|up)|goes on|go on|turns? on|lights?(?: up)?|glows?)(?: slowly)? (?:when|as|if) it (?:gets|is|grows|becomes) dark(?:er)?(?: outside)?`, (m, bare) => [bare ? 'nightPlain' : 'night', { color: m[1] }]],
    [`${COLOR}night ?light`, (m, bare) => [bare ? 'nightPlain' : 'night', { color: m[1] }]],
    [`${COLOR}${LAMP} (?:with|on) a (?:knob|dimmer|pot|potentiometer)|${COLOR}dimmer|${COLOR}dimmable ${LAMP}`, (m) => ['dimmer', { color: m[1] || m[2] || m[3] }]],
    [`${COLOR}${LAMP} (?:with|on) a (?:push ?)?(?:button|switch)|${COLOR}${LAMP} (?:that|which) a button turns on(?: and off)?`, (m) => ['toggle', { color: m[1] || m[2] }]],
    [`${COLOR}(?:(?:ne)?555 )?(?:blinker|flasher|blinking ${LAMP}) (?:at|of|with) (\\d+(?:\\.\\d+)?) ?hz`, (m) => ['blink', { color: m[1], hertz: num(m[2]) }]],
    [`(?:${COLOR}(?:(?:ne)?555 )?(?:blinker|flasher|blinking ${LAMP})|${COLOR}${LAMP} (?:that|which) (?:blinks?|flashes|flash))(?: (once|twice|\\d+(?:\\.\\d+)?)(?: times?)? (?:a|per|each|every) second)?`, (m) => ['blink', { color: m[1] || m[2], hertz: m[3] ? num(m[3]) : 1 }]],
    [`(?:${COLOR}(?:blinker|flasher|blinking ${LAMP})|${COLOR}${LAMP} (?:that|which) (?:blinks?|flashes|flash)) (?:every|once (?:in|every)) (two|three|four|five|ten|\\d+(?:\\.\\d+)?) (?:seconds|s)`, (m) => ['blink', { color: m[1] || m[2], hertz: 1 / num(m[3]) }]],
    [`${COLOR}${LAMP}`, (m) => ['light', { color: m[1] }]],
    ['(?:digital )?thermometer(?: with (?:a |its )?display)?', () => ['thermometer', {}]],
    ['(?:button )?counter(?: with (?:a |its )?(?:display|button|button and a display|display and a button))?|button that counts(?: on a display)?', () => ['counter', {}]],
    ['servo (?:with|on|that follows) a (?:knob|pot|potentiometer)|knob that turns a servo', () => ['servo', {}]],
    ['(\\d(?:\\.\\d)?) ?v(?:olts?)? (?:power )?supply', (m) => ['supply', { volts: Number(m[1]) }]],
    ['(?:headphone )?amplifier(?: for headphones)?', () => ['amplifier', {}]],
    ['(?:speech|low[- ]pass) filter|filter for speech', () => ['filter', {}]],
    ['(?:avr|arduino|microcontroller) board', () => ['avr', {}]],
].map(([form, act]) => [new RegExp(`^(?:a |an |the |some )?(?:${form})$`, 'i'), act]);
const OWN = ['amplifier', 'filter', 'avr'];

/** The circuit a sentence asks for: { name, options, ... } as the recipe gives it, or null where it asks for none. */
export function recipeOf(sentence) {
    let s = sentence.trim().replace(/[.!]+$/, '').replace(/^(?:please )?(?:(?:make|build|design|draw|give)(?: me)?|i (?:want|need|would like)|let(?:'|\u2019)s (?:make|build)) /i, ''), source = null, bare = false;
    const from = /,? (?:from|powered by|fed (?:by|from)|that runs (?:on|from)) (.+?)(?=,? without |$)/i.exec(s);
    if (from) { source = from[1]; s = s.slice(0, from.index) + s.slice(from.index + from[0].length); }
    const no = /,? without (?:a |any )?(?:chip|microcontroller|program|firmware)$/i.exec(s);
    if (no) { bare = true; s = s.slice(0, no.index); }
    for (const [form, act] of FORMS) {
        const m = form.exec(s.trim());
        if (!m) continue;
        const [name, choices] = act(m, bare), options = Object.fromEntries(Object.entries(choices).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === 'string' ? v.toLowerCase() : v]));
        if (OWN.includes(name) && source) throw error('That one has a supply of its own; ask for it without "from"');
        const out = RECIPES[name]({ source: name === 'supply' && !source && options.volts === 5 ? sourceOf('9 V') : sourceOf(source || ''), ...options });
        if (bare && out.program) throw error('That one is here only with a chip');
        return { name, options, uses: {}, program: null, main: null, ...out };
    }
    return null;
}
