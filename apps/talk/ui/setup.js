// The settings: which microphone, which output, how the microphone behaves,
// which camera. While they are open every microphone is listened to, so that
// one sees by its bar which of them hears one; none of that leaves the machine.

import { h, clear } from '/lib/kit/dom.js';
import settings from '../settings.js';
import { barLength } from '/lib/voice/gate.js';
import { Camera } from '../camera.js';

const KEYS = [['Ctrl+Shift+Space'], ['Ctrl+Alt+T'], ['F8'], ['F9'], ['', 'No key']];

/** The outputs that can be chosen. */
async function outputs() {
    return (await navigator.mediaDevices.enumerateDevices())
        .filter((d) => d.kind === 'audiooutput').map((d) => ({ id: d.deviceId, name: d.label }));
}

export class Setup {
    /**
     * @param {Element} body
     * @param {Object} o mic, changed(key), rename(name)
     */
    constructor(body, o) {
        this.body = body;
        this.o = o;
        this.shown = false;
        this.bars = [];      // { id, bar, drawn } of each microphone
    }

    async open() {
        this.shown = true;
        this.micState = '';
        clear(this.body);
        this.mics = h('div.group');
        this.outs = h('div.group');
        const cams = h('div.group');
        this.body.append(this.nameGroup(), this.mics, this.outs, this.behaviour(), cams);
        this.o.mic.setPreview(true);
        requestAnimationFrame(() => this.draw());
        await this.o.mic.refresh();
        this.showMics();
        await this.showOuts();
        await this.showCams(cams);
    }

    close() {
        this.shown = false;
        this.o.mic.setPreview(false);
    }

    /** Something was plugged in or out. */
    devices() {
        if (!this.shown) return;
        this.showMics();
        this.showOuts();
    }

    draw() {
        if (!this.shown) return;
        // (Not allowed to listen, it has said so, and is off.)
        const listens = this.o.mic.state !== 'off';
        for (const b of this.bars) {
            const goal = listens ? barLength(this.o.mic.levelOf(b.id)) : 0;
            b.drawn += (goal - b.drawn) * (goal > b.drawn ? 0.5 : 0.12);
            b.bar.style.transform = `scaleX(${b.drawn.toFixed(3)})`;
        }
        requestAnimationFrame(() => this.draw());
    }

    nameGroup() {
        const input = h('input', { type: 'text', maxLength: 40, value: settings.name, 'aria-label': 'Your name' });
        input.addEventListener('change', () => {
            const name = input.value.trim();
            if (name) this.o.rename(name);
            else input.value = settings.name;
        });
        return h('div.group', null, h('h3', null, 'Your name'), input);
    }

    // ---- microphones -------------------------------------------------------

    showMics() {
        const { mic } = this.o;
        mic.look();
        const { all } = mic;
        const state = JSON.stringify([all.map((d) => [d.id, d.name]), mic.used && mic.used.id, mic.wanted.id]);
        if (state === this.micState) return;
        this.micState = state;
        clear(this.mics).appendChild(h('h3', null, 'Microphone'));
        this.bars = [];
        const add = (device, name) => {
            const chosen = device ? mic.wanted.id === device.id : !mic.wanted.id;
            const heard = !!device && !!mic.used && device.id === mic.used.id;
            const row = h('button.pick', { onclick: () => this.pickMic(device) }, h('i'), h('span', null, name,
                heard ? h('small', null, 'In use. Speak, and the bar moves') : null));
            row.classList.toggle('chosen', chosen);
            if (device) {
                const bar = h('i');
                row.appendChild(h('div.meter', null, bar));
                this.bars.push({ id: device.id, bar, drawn: 0 });
            }
            this.mics.appendChild(row);
        };
        add(null, 'The one my computer uses');
        for (const d of all) add(d, d.name);
        if (mic.wanted.id && !all.some((d) => d.id === mic.wanted.id)) {
            this.mics.appendChild(h('p.warn', null, `"${mic.wanted.name}" is not connected.`));
        }
        if (!all.length) this.mics.appendChild(h('p.warn', null, 'No microphone was found.'));
    }

    pickMic(device) {
        this.o.mic.choose(device);
        settings.micId = device ? device.id : '';
        settings.micName = device ? device.name : '';
        this.showMics();
    }

    // ---- output --------------------------------------------------------------

    async showOuts() {
        const all = await outputs();
        if (!this.shown) return;
        clear(this.outs).appendChild(h('h3', null, 'You hear the others through'));
        const add = (id, name) => {
            const row = h('button.pick', { onclick: () => {
                settings.outId = id;
                settings.outName = id ? name : '';
                this.o.changed('output');
                this.showOuts();
            } }, h('i'), h('span', null, name));
            row.classList.toggle('chosen', settings.outId === id);
            this.outs.appendChild(row);
        };
        add('', 'The one my computer uses');
        for (const d of all) add(d.id, d.name);
        if (settings.outId && !all.some((d) => d.id === settings.outId)) {
            this.outs.appendChild(h('p.warn', null, `"${settings.outName}" is not connected.`));
        }
        this.outs.appendChild(this.toggle('echo', 'Take out the echo of my speakers',
            'Keeps the others from hearing themselves come back'));
    }

    // ---- behaviour -----------------------------------------------------------

    toggle(key, title, more) {
        const box = h('input', { type: 'checkbox', checked: settings[key] });
        box.addEventListener('change', () => {
            settings[key] = box.checked;
            this.o.changed(key);
        });
        return h('label.line', null, h('span', null, title, h('small', null, more)), box);
    }

    choice(key, title, more, options) {
        const select = h('select', null, options.map(([value, name]) => h('option', { value }, name || value)));
        select.value = settings[key];
        select.addEventListener('change', () => {
            settings[key] = select.value;
            this.o.changed(key);
        });
        return h('label.line', null, h('span', null, title, h('small', null, more)), select);
    }

    behaviour() {
        return h('div.group', null, h('h3', null, 'When you talk'),
            this.choice('start', 'Microphone', 'Holding Space here always works too',
                [['on', 'On at once'], ['key', 'Only while I hold a key']]),
            bro.window.hotkeyRouting === 'none' ? null
                : this.choice('key', 'Key in any window', 'Turns the microphone on and off while you talk', KEYS),
            this.toggle('quiet', 'Leave out noise between words', 'Fans, keyboards, the room'));
    }

    // ---- camera --------------------------------------------------------------

    async showCams(group) {
        const all = await Camera.list();
        if (!this.shown || all.length < 2) return;
        const select = h('select', null, all.map((d) => h('option', { value: d.id }, d.name)));
        select.value = all.some((d) => d.id === settings.cameraId) ? settings.cameraId : all[0].id;
        select.addEventListener('change', () => { settings.cameraId = select.value; });
        group.append(h('h3', null, 'Camera, when you turn it on'), select);
    }
}
