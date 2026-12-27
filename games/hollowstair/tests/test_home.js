// Going home and back: only one of the two is in the page, huts say what they are, and a
// hut stands on the ground for every place.
import { view } from '/app/main.js';
import { placed, ground } from '/app/home.js';
import { PLACES } from '/app/album.js';

const run = (ms) => { for (let t = 0; t < ms; t += 16) advanceTime(16); }, stair = document.querySelector('#view'), house = document.querySelector('#home');
view.alone(5, 1); run(600);
const spots = Array.from({ length: PLACES }, (_, i) => placed(i));
assert(spots.every(([x, y, z]) => y === ground(x, z) && y > -0.2), 'every hut stands on dry ground');
assert(spots.every((a, i) => spots.every((b, j) => i >= j || Math.hypot(a[0] - b[0], a[2] - b[2]) > 0.9)), 'and none in another');
view.s.seats[0].album.push(0, 27, 112);
for (let time = 0; time < 2; time++) {
    document.querySelector('#where').click();
    assert(waitUntil(() => house.querySelectorAll('.hill').length === 5), 'the island comes up');
    run(100);
    assert(!stair.isConnected && house.querySelector('canvas').isConnected, 'and the stair rests');
    assert(/^3 of 157/.test(house.querySelector('p').textContent) && /1 of 45/.test(house.querySelectorAll('.hill')[4].textContent), 'it counts');
    assert(house.querySelectorAll('.new').length === 3 && /3 of them since you sat down/.test(house.querySelector('p').textContent), 'those lit since one sat down bear a star');
    house.querySelector('.go').click(); run(100);
    assert(stair.isConnected && !house.querySelector('canvas') && house.hidden && stair.getContext('scene') === view.stage.scene, 'back at the stair, and the island rests');
}
console.log('PASS home');
