// film.js — one turn as a strip of pictures, played by the page itself:
//   bro-headless games/hollowstair games/hollowstair/tools/film.js -- <floor> <partners> <out prefix>
import { view } from '/app/main.js';
import { find } from '/lib/together/table.js';
import { planToBytes } from '/lib/together/commands.js';
import { LAY, READY, PICK } from '/app/rules.js';
const [floor, mates, out] = bro.app.argv.slice(-3), go = (ms) => { for (let t = 0; t < ms; t += 25) { advanceTime(25); flush(); } };
view.alone(23, +mates); go(500);
for (let n = 0; n < 2000 && view.s.phase !== 'fallen'; n++) {
    const s = view.s, me = s.seats[0];
    if (s.phase === 'plan' && !me.ready) {
        for (let i = 0; i < 6; i++) { const got = find(view.s.table, view.s.seats[0].hand, { deep: 1, tries: 300 }); if (!got || view.s.table.length > 4) break; view.room.say([LAY, ...planToBytes(got.plan)]); go(200); }
        if (view.s.floor >= +floor) break;
        view.room.say([READY, 1]);
    } else if (s.phase === 'spoils' && !me.took) view.room.say([PICK, 0]);
    go(100);
}
for (let i = 0; i < 140 && view.stage.floor !== view.s.floor; i++) { wallSleep(100); go(50); }
go(2500);
screenshot(out + '_0.png');
view.room.say([READY, 1]);
for (let w = 0; w < 400 && view.s.phase === 'plan'; w++) go(50);
for (let i = 1; i < 12; i++) { go(250); screenshot(out + '_' + i + '.png'); }
console.log('floor ' + view.s.floor + ', ' + view.s.table.length + ' sets');
