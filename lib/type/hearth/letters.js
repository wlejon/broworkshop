// The letters of "Hearth": a warm book face for stories. Drawn here, from nothing.
import { createPen } from '/lib/type/pen.js';

export const X = 490, CAP = 690, ASC = 752, DESC = -232, O = 11;
const small = createPen({ thick: 86, thin: 46, tilt: 14, soft: 8, serif: { out: 42, high: 30, bracket: 44 } });
const large = createPen({ thick: 98, thin: 48, tilt: 10, soft: 8, serif: { out: 46, high: 32, bracket: 46 } });
const T = small.thick, H = T / 2, top = X + O - 23, low = -O + 23;
const C = large.thick, K = C / 2, ctop = CAP + O - 24, clow = -O + 24;

/** A foot or head on a slanting stem whose middle is at xc there. */
const base = (g, xc, y, h, lean, o = {}) => g.foot(xc - h, y, { width: 2 * h, lean, ...o });
const leanOf = (x0, y0, x1, y1) => (x1 - x0) / (y1 - y0);
/** A slanting stem with its ends dressed: [[x, y], [x, y]] from the bottom up. */
function leg(g, [x0, y0], [x1, y1], w, { foot, head } = {}) {
    const h = g.slant(x0, y0, x1, y1, w), l = leanOf(x0, y0, x1, y1);
    if (foot) base(g, x0, y0, h, l, foot);
    if (head) base(g, x1, y1, h, l, { up: true, ...head });
}

const s = {}, c = {};
const arch = (g, x, r) => g.stroke([[x + H, 335, 68, 0.5], [x + (r - x) * 0.56 + 6, top, 'r', 1.05], [r + H, 325, 'd'], [r + H, 0, 'd']]);
const bowlRight = (g, l, r) => g.stroke([[l + H, 345, 66, 0.5], [(l + r) / 2 + 24, top, 'r', 1.05], [r - H, 243, 'd', 1.04], [(l + r) / 2 + 14, low, 'l'], [l + H - 6, 78, 128, 0.55]]);
const bowlLeft = (g, l, r) => g.stroke([[r - H, 410, 132, 0.6], [(l + r) / 2 - 8, top, 'l', 1.05], [l + H, 238, 'd', 1.04], [(l + r) / 2 - 24, low, 'r'], [r - H, 135, 58, 0.5]]);

s.a = (g) => {
    g.stroke([[52, 372, 82, 0.6], [186, top, 'r', 1.05], [304, 350, 'd'], [304, 95, 'd'], [372, 22, 5, 0.75], [412, 40, 35, 0.4]], { ball: [46] });
    g.stroke([[304, 292, 192, 0.8], [43, 128, 'd', 0.98], [146, low, 'r', 1.1], [304, 108, 52, 0.5]]);
};
s.b = (g) => { g.stem(0, 0, ASC - 55); g.flag(0, ASC); bowlRight(g, 0, 442); };
s.c = (g) => { g.stroke([[362, 374, 98, 0.6], [226, top, 'l', 1.05], [43, 240, 'd', 1.04], [232, low + 2, 'r', 1.15], [386, 112, 56, 0.45]], { ball: [47] }); };
s.d = (g) => { bowlLeft(g, 0, 442); g.stem(356, 0, ASC - 55); g.flag(356, ASC); g.foot(356, 0, { left: 0 }); };
s.e = (g) => { g.bar(50, 372, 270, 42); g.stroke([[361, 250, 'u', 0.98], [218, top, 'l', 1.05], [43, 240, 'd', 1.04], [230, low + 2, 'r', 1.15], [390, 112, 56, 0.45]], { cut: [0] }); };
s.f = (g) => { g.stroke([[316, 676, 96, 0.55], [224, ASC - 14, 'l', 1.05], [108, 590, 'd'], [108, 0, 'd']], { ball: [45] }); g.bar(0, 262, X - 22, 42); g.foot(65, 0, { right: 1.25 }); };
s.g = (g) => {
    bowlLeft(g, 0, 442); g.stem(356, 90, X - 60); g.shape([[356, X - 80], [356, X - 24], [404, X + 6], [512, X + 4], [506, X - 44], [442, X - 50], [442, X - 80]], { round: 7 });
    g.stroke([[399, 100, 'd'], [399, -60, 'd'], [212, DESC + 23, 'l', 1.1], [58, -140, 92, 0.6]], { ball: [0, 46] });
};
s.h = (g) => { g.stem(0, 0, ASC - 55); g.flag(0, ASC); g.foot(0); arch(g, 0, 274); g.foot(274); };
s.dotlessi = (g) => { g.stem(0, 0, X - 55); g.flag(0, X); g.foot(0); };
s.i = (g) => { s.dotlessi(g); g.dot(40, 664, 53); };
s.dotlessj = (g) => { g.stem(0, 0, X - 55); g.flag(0, X); g.stroke([[43, 60, 'd'], [43, -80, 'd'], [-76, DESC + 23, 'l', 1.05], [-164, -160, 98, 0.6]], { ball: [0, 43] }); };
s.j = (g) => { s.dotlessj(g); g.dot(40, 664, 53); };
s.k = (g) => { g.stem(0, 0, ASC - 55); g.flag(0, ASC); g.foot(0); leg(g, [62, 200], [336, X], 46, { head: { left: 1.1, right: 0.8 } }); g.shape([[130, 272], [200, 346], [440, 0], [332, 0]], { round: 0 }); base(g, 386, 0, 54, -0.72, { left: 0.7, right: 0.8 }); };
s.l = (g) => { g.stem(0, 0, ASC - 55); g.flag(0, ASC); g.foot(0); };
s.m = (g) => { g.stem(0, 0, X - 55); g.flag(0, X); g.foot(0); arch(g, 0, 262); g.foot(262, 0, { left: 0.8, right: 0.8 }); arch(g, 262, 524); g.foot(524); };
s.n = (g) => { g.stem(0, 0, X - 55); g.flag(0, X); g.foot(0); arch(g, 0, 274); g.foot(274); };
s.o = (g) => g.ring(0, -O, 456, X + O, { width: 1.03 });
s.p = (g) => { g.stem(0, DESC, X - 55); g.flag(0, X); g.foot(0, DESC); bowlRight(g, 0, 446); };
s.q = (g) => { bowlLeft(g, 0, 442); g.stem(356, DESC, X); g.foot(356, DESC); g.shape([[356, X - 60], [442, X - 60], [442, X + 8], [424, X + 8], [356, X - 30]], { round: 4 }); };
s.r = (g) => { g.stem(0, 0, X - 55); g.flag(0, X); g.foot(0, 0, { right: 1.25 }); g.stroke([[H, 310, 72, 0.5], [212, top - 2, 8, 1.0], [286, 430, -82, 0.6]], { ball: [0, 47] }); };
s.s = (g) => {
    g.stroke([[320, 384, 98, 0.28], [188, top, 'l', 1.05], [50, 366, 'd', 0.92], [182, 252, -24, 1.5], [320, 122, 'd', 0.96], [172, low, 'l', 1.05], [24, 112, 98, 0.28]]);
    g.shape([[332, 330], [334, 462], [306, 440], [300, 330]], { round: 5 }); g.shape([[10, 168], [6, 26], [34, 50], [42, 168]], { round: 5 });
};
s.t = (g) => { g.stroke([[92, X - 20, 'd'], [92, 120, 'd'], [186, low, 'r', 1.15], [280, 76, 52, 0.45]]); g.bar(0, 254, X - 22, 42); g.shape([[-2, X - 30], [-2, X - 2], [62, X + 34], [104, 620], [135, 634], [135, X - 30]], { round: 6 }); };
s.u = (g) => { g.stem(0, 150, X - 55); g.flag(0, X); g.stroke([[43, 200, 'd'], [43, 165, 'd'], [168, low, 'r', 1.15], [318, 140, 66, 0.5]]); g.stem(278, 0, X - 55); g.flag(278, X); g.foot(278, 0, { left: 0 }); };
s.v = (g) => { leg(g, [222, 0], [58, X], 90, { head: { left: 0.9, right: 0.8 } }); leg(g, [245, 0], [382, X], 46, { head: { left: 0.8, right: 0.9 } }); };
s.w = (g) => {
    leg(g, [200, 0], [56, X], 88, { head: { left: 0.9, right: 0.7 } }); leg(g, [223, 0], [326, X], 46); leg(g, [460, 0], [322, X], 88, { head: { left: 0.5, right: 0.5 } }); leg(g, [483, 0], [604, X], 46, { head: { left: 0.8, right: 0.9 } });
   
};
s.x = (g) => { leg(g, [350, 0], [82, X], 90, { foot: { left: 0.7, right: 0.9 }, head: { left: 0.9, right: 0.7 } }); leg(g, [70, 0], [348, X], 46, { foot: { left: 0.9, right: 0.8 }, head: { left: 0.8, right: 0.9 } }); };
s.y = (g) => {
    base(g, 58, X, 48, -0.33, { up: true, left: 0.9, right: 0.8 }); g.shape([[10, X], [106, X], [262, 10], [206, -74]], { round: 0 });
    base(g, 384, X, 24, 0.29, { up: true, left: 0.8, right: 0.9 }); g.stroke([[383, X - 6, 253.9, 0.54], [240, 0, 253.9, 0.6], [96, DESC + 26, 184, 0.9], [36, -166, 86, 0.5]], { ball: [0, 43] });
};
s.z = (g) => { g.bar(28, 352, X - 21, 42); g.bar(12, 360, 21, 42); g.slant(66, 14, 300, X - 14, 84); g.shape([[28, X], [22, 346], [46, 346], [84, X - 36]], { round: 4 }); g.shape([[360, 0], [370, 152], [346, 152], [300, 36]], { round: 4 }); };

// Capitals.
const post = (g, x, o = {}) => { g.stem(x, 0, CAP); g.foot(x, 0, o); g.foot(x, CAP, { up: true, ...o }); };
/** The beak at the end of an arm: `y` the arm's outer edge, `s` 1 for one above, -1 below. */
const beak = (g, x, y, k, tall = 150, out = 14) => g.shape([[x, y], [x + out, y - k * tall], [x + out - 24, y - k * tall], [x - 62, y - k * 38]], { round: 4 });
c.A = (g) => { leg(g, [70, 0], [304, CAP], 50, { foot: {} }); leg(g, [594, 0], [330, CAP], 100, { foot: { left: 0.8 } }); g.bar(140, 510, 222, 44); };
c.B = (g) => {
    post(g, 0, { right: 0 }); g.stroke([[60, ctop - 9, 'r', 0.92], [226, ctop - 9, 'r'], [374, 532, 'd', 0.95], [226, 372, 'l', 0.92], [60, 372, 'l', 0.92]]);
    g.stroke([[60, 372, 'r', 0.92], [246, 372, 'r', 0.92], [420, 196, 'd', 1.03], [246, clow + 9, 'l'], [60, clow + 9, 'l', 0.92]]);
};
const roundC = (g) => { g.stroke([[553, 560, 112, 0.3], [340, ctop, 'l', 1.05], [K, 346, 'd', 1.06], [350, clow, 'r', 1.1], [574, 168, 62, 0.45]]); g.shape([[540, 480], [572, 480], [566, 700], [540, 700], [512, 628]], { round: 5 }); };
c.C = roundC;
c.D = (g) => { post(g, 0, { right: 0 }); g.stroke([[60, ctop - 9, 'r', 0.92], [246, ctop - 9, 'r'], [556, 350, 'd', 1.05], [246, clow + 9, 'l'], [60, clow + 9, 'l', 0.92]]); };
c.E = (g) => { post(g, 0, { right: 0 }); g.bar(60, 444, CAP - 22, 44); g.bar(60, 334, 358, 44); g.bar(60, 462, 22, 44); beak(g, 444, CAP, 1); beak(g, 462, 0, -1, 162, 18); g.shape([[346, 446], [346, 270], [324, 270], [292, 336], [292, 380], [324, 446]], { round: 4 }); };
c.F = (g) => { g.stem(0, 0, CAP); g.foot(0, 0, { right: 1.3 }); g.foot(0, CAP, { up: true, right: 0 }); g.bar(60, 432, CAP - 22, 44); g.bar(60, 330, 344, 44); beak(g, 432, CAP, 1); g.shape([[342, 432], [342, 256], [320, 256], [288, 322], [288, 366], [320, 432]], { round: 4 }); };
c.G = (g) => { g.stroke([[553, 560, 112, 0.3], [340, ctop, 'l', 1.05], [K, 346, 'd', 1.06], [340, clow, 'r', 1.1], [545, 190, 'u']]); g.shape([[540, 480], [572, 480], [566, 700], [540, 700], [512, 628]], { round: 5 }); g.stem(496, 185, 312); g.foot(496, 312, { up: true, right: 0.9 }); };
c.H = (g) => { post(g, 0); post(g, 462); g.bar(60, 500, 358, 46); };
c.I = (g) => post(g, 0);
c.J = (g) => { g.stem(170, 160, CAP); g.foot(170, CAP, { up: true }); g.stroke([[219, 240, 'd'], [219, 160, 'd'], [98, clow - 14, 'l', 1.05], [-4, 74, 96, 0.55]], { ball: [0, 47] }); };
c.K = (g) => { post(g, 0); leg(g, [70, 268], [456, CAP], 50, { head: { left: 1, right: 0.7 } }); g.shape([[150, 355], [218, 430], [589, 0], [467, 0]], { round: 0 }); base(g, 528, 0, 61, -0.875, { left: 0.8, right: 0.7 }); };
c.L = (g) => { g.stem(0, 0, CAP); g.foot(0, 0, { right: 0 }); g.foot(0, CAP, { up: true, right: 1.2 }); g.bar(60, 440, 22, 44); beak(g, 440, 0, -1, 180, 18); };
c.M = (g) => { leg(g, [58, 0], [92, CAP], 50, { foot: {}, head: { left: 1, right: 0 } }); leg(g, [350, 0], [112, CAP], 98); leg(g, [375, 0], [612, CAP], 50); g.stem(588, 0, CAP); g.foot(588); g.foot(588, CAP, { up: true, left: 0 }); };
c.N = (g) => { g.stem(48, 0, CAP, 50); g.foot(48, 0, { width: 50 }); g.foot(48, CAP, { width: 50, up: true, right: 0 }); g.slant(546, 0, 104, CAP, 102); g.stem(516, 0, CAP, 50); g.foot(516, CAP, { width: 50, up: true }); };
c.O = (g) => g.ring(0, -O, 656, CAP + O, { width: 1.05 });
c.P = (g) => { g.stem(0, 0, CAP); g.foot(0, 0, { right: 1.3 }); g.foot(0, CAP, { up: true, right: 0 }); g.stroke([[60, ctop - 9, 'r', 0.92], [232, ctop - 9, 'r'], [404, 498, 'd', 1.03], [232, 320, 'l'], [60, 320, 'l', 0.92]]); };
c.Q = (g) => { c.O(g); g.stroke([[310, 26, -6, 0.4], [430, -22, -38, 1.0], [590, -112, -30, 1.05], [736, -104, 28, 0.35]]); };
c.R = (g) => { post(g, 0); g.stroke([[60, ctop - 9, 'r', 0.92], [226, ctop - 9, 'r'], [388, 512, 'd', 1.0], [226, 346, 'l'], [60, 346, 'l', 0.92]]); g.stroke([[236, 338, -20, 0.6], [364, 200, -72, 0.96], [452, 26, -48, 0.86], [556, 26, 34, 0.45]]); };
c.S = (g) => {
    g.stroke([[418, 548, 100, 0.3], [234, ctop, 'l', 1.05], [54, 522, 'd', 0.94], [230, 358, -25, 1.62], [420, 172, 'd', 1.0], [222, clow, 'l', 1.05], [18, 160, 99, 0.3]]);
    g.shape([[402, 486], [434, 486], [430, 700], [404, 700], [384, 630]], { round: 5 }); g.shape([[34, 222], [2, 222], [2, -8], [30, -8], [54, 62]], { round: 5 });
};
c.T = (g) => { g.stem(236, 0, CAP); g.foot(236); g.bar(20, 550, CAP - 22, 44); g.shape([[550, CAP], [564, 526], [540, 526], [486, CAP - 38]], { round: 4 }); g.shape([[20, CAP], [6, 526], [30, 526], [84, CAP - 38]], { round: 4 }); };
c.U = (g) => { g.stem(0, 230, CAP); g.foot(0, CAP, { up: true }); g.stroke([[K, 300, 'd'], [K, 236, 'd'], [286, clow, 'r', 1.1], [505, 240, 'u', 0.56], [505, CAP - 8, 'u', 0.56]]); g.foot(478, CAP, { width: 54, up: true }); };
c.V = (g) => { leg(g, [316, 0], [64, CAP], 102, { head: {} }); leg(g, [343, 0], [566, CAP], 50, { head: {} }); };
c.W = (g) => { leg(g, [274, 0], [64, CAP], 100, { head: {} }); leg(g, [300, 0], [474, CAP], 50); leg(g, [672, 0], [470, CAP], 100, { head: { left: 0.6, right: 0.6 } }); leg(g, [698, 0], [884, CAP], 50, { head: {} }); };
c.X = (g) => { leg(g, [520, 0], [98, CAP], 102, { foot: { left: 0.8 }, head: { right: 0.8 } }); leg(g, [80, 0], [510, CAP], 50, { foot: {}, head: {} }); };
c.Y = (g) => { g.stem(236, 0, 330); g.foot(236); g.shape([[9, CAP], [123, CAP], [334, 300], [236, 300]], { round: 0 }); base(g, 66, CAP, 57, -0.6, { up: true }); leg(g, [304, 310], [532, CAP], 50, { head: {} }); };
c.Z = (g) => { g.bar(40, 506, CAP - 22, 44); g.bar(16, 520, 22, 44); g.slant(76, 14, 446, CAP - 14, 100); g.shape([[40, CAP], [28, 520], [52, 520], [104, CAP - 38]], { round: 4 }); beak(g, 520, 0, -1, 176, 16); };

// Figures, all of one width, and the marks of the page.
const f = {}, FIG = 660, ft = FIG + O - 23;
f.zero = (g) => g.ring(0, -O, 444, FIG + O, { width: 1.0 });
f.one = (g) => { g.stem(130, 0, FIG, 88); g.foot(130, 0, { width: 88, left: 1.8, right: 1.8 }); g.shape([[218, FIG + 8], [190, FIG + 8], [34, 566], [46, 532], [134, 566], [218, 566]], { round: 5 }); };
f.two = (g) => { g.stroke([[42, 506, 86, 0.6], [206, ft, 'r', 1.05], [352, 486, 'd', 0.98], [214, 236, 230, 0.95], [38, 36, 222, 0.7]], { ball: [47] }); g.bar(16, 408, 34, 68); g.shape([[408, 4], [428, 156], [402, 156], [346, 60]], { round: 4 }); };
f.three = (g) => { g.stroke([[40, 530, 86, 0.55], [196, ft, 'r', 1.05], [326, 512, 'd', 0.9], [156, 362, 'l', 0.9]], { ball: [45] }); g.stroke([[156, 362, 'r', 0.9], [366, 184, 'd', 1.02], [186, low, 'l', 1.05], [18, 128, 94, 0.55]], { ball: [0, 46] }); };
f.four = (g) => { g.stem(256, 0, FIG, 88); g.foot(256, 0, { width: 88, left: 1.2, right: 1.1 }); g.bar(0, 432, 188, 50); g.shape([[0, 164], [0, 214], [282, FIG], [344, FIG], [344, 560], [300, 560], [62, 212], [62, 164]], { round: 3 }); };
f.five = (g) => { g.shape([[74, FIG], [368, FIG], [352, FIG - 78], [74, FIG - 78]], { round: 4 }); g.stem(74, 348, FIG - 20, 38); g.stroke([[104, 356, 44, 0.5], [214, 404, 'r', 1.05], [372, 206, 'd', 1.02], [186, low, 'l', 1.05], [18, 124, 94, 0.55]], { ball: [0, 46] }); };
f.six = (g) => { g.stroke([[352, 640, 196, 0.62], [43, 250, 'd', 1.02], [214, low, 'r', 1.05], [381, 204, 'u', 0.98], [230, 398, 'l', 1.05], [62, 268, 236, 0.5]]); };
f.seven = (g) => { g.shape([[26, FIG], [416, FIG], [416, FIG - 36], [390, FIG - 78], [26, FIG - 78]], { round: 4 }); g.stroke([[392, 622, 240, 0.8], [180, 0, 262, 1.1]], { cut: [null, 0] }); g.shape([[26, FIG], [10, 494], [36, 494], [92, FIG - 70]], { round: 4 }); };
f.eight = (g) => { g.ring(36, 334, 398, FIG + O, { width: 0.92 }); g.ring(6, -O, 432, 378, { width: 1.0 }); };
f.nine = (g) => g.add(small.glyph(f.six), 432, FIG, { half: true });

const quote = (g, x, y, k = 1) => { g.dot(x, y, 47); g.stroke([[x + k * 18, y, k > 0 ? 270 : 90, 0.67], [x - k * 36, y - k * 126, k > 0 ? 226 : 46, 0.22]]); };
const p = {
    period: ['.', (g) => g.dot(52, 42, 53)], comma: [',', (g) => quote(g, 52, 42)], colon: [':', (g) => { g.dot(52, 42, 53); g.dot(52, 404, 53); }], semicolon: [';', (g) => { quote(g, 52, 42); g.dot(52, 404, 53); }],
    exclam: ['!', (g) => { g.dot(60, 42, 53); g.shape([[12, 660], [30, 706], [90, 706], [108, 660], [76, 190], [44, 190]], { round: 14 }); }],
    question: ['?', (g) => { g.dot(172, 42, 53); g.stroke([[36, 562, 86, 0.55], [176, CAP - 10, 'r', 1.05], [324, 540, 'd', 0.98], [172, 330, 'd', 0.6], [172, 188, 'd', 0.42]], { ball: [46] }); }],
    quoteright: ['\u2019', (g) => quote(g, 52, 676)], quoteleft: ['\u2018', (g) => quote(g, 52, 584, -1)], quotedblright: ['\u201d', (g) => { quote(g, 52, 676); quote(g, 212, 676); }], quotedblleft: ['\u201c', (g) => { quote(g, 52, 584, -1); quote(g, 212, 584, -1); }],
    quotesinglbase: ['\u201a', (g) => quote(g, 52, 42)], quotedblbase: ['\u201e', (g) => { quote(g, 52, 42); quote(g, 212, 42); }],
    quotesingle: ["'", (g) => g.shape([[0, 724], [76, 724], [54, 470], [22, 470]], { round: 12 })], quotedbl: ['"', (g) => { for (const x of [0, 136]) g.shape([[x, 724], [x + 76, 724], [x + 54, 470], [x + 22, 470]], { round: 12 }); }],
    hyphen: ['-\u2010', (g) => g.bar(0, 220, 236, 58)], endash: ['\u2013', (g) => g.bar(0, 440, 236, 48)], emdash: ['\u2014', (g) => g.bar(0, 840, 236, 48)],
    parenleft: ['(', (g) => g.stroke([[196, 786, 226, 0.45], [40, 288, 'd', 0.95], [196, -210, 314, 0.45]])], parenright: [')', (g) => g.stroke([[0, 786, 314, 0.45], [156, 288, 'd', 0.95], [0, -210, 226, 0.45]])],
    bracketleft: ['[', (g) => { g.stem(0, -190, 770, 60); g.bar(0, 176, 750, 40); g.bar(0, 176, -170, 40); }], bracketright: [']', (g) => { g.stem(116, -190, 770, 60); g.bar(0, 176, 750, 40); g.bar(0, 176, -170, 40); }],
    slash: ['/', (g) => g.slant(20, -120, 320, 770, 50)], bar: ['|', (g) => g.stem(0, -230, 800, 50)], underscore: ['_', (g) => g.bar(0, 500, -110, 50)],
    plus: ['+', (g) => { g.bar(0, 420, 320, 52); g.stem(184, 110, 530, 52); }], equal: ['=', (g) => { g.bar(0, 420, 400, 52); g.bar(0, 420, 240, 52); }], multiply: ['\u00d7', (g) => { g.slant(40, 150, 380, 490, 52); g.slant(380, 150, 40, 490, 52); }],
    less: ['<', (g) => { g.stroke([[410, 520], [20, 320]], { width: 52 }); g.stroke([[20, 320], [410, 120]], { width: 52 }); }], greater: ['>', (g) => { g.stroke([[10, 520], [400, 320]], { width: 52 }); g.stroke([[400, 320], [10, 120]], { width: 52 }); }],
    asterisk: ['*', (g) => { for (let i = 0; i < 5; i++) { const a = (90 + i * 72) * Math.PI / 180, d = [Math.cos(a), Math.sin(a)], n = [-d[1], d[0]]; g.shape([[-9, 0], [-30, 148], [30, 148], [9, 0]].map(([u, v]) => [150 + n[0] * u + d[0] * v, 580 + n[1] * u + d[1] * v]), { round: 14 }); } }],
    ampersand: ['&', (g) => { g.stroke([[610, 372, 262, 0.55], [262, low, 'l', 1.2], [43, 170, 'u', 1.0], [250, 392, 38, 0.95], [364, 556, 'u', 0.75], [262, ft + 28, 'l', 1.0], [154, 540, 'd', 0.92], [300, 300, 306, 1.15], [540, 40, -36, 1.05], [668, 46, 40, 0.45]]); g.bar(500, 690, 386, 40); }],
    at: ['@', (g) => { g.stroke([[620, 20, 200, 0.7], [400, -90, 'l', 1.0], [36, 270, 'u', 0.75], [420, 640, 'r', 1.0], [760, 300, 'd', 0.6], [640, 110, 'l', 0.9], [560, 220, 'u', 0.7], [590, 440, 80, 0.7]]); g.ring(226, 104, 572, 456, { width: 0.75 }); }],
    percent: ['%', (g) => { g.ring(0, 330, 290, FIG + O, { width: 0.72 }); g.ring(430, -O, 720, 320, { width: 0.72 }); g.slant(170, -20, 550, 680, 44); }],
    numbersign: ['#', (g) => { g.slant(110, 0, 190, FIG, 48); g.slant(290, 0, 370, FIG, 48); g.bar(20, 470, 430, 46); g.bar(0, 450, 220, 46); }],
    dollar: ['$', (g) => { g.add(large.glyph(c.S), 0, 20, { scale: 0.94 }); g.stem(190, -90, 770, 42); }],
    sterling: ['\u00a3', (g) => { g.stroke([[396, 544, 96, 0.55], [278, ft, 'l', 1.05], [148, 480, 'd', 0.98], [150, 220, 'd', 0.98], [60, 36, 226, 0.6]], { ball: [45] }); g.bar(30, 330, 326, 42); g.bar(20, 440, 34, 68); g.shape([[440, 0], [458, 146], [432, 146], [376, 50]], { round: 4 }); }],
    euro: ['\u20ac', (g) => { g.stroke([[472, 520, 112, 0.6], [330, ft, 'l', 1.05], [100, 330, 'd', 1.0], [330, low, 'r', 1.1], [490, 120, 56, 0.45]]); g.bar(0, 390, 384, 42); g.bar(0, 370, 276, 42); }],
    degree: ['\u00b0', (g) => g.ring(0, 470, 230, 700, { width: 0.55 })], periodcentered: ['\u00b7', (g) => g.dot(52, 270, 53)], ellipsis: ['\u2026', (g) => { for (const x of [52, 262, 472]) g.dot(x, 42, 53); }],
    guillemetleft: ['\u00ab', (g) => { for (const x of [0, 170]) { g.stroke([[x + 160, 420], [x + 20, 250]], { width: 50 }); g.stroke([[x + 20, 250], [x + 160, 80]], { width: 50 }); } }], guillemetright: ['\u00bb', (g) => { for (const x of [0, 170]) { g.stroke([[x, 420], [x + 140, 250]], { width: 50 }); g.stroke([[x + 140, 250], [x, 80]], { width: 50 }); } }],
};
p.exclamdown = ['\u00a1', (g) => g.add(small.glyph(p.exclam[1]), 120, X, { half: true })];
p.questiondown = ['\u00bf', (g) => g.add(small.glyph(p.question[1]), 370, X, { half: true })];

// The other letters of the Latin world that are not a letter with a mark.
const more = {
    ae: ['\u00e6', (g) => { g.add(small.glyph(s.e), 262, 0); g.stroke([[52, 372, 82, 0.6], [180, top, 'r', 1.05], [305, 340, 'd'], [305, 200, 'd']], { ball: [46] }); g.stroke([[305, 292, 192, 0.8], [43, 128, 'd', 0.98], [150, low, 'r', 1.1], [312, 130, 60, 0.6]]); }],
    oe: ['\u0153', (g) => { g.ring(0, -O, 440, X + O, { width: 1.03 }); g.add(small.glyph(s.e), 354, 0); }],
    oslash: ['\u00f8', (g) => { s.o(g); g.slant(50, -50, 406, X + 50, 40); }],
    eth: ['\u00f0', (g) => { g.stroke([[226, 440, 'l', 1.0], [43, 215, 'd', 1.04], [220, low, 'r'], [399, 230, 'u', 1.02], [130, 730, 146, 0.75]]); g.stroke([[215, 440, 'r', 1.0], [385, 330, -60, 0.6]]); g.stroke([[110, 560], [360, 690]], { width: 42 }); }],
    thorn: ['\u00fe', (g) => { g.stem(0, DESC, ASC - 55); g.flag(0, ASC); g.foot(0, DESC); bowlRight(g, 0, 446); }],
    germandbls: ['\u00df', (g) => { g.foot(0, 0, { right: 0.5 }); g.stroke([[43, 0, 'u'], [43, 560, 'u'], [204, ASC - 14, 'r', 1.05], [346, 590, 'd', 0.86], [250, 400, 'd', 0.8], [404, 160, 'd', 1.0], [262, low, 'l', 1.05], [170, 84, 100, 0.5]], { ball: [0, 40] }); }],
    dcroat: ['\u0111', (g) => { s.d(g); g.bar(230, 500, 626, 40); }], hbar: ['\u0127', (g) => { s.h(g); g.bar(-60, 220, 626, 40); }], lslash: ['\u0142', (g) => { s.l(g); g.stroke([[-54, 300], [140, 440]], { width: 48 }); }], tbar: ['\u0167', (g) => { s.t(g); g.bar(0, 230, 270, 40); }],
    eng: ['\u014b', (g) => { g.stem(0, 0, X - 55); g.flag(0, X); g.foot(0); g.stroke([[H, 335, 68, 0.5], [160, top, 'r', 1.05], [317, 325, 'd'], [317, -60, 'd'], [212, DESC + 23, 'l', 1.05], [120, -160, 98, 0.55]], { ball: [0, 42] }); }],
    kgreenlandic: ['\u0138', (g) => { g.stem(0, 0, X - 55); g.flag(0, X); g.foot(0); leg(g, [62, 200], [336, X], 46, { head: { left: 1.1, right: 0.8 } }); g.shape([[130, 272], [200, 346], [440, 0], [332, 0]], { round: 0 }); base(g, 386, 0, 54, -0.72, { left: 0.7, right: 0.8 }); }],
    longs: ['\u017f', (g) => { g.stroke([[316, 676, 96, 0.55], [224, ASC - 14, 'l', 1.05], [108, 590, 'd'], [108, 0, 'd']], { ball: [45] }); g.bar(0, 110, X - 22, 42); g.foot(65); }],
};
const moreCaps = {
    AE: ['\u00c6', (g) => { leg(g, [70, 0], [400, CAP], 50, { foot: {} }); g.stem(400, 0, CAP); g.foot(400, 0, { right: 0 }); g.bar(170, 420, 222, 44); g.bar(376, 820, CAP - 22, 44); g.bar(460, 734, 358, 44); g.bar(460, 842, 22, 44); beak(g, 820, CAP, 1); beak(g, 842, 0, -1, 162, 18); g.shape([[722, 446], [722, 270], [700, 270], [668, 336], [668, 380], [700, 446]], { round: 4 }); }],
    OE: ['\u0152', (g) => { g.stroke([[500, CAP - 22, 'l'], [330, ctop - 12, 'l'], [K, 346, 'd', 1.06], [330, clow + 12, 'r'], [500, 22, 'r']]); g.stem(430, 10, CAP - 10); g.bar(430, 860, CAP - 22, 44); g.bar(490, 770, 358, 44); g.bar(430, 880, 22, 44); beak(g, 860, CAP, 1); beak(g, 880, 0, -1, 162, 18); g.shape([[758, 446], [758, 270], [736, 270], [704, 336], [704, 380], [736, 446]], { round: 4 }); }],
    Oslash: ['\u00d8', (g) => { c.O(g); g.slant(90, -56, 566, CAP + 56, 44); }],
    Eth: ['\u00d0', (g) => { c.D(g); g.bar(-60, 270, 358, 44); }], Dcroat: ['\u0110', (g) => { c.D(g); g.bar(-60, 270, 358, 44); }], Hbar: ['\u0126', (g) => { c.H(g); g.bar(-60, 620, 540, 42); }], Lslash: ['\u0141', (g) => { c.L(g); g.stroke([[-70, 270], [220, 440]], { width: 50 }); }], Tbar: ['\u0166', (g) => { c.T(g); g.bar(110, 460, 340, 42); }],
    Thorn: ['\u00de', (g) => { post(g, 0); g.stroke([[60, 546, 'r', 0.92], [232, 546, 'r'], [404, 360, 'd', 1.03], [232, 170, 'l'], [60, 170, 'l', 0.92]]); }],
    Eng: ['\u014a', (g) => { g.stem(48, 0, CAP, 50); g.foot(48, 0, { width: 50 }); g.foot(48, CAP, { width: 50, up: true, right: 0 }); g.slant(546, 0, 104, CAP, 102); g.stroke([[541, CAP - 8, 'd', 0.52], [541, -60, 'd', 0.52], [430, -170, 'l', 1.0], [340, -110, 98, 0.5]], { ball: [0, 40] }); g.foot(516, CAP, { width: 50, up: true }); }],
    Germandbls: ['\u1e9e', (g) => { g.foot(0, 0, { right: 0.5 }); g.stroke([[K, 0, 'u'], [K, 470, 'u'], [270, ctop, 'r', 1.05], [500, CAP - 24, 'r']]); g.slant(300, 400, 460, CAP - 14, 50); g.stroke([[290, 410, 'r', 0.9], [500, 200, 'd', 1.0], [320, clow, 'l', 1.05], [200, 90, 100, 0.5]], { ball: [0, 42] }); }],
};

// Marks, drawn about x = 0 and standing on nothing: y from where the letter ends.
export const marks = {
    '\u0300': (g) => g.shape([[-96, 172], [-34, 196], [48, 20], [22, 6]], { round: 10 }), '\u0301': (g) => g.shape([[96, 172], [34, 196], [-48, 20], [-22, 6]], { round: 10 }),
    '\u0302': (g) => g.shape([[-122, 24], [-28, 170], [28, 170], [122, 24], [98, 8], [0, 104], [-98, 8]], { round: 7 }), '\u030c': (g) => g.shape([[-122, 152], [-28, 6], [28, 6], [122, 152], [98, 168], [0, 72], [-98, 168]], { round: 7 }),
    '\u0303': (g) => g.stroke([[-132, 46, 70, 0.6], [-62, 124, 0, 1.15], [62, 74, 0, 1.15], [132, 152, 70, 0.6]]), '\u0308': (g) => { g.dot(-84, 82, 48); g.dot(84, 82, 48); }, '\u030a': (g) => g.ring(-88, 4, 88, 180, { width: 0.5 }),
    '\u0304': (g) => g.bar(-122, 122, 84, 46), '\u0306': (g) => g.stroke([[-112, 160, 280, 0.6], [0, 42, 'r', 1.15], [112, 160, 80, 0.6]]), '\u0307': (g) => g.dot(0, 82, 50), '\u030b': (g) => { for (const x of [-56, 66]) g.shape([[x + 82, 172], [x + 22, 196], [x - 44, 20], [x - 20, 6]], { round: 10 }); },
    '\u0309': (g) => g.stroke([[-50, 150, 70, 0.6], [6, 186, 'r', 0.9], [50, 130, 'd', 0.6], [0, 78, 'd', 0.5], [0, 16, 'd', 0.42]]), '\u031b': (g) => g.stroke([[-30, -20, 30, 0.6], [44, 90, 100, 0.8]]),
    '\u0327': (g) => g.stroke([[8, 16, 256, 0.6], [-10, -52, 4, 1.0], [70, -128, 'd', 0.72], [-20, -196, 'l', 1.0], [-86, -178, 150, 0.6]]), '\u0328': (g) => g.stroke([[24, 12, 226, 0.45], [-44, -112, 'd', 0.72], [30, -186, 'r', 1.0], [94, -160, 40, 0.5]]),
    '\u0323': (g) => g.dot(0, -112, 50), '\u0326': (g) => { g.stroke([[22, -100, 270, 0.42], [-32, -210, 232, 0.28]], { ball: [40] }); }, '\u0331': (g) => g.bar(-122, 122, -96, 46), '\u0324': (g) => { g.dot(-84, -112, 48); g.dot(84, -112, 48); },
    '\u0325': (g) => g.ring(-80, -230, 80, -70, { width: 0.5 }), '\u032d': (g) => g.shape([[-122, -196], [-28, -60], [28, -60], [122, -196], [98, -212], [0, -122], [-98, -212]], { round: 7 }), '\u0330': (g) => g.stroke([[-132, -170, 70, 0.6], [-62, -92, 0, 1.15], [62, -142, 0, 1.15], [132, -64, 70, 0.6]]), '\u032e': (g) => g.stroke([[-112, -70, 280, 0.6], [0, -180, 'r', 1.15], [112, -70, 80, 0.6]]),
};

/** Every glyph that is drawn: [{ name, char, kind, contours }]. */
export function drawn() {
    const out = [], put = (name, chars, kind, pen, draw) => out.push({ name, codes: [...chars].map((k) => k.codePointAt(0)), kind, contours: pen.glyph(draw).contours });
    for (const [n, d] of Object.entries(s)) put(n, n === 'dotlessi' ? '\u0131' : n === 'dotlessj' ? '\u0237' : n, 'small', small, d);
    for (const [n, d] of Object.entries(c)) put(n, n, 'cap', large, d);
    Object.entries(f).forEach(([n, d], i) => put(n, String(i), 'figure', small, d));
    for (const [n, [k, d]] of Object.entries(p)) put(n, k, 'point', small, d);
    for (const [n, [k, d]] of Object.entries(more)) put(n, k, 'small', small, d);
    for (const [n, [k, d]] of Object.entries(moreCaps)) put(n, k, 'cap', large, d);
    for (const [k, d] of Object.entries(marks)) put('mark' + k.codePointAt(0).toString(16), k, 'mark', small, d);
    return out;
}
