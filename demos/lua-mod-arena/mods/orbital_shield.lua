-- orbital_shield.lua
-- 3 counter-rotating geometric shield rings + harmonic counter-pulses.
-- Re-centers the shield formation onto user-dropped arena.pulse beacons.

local cos, sin, pi = math.cos, math.sin, math.pi
local hazard_cursor = 0

local shield_fiber = coroutine.create(function()
    while true do
        arena.boss.phase = "aegis_lock"
        for k = 1, 90 do
            local dt = coroutine.yield(k / 90)
            local tx = arena.pulse.active == 1 and arena.pulse.x or arena.width * 0.5
            local ty = arena.pulse.active == 1 and arena.pulse.y or arena.height * 0.5
            arena.boss.vx = (tx - arena.boss.x) * 3.2
            arena.boss.vy = (ty - arena.boss.y) * 3.2
            arena.boss.angle = arena.boss.angle + dt * 2.4
            arena.boss.charge = k / 90
        end

        arena.boss.phase = "counter_pulse"
        local h = arena.hazards[hazard_cursor]
        hazard_cursor = (hazard_cursor + 1) % arena.hazardCount
        h.x, h.y = arena.boss.x, arena.boss.y
        h.radius, h.maxRadius, h.alpha = 18, 260, 1.0
        h.kind, h.active = "pulse", 1

        for k = 1, 35 do
            local dt = coroutine.yield(k / 35)
            arena.boss.angle = arena.boss.angle - dt * 6.0
            arena.boss.charge = 1.0 - (k / 35)
        end
    end
end)

function step_arena(dt)
    local muts = 0
    local ok, prog = coroutine.resume(shield_fiber, dt)
    arena.activeCoroutines = ok and 1 or 0
    if ok then
        arena.boss.phaseTimer = prog or 0
        muts = muts + 6
    end

    local cx, cy = arena.boss.x, arena.boss.y
    local n, t = arena.droneCount, arena.time
    local expand = (arena.boss.phase == "counter_pulse") and 34 or 0
    local perRing = math.max(1, math.floor(n / 3))

    for i = 0, n - 1 do
        local d = arena.drones[i]
        local ring = i % 3
        local dir = (ring == 1) and -1 or 1
        local baseR = (ring == 0 and 88) or (ring == 1 and 152) or 218
        local radius = baseR + expand + sin(t * 3.0 + i * 0.4) * 10
        local slot = math.floor(i / 3)
        local angle = t * (0.9 + ring * 0.25) * dir + (slot * 2 * pi / perRing)

        local tx = cx + cos(angle) * radius
        local ty = cy + sin(angle) * radius
        d.vx = d.vx * 0.86 + (tx - d.x) * 7.2 * dt
        d.vy = d.vy * 0.86 + (ty - d.y) * 7.2 * dt
        d.role = (ring == 0) and "aegis" or ((ring == 1) and "sentinel" or "outer")
        d.hue = (ring == 0) and 195 or ((ring == 1) and 255 or 168)
        d.targetX, d.targetY = tx, ty
        muts = muts + 6
    end

    arena.mutations = muts
    return muts
end
