// lib/algebra/tex/symbols.js: what TeX's names stand for.

const pairs = (text) => text.trim().split(/\s+/).reduce((out, w, i, all) => { if (i % 2 === 0) out.push([w, all[i + 1]]); return out; }, []);

/** name -> [character, class]; class one of ord op bin rel open close punct inner. */
export const SYMBOLS = new Map();
const take = (cls, text) => { for (const [name, ch] of pairs(text)) SYMBOLS.set(name, [ch, cls]); };

/** Letters: set as variables (small Greek slanted, the rest upright). */
export const LETTERS = new Map(pairs(`alpha α beta β gamma γ delta δ epsilon ϵ varepsilon ε zeta ζ eta η theta θ vartheta ϑ iota ι kappa κ varkappa ϰ lambda λ
    mu μ nu ν xi ξ omicron ο pi π varpi ϖ rho ρ varrho ϱ sigma σ varsigma ς tau τ upsilon υ phi ϕ varphi φ chi χ psi ψ omega ω digamma ϝ
    Gamma Γ Delta Δ Theta Θ Lambda Λ Xi Ξ Pi Π Sigma Σ Upsilon Υ Phi Φ Psi Ψ Omega Ω
    imath ı jmath ȷ ell ℓ partial ∂`));
take('ord', `infty ∞ nabla ∇ hbar ℏ hslash ℏ Re ℜ Im ℑ wp ℘ aleph ℵ beth ℶ gimel ℷ daleth ℸ emptyset ∅ varnothing ∅ forall ∀ exists ∃ nexists ∄
    neg ¬ lnot ¬ top ⊤ bot ⊥ angle ∠ measuredangle ∡ sphericalangle ∢ triangle △ triangledown ▽ blacktriangle ▲ blacktriangledown ▼ square □ Box □ blacksquare ■ lozenge ◊
    blacklozenge ⧫ Diamond ◇ diamondsuit ♢ heartsuit ♡ clubsuit ♣ spadesuit ♠ flat ♭ natural ♮ sharp ♯ surd √ prime ′ backprime ‵ degree ° eth ð mho ℧ bigstar ★ checkmark ✓
    maltese ✠ circledS Ⓢ circledR ® yen ¥ pounds £ copyright © S § P ¶ dag † ddag ‡ complement ∁ Finv Ⅎ Game ⅁ Bbbk 𝕜 backslash \\ diagup ╱ diagdown ╲ | ‖ Vert ‖ vert |
    $ $ % % # # & & _ _ { { } }`);
take('op', `sum ∑ prod ∏ coprod ∐ bigcup ⋃ bigcap ⋂ bigsqcup ⨆ bigvee ⋁ bigwedge ⋀ bigoplus ⨁ bigotimes ⨂ bigodot ⨀ biguplus ⨄
    int ∫ iint ∬ iiint ∭ iiiint ⨌ oint ∮ oiint ∯ oiiint ∰ smallint ∫`);
take('bin', `pm ± mp ∓ times × div ÷ cdot ⋅ ast ∗ star ⋆ circ ∘ bullet ∙ cap ∩ cup ∪ uplus ⊎ sqcap ⊓ sqcup ⊔ vee ∨ lor ∨ wedge ∧ land ∧ setminus ∖ smallsetminus ∖ wr ≀ diamond ⋄
    bigtriangleup △ bigtriangledown ▽ triangleleft ◃ triangleright ▹ lhd ⊲ rhd ⊳ unlhd ⊴ unrhd ⊵ oplus ⊕ ominus ⊖ otimes ⊗ oslash ⊘ odot ⊙ bigcirc ◯ dagger † ddagger ‡ amalg ⨿
    dotplus ∔ ltimes ⋉ rtimes ⋊ leftthreetimes ⋋ rightthreetimes ⋌ Cap ⋒ Cup ⋓ doublecap ⋒ doublecup ⋓ barwedge ⊼ veebar ⊻ doublebarwedge ⩞ curlywedge ⋏ curlyvee ⋎ boxplus ⊞ boxminus ⊟
    boxtimes ⊠ boxdot ⊡ circledast ⊛ circledcirc ⊚ circleddash ⊝ divideontimes ⋇ centerdot ⋅ intercal ⊺ gtrdot ⋗ lessdot ⋖`);
take('rel', `leq ≤ le ≤ geq ≥ ge ≥ neq ≠ ne ≠ equiv ≡ sim ∼ simeq ≃ approx ≈ cong ≅ propto ∝ varpropto ∝ asymp ≍ doteq ≐ doteqdot ≑ ll ≪ gg ≫ lll ⋘ ggg ⋙ prec ≺ succ ≻ preceq ⪯ succeq ⪰
    preccurlyeq ≼ succcurlyeq ≽ precsim ≾ succsim ≿ leqq ≦ geqq ≧ leqslant ⩽ geqslant ⩾ lesssim ≲ gtrsim ≳ lessapprox ⪅ gtrapprox ⪆ lessgtr ≶ gtrless ≷ lesseqgtr ⋚ gtreqless ⋛
    subset ⊂ supset ⊃ subseteq ⊆ supseteq ⊇ subseteqq ⫅ supseteqq ⫆ Subset ⋐ Supset ⋑ sqsubset ⊏ sqsupset ⊐ sqsubseteq ⊑ sqsupseteq ⊒ in ∈ ni ∋ owns ∋ notin ∉
    vdash ⊢ dashv ⊣ models ⊨ vDash ⊨ Vdash ⊩ Vvdash ⊪ perp ⊥ mid ∣ nmid ∤ parallel ∥ nparallel ∦ shortmid ∣ shortparallel ∥ bowtie ⋈ Join ⋈ smile ⌣ frown ⌢ between ≬ pitchfork ⋔
    therefore ∴ because ∵ approxeq ≊ thicksim ∼ thickapprox ≈ backsim ∽ backsimeq ⋍ bumpeq ≏ Bumpeq ≎ circeq ≗ eqcirc ≖ triangleq ≜ risingdotseq ≓ fallingdotseq ≒ eqsim ≂
    vartriangleleft ⊲ vartriangleright ⊳ trianglelefteq ⊴ trianglerighteq ⊵ nless ≮ ngtr ≯ nleq ≰ ngeq ≱ lneq ⪇ gneq ⪈ lneqq ≨ gneqq ≩ lnsim ⋦ gnsim ⋧ nprec ⊀ nsucc ⊁
    nsim ≁ ncong ≇ nsubseteq ⊈ nsupseteq ⊉ subsetneq ⊊ supsetneq ⊋ subsetneqq ⫋ supsetneqq ⫌ nvdash ⊬ nvDash ⊭ nVdash ⊮ nVDash ⊯ ntriangleleft ⋪ ntriangleright ⋫
    ntrianglelefteq ⋬ ntrianglerighteq ⋭ coloneqq ≔ colon ∶ vcentcolon ∶ eqqcolon ≕
    leftarrow ← gets ← rightarrow → to → leftrightarrow ↔ Leftarrow ⇐ Rightarrow ⇒ Leftrightarrow ⇔ uparrow ↑ downarrow ↓ updownarrow ↕ Uparrow ⇑ Downarrow ⇓ Updownarrow ⇕
    longleftarrow ⟵ longrightarrow ⟶ longleftrightarrow ⟷ Longleftarrow ⟸ impliedby ⟸ Longrightarrow ⟹ implies ⟹ Longleftrightarrow ⟺ iff ⟺ mapsto ↦ longmapsto ⟼
    hookleftarrow ↩ hookrightarrow ↪ nearrow ↗ searrow ↘ swarrow ↙ nwarrow ↖ leftharpoonup ↼ leftharpoondown ↽ rightharpoonup ⇀ rightharpoondown ⇁ rightleftharpoons ⇌ leftrightharpoons ⇋
    leadsto ⇝ rightsquigarrow ⇝ leftrightsquigarrow ↭ nleftarrow ↚ nrightarrow ↛ nleftrightarrow ↮ nLeftarrow ⇍ nRightarrow ⇏ nLeftrightarrow ⇎ dashleftarrow ⇠ dashrightarrow ⇢
    leftleftarrows ⇇ rightrightarrows ⇉ leftrightarrows ⇆ rightleftarrows ⇄ upuparrows ⇈ downdownarrows ⇊ Lleftarrow ⇚ Rrightarrow ⇛ twoheadleftarrow ↞ twoheadrightarrow ↠
    leftarrowtail ↢ rightarrowtail ↣ looparrowleft ↫ looparrowright ↬ curvearrowleft ↶ curvearrowright ↷ circlearrowleft ↺ circlearrowright ↻ Lsh ↰ Rsh ↱ multimap ⊸ restriction ↾
    upharpoonright ↾ upharpoonleft ↿ downharpoonright ⇂ downharpoonleft ⇃`);
take('open', 'lbrace { langle ⟨ lfloor ⌊ lceil ⌈ lbrack [ lvert | lVert ‖ lgroup ⟮ lmoustache ⎰ llbracket ⟦ ulcorner ⌜ llcorner ⌞ lparen (');
take('close', 'rbrace } rangle ⟩ rfloor ⌋ rceil ⌉ rbrack ] rvert | rVert ‖ rgroup ⟯ rmoustache ⎱ rrbracket ⟧ urcorner ⌝ lrcorner ⌟ rparen )');
take('punct', 'ldotp . cdotp ⋅');
take('inner', 'ldots … cdots ⋯ vdots ⋮ ddots ⋱ iddots ⋰ dotsc … dotsb ⋯ dotsm ⋯ dotsi ⋯ dotso … mathellipsis …');
SYMBOLS.set('{', ['{', 'open']); SYMBOLS.set('}', ['}', 'close']); SYMBOLS.set('colon', [':', 'punct']);

/** Characters typed as they are. */
export const CHARS = new Map([...'+∗−±×÷⋅∓∘∩∪∧∨⊕⊗'].map((c) => [c, [c, 'bin']]).concat([...'=<>:≤≥≠≈≡∼∈∉⊂⊆⊃⊇→←↔⇒⇔↦∝'].map((c) => [c, [c, 'rel']]),
    [...'([⟨⌊⌈'].map((c) => [c, [c, 'open']]), [...')]!?⟩⌋⌉'].map((c) => [c, [c, 'close']]), [...',;'].map((c) => [c, [c, 'punct']]), [...'∑∏∐⋃⋂∫∬∭∮'].map((c) => [c, [c, 'op']]),
    [['-', ['−', 'bin']], ['*', ['∗', 'bin']], ['/', ['/', 'ord']], ['|', ['|', 'ord']], ['‖', ['‖', 'ord']], ['.', ['.', 'ord']], ['"', ['"', 'ord']], ['@', ['@', 'ord']], ['`', ['‘', 'ord']]]));

/** What may stand after \left, \right, \middle and \big. */
export const DELIMITERS = new Map([...'()[]|/<>⟨⟩⌊⌋⌈⌉‖'].map((c) => [c, { '<': '⟨', '>': '⟩' }[c] || c]));
DELIMITERS.set('.', '');
export const DELIMITER_NAMES = new Set(`{ } | vert Vert lvert rvert lVert rVert lbrace rbrace lbrack rbrack langle rangle lfloor rfloor lceil rceil lgroup rgroup lmoustache rmoustache llbracket rrbracket
    ulcorner urcorner llcorner lrcorner uparrow downarrow updownarrow Uparrow Downarrow Updownarrow backslash lparen rparen`.split(/\s+/));

/** Functions by name: whether what is under them goes below in display style. */
export const FUNCTION_NAMES = new Map(`sin cos tan cot sec csc sinh cosh tanh coth arcsin arccos arctan arccot arg deg dim exp hom ker lg ln log sech csch`.split(' ').map((n) => [n, false])
    .concat('det gcd inf lim max min Pr sup'.split(' ').map((n) => [n, true])));
export const FUNCTION_TEXT = { liminf: 'lim inf', limsup: 'lim sup', injlim: 'inj lim', projlim: 'proj lim' };
for (const n of Object.keys(FUNCTION_TEXT)) FUNCTION_NAMES.set(n, true);

/** Accents: [character, stretches]. */
export const ACCENTS = {
    hat: ['^', false], widehat: ['^', true], tilde: ['~', false], widetilde: ['~', true], bar: ['¯', false], vec: ['→', false], dot: ['˙', false], ddot: ['¨', false], dddot: ['⃛', false],
    ddddot: ['⃜', false], acute: ['´', false], grave: ['`', false], check: ['ˇ', false], widecheck: ['ˇ', true], breve: ['˘', false], mathring: ['˚', false],
    overline: ['‾', true], overrightarrow: ['→', true], overleftarrow: ['←', true], overleftrightarrow: ['↔', true], overbrace: ['⏞', true], overbracket: ['⎴', true], overparen: ['⏜', true], overgroup: ['⏠', true],
};
export const UNDER_ACCENTS = { underline: '_', underbrace: '⏟', underbracket: '⎵', underparen: '⏝', undergroup: '⏡', underrightarrow: '→', underleftarrow: '←', underleftrightarrow: '↔' };
export const LONG_ARROWS = { xrightarrow: '→', xleftarrow: '←', xleftrightarrow: '↔', xRightarrow: '⇒', xLeftarrow: '⇐', xLeftrightarrow: '⇔', xmapsto: '↦', xhookrightarrow: '↪', xhookleftarrow: '↩',
    xrightharpoonup: '⇀', xrightharpoondown: '⇁', xleftharpoonup: '↼', xleftharpoondown: '↽', xrightleftharpoons: '⇌', xleftrightharpoons: '⇋', xlongequal: '=', xtwoheadrightarrow: '↠', xtwoheadleftarrow: '↞' };

/** Widths in em. */
export const SPACES = { ',': 1 / 6, thinspace: 1 / 6, ':': 2 / 9, '>': 2 / 9, medspace: 2 / 9, ';': 5 / 18, thickspace: 5 / 18, '!': -1 / 6, negthinspace: -1 / 6, negmedspace: -2 / 9, negthickspace: -5 / 18,
    enspace: 0.5, enskip: 0.5, quad: 1, qquad: 2, ' ': 0.25, space: 0.25, nobreakspace: 0.25 };
export const SIZES = { tiny: 0.5, scriptsize: 0.7, footnotesize: 0.8, small: 0.9, normalsize: 1, large: 1.2, Large: 1.44, LARGE: 1.728, huge: 2.074, Huge: 2.488 };
export const BIG = { big: 1.2, Big: 1.8, bigg: 2.4, Bigg: 3 };

// ---- Alphabets ----

const HOLES = { italic: { h: 'ℎ' }, script: { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' }, fraktur: { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' },
    double: { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' } };
// Where capital A, small a, digit 0, capital Alpha and small alpha of each alphabet stand.
const ALPHABETS = {
    bold: [0x1d400, 0x1d41a, 0x1d7ce, 0x1d6a8, 0x1d6c2], italic: [0x1d434, 0x1d44e, 0, 0x1d6e2, 0x1d6fc], 'bold-italic': [0x1d468, 0x1d482, 0x1d7ce, 0x1d71c, 0x1d736], script: [0x1d49c, 0x1d4b6, 0, 0, 0],
    fraktur: [0x1d504, 0x1d51e, 0, 0, 0], double: [0x1d538, 0x1d552, 0x1d7d8, 0, 0], sans: [0x1d5a0, 0x1d5ba, 0x1d7e2, 0, 0], mono: [0x1d670, 0x1d68a, 0x1d7f6, 0, 0],
};
const GREEK_EXTRA = 'ϵϑϰϕϱϖ';   // after omega, with the partial sign before them
/** A letter or digit in an alphabet, as the character that is it; itself where the alphabet has none. */
export function inAlphabet(ch, name) {
    const from = ALPHABETS[name], hole = HOLES[name] && HOLES[name][ch];
    if (!from) return ch;
    if (hole) return hole;
    const c = ch.codePointAt(0), at = (base, off) => (base ? String.fromCodePoint(base + off) : ch);
    if (c >= 65 && c <= 90) return at(from[0], c - 65);
    if (c >= 97 && c <= 122) return at(from[1], c - 97);
    if (c >= 48 && c <= 57) return at(from[2], c - 48);
    if (c >= 0x391 && c <= 0x3a9) return at(from[3], c - 0x391);
    if (c >= 0x3b1 && c <= 0x3c9) return at(from[4], c - 0x3b1);
    if (ch === '∂') return at(from[4], 25);
    const extra = GREEK_EXTRA.indexOf(ch);
    return extra >= 0 ? at(from[4], 26 + extra) : ch;
}
/** What each command for an alphabet asks for. */
export const VARIANTS = { mathrm: 'upright', mathup: 'upright', mathbf: 'bold', mathit: 'italic', mathnormal: null, mathcal: 'script', mathscr: 'script', mathfrak: 'fraktur', mathbb: 'double', mathsf: 'sans',
    mathtt: 'mono', boldsymbol: 'bold-italic', bm: 'bold-italic', pmb: 'bold-italic', rm: 'upright', bf: 'bold', it: 'italic', cal: 'script', frak: 'fraktur', Bbb: 'double', sf: 'sans', tt: 'mono' };
