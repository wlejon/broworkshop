-- coroutine_boss.lua
-- 5-phase Lua 5.4 coroutine boss + escort swarm on the shared GC heap.
-- Reads arena.pulse directly when the user clicks the arena canvas.

local sqrt, cos, sin, atan, pi = math.sqrt, math.cos, math.sin, math.atan, math.pi
local hazard_cursor = 0
local orbit_angle = 0
local aimX, aimY = 360, 280
local burst_tick = 0

local function spawn_hazard(x, y, maxR, kind)
    local h = arena.hazards[hazard_cursor]
    hazard_cursor = (hazard_cursor + 1) % arena.hazardCount
    h.x, h.y = x, y
    h.radius, h.maxRadius = 12, maxR
    h.alpha, h.kind, h.active = 1.0, kind, 1
    return 7
end

local function wait_seconds(duration, on_tick)
    local elapsed = 0
    while elapsed < duration do
        local dt = coroutine.yield(elapsed / duration)
        elapsed = elapsed + dt
        if on_tick then on_tick(dt, elapsed, duration) end
    end
end

-- Hoisted phase callbacks (compiled once, zero per-cycle closure allocation)
local function tick_patrol(dt, elapsed)
    local cx, cy = arena.width * 0.5, arena.height * 0.5
    orbit_angle = orbit_angle + dt * 1.15
    local tx = cx + cos(orbit_angle) * arena.width * 0.27
    local ty = cy + sin(orbit_angle * 1.4) * arena.height * 0.24
    if arena.pulse.active == 1 then
        tx = tx * 0.45 + arena.pulse.x * 0.55
        ty = ty * 0.45 + arena.pulse.y * 0.55
    end
    arena.boss.vx = (tx - arena.boss.x) * 3.8
    arena.boss.vy = (ty - arena.boss.y) * 3.8
    arena.boss.angle = atan(arena.boss.vy, arena.boss.vx)
    arena.boss.charge = 0.2 + 0.15 * sin(elapsed * 5)
    arena.boss.targetX, arena.boss.targetY = tx, ty
end

local function tick_telegraph(dt, elapsed, dur)
    arena.boss.vx = arena.boss.vx * 0.86
    arena.boss.vy = arena.boss.vy * 0.86
    arena.boss.angle = atan(aimY - arena.boss.y, aimX - arena.boss.x)
    arena.boss.charge = elapsed / dur
end

local function tick_dash()
    arena.boss.charge = 1.0
end

local function tick_spiral(dt)
    arena.boss.vx = arena.boss.vx * 0.88
    arena.boss.vy = arena.boss.vy * 0.88
    arena.boss.angle = arena.boss.angle + dt * 9.5
    arena.boss.charge = 0.85
    burst_tick = burst_tick + dt
    if burst_tick >= 0.22 then
        burst_tick = 0
        local a = arena.boss.angle
        local sx = arena.boss.x + cos(a) * 56
        local sy = arena.boss.y + sin(a) * 56
        spawn_hazard(sx, sy, 120, "spiral")
    end
end

local function tick_recharge(dt, elapsed, dur)
    arena.boss.vx = (arena.width * 0.5 - arena.boss.x) * 1.4
    arena.boss.vy = (arena.height * 0.5 - arena.boss.y) * 1.4
    arena.boss.charge = 1.0 - (elapsed / dur)
end

-- Boss AI Fiber: patrol -> telegraph -> dash -> spiral_burst -> recharge
local boss_fiber = coroutine.create(function()
    while true do
        arena.boss.phase = "patrol"
        wait_seconds(2.0, tick_patrol)

        arena.boss.phase = "telegraph"
        if arena.pulse.active == 1 then
            aimX, aimY = arena.pulse.x, arena.pulse.y
        else
            local idx = math.floor(arena.time * 7) % arena.droneCount
            local best = arena.drones[idx]
            aimX, aimY = best.x, best.y
        end
        arena.boss.targetX, arena.boss.targetY = aimX, aimY
        wait_seconds(0.85, tick_telegraph)

        arena.boss.phase = "dash"
        local dx, dy = aimX - arena.boss.x, aimY - arena.boss.y
        local dist = sqrt(dx * dx + dy * dy) + 0.001
        arena.boss.vx = (dx / dist) * 580
        arena.boss.vy = (dy / dist) * 580
        arena.boss.angle = atan(dy, dx)
        spawn_hazard(arena.boss.x, arena.boss.y, 135, "shockwave")
        wait_seconds(0.55, tick_dash)
        spawn_hazard(arena.boss.x, arena.boss.y, 175, "shockwave")

        arena.boss.phase = "spiral_burst"
        burst_tick = 0
        wait_seconds(1.4, tick_spiral)

        arena.boss.phase = "recharge"
        wait_seconds(1.15, tick_recharge)
    end
end)

-- Escort swarm coordinator coroutine
local swarm_fiber = coroutine.create(function()
    while true do
        for _ = 1, 140 do coroutine.yield("escort") end
        for _ = 1, 120 do coroutine.yield("harvest") end
    end
end)

function step_arena(dt)
    local muts = 0
    local okB, prog = coroutine.resume(boss_fiber, dt)
    local okS, mode = coroutine.resume(swarm_fiber)
    if okB then
        arena.boss.phaseTimer = prog or 0
        muts = muts + 8
    end
    arena.activeCoroutines = (okB and 1 or 0) + (okS and 1 or 0)

    local bx, by = arena.boss.x, arena.boss.y
    local n, cn = arena.droneCount, arena.crystalCount
    local phase = arena.boss.phase
    local hasPulse = arena.pulse.active == 1
    local px, py = arena.pulse.x, arena.pulse.y

    for i = 0, n - 1 do
        local d = arena.drones[i]
        local tx, ty = bx, by

        if hasPulse and (i % 2 == 0) then
            local a = arena.time * 4.0 + i * 0.3
            tx, ty = px + cos(a) * 28, py + sin(a) * 28
            d.role = "beacon_rush"
            d.hue = 46
        elseif mode == "harvest" or (i % 3 == 0) then
            local cr = arena.crystals[i % cn]
            tx, ty = cr.x, cr.y
            d.role = "harvester"
            d.hue = 158
        else
            local ringA = arena.time * 1.9 + (i * (2 * pi / n))
            local ringR = (phase == "telegraph" or phase == "dash") and 140 or 96
            tx = bx + cos(ringA) * ringR
            ty = by + sin(ringA) * ringR
            d.role = "escort"
            d.hue = 205
        end

        local dx, dy = tx - d.x, ty - d.y
        local dist = sqrt(dx * dx + dy * dy) + 0.001
        local accel = hasPulse and 380 or ((phase == "dash") and 340 or 260)
        d.vx = d.vx * 0.94 + (dx / dist) * accel * dt
        d.vy = d.vy * 0.94 + (dy / dist) * accel * dt

        local bdx, bdy = d.x - bx, d.y - by
        local bdist = sqrt(bdx * bdx + bdy * bdy) + 0.001
        if phase == "spiral_burst" and bdist < 145 then
            d.vx = d.vx + (bdx / bdist) * 420 * dt
            d.vy = d.vy + (bdy / bdist) * 420 * dt
        end

        d.targetX, d.targetY = tx, ty
        muts = muts + 6
    end

    arena.mutations = muts
    return muts
end
