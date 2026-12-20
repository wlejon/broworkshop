// near.js — which ready-made kinds (make/kinds.js) are meant by what a visitor
// says: told to the keeper with it, so that it puts one, made otherwise by its
// options, and does not write by hand what there is already.
import { KINDS } from "/app/make/kinds.js";

/** Words for kinds beside their own names: each for all it may mean. */
export const ALSO = {
    fighter: ['jet'], aeroplane: ['plane'], airplane: ['plane'], biplane: ['plane'], aircraft: ['plane', 'jet', 'helicopter'], copter: ['helicopter'], heli: ['helicopter'], zeppelin: ['airship'], blimp: ['airship'], dirigible: ['airship'],
    forklift: ['fork lift'], box: ['crate'], cargo: ['crate', 'pallet', 'barrel'], goods: ['crate', 'pallet', 'barrel'], keg: ['barrel'], cask: ['barrel'], sack: ['pallet'], harpoon: ['harpoon gun'], harpooner: ['harpoon gun'], crossbow: ['ballista'], gun: ['cannon', 'harpoon gun'], artillery: ['cannon'], howitzer: ['cannon'], mortar: ['cannon'], cannonball: ['cannon'], trebuchet: ['catapult'], mangonel: ['catapult'], onager: ['catapult'], siege: ['catapult', 'cannon'],
    excavator: ['digger'], bulldozer: ['digger'], backhoe: ['digger'], hoist: ['crane'], winch: ['crane'], dirt: ['earth heap'], soil: ['earth heap'], mound: ['earth heap'],
    steamroller: ['steam roller'], roller: ['steam roller'], steam: ['traction engine', 'steam roller', 'train'], plough: ['tractor'], locomotive: ['train', 'rails'], railway: ['rails', 'train'], railroad: ['rails', 'train'], track: ['rails'], train: ['train', 'rails'], carriage: ['carriage'], motorcycle: ['motorbike'], bike: ['motorbike', 'bicycle', 'racing bike'], pickup: ['truck'], lorry: ['truck'], roadster: ['sports car'],
    mill: ['windmill', 'watermill'], waterwheel: ['watermill'], swingboat: ['swing boat'], chair: ['rocking chair', 'bench'], rocker: ['rocking chair'], seat: ['bench'], pendulum: ['clock'], belfry: ['clock tower'], bell: ['clock tower'], miller: ['watermill', 'windmill'], merry: ['carousel'], roundabout: ['carousel'], ferris: ['ferris wheel'], fair: ['ferris wheel', 'carousel'], funfair: ['ferris wheel', 'carousel'], fairground: ['ferris wheel', 'carousel'], fort: ['castle'], fortress: ['castle'], keep: ['tower'], beacon: ['lighthouse'], gate: ['gates'], gateway: ['gates', 'portal'], aircushion: ['hovercraft'],cabin: ['cottage'], hut: ['cottage'], home: ['house'], shed: ['barn'], hay: ['hay cart', 'haystack'], straw: ['haystack', 'hay cart'], load: ['hay cart'],
    pony: ['horse'], pegasus: ['winged horse'], puppy: ['dog'], hound: ['dog'], kitten: ['cat'], bull: ['cow'], hind: ['deer'], doe: ['deer'], bunny: ['rabbit'], hare: ['rabbit'], ram: ['sheep'], lamb: ['sheep'], chicken: ['hen'], hawk: ['eagle'], falcon: ['eagle'], raven: ['crow'], goose: ['swan'],
    man: ['villager'], person: ['villager'], people: ['villager', 'woman', 'farmer'], guard: ['knight'], soldier: ['knight'], lady: ['woman', 'queen'], prince: ['king'], princess: ['queen'], scarecrow: ['farmer'], girl: ['child'], boy: ['child'], mage: ['wizard'], ogre: ['troll'],
    potion: ['potion of flight', 'potion of haste', 'potion of giants', 'potion of mice', 'potion of leaping'], flask: ['potion of flight', 'potion of haste'], elixir: ['potion of flight', 'potion of haste'], gem: ['crystals'], crystal: ['crystals'], treasure: ['chest'], blade: ['sword'], dagger: ['sword'], katana: ['sword'], excalibur: ['sword'], stargate: ['portal'], teleport: ['portal'], teleporter: ['portal'], wormhole: ['portal'],
    boat: ['boat', 'ship'], sailboat: ['ship'], sub: ['submarine'], uboat: ['submarine'], panzer: ['tank'], spaceship: ['rocket'], rocketship: ['rocket'], missile: ['rocket'], jukeboxes: ['jukebox'], gramophone: ['jukebox'], music: ['jukebox', 'music box', 'piano'], booth: ['stall'], stand: ['stall', 'hot dog stand'], market: ['stall'], shop: ['stall'], hotdog: ['hot dog stand'], icecream: ['ice cream stand'], lemonade: ['stall'], chessboard: ['chess', 'garden chess'], chessmen: ['chess'], robots: ['robot', 'walker'], android: ['robot'], mech: ['walker', 'robot'], strider: ['walker'], slides: ['slide', 'helter-skelter'], helter: ['helter-skelter'], skelter: ['helter-skelter'], playground: ['slide', 'swing', 'trampoline'], zip: ['zip wire'], zipline: ['zip wire'], zipwire: ['zip wire'], broomstick: ['broom'], ufo: ['flying saucer'], saucer: ['flying saucer'], spacecraft: ['flying saucer', 'rocket'], alien: ['flying saucer'], kart: ['go-kart'], gokart: ['go-kart'], cart: ['cart', 'hay cart'], bonfire: ['campfire'], fire: ['campfire'], camp: ['campfire'], wishing: ['well'], toadstool: ['mushroom'], mushrooms: ['mushroom'], snow: ['snowman'], musicbox: ['music box'], ballerina: ['music box'], dancer: ['music box'], keyboard: ['piano'], pianola: ['piano'], playhouse: ['treehouse'], trampolines: ['trampoline'], bouncy: ['trampoline'], carpet: ['flying carpet'], rug: ['flying carpet'], oak: ['tree'], pine: ['tree'], birch: ['tree'], willow: ['tree'], bush: ['tree'], rose: ['flowers'], tulip: ['flowers'], sunflower: ['flowers'], flower: ['flowers'], daisy: ['flowers'], poppy: ['flowers'], lamp: ['lantern'], logs: ['woodpile'], bench: ['table'], picnic: ['feast'], banquet: ['feast'],
};
/** Words of more than one for kinds, whose parts by themselves mean something else. */
const PHRASES = { 'big wheel': ['ferris wheel'], 'observation wheel': ['ferris wheel'], 'flying fox': ['zip wire'], 'zip line': ['zip wire'], 'bouncy castle': ['trampoline'], 'food stand': ['stall'], 'food stall': ['stall'] };
/** What the machines that are worked do, whole as they are. */
const WORKS = {
    cannon: 'on its wooden carriage, turned, tilted and fired from its seat', ballista: 'a great crossbow on a trestle, aimed and shot from its seat', 'harpoon gun': 'on its post, aimed and shot from its seat', catapult: 'turned, wound and let fly from its seat', 'fork lift': 'driven, its forks lifted and lowered by the driver, taking things up and setting them down',
    portal: "walked or driven through to the nearest other portal, or to does: {takes: {to: [x, z]}}", fountain: 'its water running',  sword: 'taken up with E, swung with F, which casts what its role casts says',
    stall: "sells: 'hot dogs', 'ice cream', 'fruit', 'bread', 'flowers', 'lemonade' or 'potions', which are on its counter and over it as its sign; wheels: true; who minds it sits at its place 'keeper'", chess: 'on its table with two stools; wide: 0.8 m, or from 1.4 up a great one on the ground',
    robot: "of tin, its legs stepping by themselves as it goes; give it a role: follows, wanders, dances. eyes: [r,g,b], head: 'box' or 'dome'", walker: 'a steam machine on four legs, ridden in its open top',
    slide: 'climbed behind with W, and one slides down it', 'helter-skelter': 'a striped tower climbed behind with W, and one slides down round it', 'zip wire': 'climbed with W, and one flies down the wire from its stage. Put its stage up on the hill: it turns down the hill by itself, to dry ground short of the water, long: 8 to 55 m. Never by hand',
    campfire: 'burning, with logs round it to sit on with E; pot: true hangs a pot over it', well: 'glittering motes rise out of it when it is touched with E', snowman: 'waving a stick arm to who comes near', mushroom: 'low and wide, leapt on as a trampoline is', broom: 'ridden through the air', 'flying saucer': 'flown from its seat under the glass, its lamps going round', 'go-kart': 'driven',
    'music box': 'a touch, E, starts and stops its tune and the dancer on it', piano: 'playing by itself once touched with E',
    lighthouse: 'its lamp sweeping the land by night, a ladder up its back climbed with W', gates: 'opened with E; with does: {opens: {}} they open for who comes near', hovercraft: 'driven over land and water',
    trampoline: 'leapt on with Space, higher each time', 'flying carpet': 'sat on and flown',
    treehouse: 'on its deck in a tree, its ladder climbed with W', tank: 'driven, its gun laid to where the driver looks and fired with F', rocket: 'launched with E at its button, off into the sky and back down', submarine: 'sailed from its tower', jukebox: 'playing to who comes near, stopped and started with E',
    crane: 'its jib turned, its hook run out, let down and made fast by the driver', digger: 'driven, its arm and bucket worked by the driver, digging the ground',
};
/** Kinds' names that are something else in "makes me a giant". */
const ADJECTIVES = ['giant', 'ruin', 'circle', 'target', 'orb'];
/** How many are told of at the most. */
const MOST = 7;

const forms = (word) => [word, word.replace(/ies$/, 'y'), word.replace(/ves$/, 'f'), word.replace(/es$/, ''), word.replace(/s$/, '')];

/** The kinds that `text` speaks of, in its order; those of two words before their parts. */
export function kindsIn(text) {
    const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean), found = [], used = new Set();
    const names = Object.keys(KINDS).filter((k) => k !== 'panel').map((k) => [k, k.split(' ')]).sort((a, b) => b[1].length - a[1].length);
    words.forEach((_, i) => {
        if (used.has(i)) return;
        const phrase = Object.entries(PHRASES).find(([p]) => p.split(' ').every((w, k) => !used.has(i + k) && words[i + k] === w) && !words.slice(Math.max(0, i - 2), i).includes('with'));
        if (phrase) { phrase[0].split(' ').forEach((_, k) => used.add(i + k)); found.push(...phrase[1]); return; }
        const is = names.find(([, parts]) => parts.every((p, k) => words[i + k] && !used.has(i + k) && forms(words[i + k]).includes(p)));
        // ("When I swing it" is of no swing.)
        if (is?.[0] === 'swing' && /^(i|you|we|they|to|it|and|me|can|then)$/.test(words[i - 1] ?? '')) return;
        if (is && !(ADJECTIVES.includes(is[0]) && words.length > 2 && words[i - 1] === 'a' && words[i - 2] === 'me')) { is[1].forEach((_, k) => used.add(i + k)); found.push(is[0]); return; }
        const also = forms(words[i]).find((f) => Object.hasOwn(ALSO, f));
        if (also) found.push(...ALSO[also]);
    });
    return [...new Set(found)].slice(0, MOST);
}

/** What the keeper is told of the kinds that `text` speaks of, in a line, or ''. */
export function nearLine(text) {
    const all = kindsIn(text);
    if (!all.length) return '';
    const each = all.map((k) => { const { make, is, does } = KINDS[k]; return `'${k}' (kit.${make}${Object.keys(is).length && JSON.stringify(is).length < 160 ? `, with ${JSON.stringify(is)}` : ''}${does.drunk ? `, gives ${does.drunk.gives}` : ''}${WORKS[k] ? `: ${WORKS[k]}, all of it there already` : ''})`; });
    return `(If they want one of these made or put, it is ready-made: ${each.join('; ')}. Then put it, with options for what is to be otherwise, its colours and measures as its maker takes them. Make by hand only what none of these can be.)`;
}
