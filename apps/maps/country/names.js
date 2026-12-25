// country/names.js: names for a land that is not there. A place is named for where
// it stands, as places are: by a river's mouth, at a ford, under a hill.

export const COUNTRY = 'Hallemark';

const RIVERS = ['Kell', 'Orrin', 'Wend', 'Swarra', 'Luthe', 'Tarrow', 'Eddle', 'Marn', 'Fenna', 'Yarrel', 'Culm', 'Isk', 'Brade', 'Ouster', 'Nidd', 'Gelt', 'Rothe', 'Allow', 'Sarn', 'Wissel', 'Hodder', 'Leck', 'Thrim', 'Averil', 'Dunnow', 'Skerne', 'Mossel', 'Ruel', 'Corve', 'Tinnet', 'Esker', 'Bray', 'Lossie', 'Harrow Water', 'Ember', 'Clyst', 'Yeld', 'Piddock'];
const LAKES = ['Hawmere', 'Lake Aldous', 'Silverwater', 'Grisemere', 'Lake Orla', 'Thornmere', 'Long Water', 'Cold Tarn', 'Lake Ysel'];
const PEAKS = ['Storrfell', 'High Garrow', 'Ravenscar', 'The Anvil', 'Great Harl', 'Whitehorn', 'Skardfell', 'Bleak Law', 'Oxhead', 'The Old Wife', 'Kestrel Pike', 'Dun Rigg', 'Hoarfell', 'Three Lords', 'Lang Crag', 'Winterseat', 'Cairn Ulla', 'Black Combe'];
const REGIONS = ['Garrowshire', 'Strathmere', 'Lindale', 'Marchland', 'Ulverness', 'Caldmoor', 'Wendland', 'Osterby'];
const FIRST = ['Al', 'Brack', 'Car', 'Dun', 'El', 'Fen', 'Garr', 'Hal', 'Isen', 'Kirk', 'Lang', 'Mar', 'Nor', 'Oster', 'Penn', 'Raven', 'Sel', 'Thorn', 'Ulver', 'Wath', 'Whit', 'Yar', 'Skel', 'Storr', 'Hest', 'Lamb', 'Mel', 'Rath', 'Sand', 'Tarn', 'Ash', 'Birk', 'Copp', 'Den', 'Ewe', 'Grim', 'Hazel', 'Ing', 'Keld', 'Loft', 'Mickle', 'Nether', 'Orm', 'Row', 'Sten', 'Thirl', 'Under', 'Wick', 'Bar', 'Holm'];
const LAST = {
    coast: ['haven', 'wick', 'ness', 'sand', 'port', 'staithe', 'holm'],
    river: ['ford', 'bridge', 'beck', 'wath', 'mill', 'eyot'],
    plain: ['by', 'ton', 'ham', 'field', 'ley', 'worth', 'stead', 'thorpe'],
    hill: ['dale', 'thwaite', 'rigg', 'gill', 'side', 'how', 'scale'],
};
const STREETS = ['Mill Lane', 'Church Street', 'Station Road', 'Bridge Street', 'Queen Street', 'Market Street', 'Orchard Road', 'Park Avenue', 'Quay Street', 'Tanner Row', 'North Parade', 'Castle Street', 'Chapel Lane', 'Garden Street', 'Smithy Lane', 'Elm Grove', 'College Road', 'Harbour Road', 'Victory Street', 'Weavers Row', 'Cooper Street', 'Hill Rise', 'Meadow Way', 'Fountain Street', 'Observatory Road'];

export function namer(roll) {
    const used = new Set();
    const pick = (list) => list[Math.floor(roll() * list.length)];
    const next = (list) => {
        let i = 0;
        return () => (i < list.length ? list[i++] : '');
    };
    return {
        river: next(RIVERS), lake: next(LAKES), peak: next(PEAKS), region: next(REGIONS),
        street: (i) => STREETS[((i % STREETS.length) + STREETS.length) % STREETS.length],
        /** `site` is a key of LAST; `mouth`, the river whose mouth the place is at. */
        town(site, mouth) {
            if (mouth && !mouth.includes(' ') && !used.has(mouth)) {
                used.add(mouth);
                return `${mouth}mouth`;
            }
            for (let i = 0; i < 200; i++) {
                const a = pick(FIRST), b = pick(LAST[site]);
                const name = a + (a.endsWith(b[0]) ? b.slice(1) : b);
                if (used.has(name) || used.has(a) && i < 60) continue;
                used.add(name);
                used.add(a);
                const more = roll();
                return more < 0.05 ? `Great ${name}` : more < 0.1 ? `Little ${name}` : more < 0.14 && site === 'plain' ? `${name} Magna` : name;
            }
            return `${pick(FIRST)}ton`;
        },
    };
}
