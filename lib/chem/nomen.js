// lib/chem/nomen.js: the words of systematic names that names.js reads and naming.js writes: stems, numbers, rings with their
// numbering, and names in common use.

const UNITS = ['', 'hen', 'do', 'tri', 'tetra', 'penta', 'hexa', 'hepta', 'octa', 'nona'];
/** By the number of carbons: STEMS[4] is 'but'. */
export const STEMS = ['', 'meth', 'eth', 'prop', 'but', 'pent', 'hex', 'hept', 'oct', 'non', 'dec', 'undec', ...UNITS.slice(2).map((u) => `${u}dec`), 'icos', 'henicos', ...UNITS.slice(2).map((u) => `${u}cos`), 'triacont'];
/** By number: MULT[2] is 'di'. */
export const MULT = ['', '', 'di', 'tri', 'tetra', 'penta', 'hexa', 'hepta', 'octa', 'nona', 'deca', 'undeca', 'dodeca'];
/** The same before names that hold numbers or groups of their own. */
export const TIMES = ['', '', 'bis', 'tris', 'tetrakis', 'pentakis', 'hexakis'];

const count = (n) => Array.from({ length: n }, (_, i) => String(i + 1));
/** Rings with numbers of their own: [name, SMILES in the order of `labels`, labels]. A name that begins with 1H- has its hydrogen there. */
export const RINGS = [
    ['benzene', 'c1ccccc1'], ['pyridine', 'n1ccccc1'], ['pyrimidine', 'n1cnccc1'], ['pyrazine', 'n1ccncc1'], ['pyridazine', 'n1ncccc1'], ['1,3,5-triazine', 'n1cncnc1'],
    ['1H-pyrrole', '[nH]1cccc1'], ['furan', 'o1cccc1'], ['thiophene', 's1cccc1'], ['1H-imidazole', '[nH]1cncc1'], ['1H-pyrazole', '[nH]1nccc1'], ['1,3-oxazole', 'o1cncc1'], ['1,3-thiazole', 's1cncc1'], ['1,2-oxazole', 'o1nccc1'], ['1,2-thiazole', 's1nccc1'],
    ['1H-1,2,4-triazole', '[nH]1ncnc1'], ['1H-1,2,3-triazole', '[nH]1nncc1'], ['1H-tetrazole', '[nH]1nnnc1'],
    ['naphthalene', 'c1cccc2ccccc12', '1 2 3 4 4a 5 6 7 8 8a'], ['anthracene', 'c1cccc2cc3ccccc3cc12', '1 2 3 4 4a 10 10a 5 6 7 8 8a 9 9a'], ['phenanthrene', 'c1cccc2c3ccccc3ccc12', '1 2 3 4 4a 4b 5 6 7 8 8a 9 10 10a'],
    ['quinoline', 'n1cccc2ccccc12', '1 2 3 4 4a 5 6 7 8 8a'], ['isoquinoline', 'c1nccc2ccccc12', '1 2 3 4 4a 5 6 7 8 8a'], ['quinazoline', 'n1cncc2ccccc12', '1 2 3 4 4a 5 6 7 8 8a'], ['quinoxaline', 'n1ccnc2ccccc12', '1 2 3 4 4a 5 6 7 8 8a'],
    ['1H-indole', '[nH]1ccc2ccccc12', '1 2 3 3a 4 5 6 7 7a'], ['1H-benzimidazole', '[nH]1cnc2ccccc12', '1 2 3 3a 4 5 6 7 7a'], ['1H-indazole', '[nH]1ncc2ccccc12', '1 2 3 3a 4 5 6 7 7a'], ['1-benzofuran', 'o1ccc2ccccc12', '1 2 3 3a 4 5 6 7 7a'], ['1-benzothiophene', 's1ccc2ccccc12', '1 2 3 3a 4 5 6 7 7a'], ['1,3-benzothiazole', 's1cnc2ccccc12', '1 2 3 3a 4 5 6 7 7a'],
    ['aziridine', 'N1CC1'], ['azetidine', 'N1CCC1'], ['pyrrolidine', 'N1CCCC1'], ['piperidine', 'N1CCCCC1'], ['azepane', 'N1CCCCCC1'], ['piperazine', 'N1CCNCC1'], ['morpholine', 'O1CCNCC1'], ['thiomorpholine', 'S1CCNCC1'], ['imidazolidine', 'N1CNCC1'],
    ['oxirane', 'O1CC1'], ['oxetane', 'O1CCC1'], ['oxolane', 'O1CCCC1'], ['oxane', 'O1CCCCC1'], ['1,3-dioxolane', 'O1COCC1'], ['1,3-dioxane', 'O1COCCC1'], ['1,4-dioxane', 'O1CCOCC1'], ['thiolane', 'S1CCCC1'], ['thiane', 'S1CCCCC1'],
    ['adamantane', 'C12CC3CC(C1)CC(C2)C3', '1 2 3 4 5 9 6 7 8 10'],
].map(([name, smiles, labels]) => ({ name, smiles, labels: labels ? labels.split(' ') : count((smiles.replace(/\[nH\]/g, 'n').match(/[a-z]/gi) || []).length) }));
/** Other names of the same rings. */
export const RING_ALIASES = { tetrahydrofuran: 'oxolane', tetrahydropyran: 'oxane', isoxazole: '1,2-oxazole', isothiazole: '1,2-thiazole', oxazole: '1,3-oxazole', thiazole: '1,3-thiazole', benzofuran: '1-benzofuran', benzothiophene: '1-benzothiophene', benzothiazole: '1,3-benzothiazole', '1,4-dioxan': '1,4-dioxane' };

/** Carbon skeletons as { smiles, labels }: a chain, a ring, two bridgeheads with bridges of a >= b >= c atoms, two rings on one atom. */
export const chain = (n) => ({ smiles: 'C'.repeat(n), labels: count(n) });
export const cyclo = (n) => ({ smiles: `C1${'C'.repeat(n - 1)}1`, labels: count(n) });
export function bicyclo(a, b, c) {
    const n = a + b + c + 2, main = count(n - c), bridge = count(n).slice(n - c).reverse();
    return { smiles: `C12${'C'.repeat(a)}C${c ? `(${'C'.repeat(c)}1)` : '1'}${'C'.repeat(b)}2`, labels: [...main.slice(0, a + 2), ...bridge, ...main.slice(a + 2)] };
}
export const spiro = (a, b) => ({ smiles: `C1${'C'.repeat(a - 1)}C12${'C'.repeat(b)}2`, labels: count(a + b + 1) });

/** Whole names that are kept for what they name, both ways. */
export const KEPT = [
    ['water', 'O'], ['ammonia', 'N'], ['hydrogen sulfide', 'S'], ['hydrogen cyanide', 'C#N'], ['carbon dioxide', 'O=C=O'], ['urea', 'NC(N)=O'], ['thiourea', 'NC(N)=S'], ['guanidine', 'NC(=N)N'], ['hydrazine', 'NN'],
    ['carbonic acid', 'OC(=O)O'], ['dimethyl carbonate', 'COC(=O)OC'], ['diethyl carbonate', 'CCOC(=O)OCC'], ['phosgene', 'ClC(=O)Cl'], ['toluene', 'Cc1ccccc1'], ['anisole', 'COc1ccccc1'],
].map(([name, smiles]) => ({ name, smiles }));

/** Common names, read but not given: systematic names or SMILES (after a colon). */
export const COMMON = {
    acetylene: 'ethyne', ethylene: 'ethene', propylene: 'prop-1-ene', isobutylene: '2-methylprop-1-ene', isobutene: '2-methylprop-1-ene', butadiene: 'buta-1,3-diene', isoprene: '2-methylbuta-1,3-diene', allene: 'propa-1,2-diene', isobutane: '2-methylpropane', neopentane: '2,2-dimethylpropane', isopentane: '2-methylbutane', isooctane: '2,2,4-trimethylpentane', decalin: 'bicyclo[4.4.0]decane',
    chloroform: 'trichloromethane', bromoform: 'tribromomethane', iodoform: 'triiodomethane', 'carbon tetrachloride': 'tetrachloromethane', 'methylene chloride': 'dichloromethane', 'vinyl chloride': 'chloroethene', chloroprene: '2-chlorobuta-1,3-diene',
    glycol: 'ethane-1,2-diol', 'ethylene glycol': 'ethane-1,2-diol', 'propylene glycol': 'propane-1,2-diol', glycerol: 'propane-1,2,3-triol', glycerin: 'propane-1,2,3-triol', isopropanol: 'propan-2-ol', isobutanol: '2-methylpropan-1-ol', 'tert-butanol': '2-methylpropan-2-ol', menthol: ':CC(C)C1CCC(C)CC1O',
    acetone: 'propan-2-one', acetophenone: '1-phenylethan-1-one', benzophenone: 'diphenylmethanone', chloral: 'trichloroacetaldehyde', acrolein: 'prop-2-enal', furfural: 'furan-2-carbaldehyde', glyoxal: 'ethanedial', cinnamaldehyde: '(2E)-3-phenylprop-2-enal', vanillin: '4-hydroxy-3-methoxybenzaldehyde', camphor: ':CC1(C)C2CCC1(C)C(=O)C2',
    'isobutyric acid': '2-methylpropanoic acid', 'lactic acid': '2-hydroxypropanoic acid', 'pyruvic acid': '2-oxopropanoic acid', 'glycolic acid': 'hydroxyacetic acid', 'glyoxylic acid': 'oxoacetic acid', 'tartaric acid': '2,3-dihydroxybutanedioic acid', 'malic acid': '2-hydroxybutanedioic acid', 'citric acid': '2-hydroxypropane-1,2,3-tricarboxylic acid', 'maleic acid': '(2Z)-but-2-enedioic acid', 'fumaric acid': '(2E)-but-2-enedioic acid', 'methacrylic acid': '2-methylprop-2-enoic acid', 'cinnamic acid': '(2E)-3-phenylprop-2-enoic acid', 'salicylic acid': '2-hydroxybenzoic acid', 'gallic acid': '3,4,5-trihydroxybenzoic acid', 'anthranilic acid': '2-aminobenzoic acid', 'nicotinic acid': 'pyridine-3-carboxylic acid', 'phthalic acid': 'benzene-1,2-dicarboxylic acid', 'isophthalic acid': 'benzene-1,3-dicarboxylic acid', 'terephthalic acid': 'benzene-1,4-dicarboxylic acid',
    'palmitic acid': 'hexadecanoic acid', 'stearic acid': 'octadecanoic acid', 'lauric acid': 'dodecanoic acid', 'oleic acid': '(9Z)-octadec-9-enoic acid', 'linoleic acid': '(9Z,12Z)-octadeca-9,12-dienoic acid',
    'methyl salicylate': 'methyl 2-hydroxybenzoate', triacetin: ':CC(=O)OCC(COC(C)=O)OC(C)=O', nitroglycerin: ':O=[N+]([O-])OCC(CO[N+](=O)[O-])O[N+](=O)[O-]', 'phthalic anhydride': ':O=C1OC(=O)c2ccccc12', 'maleic anhydride': ':O=C1OC(=O)C=C1', 'succinic anhydride': 'oxolane-2,5-dione',
    ether: 'ethoxyethane', thf: 'oxolane', mtbe: '2-methoxy-2-methylpropane', dmf: 'N,N-dimethylformamide', dimethylformamide: 'N,N-dimethylformamide', dimethylacetamide: 'N,N-dimethylacetamide', dmso: ':CS(C)=O', 'dimethyl sulfoxide': ':CS(C)=O', phenacetin: 'N-(4-ethoxyphenyl)acetamide',
    'o-xylene': '1,2-dimethylbenzene', 'm-xylene': '1,3-dimethylbenzene', 'p-xylene': '1,4-dimethylbenzene', cumene: '(propan-2-yl)benzene', mesitylene: '1,3,5-trimethylbenzene', styrene: 'ethenylbenzene', stilbene: '1,2-diphenylethene', biphenyl: ':c1ccccc1-c1ccccc1',
    'o-cresol': '2-methylphenol', 'm-cresol': '3-methylphenol', 'p-cresol': '4-methylphenol', catechol: 'benzene-1,2-diol', resorcinol: 'benzene-1,3-diol', hydroquinone: 'benzene-1,4-diol', thymol: '5-methyl-2-(propan-2-yl)phenol', eugenol: '2-methoxy-4-(prop-2-en-1-yl)phenol', 'picric acid': '2,4,6-trinitrophenol', tnt: '2-methyl-1,3,5-trinitrobenzene', trinitrotoluene: '2-methyl-1,3,5-trinitrobenzene', naphthol: 'naphthalen-1-ol',
    glycine: 'aminoacetic acid', alanine: '2-aminopropanoic acid', 'L-alanine': '(2S)-2-aminopropanoic acid', valine: '2-amino-3-methylbutanoic acid', leucine: '2-amino-4-methylpentanoic acid', serine: '2-amino-3-hydroxypropanoic acid', cysteine: '2-amino-3-sulfanylpropanoic acid', phenylalanine: '2-amino-3-phenylpropanoic acid', tyrosine: '2-amino-3-(4-hydroxyphenyl)propanoic acid', 'aspartic acid': '2-aminobutanedioic acid', 'glutamic acid': '2-aminopentanedioic acid', lysine: '2,6-diaminohexanoic acid', tryptophan: '2-amino-3-(1H-indol-3-yl)propanoic acid',
    putrescine: 'butane-1,4-diamine', dopamine: '4-(2-aminoethyl)benzene-1,2-diol', serotonin: '3-(2-aminoethyl)-1H-indol-5-ol', histamine: '2-(1H-imidazol-4-yl)ethan-1-amine', adrenaline: '4-[1-hydroxy-2-(methylamino)ethyl]benzene-1,2-diol', amphetamine: '1-phenylpropan-2-amine', amantadine: 'adamantan-1-amine', tropane: ':CN1C2CCC1CCC2', cubane: ':C12C3C4C1C5C2C3C45', norbornane: 'bicyclo[2.2.1]heptane', nicotine: '3-(1-methylpyrrolidin-2-yl)pyridine',
    aspirin: '2-(acetyloxy)benzoic acid', 'acetylsalicylic acid': '2-(acetyloxy)benzoic acid', paracetamol: 'N-(4-hydroxyphenyl)acetamide', acetaminophen: 'N-(4-hydroxyphenyl)acetamide', ibuprofen: '2-[4-(2-methylpropyl)phenyl]propanoic acid', caffeine: ':Cn1cnc2c1c(=O)n(C)c(=O)n2C', benzocaine: 'ethyl 4-aminobenzoate',
    glucose: ':OCC1OC(O)C(O)C(O)C1O',
};
/** The value of a locant: 4 < 4a < 5. */
export const locant = (l) => (/^\d/.test(l) ? parseInt(l, 10) + (/[a-z]$/.test(l) ? (l.charCodeAt(l.length - 1) - 96) / 100 : 0) : -1);
