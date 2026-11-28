import { createProject, createStore } from './state.js';
import { createEngine } from './audio/engine.js';
import { mountShell } from './ui/shell.js';

const store = createStore(createProject());
const engine = createEngine(store);
const shell = mountShell(document.getElementById('app'), store, engine);

window.loopStudio = { store, engine, shell };
