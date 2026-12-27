// Shapes a keeper on a thread of its own, so that a floor begins without a wait.
import { stones } from '/app/stories.js';
import { makeHand, makeHead, traits } from '/app/keeper.js';
onmessage = ({ data: { floor, habits, great, story, fears } }) => {
    if (story !== undefined) { const made = stones(story); postMessage({ story, ...made }, [...made.slabs, ...made.bricks]); return; }
    const k = traits(floor, habits, great, fears), head = makeHead(k), right = makeHand(k, 1), left = makeHand(k, -1);
    postMessage({ floor, k, body: head.body, eyes: head.light, right, left }, [head.body, head.light, right, left]);
};
