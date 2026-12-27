// Shapes a keeper on a thread of its own, so that a floor begins without a wait.
import { makeHand, makeHead, traits } from '/app/keeper.js';
onmessage = ({ data: { floor, habits, great } }) => {
    const k = traits(floor, habits, great), head = makeHead(k), right = makeHand(k, 1), left = makeHand(k, -1);
    postMessage({ floor, k, body: head.body, eyes: head.light, right, left }, [head.body, head.light, right, left]);
};
