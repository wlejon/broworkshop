// tools/shader-lab/editor.js — the source pane: examples, Run, and the error
// under the source while it does not compile.
import { PRESETS } from './presets.js';

export class ShaderEditor {
    /** onCompile(code, exampleKey) -> { success, error? } */
    constructor(domElements, onCompile) {
        this.dom = domElements;
        this.onCompile = onCompile;

        this.dom.presetSelect.addEventListener('change', () => this.loadPreset(this.dom.presetSelect.value));
        this.dom.formatBtn.addEventListener('click', () => this.loadPreset(this.currentPresetKey));
        this.dom.compileBtn.addEventListener('click', () => this.triggerCompile());
        window.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                e.preventDefault();
                this.triggerCompile();
            }
        });
        this.loadPreset('raymarch');
    }

    loadPreset(key) {
        this.currentPresetKey = key;
        this.dom.shaderCode.value = PRESETS[key];
        this.dom.shaderCode.setSelectionRange(0, 0);
        this.dom.shaderCode.scrollTop = 0;
        this.triggerCompile();
    }

    triggerCompile() {
        const res = this.onCompile(this.dom.shaderCode.value, this.currentPresetKey);
        this.dom.logOutput.hidden = res.success;
        this.dom.logOutput.textContent = res.success ? '' : res.error;
    }
}
