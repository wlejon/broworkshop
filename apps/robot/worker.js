// apps/robot/worker.js: tasks off the page's thread, for desk.js. { id, arm, things, q, task } for an arm's, { id, arms, things, task } for two, { id, world, ... } for a cart's.

import { Arm } from '/lib/robot/index.js';
import { pairWork } from './pair.js';
import { armWork, cartWork } from './work.js';

self.onmessage = ({ data }) => {
    const { id } = data;
    try {
        self.postMessage({ id, take: data.arms ? pairWork({ ...data, arms: data.arms.map((a) => new Arm(a)) }) : data.arm ? armWork({ ...data, arm: new Arm(data.arm) }) : cartWork(data, (frame) => self.postMessage({ id, frame })) });
    } catch (e) { self.postMessage({ id, error: String((e && e.message) || e) }); }
};
