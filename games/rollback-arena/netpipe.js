// netpipe.js — Live Dual-Peer Rollback Netplay + Interactive Network Pipe.
//
// Runs TWO independent RollbackSession instances (Peer A = P1, Peer B = P2),
// each owning its own isolated Box3D World and binary snapshot ring.
// Packets travel across an adjustable simulated network pipe (latency, jitter,
// 8-frame lag spike injection, and deliberate state tamper for DESYNC alarm).

import { createRollbackNetplay } from '/lib/arcade/netplay.js';
import {
    SNAPSHOT_BYTES,
    computeBotInput,
    createSimState,
    deserializeSimState,
    destroySimState,
    serializeSimState,
    stepSimTick,
} from '/app/sim.js';

export const RING_LEN = 64;

export function createDualPeerNetplay(opts) {
    const o = opts || {};
    const dynamics = o.dynamics || bro.dynamics;

    let latencyMs = o.latencyMs != null ? o.latencyMs : 50;
    let jitterMs = o.jitterMs != null ? o.jitterMs : 12;
    let mode = o.mode || '1p'; // '1p' (vs deterministic bot) | '2p' (local 2P)

    let peerA = null;
    let peerB = null;
    let queueAtoB = [];
    let queueBtoA = [];
    let lagSpikeHold = 0;       // frames remaining to hold B->A packets
    let heldSpikePackets = [];
    let tampered = false;
    let desyncAlarm = false;
    let lastConfirmedFrame = 0;
    let lastHashA = '';
    let lastHashB = '';
    let recentRollbackFlash = 0;

    // 64-frame ring timeline records: { frame, status, resim }
    // status: 'empty' | 'confirmed' | 'predicted' | 'rollback' | 'desync'
    const timeline = new Array(RING_LEN);
    for (let i = 0; i < RING_LEN; i++) {
        timeline[i] = { frame: -1, status: 'empty', resim: 0 };
    }

    function markTimeline(frame, status, resim) {
        if (frame < 0) return;
        const slot = timeline[frame % RING_LEN];
        slot.frame = frame;
        slot.status = status;
        slot.resim = resim || 0;
    }

    function makePeer(localPlayerId, outQueue) {
        const sim = createSimState(dynamics);
        return createRollbackNetplay({
            tick: stepSimTick,
            playerCount: 2,
            localPlayerId,
            maxRollbackFrames: RING_LEN,
            stateSize: SNAPSHOT_BYTES,
            initialState: sim,
            serializeState: serializeSimState,
            deserializeState: deserializeSimState,
            sendInput: (pkt) => {
                // Deterministic pseudo-jitter from frame index (never wall clock)
                const baseFrames = Math.round(latencyMs / 16.6667);
                const maxJitter = Math.round(jitterMs / 16.6667);
                const jHash = ((pkt.frame * 2654435761) >>> 24) & 255;
                const jOff = maxJitter > 0 ? (jHash % (maxJitter + 1)) : 0;
                const deliverAt = pkt.frame + Math.max(0, baseFrames + jOff);
                outQueue.push({ pkt, deliverAt });
            },
        });
    }

    function destroyPeers() {
        if (peerA && peerA.state) destroySimState(peerA.state);
        if (peerB && peerB.state) destroySimState(peerB.state);
        peerA = null;
        peerB = null;
    }

    function reset() {
        destroyPeers();
        queueAtoB = [];
        queueBtoA = [];
        heldSpikePackets = [];
        lagSpikeHold = 0;
        tampered = false;
        desyncAlarm = false;
        lastConfirmedFrame = 0;
        recentRollbackFlash = 0;

        for (let i = 0; i < RING_LEN; i++) {
            timeline[i] = { frame: -1, status: 'empty', resim: 0 };
        }

        peerA = makePeer(0, queueAtoB);
        peerB = makePeer(1, queueBtoA);
        lastHashA = peerA.checksumHex;
        lastHashB = peerB.checksumHex;
    }

    reset();

    function deliverDuePackets(curFrame) {
        // Deliver A -> B packets
        const nextAtoB = [];
        for (let i = 0; i < queueAtoB.length; i++) {
            const item = queueAtoB[i];
            if (item.deliverAt <= curFrame) {
                peerB.onRemotePacket({
                    type: 'rollback_input',
                    frame: item.pkt.frame,
                    playerId: item.pkt.playerId,
                    input: item.pkt.input,
                });
            } else {
                nextAtoB.push(item);
            }
        }
        queueAtoB = nextAtoB;

        // Deliver B -> A packets (or hold them during an injected lag spike!)
        if (lagSpikeHold > 0) {
            lagSpikeHold--;
            const keep = [];
            for (let i = 0; i < queueBtoA.length; i++) {
                const item = queueBtoA[i];
                if (item.deliverAt <= curFrame) heldSpikePackets.push(item);
                else keep.push(item);
            }
            queueBtoA = keep;
            return;
        }

        // Flush any held lag-spike burst first, then due packets
        const toDeliver = [];
        if (heldSpikePackets.length > 0) {
            for (let i = 0; i < heldSpikePackets.length; i++) toDeliver.push(heldSpikePackets[i]);
            heldSpikePackets = [];
        }
        const nextBtoA = [];
        for (let i = 0; i < queueBtoA.length; i++) {
            const item = queueBtoA[i];
            if (item.deliverAt <= curFrame) toDeliver.push(item);
            else nextBtoA.push(item);
        }
        queueBtoA = nextBtoA;

        for (let i = 0; i < toDeliver.length; i++) {
            const pkt = toDeliver[i].pkt;
            const res = peerA.onRemotePacket({
                type: 'rollback_input',
                frame: pkt.frame,
                playerId: pkt.playerId,
                input: pkt.input,
            });
            if (res && res.rolledBack) {
                recentRollbackFlash = 24;
                const startF = pkt.frame;
                const endF = peerA.currentFrame;
                for (let f = startF; f <= endF; f++) {
                    markTimeline(f, desyncAlarm ? 'desync' : 'rollback', res.framesResimulated);
                }
            } else {
                markTimeline(pkt.frame + 1, desyncAlarm ? 'desync' : 'confirmed', 0);
            }
            if (pkt.frame + 1 > lastConfirmedFrame) {
                lastConfirmedFrame = pkt.frame + 1;
            }
        }
    }

    function stepFrame(p1Input, p2InputOverride) {
        if (!peerA || !peerB) return null;
        if (recentRollbackFlash > 0) recentRollbackFlash--;

        const p1Mask = p1Input | 0;
        const p2Mask = p2InputOverride !== undefined && p2InputOverride !== null
            ? (p2InputOverride | 0)
            : computeBotInput(peerB.state, 1);

        const f = peerA.currentFrame;
        const advA = peerA.stepLocal(p1Mask);
        peerB.stepLocal(p2Mask);

        // Mark newly stepped frame as predicted if latency or spike is active
        const hasDelay = latencyMs > 8 || jitterMs > 8 || lagSpikeHold > 0;
        markTimeline(f + 1, desyncAlarm ? 'desync' : (hasDelay ? 'predicted' : 'confirmed'), 0);

        deliverDuePackets(f);

        // Verify confirmed lockstep frame hashes across both independent peers
        const checkFrame = Math.min(lastConfirmedFrame, peerA.currentFrame, peerB.currentFrame);
        if (checkFrame > 0) {
            const hA = peerA.session.stateHash(checkFrame);
            const hB = peerB.session.stateHash(checkFrame);
            if (hA && hB) {
                lastHashA = hA;
                lastHashB = hB;
                if (hA !== hB) {
                    desyncAlarm = true;
                    markTimeline(checkFrame, 'desync', 0);
                }
            }
        } else {
            lastHashA = peerA.checksumHex;
            lastHashB = peerB.checksumHex;
        }

        // If deliberately tampered, verify live current frame hash too so alarm triggers immediately
        if (tampered) {
            const liveA = peerA.checksumHex;
            const liveB = peerB.checksumHex;
            lastHashA = liveA;
            lastHashB = liveB;
            if (liveA !== liveB) {
                desyncAlarm = true;
                markTimeline(peerA.currentFrame, 'desync', 0);
            }
        }

        return advA;
    }

    function injectLagSpike(framesCount) {
        const n = framesCount != null ? (framesCount | 0) : 8;
        lagSpikeHold = Math.max(lagSpikeHold, Math.max(2, Math.min(24, n)));
    }

    function tamperPeerState() {
        if (!peerA || !peerA.state || !peerA.state.world) return;
        const body = peerA.state.players[0];
        const p = peerA.state.world.pose(body);
        // Deliberately nudge Peer A's P1 body outside rollback inputs to prove desync detection
        peerA.state.world.setPose(body, [p[0] + 0.42, p[1] + 0.15, p[2] - 0.28, p[3], p[4], p[5], p[6]]);
        tampered = true;
        lastHashA = peerA.checksumHex;
        lastHashB = peerB.checksumHex;
        if (lastHashA !== lastHashB) {
            desyncAlarm = true;
            markTimeline(peerA.currentFrame, 'desync', 0);
        }
    }

    function getStats() {
        const stA = peerA ? peerA.session.getStats() : null;
        const stB = peerB ? peerB.session.getStats() : null;
        return {
            frame: peerA ? peerA.currentFrame : 0,
            confirmedFrame: lastConfirmedFrame,
            latencyMs,
            jitterMs,
            mode,
            lagSpikeHold,
            inFlightPackets: queueAtoB.length + queueBtoA.length + heldSpikePackets.length,
            rollbackCount: (stA ? stA.rollbackCount : 0) + (stB ? stB.rollbackCount : 0),
            peerARollbacks: stA ? stA.rollbackCount : 0,
            totalFramesResimulated: (stA ? stA.totalFramesResimulated : 0) + (stB ? stB.totalFramesResimulated : 0),
            determinismLintPassed: !!(stA && stA.determinismLintPassed),
            certificateHash: (stA && stA.certificateHash) || '',
            hashA: lastHashA || (peerA ? peerA.checksumHex : ''),
            hashB: lastHashB || (peerB ? peerB.checksumHex : ''),
            desyncDetected: desyncAlarm || !!(stA && stA.desyncDetected) || !!(stB && stB.desyncDetected),
            tampered,
            recentRollbackFlash,
        };
    }

    return {
        get peerA() { return peerA; },
        get peerB() { return peerB; },
        get sim() { return peerA ? peerA.state : null; },
        get mode() { return mode; },
        setMode(m) { mode = m === '2p' ? '2p' : '1p'; },
        get latencyMs() { return latencyMs; },
        setLatencyMs(ms) { latencyMs = Math.max(0, Math.min(160, Number(ms) || 0)); },
        get jitterMs() { return jitterMs; },
        setJitterMs(ms) { jitterMs = Math.max(0, Math.min(40, Number(ms) || 0)); },
        timeline,
        stepFrame,
        injectLagSpike,
        tamperPeerState,
        reset,
        destroy: destroyPeers,
        getStats,
    };
}
