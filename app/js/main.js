import { createProject, createStore } from './state.js';
import { createEngine } from './audio/engine.js';
import { mountShell } from './ui/shell.js';
import { mountPattern } from './ui/pattern-view.js';
import { mountMix } from './ui/mix-view.js';

const store = createStore(createProject());
const engine = createEngine(store);
const shell = mountShell(document.getElementById('app'), store, engine);
mountPattern(shell.screen.querySelector('[data-view=pattern]'), store, engine);
mountMix(shell.screen.querySelector('[data-view=mix]'), store, engine);

window.loopStudio = { store, engine, shell };
