// board.js — the board of "How GPS knows where you are": in the colours of a sea chart, with the drawing of the earth and its
// satellites, and one figure of what relativity does to their clocks.

import { BOARDS, boardOf } from '/lib/film/explain/board.js';
import { bar, figure } from '/lib/figure/index.js';
import { SIZE, draw as orbit, places } from './drawing.js';
import { faster, slower, together } from './sums.js';

export const SOURCE = `
# How GPS knows where you are

(2.8) Your [phone]phone does not know where it is. It only listens.
    > draw orbit earth=1
    > phone: y "you" pill at orbit.you

Twenty thousand kilometres up, some thirty [satellites]satellites go round the earth. Each says the same thing, over and over: [who]who I am, where I am, and what [time]time it is.
    > satellites: draw orbit sats=1
    > who: draw orbit talk=1; m "I am no. 7, here." at orbit.says
    > time: m "I am no. 7, here." "It is 12:00:00.000"

They have no idea that you are there.

(0.4) What they send is [radio]radio, as fast as light. Even so, it takes seven [hundredths]hundredths of a second to come down to you.
    > radio: drop m; draw orbit talk=0 wave=1 over 1.6
    > hundredths: w "0.070 s" amber pill at orbit.way

So your phone looks at its own [clock]clock, sees how [late]late the message is, and knows how [far]far away the satellite was. That is time, times the speed of light.
    > clear; sent "sent" "12:00:00.000" blue
    > clock: here "heard" "12:00:00.070" amber
    > late: sent -> here: 0.070 s
    > far: km "21\u00a0000\u00a0km" green; here -> km: × speed of light

(0.5) One distance puts you somewhere on a [one]circle round that satellite.
    > clear; draw orbit earth=1 sats=1 over 0.7
    > one: draw orbit c1=1

A second one [two]crosses it, and there are only two places where you can be. A [three]third leaves one.
    > two: draw orbit c2=1
    > three: draw orbit c3=1; y "you" pill at orbit.you

In space they are spheres and not circles, but it goes the same way.

(0.6) Only, there is a [catch]catch. Satellites carry [atomic]atomic clocks. The one in your phone is no better than a cheap [watch]watch.
    > clear
    > atomic: a "atomic clock" "right to billionths of a second" green
    > watch: b "your clock" "wrong by thousandths" red

Let it be wrong by one [thousandth]thousandth of a second, and every distance is wrong by three hundred [km]kilometres.
    > thousandth: drop a; e "0.001 s" amber; b -> e
    > km: k "300 km" red; e -> k: × speed of light

(0.4) Then the circles do not [miss]meet at all.
    > clear; draw orbit earth=1 sats=1 c1=1 c2=1 c3=1 over 0.6
    > miss: draw orbit zoom=1 off=1 over 1.6

So your phone listens to a [fourth]fourth satellite. That one does not fit either. But all four are wrong by the [same]same amount, for it is the same bad clock.
    > fourth: draw orbit c4=1
    > same: draw orbit off=1.35 over 0.6; draw orbit off=0.8 over 0.6

So it [turns]turns its clock back, a little and a little more, until all four meet in one [point]point.
    > turns: draw orbit off=0 over 3
    > point: y "you" pill at orbit.you

Four satellites, for four things that it did not know: how far [north]north, how far east, how high, and what [hour]time it is.
    > north: clear; row need "north" "east" "height" "time"
    > hour: mark need.3

(0.7) And now the strange part. The clocks up there do not run as [yours]yours does.
    > clear
    > yours: figure level

They go at nearly four [fast]kilometres a second, and a moving clock runs slow: by seven [seven]microseconds a day.
    > seven: figure level becomes speed

But they are also far up, where gravity is [weaker]weaker, and there a clock runs fast: by almost [fortysix]forty-six.
    > fortysix: figure speed becomes gravity

Two theories of Einstein's, one against the other, and gravity [wins]wins. The clocks gain a good thirty-eight microseconds, every day.
    > wins: figure gravity becomes sum

(0.5) That sounds like [nothing]nothing. But in one microsecond, light goes three hundred [metres]metres. So every distance would grow wrong by more than [eleven]eleven kilometres, each day.
    > clear; g "38.6 µs" "a day" amber
    > metres: d "300 m" "a microsecond" blue; g -> d
    > eleven: f "11.6 km" "a day" red; d -> f

So the clocks are [built]built to run slow. On the [ground]ground they tick a few thousandths of a hertz short of what they should. Up [there]there, they are right.
    > clear
    > ground: s "10.229\u00a0999\u00a0995\u00a043\u00a0MHz" "on the ground" amber
    > there: u "10.23\u00a0MHz" "in orbit, seen from here" green; s -> u

(0.7) So that blue dot on your map is four [messages]messages from space, one sum, and two theories of Einstein's. Every time you [look]look.
    > clear; draw orbit earth=1 sats=1 talk=1 over 0.7
    > messages: draw orbit c1=1 c2=1 c3=1 c4=1
    > look: y "you are here" pill at orbit.you
`;

const ACCENT = '#b52e6b', WHY = ['their speed', 'less gravity', 'together'];
/** Microseconds a day, as far as has been told; what is still to come is an empty line. */
const clocks = (...known) => (theme) => figure(WHY.map((why, i) => ({ why, gain: known[i] || 0 })), {
    title: 'What a clock in orbit gains', x: { value: 'gain', label: 'microseconds a day', domain: [-24, 64], ticks: [-20, 0, 20, 40, 60] }, y: { value: 'why', label: '' },
    marks: [bar({ color: ACCENT, labels: (v) => (v ? `${v < 0 ? '\u2212' : '+'}${Math.abs(v).toFixed(1)}` : '') })], theme, size: { width: 1500, height: 680, text: 56 },
});

export const board = boardOf({
    theme: {
        ...BOARDS.paper, ground: '#dcebe7', ink: '#143640', quiet: '#456a72', accent: ACCENT, onAccent: '#ffffff',
        tones: { plain: '#f7fbf8', blue: '#9cc9e8', amber: '#f5dc98', green: '#a5d6ae', red: '#f0a3b4', purple: '#c9b9ea', grey: '#c5d3d1', dark: '#143640' }, on: { dark: '#dcebe7' },
    },
    key: 'why',
    drawings: { orbit: { size: SIZE, draw: orbit, places } },
    figures: { level: clocks(), speed: clocks(-slower), gravity: clocks(-slower, faster), sum: clocks(-slower, faster, together) },
});
export const draw = board.draw;
