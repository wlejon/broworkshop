// DOM & Web Standards Lab — drive each tab through its buttons and assert on
// the DOM the platform API produced. Run: scripts/validate.sh demos/dom-lab
import { check, eq, frames, test, done, q, text, clickOn, setValue, shot } from "/lib/kit/test.js";
import { ui } from "/app/lab.js";
import { describeCard } from "/app/shadow-dom.js";
import { animState, telemetry } from "/app/web-animations.js";

frames(6);

const meters = () => q('#meters').querySelectorAll('stat-meter');
const logText = (sel) => q(sel).textContent;

test('boot: tabs, one visible pane', () => {
    eq(ui.tabs.current, 'custom-elements');
    const shown = Array.from(document.querySelectorAll('[data-pane]')).filter((p) => !p.hidden);
    eq(shown.map((p) => p.dataset.pane), ['custom-elements']);
});

test('custom elements: upgraded meters rendered + lifecycle logged', () => {
    eq(meters().length, 3);
    eq(meters()[0].querySelector('.meter-val').textContent, '45%');
    check(meters()[0] instanceof customElements.get('stat-meter'), 'upgraded instance');
    check(/connectedCallback/.test(logText('#lifecycle-log')), 'connectedCallback logged');
});

test('custom elements: add, randomize, remove', () => {
    clickOn('#add-meter');
    eq(meters().length, 4);
    const added = meters()[3];
    eq(added.querySelector('.meter-label').textContent, 'Dynamic Metric');
    check(/pt$/.test(added.querySelector('.meter-val').textContent), 'unit rendered');
    const before = ui.lifecycleLog.count;
    clickOn('#randomize-meters');
    check(ui.lifecycleLog.count >= before, 'randomize logs (or values repeated)');
    for (const m of meters()) check(m.querySelector('.meter-val').textContent === m.getAttribute('value') + (m.getAttribute('unit') || ''), 'meter shows its attribute');
    clickOn('#remove-meter');
    eq(meters().length, 3);
    check(/disconnectedCallback/.test(logText('#lifecycle-log')), 'disconnectedCallback logged');
});

test('shadow DOM: open roots, slots, theme toggle re-renders shadow only', () => {
    clickOn('[data-tab=shadow-dom]');
    const cards = q('#cards').querySelectorAll('card-box');
    eq(cards.length, 2);
    eq(cards[0].shadowRoot.mode, 'open');
    eq(cards[0].shadowRoot.querySelectorAll('slot').length, 2);
    check(cards[0].querySelector('.card-wrap') === null, 'shadow content is not in the light DOM');
    check(/theme attribute {3}"ocean"/.test(text('#shadow-inspect')), 'inspector shows ocean');
    clickOn('#toggle-themes');
    eq(cards[0].getAttribute('theme'), 'sunset');
    eq(cards[1].getAttribute('theme'), 'ocean');
    check(/"sunset"/.test(describeCard(cards[0])), 'describe follows the attribute');
    check(/theme attribute {3}"sunset"/.test(text('#shadow-inspect')), 'inspector updated');
    clickOn('#update-slot');
    check(/^Updated slotted text/.test(cards[0].querySelector('[slot=body]').textContent), 'slotted body replaced');
});

test('web animations: running, pause/play, rate, cancel', () => {
    clickOn('[data-tab=web-animations]');
    frames(10);
    eq(animState.animations.length, 2);
    const t = telemetry();
    eq(t.playState, 'running');
    check(t.count >= 2, 'getAnimations sees both, got ' + t.count);
    eq(text('#anim-state'), 'running');
    clickOn('#anim-play');
    eq(animState.animations[0].playState, 'paused');
    eq(text('#anim-play'), 'Play');
    const held = animState.animations[0].currentTime;
    frames(10);
    eq(animState.animations[0].currentTime, held, 'paused time holds');
    clickOn('#anim-play');
    eq(animState.animations[0].playState, 'running');
    setValue('#anim-speed', '2');
    eq(animState.animations[1].playbackRate, 2);
    frames(2);
    eq(text('#anim-rate'), '2.0×');
    clickOn('#anim-cancel');
    frames(2);
    eq(animState.animations[0].playState, 'idle');
    eq(text('#anim-play'), 'Play');
    clickOn('#anim-play');
    eq(animState.animations[0].playState, 'running', 'play after cancel restarts');
    clickOn('#anim-reverse');
    check(animState.animations[0].playbackRate < 0, 'reverse flips the rate');
});

shot('main');
done('dom-lab');
