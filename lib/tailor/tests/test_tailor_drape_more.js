// The larger garments of the examples, hung: trousers, a jacket, a dress. The pictures are to be looked at.
//
// Run: bash scripts/validate.sh --tests lib/tailor
import { check, done, test } from '/lib/kit/test.js';
import { CLOTHES } from '/lib/tailor/examples/clothes.js';
import { covered, hung } from '/lib/tailor/tests/hung.js';

test('trousers', () => { hung(CLOTHES.chinos(), 'chinos'); });
test('a child\'s trousers', () => { hung(CLOTHES.climbing(), 'climbing'); });
test('a jacket, and no shoulder through it', () => {
    const g = CLOTHES.lined();
    hung(g, 'lined');
    const lost = covered(g, 'back');
    check(lost < 0.002, `${(lost * 100).toFixed(2)} % of its back is hidden by the dummy`);
});
test('a dress', () => { hung(CLOTHES.summer(), 'summer'); });

done('lib/tailor, larger garments in the round');
