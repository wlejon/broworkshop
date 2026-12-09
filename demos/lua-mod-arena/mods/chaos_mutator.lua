-- chaos_mutator.lua
-- Dual orbiting gravity wells + vortex bursts slinging drones.
-- User clicks anchor well #1 directly to arena.pulse on the shared heap.

local sqrt, cos, sin = math.sqrt, math.cos, math.sin
local hazard_cursor = 2

local vortex_fiber = coroutine.create(function()
    local polarity = 1
    while true do
        arena.boss.phase = polarity > 0 and "vortex_pull" or "vortex_burst"
        for k = 1, 75 do
            local dt = coroutine.yield(k / 75)
            local cx, cy = arena.width * 0.5, arena.height * 0.5
            local a = arena.time * 1.4
            local tx = cx + cos(a) * arena.width * 0.16
            local ty = cy + sin(a * 2.0) * arena.height * 0.14
            arena.boss.vx = (tx - arena.boss.x) * 3.5
            arena.boss.vy = (ty - arena.boss.y) * 3.5
            arena.boss.angle = arena.boss.angle + dt * 7.5 * polarity
            arena.boss.charge = k / 75
        end
        local h = arena.hazards[hazard_cursor]
        hazard_cursor = 2 + ((hazard_cursor - 1) % (arena.hazardCount - 2))
        h.x, h.y = arena.boss.x, arena.boss.y
        h.radius, h.maxRadius, h.alpha = 20, 220, 1.0
        h.kind = polarity > 0 and "well" or "shockwave"
        h.active = 1
        polarity = -polarity
    end
end)

function step_arena(dt)
    local muts = 0
    local ok, prog = coroutine.resume(vortex_fiber, dt)
    arena.activeCoroutines = ok and 1 or 0
    if ok then
        arena.boss.phaseTimer = prog or 0
        muts = muts + 6
    end

    local cx, cy, t = arena.width * 0.5, arena.height * 0.5, arena.time
    local w1x = cx + cos(t * 0.9) * arena.width * 0.24
    local w1y = cy + sin(t * 0.9) * arena.height * 0.22
    if arena.pulse.active == 1 then
        w1x, w1y = arena.pulse.x, arena.pulse.y
    end
    local w2x = cx - cos(t * 0.9) * arena.width * 0.24
    local w2y = cy - sin(t * 0.9) * arena.height * 0.22

    local hw0, hw1 = arena.hazards[0], arena.hazards[1]
    hw0.x, hw0.y, hw0.radius, hw0.maxRadius = w1x, w1y, 44, 52
    hw0.alpha, hw0.kind, hw0.active = 0.78, "well", 1
    hw1.x, hw1.y, hw1.radius, hw1.maxRadius = w2x, w2y, 44, 52
    hw1.alpha, hw1.kind, hw1.active = 0.72, "well", 1
    muts = muts + 14

    local burst = (arena.boss.phase == "vortex_burst") and -1 or 1
    local n = arena.droneCount

    for i = 0, n - 1 do
        local d = arena.drones[i]
        local dx1, dy1 = w1x - d.x, w1y - d.y
        local r1 = sqrt(dx1 * dx1 + dy1 * dy1) + 24
        local pull1 = (26000 / (r1 * r1)) * 18
        local ax = (dx1 / r1) * pull1 * burst - (dy1 / r1) * 195
        local ay = (dy1 / r1) * pull1 * burst + (dx1 / r1) * 195

        local dx2, dy2 = w2x - d.x, w2y - d.y
        local r2 = sqrt(dx2 * dx2 + dy2 * dy2) + 24
        local pull2 = (26000 / (r2 * r2)) * 18
        ax = ax + (dx2 / r2) * pull2 * burst + (dy2 / r2) * 195
        ay = ay + (dy2 / r2) * pull2 * burst - (dx2 / r2) * 195

        d.vx = d.vx * 0.965 + ax * dt
        d.vy = d.vy * 0.965 + ay * dt
        d.role = (i % 2 == 0) and "vortex" or "sling"
        d.hue = (burst > 0) and (290 + (i % 6) * 8) or (18 + (i % 6) * 7)
        d.targetX = (i % 2 == 0) and w1x or w2x
        d.targetY = (i % 2 == 0) and w1y or w2y
        muts = muts + 6
    end

    arena.mutations = muts
    return muts
end
