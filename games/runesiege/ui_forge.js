// ui_forge.js — Live Overlapping Character Part Forge, Reflex Synthesizer,
// SMT Budget Repair, & Brass-JIT Compiled Function Inspector.
//
// Lets the player edit Chassis, Core, Attributes, 6 Wired Part Assemblies
// (Q/W/E/R + P1/P2 Passives), Open-Vocab Status Tags, Looted Boss Relics, and
// Direct-Part `LMReflexModel` synthesis live mid-match without leaving the lane.

import {
    CHASSIS_PARTS,
    CORE_PARTS,
    TRIGGER_PARTS,
    CARRIER_PARTS,
    MODIFIER_PARTS,
    EFFECTOR_PARTS,
    STARTER_BUILDS,
} from '/app/parts.js';

function fillSelect(sel, dict, currentId) {
    if (!sel) return;
    if (sel.options.length === 0) {
        for (const k of Object.keys(dict)) {
            const opt = document.createElement('option');
            opt.value = k;
            opt.textContent = dict[k].label;
            sel.appendChild(opt);
        }
    }
    if (currentId && dict[currentId]) sel.value = currentId;
}

export function createForgeUI(callbacks) {
    let selectedSlot = 0;
    let open = false;
    let wired = false;

    const el = {};

    function cacheEls() {
        const ids = [
            'forge-drawer', 'btn-toggle-forge', 'btn-close-forge',
            'sel-preset', 'sel-chassis', 'sel-core',
            'meter-reactor', 'meter-flux', 'badge-smt', 'badge-proof',
            'btn-up-might', 'btn-up-mind', 'btn-up-vit', 'btn-up-haste',
            'slot-tabs', 'sel-trigger', 'sel-carrier', 'sel-modifier', 'sel-effector', 'sel-secondary',
            'in-slot-tag', 'in-slot-pwr', 'val-slot-pwr', 'in-slot-rad', 'val-slot-rad',
            'slot-summary-line', 'btn-smt-repair', 'btn-save-subpart', 'saved-contracts-row',
            'relic-drops-row',
            'in-reflex-intent', 'btn-reflex-synth', 'btn-reflex-teach', 'btn-reflex-train',
            'reflex-status-line', 'jit-code-preview',
            'skill-bar', 'wave-banner', 'toast-line',
        ];
        for (const id of ids) el[id] = document.getElementById(id);
    }

    function stopGameKeys(inputEl) {
        if (!inputEl) return;
        inputEl.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') e.stopPropagation();
        });
        inputEl.addEventListener('keyup', (e) => e.stopPropagation());
    }

    function wireOnce() {
        if (wired) return;
        wired = true;
        cacheEls();

        fillSelect(el['sel-preset'], {
            cinder_vanguard: { label: STARTER_BUILDS.cinder_vanguard.name },
            soulbrand_strider: { label: STARTER_BUILDS.soulbrand_strider.name },
            chrono_artificer: { label: STARTER_BUILDS.chrono_artificer.name },
        }, 'cinder_vanguard');
        fillSelect(el['sel-chassis'], CHASSIS_PARTS);
        fillSelect(el['sel-core'], CORE_PARTS);
        fillSelect(el['sel-trigger'], TRIGGER_PARTS);
        fillSelect(el['sel-carrier'], CARRIER_PARTS);
        fillSelect(el['sel-modifier'], MODIFIER_PARTS);
        const primaryEffectors = {};
        for (const [k, v] of Object.entries(EFFECTOR_PARTS)) {
            if (k !== 'eff_none') primaryEffectors[k] = v;
        }
        fillSelect(el['sel-effector'], primaryEffectors);
        fillSelect(el['sel-secondary'], EFFECTOR_PARTS);

        stopGameKeys(el['in-slot-tag']);
        stopGameKeys(el['in-reflex-intent']);

        if (el['btn-toggle-forge']) {
            el['btn-toggle-forge'].addEventListener('click', () => setOpen(!open));
        }
        if (el['btn-close-forge']) {
            el['btn-close-forge'].addEventListener('click', () => setOpen(false));
        }

        el['sel-preset'].addEventListener('change', () => {
            callbacks.onSwitchPreset(el['sel-preset'].value);
        });
        el['sel-chassis'].addEventListener('change', () => {
            callbacks.onChangeChassisCore(el['sel-chassis'].value, null);
        });
        el['sel-core'].addEventListener('change', () => {
            callbacks.onChangeChassisCore(null, el['sel-core'].value);
        });

        el['btn-up-might'].addEventListener('click', () => callbacks.onUpgradeAttr('might'));
        el['btn-up-mind'].addEventListener('click', () => callbacks.onUpgradeAttr('mind'));
        el['btn-up-vit'].addEventListener('click', () => callbacks.onUpgradeAttr('vitality'));
        el['btn-up-haste'].addEventListener('click', () => callbacks.onUpgradeAttr('haste'));

        const pushPartEdit = () => {
            callbacks.onEditSlot(selectedSlot, {
                trigger: el['sel-trigger'].value,
                carrier: el['sel-carrier'].value,
                modifier: el['sel-modifier'].value,
                effector: el['sel-effector'].value,
                secondary: el['sel-secondary'].value,
                tag: el['in-slot-tag'].value.trim() || 'CinderMark',
                powerScalePct: parseInt(el['in-slot-pwr'].value, 10) || 100,
                radiusDm: parseInt(el['in-slot-rad'].value, 10) || 28,
            });
        };

        for (const k of ['sel-trigger', 'sel-carrier', 'sel-modifier', 'sel-effector', 'sel-secondary']) {
            el[k].addEventListener('change', pushPartEdit);
        }
        el['in-slot-tag'].addEventListener('change', pushPartEdit);
        el['in-slot-pwr'].addEventListener('input', () => {
            el['val-slot-pwr'].textContent = el['in-slot-pwr'].value + '%';
            pushPartEdit();
        });
        el['in-slot-rad'].addEventListener('input', () => {
            el['val-slot-rad'].textContent = (parseInt(el['in-slot-rad'].value, 10) / 10).toFixed(1) + 'm';
            pushPartEdit();
        });

        el['btn-smt-repair'].addEventListener('click', () => callbacks.onSmtRepair());
        el['btn-save-subpart'].addEventListener('click', () => callbacks.onSaveContract(selectedSlot));

        // Preset intent chips for quick Reflex direct-Part synthesis
        const chips = document.querySelectorAll('[data-reflex-chip]');
        for (let i = 0; i < chips.length; i++) {
            chips[i].addEventListener('click', () => {
                el['in-reflex-intent'].value = chips[i].getAttribute('data-reflex-chip') || '';
                callbacks.onReflexSynthesize(selectedSlot, el['in-reflex-intent'].value, el['in-slot-tag'].value);
            });
        }

        el['btn-reflex-synth'].addEventListener('click', () => {
            callbacks.onReflexSynthesize(selectedSlot, el['in-reflex-intent'].value, el['in-slot-tag'].value);
        });
        el['btn-reflex-teach'].addEventListener('click', () => {
            callbacks.onReflexTeach(selectedSlot, el['in-reflex-intent'].value);
        });
        el['btn-reflex-train'].addEventListener('click', () => {
            callbacks.onReflexTrain();
        });

        // Bottom active skill bar buttons (Q, W, E, R + Forge toggle)
        const skillBtns = document.querySelectorAll('[data-cast-slot]');
        for (let i = 0; i < skillBtns.length; i++) {
            const idx = parseInt(skillBtns[i].getAttribute('data-cast-slot'), 10);
            skillBtns[i].addEventListener('click', () => callbacks.onCastSlot(idx));
        }
    }

    function setOpen(next) {
        wireOnce();
        open = !!next;
        if (el['forge-drawer']) {
            el['forge-drawer'].hidden = !open;
            el['forge-drawer'].style.display = open ? '' : 'none';
        }
        if (el['btn-toggle-forge']) {
            el['btn-toggle-forge'].textContent = open ? 'Close Forge [F]' : 'Part Forge [F]';
        }
    }

    function showToast(msg) {
        wireOnce();
        if (el['toast-line']) el['toast-line'].textContent = msg;
    }

    function selectSlot(idx, sim) {
        selectedSlot = Math.max(0, Math.min(5, idx | 0));
        if (sim) renderForge(sim, callbacks.getReflexMetrics());
    }

    function renderForge(sim, reflexMetrics) {
        wireOnce();
        const st = sim.state;
        const comp = st.compiled;
        if (!comp) return;

        // Always update bottom QWER skill bar + wave banner
        if (el['wave-banner']) {
            const hero = st.hero;
            const hpTxt = hero.respawnTimer > 0
                ? `Respawning ${hero.respawnTimer.toFixed(1)}s`
                : `HP ${Math.round(hero.hp)}/${hero.maxHp}` + (hero.shield > 1 ? ` (+${Math.round(hero.shield)})` : '');
            const manaTxt = `MP ${Math.round(hero.mana)}/${hero.maxMana}`;
            el['wave-banner'].textContent = `${st.lastWaveBanner}  ·  Lv.${hero.level}  ·  ${hpTxt}  ·  ${manaTxt}`;
        }

        for (let i = 0; i < 4; i++) {
            const rep = comp.slotReports[i];
            const btn = document.getElementById('skill-btn-' + i);
            const sub = document.getElementById('skill-sub-' + i);
            if (!btn || !rep) continue;
            const cd = st.hero.slotCds[i];
            const ready = cd <= 0.05 && st.hero.mana >= rep.manaCost && rep.valid;
            btn.classList.toggle('on-cd', !ready);
            if (sub) {
                sub.textContent = cd > 0.05
                    ? `${cd.toFixed(1)}s`
                    : `${rep.manaCost} MP · [${rep.tag.slice(0, 14)}]`;
            }
        }

        if (!open) return;

        el['sel-chassis'].value = st.build.chassis;
        el['sel-core'].value = st.build.core;

        el['meter-reactor'].textContent = `Reactor ${comp.totalPower} / ${comp.reactorCap} MW`;
        el['meter-flux'].textContent = `Peak Flux Cap ${comp.stats.fluxMax}`;
        el['badge-smt'].textContent = comp.allValid ? 'SMT VALID' : 'SMT OVERLOAD';
        el['badge-smt'].className = 'forge-badge ' + (comp.allValid ? 'ok' : 'warn');
        el['badge-proof'].textContent = comp.proof && comp.proof.proven ? 'MIR PROVEN' : 'VERIFIED';

        el['btn-up-might'].textContent = `Might ${comp.stats.might} (+45E)`;
        el['btn-up-mind'].textContent = `Mind ${comp.stats.mind} (+45E)`;
        el['btn-up-vit'].textContent = `Vit ${comp.stats.vitality} (+45E)`;
        el['btn-up-haste'].textContent = `Haste ${comp.stats.haste} (+45E)`;

        // Render 6 Slot Selector Tabs (Q, W, E, R, P1, P2)
        const tabsHost = el['slot-tabs'];
        if (tabsHost.children.length !== st.build.slots.length) {
            tabsHost.innerHTML = '';
            for (let i = 0; i < st.build.slots.length; i++) {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'slot-tab';
                b.id = 'forge-tab-' + i;
                b.addEventListener('click', () => selectSlot(i, sim));
                tabsHost.appendChild(b);
            }
        }
        for (let i = 0; i < st.build.slots.length; i++) {
            const rep = comp.slotReports[i];
            const tab = tabsHost.children[i];
            tab.textContent = `${rep.slot} (${rep.slotPower})`;
            tab.className = 'slot-tab' + (i === selectedSlot ? ' active' : '') + (rep.valid ? '' : ' fault');
        }

        const slot = st.build.slots[selectedSlot];
        const rep = comp.slotReports[selectedSlot];
        if (slot && rep) {
            el['sel-trigger'].value = slot.trigger;
            el['sel-carrier'].value = slot.carrier;
            el['sel-modifier'].value = slot.modifier;
            el['sel-effector'].value = slot.effector;
            el['sel-secondary'].value = slot.secondary || 'eff_none';
            if (document.activeElement !== el['in-slot-tag']) {
                el['in-slot-tag'].value = slot.tag || 'CinderMark';
            }
            el['in-slot-pwr'].value = String(rep.smtCfg.powerScalePct);
            el['val-slot-pwr'].textContent = rep.smtCfg.powerScalePct + '%';
            el['in-slot-rad'].value = String(rep.smtCfg.radiusDm);
            el['val-slot-rad'].textContent = (rep.smtCfg.radiusDm / 10).toFixed(1) + 'm';
            el['slot-summary-line'].textContent =
                `Power ${rep.slotPower} · Flux ${rep.fluxCost}/${comp.stats.fluxMax} · ` +
                `CD ${rep.cdSec}s · Mana ${rep.manaCost} · ${rep.valid ? 'Feasible' : 'Needs SMT Repair'}`;
        }

        // Saved Composite Part Contracts
        const savedHost = el['saved-contracts-row'];
        savedHost.innerHTML = '';
        for (const c of st.savedContracts) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'mini-chip contract';
            b.textContent = `Stamp ${c.label}`;
            b.addEventListener('click', () => callbacks.onApplySavedContract(selectedSlot, c));
            savedHost.appendChild(b);
        }

        // Looted Dungeon Boss Relic Assemblies
        const relicHost = el['relic-drops-row'];
        relicHost.innerHTML = '';
        for (const r of st.droppedRelics) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'mini-chip relic';
            b.textContent = `Socket ${r.title.replace('Relic Assembly: ', '')}`;
            b.addEventListener('click', () => callbacks.onSocketRelic(r.id, selectedSlot));
            relicHost.appendChild(b);
        }

        // Reflex Micro-Model Status & Compiled JS -> Brass-JIT Preview
        if (reflexMetrics) {
            el['reflex-status-line'].textContent = reflexMetrics.available
                ? `Reflex GPU (${reflexMetrics.trainedSteps} steps · loss -${reflexMetrics.lossDropPct}% · ` +
                  `decode ${reflexMetrics.lastDecodeMs}ms · SMT masks ${reflexMetrics.smtMaskedCount})`
                : 'Reflex Mode: Deterministic Part Matcher (--no-gpu fallback)';
        }

        if (el['jit-code-preview']) {
            const slotSrc = comp.slotSources && comp.slotSources[selectedSlot];
            el['jit-code-preview'].textContent = slotSrc
                ? `// topo: ${rep.topoKey} -> Bronze -> Brass SSA MIR\n` + slotSrc.replace("'use strict';\n", '').trim()
                : comp.source.slice(0, 360);
        }
    }

    return {
        wireOnce,
        setOpen,
        get isOpen() { return open; },
        get selectedSlot() { return selectedSlot; },
        selectSlot,
        renderForge,
        showToast,
    };
}
