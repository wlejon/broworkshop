// Carves the masks beside the page, one after another.
import { MAKERS } from '/app/figures.js';
MAKERS.forEach((make, kind) => { const mesh = make(); postMessage({ kind, mesh }, [mesh]); });
