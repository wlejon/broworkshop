// The lab's building stands with no bodies, is dented by what is thrown at it,
// and sags over a hole in its ground storey without coming down.
//
//   scripts/validate.sh demos/wrecking-lab
import { check, test, done, frames, shot } from "/lib/kit/test.js";
import { lab, rebuild, launch } from "/app/lab.js";

advanceTime(100);
const counts = () => lab.structure.counts;

test('the tower stands, and costs the world nothing', () => {
    frames(30);
    const c = counts();
    check(c.cells > 2000, c.cells + ' cells');
    check(c.standing === c.cells, 'all standing: ' + c.standing + ' of ' + c.cells);
    check(lab.world.counts.bodies === 1, 'only the ground is a body: ' + lab.world.counts.bodies);
});
shot('standing');

test('a wrecking ball at 30 m/s dents the facade deep and breaks nothing', () => {
    const before = counts().standing;
    const ball = launch('wrecker', [3, 24, 40], [0, 0, -30]);
    frames(50);
    shot('dented-early');
    frames(70);
    const c = counts();
    console.log('wrecking ball: dented ' + c.dented.toFixed(2) + ' m, ' + c.bent + ' cells bent, ' + (before - c.standing) + ' lost');
    check(c.dented > 0.5, 'it dented: ' + c.dented.toFixed(2) + ' m');
    check(c.standing === before, 'and nothing came loose: ' + (before - c.standing));
    check(lab.world.pose(ball)[2] < 30, 'the ball is against it: z ' + lab.world.pose(ball)[2].toFixed(1));
});
shot('dented');

test('a 60 t slab through the ground storey holes it, and the tower sags over the hole and stands', () => {
    rebuild('tower');
    frames(5);
    const all = counts().cells;
    launch('truck', [-22, 2.4, 0], [40, 0, 0]);
    frames(60);
    shot('struck-1');
    frames(60);
    shot('struck-2');
    frames(360);
    const c = counts();
    check(c.standing < all, 'the ground storey was holed: ' + (all - c.standing) + ' cells');
    check(c.standing > all * 0.9, 'and the tower stands: ' + c.standing + ' of ' + all + ' standing');
    check(c.dented > 0.1 && c.bent > 0, 'bent where it was struck: ' + c.dented.toFixed(2) + ' m, ' + c.bent + ' cells');
});
shot('sagged');

done('wrecking-lab');
