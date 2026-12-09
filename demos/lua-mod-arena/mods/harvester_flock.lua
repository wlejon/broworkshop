-- harvester_flock.lua
-- Boids flocking (separation, alignment, cohesion) + crystal harvesting.
-- Reacts immediately to user-dropped arena.pulse beacons on shared heap.

local sqrt, atan = math.sqrt, math.atan
local hazard_cursor = 0

local beacon_fiber = coroutine.create(function()
    local idx = 0
    while true do
        local cr = arena.crystals[idx % arena.crystalCount]
        arena.boss.phase = "beacon"
        for step = 1, 90 do
            local dt = coroutine.yield(step / 90)
            local tx = arena.pulse.active == 1 and arena.pulse.x or cr.x
            local ty = arena.pulse.active == 1 and arena.pulse.y or cr.y
            arena.boss.targetX, arena.boss.targetY = tx, ty
            arena.boss.vx = (tx - arena.boss.x) * 2.4
            arena.boss.vy = (ty - arena.boss.y) * 2.4
            arena.boss.angle = atan(arena.boss.vy, arena.boss.vx)
            arena.boss.charge = 0.35 + 0.45 * (step / 90)
        end
        local h = arena.hazards[hazard_cursor]
        hazard_cursor = (hazard_cursor + 1) % arena.hazardCount
        h.x, h.y = arena.boss.x, arena.boss.y
        h.radius, h.maxRadius, h.alpha = 14, 155, 0.9
        h.kind, h.active = "pulse", 1
        idx = idx + 1
    end
end)

function step_arena(dt)
    local muts = 0
    local ok, prog = coroutine.resume(beacon_fiber, dt)
    arena.activeCoroutines = ok and 1 or 0
    if ok then
        arena.boss.phaseTimer = prog or 0
        muts = muts + 6
    end

    local n, cn = arena.droneCount, arena.crystalCount
    local hasPulse = arena.pulse.active == 1
    local px, py = arena.pulse.x, arena.pulse.y

    for i = 0, n - 1 do
        local d = arena.drones[i]
        local bestX, bestY = arena.boss.x, arena.boss.y

        if hasPulse then
            bestX, bestY = px, py
        else
            local bestD2 = 1e12
            for c = 0, cn - 1 do
                local cr = arena.crystals[c]
                if cr.active == 1 then
                    local dx, dy = cr.x - d.x, cr.y - d.y
                    local d2 = dx * dx + dy * dy
                    if d2 < bestD2 then
                        bestD2 = d2
                        bestX, bestY = cr.x, cr.y
                    end
                end
            end
        end

        local sepX, sepY, aliX, aliY, cohX, cohY = 0, 0, 0, 0, 0, 0
        local count = 0
        for j = 0, n - 1, 2 do
            if j ~= i then
                local o = arena.drones[j]
                local dx, dy = d.x - o.x, d.y - o.y
                local d2 = dx * dx + dy * dy
                if d2 > 1 and d2 < 3600 then
                    local inv = 1 / sqrt(d2)
                    if d2 < 900 then
                        local w = 30 - sqrt(d2)
                        sepX = sepX + dx * inv * w
                        sepY = sepY + dy * inv * w
                    end
                    aliX = aliX + o.vx
                    aliY = aliY + o.vy
                    cohX = cohX + o.x
                    cohY = cohY + o.y
                    count = count + 1
                end
            end
        end

        local fx, fy = 0, 0
        if count > 0 then
            fx = sepX * 9.5 + (aliX / count - d.vx) * 1.4
            fx = fx + (cohX / count - d.x) * 0.9
            fy = sepY * 9.5 + (aliY / count - d.vy) * 1.4
            fy = fy + (cohY / count - d.y) * 0.9
        end

        local gx, gy = bestX - d.x, bestY - d.y
        local gd = sqrt(gx * gx + gy * gy) + 0.001
        local pull = hasPulse and 380 or 290
        fx = fx + (gx / gd) * pull
        fy = fy + (gy / gd) * pull

        d.vx = d.vx * 0.95 + fx * dt
        d.vy = d.vy * 0.95 + fy * dt
        d.role = hasPulse and "surge" or "harvester"
        d.hue = hasPulse and 52 or (152 + (i % 5) * 8)
        d.targetX, d.targetY = bestX, bestY
        muts = muts + 6
    end

    arena.mutations = muts
    return muts
end
