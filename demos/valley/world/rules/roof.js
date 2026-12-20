// The sky of the chamber: there is weather in it only while it is asked for,
// and then at once, so that what is made there can be seen in it. Its numbers
// are those of sky.js.

const COMES = 4;    // s it takes to come and go
const DRIES = 20;   // s the floor takes to dry, and snow to go

const toward = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

export default {
    begin(world) {
        world.sky = { grey: 0, rain: 0, pour: 0, wet: 0, snow: 0, cold: 0, lying: 0, asked: null, ...world.sky };
    },
    step(world, dt) {
        const { sky } = world;
        if (sky.asked && world.time > sky.asked.until) sky.asked = null;
        const fall = sky.asked?.fall, go = (k, on, s) => { sky[k] = toward(sky[k], on ? 1 : 0, dt / s); };
        go('grey', fall === 'snow' || fall === 'rain', COMES);
        go('rain', fall === 'rain', COMES);
        go('snow', fall === 'snow', COMES);
        go('cold', fall === 'snow', COMES);
        go('wet', fall === 'rain', fall === 'rain' ? COMES : DRIES);
        go('lying', fall === 'snow', DRIES);
    },
    pass(world, seconds) { this.step(world, seconds); },
};
