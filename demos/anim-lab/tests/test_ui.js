// The page, driven by real clicks: going by speed, the moves, any direction,
// two at once, the views and the Show menu.

import { check, eq, near, frames, test, done, q, text, clickOn, setValue, press, shot } from "/lib/kit/test.js";
import { player, machine, cameras, character, overlay, motion } from "/app/lab.js";
import { state, LAYER_ROWS } from "/app/actions.js";

frames(10);
const turnTo = (name) => clickOn(`#topics [data-value="${name}"]`);

test('begins standing, with one row of controls', () => {
    eq(text('#say'), 'Standing');
    eq([...document.querySelectorAll('[data-topic]')].filter((r) => !r.hidden).length, 1, 'rows');
    eq(cameras.active, 'orbit');
});

test('speed walks it, then runs it; crouch, jump and wave', () => {
    setValue('#stateSpeed', 1.6);
    frames(40);
    eq(text('#say'), 'Walking at 1.6 m/s');
    shot('walking');
    setValue('#stateSpeed', 5);
    frames(40);
    eq(text('#say'), 'Running at 5.0 m/s');
    setValue('#crouchOn', true);
    frames(40);
    eq(machine.state, 'moveCrouch');
    setValue('#crouchOn', false);
    setValue('#stateSpeed', 0);
    frames(40);
    clickOn('#btnJump');
    frames(10);
    eq(text('#say'), 'Jumping');
    frames(150);
    clickOn('#btnWave');
    frames(10);
    eq(text('#say'), 'Waving');
    frames(180);
    eq(text('#say'), 'Standing', 'and back by itself');
});

test('across the floor: it leaves its place, watched from behind', () => {
    setValue('#stateSpeed', 1.6);
    clickOn('#rootMotionOn');
    frames(150);
    check(motion.distance > 1 && /m along$/.test(text('#say')), text('#say'));
    eq(cameras.active, 'follow');
    shot('across');
    clickOn('#btnResetPos');
    check(motion.distance < 0.1, 'back');
    clickOn('#rootMotionOn');
    eq(cameras.active, 'orbit');
    check(q('#btnResetPos').hidden, 'nothing to go back from');
    setValue('#stateSpeed', 0);
});

test('moves: one turns into the next; paused, scrubbed, backwards', () => {
    turnTo('moves');
    frames(30);
    eq(player.currentClip, 'walk');
    check(machine.state === null, 'the machine steps aside');
    clickOn('#clipGrid [data-value="run"]');
    frames(5);
    check(player.blendState().clips.length >= 2, 'on the way from one to the other');
    frames(60);
    eq(player.currentClip, 'run');
    check(/^Run · /.test(text('#say')), text('#say'));
    press(' ');
    frames(10);
    check(!player.playing && text('#btnPlay') === 'Play', 'paused');
    setValue('#scrub', 0.5);
    near(player.normalizedTime, 0.5, 0.02, 'scrubbed');
    clickOn('#btnPlay');
    setValue('#speed', -1);
    eq(player.speed, -1, 'backwards');
    shot('moves');
    turnTo('go');
    frames(40);
    check(player.speed === 1 && player.playing && machine.state === 'idle', 'all as it was');
});

test('any direction: the pad mixes the ways', () => {
    turnTo('any');
    frames(40);
    eq(state.base, 'directional');
    const r = q('#pad').getBoundingClientRect();
    click(r.left + r.width * 0.85, r.top + r.height * 0.15, 0);
    frames(40);
    near(state.dirX, 0.7, 0.02, 'to the right');
    near(state.dirY, 0.7, 0.02, 'and forward');
    eq(q('#baseMix').children.length, 3, 'three moves mixed');
    check(/Walk/.test(text('#baseMix')) && /Right/.test(text('#baseMix')), text('#baseMix'));
    shot('any');
    turnTo('go');
    frames(10);
    check(q('#steer').hidden && machine.state === 'idle', 'put away');
});

test('two at once: it waves as it walks', () => {
    turnTo('two');
    frames(60);
    eq(player.activeLayers().map((l) => l.slot).join(','), '1');
    eq(machine.state, 'move', 'walking');
    clickOn('#layerRows [data-slot="3"] input[type=checkbox]');
    eq(player.activeLayers().length, 2, 'nodding too');
    setValue('#layerRows [data-slot="1"] select:nth-of-type(2)', 'arms only');
    eq(LAYER_ROWS[0].mask, 'arms only', 'with both arms');
    setValue('#layerRows [data-slot="1"] select:nth-of-type(2)', 'right arm');
    frames(20);
    shot('two');
    turnTo('go');
    frames(40);
    eq(player.activeLayers().length, 0, 'only the walk is left');
    setValue('#stateSpeed', 0);
});

test('views and the Show menu', () => {
    setValue('#view', 'fly');
    check(cameras.active === 'wide' && cameras.cinematic, 'flying');
    setValue('#view', 'orbit');
    check(cameras.active === 'orbit' && !cameras.cinematic, 'back');
    const pick = (title) => { clickOn('#btnShow'); clickOn([...document.querySelectorAll('#menu *')].find((e) => e.textContent === title)); };
    pick('Skeleton');
    check(overlay.enabled, 'the skeleton');
    pick('Body');
    check(character.node.visible === false, 'without the body');
    pick('Body');
    pick('Skeleton');
    check(character.node.visible && !overlay.enabled, 'as it was');
});

done('anim-lab ui');
