// apps/circuit/recipes.js: circuits that can be asked for in a sentence. Each is a function of what it is fed from and
// of a few choices, and gives { text, program, main, uses, probes, about }: the circuit as lib/circuit reads it, what runs
// in its chip, and the nets to look at first.

import { mark, nearest, show } from '/lib/circuit/index.js';
import { EXAMPLES } from '/lib/circuit/examples/circuits.js';
import { COUNTER, DIMMER, IN_C, NIGHT, SERVO, THERMOMETER, TOGGLE } from './programs.js';

const error = (text) => new Error(text), ohms = (x, way = 'up') => mark(nearest(x, 'E12', way), '\u03a9');
const DROP = { red: 1.9, yellow: 2, green: 2.1, blue: 3, white: 3 };
export const COLORS = Object.keys(DROP);

const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
/** What a circuit is fed from, by its words: { volts, plug, says }, and of a battery `mAh`, what one like it is taken to hold. */
export function sourceOf(words = '') {
    const w = words.trim().toLowerCase().replace(/^(?:the|a|an|my|some) /, '').replace(/[.!]$/, ''), cells = /^(?:(\d|one|two|three|four|five|six|seven|eight) )?(aaa?)(?:[- ]?(?:batter(?:y|ies)|cells?))?$/.exec(w), m =/^(\d+(?:\.\d+)?) ?v(?:olts?)?(?: (?:battery|plug|supply|adapter|power supply))?$/.exec(w);
    if (!w || /^usb(?:[- ]c)?(?: (?:plug|port|charger|socket|cable|power))?$|^(?:power ?bank|computer|laptop|phone charger)$/.test(w)) return { volts: 5, plug: 'USB-5V', says: 'a USB plug' };
    if (cells) { const n = cells[1] ? Number(cells[1]) || COUNTS.indexOf(cells[1]) : 1, aaa = cells[2] === 'aaa'; return { volts: 1.5 * n, plug: 'screw-2', says: `${COUNTS[n]} ${aaa ? 'AAA' : 'AA'} batter${n > 1 ? 'ies' : 'y'}`, mAh: aaa ? 1000 : 2500 }; }
    if (/^batteries$/.test(w)) return { volts: 4.5, plug: 'screw-2', says: 'three AA batteries', mAh: 2500 };
    if (/^battery$|^(?:9|nine)[- ]?v(?:olts?)? (?:block )?battery$/.test(w)) return { volts: 9, plug: 'screw-2', says: 'a battery of 9 V', mAh: 500 };
    if (/^(?:(?:coin|button) (?:cell|battery)|cr2032)$/.test(w)) return { volts: 3, plug: 'screw-2', says: 'a coin cell of 3 V', mAh: 220 };
    if (/^(?:lithium|li-?ion|li-?po|lipo|18650)(?: (?:battery|cell))?$/.test(w)) return { volts: 3.7, plug: 'screw-2', says: 'a lithium cell of 3.7 V', mAh: 2500 };
    if (/^car(?: battery)?$|^(?:cigarette lighter|car socket)$/.test(w)) return { volts: 12, plug: 'screw-2', says: 'a car battery of 12 V', mAh: 45000 };
    if (/\b(?:mains|wall|outlet|230 ?v|220 ?v|240 ?v|110 ?v|120 ?v)\b/.test(w)) throw error('Nothing here goes on the mains, which can kill. A USB plug or a 12 V adapter does the same');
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
    // Two lights by one timer: one from its output to the ground, the other from the supply to its output.
    turns: ({ source, color = 'red', other = color, hertz = 1 }) => {
        const one = RECIPES.blink({ source, color, hertz }).text.replace(/^title .*/, 'title Two lights in turn');
        return { text: `${one}\nR4 ${lamp(source.volts - 0.3, other, 0.006)} VCC led2\nD2 LED-${other} led2 out`, probes: ['cap', 'out'], about: 'While the output of the timer is high D1 is lit, and while it is low D2.' };
    },
    timer: ({ source, color = 'red', seconds = 10 }) => {
        if (!(seconds >= 0.1 && seconds <= 600)) throw error(`This timer goes from 0.1 s to 10 minutes, not ${show(seconds, 's')}`);
        // The time is 1.1 R C.
        const c = seconds < 0.5 ? 1e-6 : seconds < 5 ? 10e-6 : seconds < 50 ? 100e-6 : 470e-6, r = nearest(seconds / (1.1 * c), 'E24');
        return { text: text('Timer', plain(source, [4.5, 15]), 'U1 NE555 GND=GND TRIG=button OUT=out RESET=VCC CTRL=ctrl THRES=cap DISCH=cap VCC=VCC', `R1 ${mark(r, '\u03a9')} VCC cap`, c > 5e-6 ? `C1 ${mark(c, 'F')} cap GND type=CP` : `C1 ${mark(c, 'F')} cap GND`, 'C2 10n ctrl GND', 'C3 100n VCC GND', 'R2 10k VCC button', 'SW1 button button GND', `R3 ${lamp(source.volts - 1.3, color, 0.006)} out led`, `D1 LED-${color} led GND`), probes: ['cap', 'out'], about: `Press SW1: the light is on for some ${seconds >= 60 ? `${+(1.1 * r * c / 60).toFixed(1)} minutes` : show(1.1 * r * c, 's', 2)}, until C1 is loaded through R1.` };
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

const COLOR = `(?:(${COLORS.join('|')}) )?`, LAMP = '(?:lamps?|lights?|leds?|(?:light ?)?bulbs?)', THING = `(?:${LAMP}|something|thing|circuit|night ?(?:light|lamp)s?|street ?(?:light|lamp)s?)`, num = (n) => ({ once: 1, twice: 2, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 }[n] ?? Number(n));
const LIGHTS = '(?:automatically |slowly )?(?:fades?(?: in| up)?|comes? (?:on|up)|goes? on|(?:turns?|switch(?:es)?)(?: itself)? on|lights?(?: up)?|glows?|shines?|is on|works?)(?: slowly| by itself| automatically| gradually)?';
const DARK = "(?:(?:only )?(?:when|as|if|whenever|once) (?:it(?:'s| is| gets| grows| becomes| goes) dark(?:er)?|the (?:room|sun|lights?) (?:is|are|gets?|goes?) (?:dark|down|off|out))(?: outside)?|(?:only )?(?:at (?:night|dusk|sunset)|in the dark|after (?:dark|sunset)))";
const BLINK = '(?:blinks?|flash(?:es)?)', BLINKER = `(?:blinker|flasher|(?:blinking|flashing) ${LAMP})`, WHO = '(?:that|which|to)', SECONDS = '(\\d+(?:\\.\\d+)?) ?(s|sec|seconds?|min|minutes?)';
const inSeconds = (n, unit) => Number(n) * (/^m/i.test(unit) ? 60 : 1), night = (m, bare) => [bare ? 'nightPlain' : 'night', { color: m[1] || m[2] || m[3] }];
// What is asked for, from beginning to end: each form gives the recipe, its choices, and what was taken for granted.
const FORMS = [
    [`${COLOR}${THING} ${WHO} ${LIGHTS} ${DARK}|automatic ${COLOR}(?:night ?)?${LAMP}|(?:light|dark|dusk|darkness)[- ]?(?:sensor|sensing|activated|sensitive|controlled) ${COLOR}(?:night ?)?${LAMP}`, night],
    [`${COLOR}night ?(?:light|lamp)|${COLOR}${LAMP} (?:for|at) (?:the )?(?:night|dark)|${COLOR}${LAMP} with (?:a )?light sensor`, night],
    [`${COLOR}${LAMP} (?:with|on) (?:a |an )?(?:knob|dimmer|pot|potentiometer|adjustable brightness)|${COLOR}(?:light |lamp )?dimmer|${COLOR}(?:dimmable|adjustable) ${LAMP}|${COLOR}${LAMP} (?:that |which )?(?:i|you|one) can (?:dim|make brighter and dimmer)`, (m) => ['dimmer', { color: m[1] || m[2] || m[3] || m[4] }]],
    [`${COLOR}${LAMP} (?:that|which) (?:stays? on|lights?(?: up)?|goes on|is on) for ${SECONDS}|${COLOR}${LAMP} (?:that|which) (?:goes (?:out|off)|turns (?:itself )?off|switches (?:itself )?off)(?: again)?(?: by itself)? after ${SECONDS}`, (m) => ['timer', { color: m[1] || m[4], seconds: inSeconds(m[2] || m[5], m[3] || m[6]) }]],
    [`(?:egg |kitchen )?timer (?:for|of|with) ${SECONDS}|${SECONDS} (?:egg |kitchen )?timer`, (m) => ['timer', { seconds: inSeconds(m[1] || m[3], m[2] || m[4]) }]],
    ['(egg |kitchen )?timer', (m) => ['timer', { seconds: m[1] ? 240 : 10 }, m[1] ? '4 minutes were taken; a light goes out then, nothing rings.' : '10 seconds were taken.']],
    [`(?:2|two|pair of) (?:${COLOR}${LAMP}|${COLOR}and ${COLOR}${LAMP}) ${WHO} ${BLINK} (?:alternately|alternatingly|in turns?|one after the other|back and forth|alternating)|${COLOR}and (?:an? )?${COLOR}${LAMP} ${WHO} ${BLINK}(?: alternately| in turns?| one after the other)?|(police|railway|level) (?:crossing )?${LAMP}`, (m) => ['turns', m[6] ? (/police/i.test(m[6]) ? { color: 'red', other: 'blue' } : { color: 'red' }) : { color: m[1] || m[2] || m[4], other: m[1] || m[3] || m[5] }]],
    [`${COLOR}${LAMP} (?:with|on) a (?:push ?)?(?:button|switch)|${COLOR}${LAMP} (?:that|which) (?:a button|i can|you can) (?:turns?|switch(?:es)?) on(?: and off)?(?: (?:with|by) a (?:button|switch))?|(?:${COLOR}light|lamp) switch|(?:a )?(?:button|switch) (?:that|which|to) (?:turns?|switch(?:es)?) (?:on )?(?:a |the )?${COLOR}${LAMP}(?: on)?(?: and off)?`, (m) => ['toggle', { color: m[1] || m[2] || m[3] || m[4] }]],
    [`${COLOR}(?:(?:ne)?555 )?${BLINKER} (?:at|of|with) (\\d+(?:\\.\\d+)?) ?hz`, (m) => ['blink', { color: m[1], hertz: num(m[2]) }]],
    [`(?:${COLOR}(?:(?:ne)?555 )?${BLINKER}|(?:blinking|flashing) ${COLOR}${LAMP}|${COLOR}${THING} ${WHO} ${BLINK})(?: (once|twice|\\d+(?:\\.\\d+)?)(?: times?)? (?:a|per|each|every) second)?`, (m) => ['blink', { color: m[1] || m[2] || m[3], hertz: m[4] ? num(m[4]) : 1 }, m[4] ? '' : 'Once a second was taken.']],
    [`(?:${COLOR}${BLINKER}|${COLOR}${THING} ${WHO} ${BLINK}) (fast|quickly|slowly)`, (m) => ['blink', { color: m[1] || m[2], hertz: /^s/i.test(m[3]) ? 0.5 : 4 }, /^s/i.test(m[3]) ? 'Once in 2 seconds was taken.' : '4 times a second was taken.']],
    [`(?:${COLOR}${BLINKER}|${COLOR}${THING} ${WHO} ${BLINK}) (?:every|once (?:in|every)) (two|three|four|five|ten|\\d+(?:\\.\\d+)?) (?:seconds|s)`, (m) => ['blink', { color: m[1] || m[2], hertz: 1 / num(m[3]) }]],
    [`(?:simple )?${COLOR}${LAMP}`, (m) => ['light', { color: m[1] }]],
    ['(?:digital |room )?(?:thermometer|temperature (?:display|meter|sensor))(?: with (?:a |its )?display)?|(?:something|thing|display|circuit) (?:that|which) (?:shows?|measures?|tells?)(?: me)? the temperature', () => ['thermometer', {}]],
    ['(?:button )?counter(?: with (?:a |its )?(?:display|button|button and a display|display and a button))?|button that counts(?: on a display)?', () => ['counter', {}]],
    ['servo (?:with|on|that follows) a (?:knob|pot|potentiometer)|knob that turns a servo', () => ['servo', {}]],
    ['(\\d(?:\\.\\d)?) ?v(?:olts?)? (?:power )?(?:supply|regulator)', (m) => ['supply', { volts: Number(m[1]) }]],
    ['(?:power )?supply', () => ['supply', { volts: 5 }, '5 V was taken.']],
    ['(?:(?:usb|phone|car|mobile) )*charger(?: for (?:a |my )?phone)?', () => ['supply', { volts: 5 }, 'It gives 5 V, up to 1 A, on two pins; the socket for the phone is still to be put there.']],
    ['(?:headphone )?amplifier(?: for headphones)?', () => ['amplifier', {}]],
    ['(?:speech|low[- ]pass) filter|filter for speech', () => ['filter', {}]],
    ['(?:avr|arduino|microcontroller) board', () => ['avr', {}]],
].map(([form, act]) => [new RegExp(`^(?:a |an |the |some )?(?:${form})$`, 'i'), act]);
const OWN = ['amplifier', 'filter', 'avr'];

/** A recipe by its name with its choices and what feeds it: what was asked for is kept with it, to be asked for again with something changed. */
export function build(name, options, source = '', bare = false) {
    const out = RECIPES[name]({ source: name === 'supply' && !source && options.volts === 5 ? sourceOf('9 V') : sourceOf(source), ...options });
    if (bare && out.program) throw error('That one is here only with a chip');
    return { name, options, source, bare, uses: {}, program: null, main: null, ...out };
}
// What is no source unless its words say so: "with a 9 V battery", but "with a button".
const POWER = String.raw`(?:(?:a|an|the|my|\d|one|two|three|four|five|six) )*(?:usb\b[\w -]*|(?:[\w-]+ )?batter(?:y|ies)|aaa?(?: cells?)?|(?:coin|button) cell|cr2032|(?:lithium|li-?ion|lipo)(?: cell)?|\d+(?:\.\d+)? ?v(?:olts?)?(?: (?:battery|adapter|supply))?|power ?bank|car(?: battery)?|(?:the )?(?:mains|wall|outlet))`;
const FROM = new RegExp(String.raw`,? (?:(?:from|powered (?:by|from|off|with)|(?:that |which )?(?:runs?|running|works?|working) (?:on|from|off|with)|fed (?:by|from)) (.+?)|(?:on|off|with|using|for) (${POWER}))(?=,? without |$)`, 'i'), DRIVEN = new RegExp(String.raw`^(?:an? )?(usb|battery|(?:\d+(?:\.\d+)? ?v(?:olts?)?))[- ](?:powered |operated |driven )?(?!supply|power|regulator|charger|phone)(?=\w)`, 'i');

/** The circuit a sentence asks for: { name, options, took, ... } as build() gives it, or null where it asks for none; `took` is what was taken for granted. */
export function recipeOf(sentence) {
    let s = sentence.trim().replace(/[.!]+$/, '').replace(/^(?:please )?(?:(?:make|build|design|draw|give|show)(?: me)?|i (?:want|need|would like)|let(?:'|\u2019)s (?:make|build)) /i, ''), source = null, bare = false;
    const from = FROM.exec(s), driven = !from && DRIVEN.exec(s);
    if (from) { source = from[1] || from[2]; s = s.slice(0, from.index) + s.slice(from.index + from[0].length); }
    if (driven) { source = driven[1]; s = s.slice(driven[0].length); }
    const no = /,? without (?:a |any )?(?:chip|microcontroller|program|firmware)$/i.exec(s);
    if (no) { bare = true; s = s.slice(0, no.index); }
    for (const [form, act] of FORMS) {
        const m = form.exec(s.trim());
        if (!m) continue;
        const [name, choices, took = ''] = act(m, bare), options = Object.fromEntries(Object.entries(choices).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === 'string' ? v.toLowerCase() : v]));
        if (OWN.includes(name) && source) throw error('That one has a supply of its own; ask for it without "from"');
        // A charger is asked for from the wall, unless it is said to be for a car.
        if (/charger/i.test(m[0]) && !source) { if (/\bcar\b/i.test(m[0])) source = '12 V'; else throw error('A charger goes on the mains, which can kill: none is made here. From a car or a 12 V adapter it can be: “a phone charger from 12 V”'); }
        return { ...build(name, options, source || '', bare), took: [took, driven && /battery/i.test(source) ? 'A battery of 9 V was taken.' : ''].filter(Boolean).join(' ') };
    }
    return null;
}
