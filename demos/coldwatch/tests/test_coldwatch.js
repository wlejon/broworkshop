// Cold Watch: what is typed is what is listed, in order, while everything changes.
//
// Run: bro-headless --grant declared demos/coldwatch demos/coldwatch/tests/test_coldwatch.js
import { check, eq, test, done } from '/lib/kit/test.js';
const $ = (s) => document.querySelector(s), { fleet, COUNT, CARGOES, SHIPS } = await import('/app/fleet.js'), { read, find } = await import('/app/ask.js');
const type = (s) => { $('#q').focus(); $('#q').value = ''; if (s) textInput(s); else $('#q').dispatchEvent(new Event('input')); runFrames(4, { stepMs: 16 }); };
const shown = () => [...document.querySelectorAll('.row')].filter((r) => r.getBoundingClientRect().y > 150).sort((a, b) => a.getBoundingClientRect().y - b.getBoundingClientRect().y);
const cell = (r, k) => r.querySelector('.c-' + k).textContent, said = () => +$('#count b').textContent.replaceAll(',', '');
runFrames(5, { stepMs: 16 });

test('a question', () => {
  eq(said(), COUNT, 'all of them to begin with');
  type('salmon off>2'); const rows = shown();
  check(rows.length > 5 && rows.every((r) => cell(r, 'cargo') === 'Salmon'), 'only salmon');
  check(said() < 7100 && said() > 5, 'some of it: ' + said());
  check(rows[0].querySelector('mark')?.textContent === 'Salmon', 'marked');
  type('cargo:"ice cream" ship:heron'); check(shown().every((r) => cell(r, 'cargo') === 'Ice cream' && /Heron/.test(cell(r, 'ship'))), 'words in one name');
  type('off>'); eq(said(), COUNT, 'half a measure asks nothing yet');
  type('nothing of the kind'); eq(said(), 0, 'none'); eq(shown().length, 0, 'and no row');
  const out = new Uint32Array(COUNT), n = find(read('now<-10 to:hallin'), out); check(n > 0 && out.subarray(0, n).every((i) => fleet.now[i] < -10), 'measures');
});

test('orders', () => {
  type(''); $('[data-by="box"]').click(); runFrames(3, { stepMs: 16 });
  const ids = shown().map((r) => cell(r, 'box')); check(ids.length > 15 && ids.every((s, i) => !i || ids[i - 1] <= s), 'by box: ' + ids.slice(0, 3));
  $('[data-by="box"]').click(); runFrames(3, { stepMs: 16 }); check(cell(shown()[0], 'box') > ids[0], 'and from the other end');
  eq($('[data-by="box"]').getAttribute('aria-sort'), 'descending', 'said in the head');
});

test('the last of a hundred thousand', () => {
  const body = $('#body'); body.scrollTop = 1e9; runFrames(4, { stepMs: 16 });
  const last = shown().at(-1).getBoundingClientRect(), b = body.getBoundingClientRect(); check(Math.abs(last.bottom - b.bottom) < 1.5, `at the bottom: ${last.bottom} of ${b.bottom}`);
  check(document.querySelectorAll('.row').length < 60, 'few rows for many boxes'); body.scrollTop = 0; runFrames(2, { stepMs: 16 });
});

test('one box, and a note to it', () => {
  type('wine'); keyDown('ArrowDown'); keyDown('ArrowDown'); runFrames(2, { stepMs: 16 });
  check(!$('#one').hidden && $('#trip').textContent.startsWith('Wine,'), $('#trip').textContent);
  const id = $('#one h2').textContent; $('#note').focus(); textInput('Look at the seal'); keyDown('Escape');
  eq(JSON.parse(localStorage.getItem('notes'))[id], 'Look at the seal', 'kept'); keyDown('Escape'); check($('#one').hidden, 'closed');
  localStorage.removeItem('notes');
});

done();
