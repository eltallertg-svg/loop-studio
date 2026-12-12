# Launchpad Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Launchpad to the desktop version: 4 banks of 16 pads you record into with the mic, edit, play (mouse, keys, MIDI) and sequence as normal loops.

**Architecture:** A new track type `'pads'` whose track object holds `banks` (4×16 pad objects) and whose cells are patterns `{name, len, hits}`. Pure logic lives in `js/desk/launchpad.js` (tested with node). The engine plays `hits` in `playStep`, like drums. A new view, `'pads'`, in `js/desk/ui/launchpad.js` follows the layout of the approved sketch (`app/boceto-launchpad.html`).

**Tech Stack:** Vanilla ES modules, raw Web Audio, `node --test` (run `npm test` inside `app/`).

**Spec:** `docs/superpowers/specs/2026-12-12-launchpad-design.md`

## Global Constraints

- UI text in Spanish. The look is dark graphite with amber and blue, Urbanist font, no emojis, no Novation branding.
- View name: **Launchpad**. Desktop only (`escritorio.html`); the phone PWA does not change.
- 4 banks (A–D) × 16 pads, a 16-step pattern, 16th-note quantisation.
- Mic recording stops on the second tap or after **8 s**. Auto-trim the start and end, then normalise.
- Tono: ±24 semitones.
- Keys: `Digit1-4, KeyQ-R, KeyA-F, KeyZ-V`, active only in the Launchpad view. Space stays play/stop.
- MIDI notes 36–51 → pads 0–15. In Notas mode, any note plays the selected pad's sound pitched.
- Bank A starts with 8 example sounds: Bombo, Caja, Charles, Palmada, Bajo, Pluck, Campana, Voz «aa». They are marked `gen` and regenerated on load, never saved as audio.
- Fields starting with `_` are never saved, as in the rest of the project.
- **Release steps:** `npm test` → `bash desktop/build.sh` → self-test → install in /Applications → commit on `escritorio` (message ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`) → ff-merge to `main` → push → republish `gh-pages` (subtree of `app`).

## Review Focus

1. **Tapping an empty pad, or a hit on an empty pad in a pattern:** silence, no error (Task 3 test `padVoice null for empty pad`).
2. **Mic permission denied, or a recording of pure silence:** a toast, and the pad is left unchanged (Task 5 test `isSilent`; a UI check in Task 5).
3. **Switching bank while playing:** the hits of every bank keep sounding, because each hit carries `b` (Task 1 test `hitsAt returns hits of all banks`).
4. **Old projects with no pads track, and pads projects with demo sounds:** they load, and the demo sounds come back (Task 4 tests).
5. **Deleting a pad that has hits in patterns:** its hits are removed from every cell of the track (Task 1 test `clearPadHits`).

---

### Task 1: Pure Launchpad model

**Files:**
- Create: `app/js/desk/launchpad.js`
- Modify: `app/js/desk/model.js` (`emptyLoop('pads')`, `addPadsTrack`)
- Test: `app/tests/desk-launchpad.test.js`

**Interfaces:**
- Produces:
  - `BANKS = 4`
  - `PADS = 16`
  - `PAD_KEYS` — array of 16 `KeyboardEvent.code` strings, in pad order
  - `newPad(o?) → {name:'Vacío', buf:null, c, start:0, end:1, pitch:0, vol:.8, atk:0, dec:.05, bright:1, rev:false, gate:false, ...o}`
  - `newBanks() → Pad[4][16]` — colours cycle through `['--kick','--snare','--hat','--perc','--bass','--synth','--blue','--amber']`
  - `emptyPattern() → {name:'Nuevo patrón', len:16, hits:[]}`
  - `toggleHit(cell, b, p, s, semis?) → boolean` (true when the hit now exists)
  - `addHit(cell, b, p, s, semis?)` (no duplicates for the same b, p, s and semis)
  - `hitsAt(cell, st) → Hit[]`
  - `clearPadHits(track, b, p)`
  - `notesLayout(key:{root,minor}) → number[16]` — semitones from the key's root. Bottom-left pad (index 12) = 0. Then upward through the major or natural-minor scale, row by row from the bottom: indices 12–15, 8–11, 4–7, 0–3. Starts one octave down: the first value is −12.
  - `midiToPad(m) → 0..15 | -1`
  - `quantize(posSteps, len=16) → step` — rounds to the nearest step, mod `len`.
  - `addPadsTrack(session, after) → track` in model.js, `{type:'pads', name:'Launchpad', banks:newBanks(), c:'--perc', vol:.75, sound:{rev:.1}}`, with `cells` filled with `null`, inserted after `after`.
  - `emptyLoop('pads')` returns `emptyPattern()`.

- [ ] **Step 1: Write the failing tests** in `tests/desk-launchpad.test.js`:
  - `newBanks has 4×16 empty pads` — `newBanks().length === 4`, `newBanks()[3].length === 16`, `newBanks()[0][0].buf === null`.
  - `toggleHit adds then removes` — the first call returns `true` and `hits.length === 1`; the second call returns `false` and `hits.length === 0`.
  - `hitsAt returns hits of all banks` — with hits `{b:0,p:1,s:4}` and `{b:2,p:5,s:4}`, `hitsAt(cell, 4).length === 2`.
  - `clearPadHits removes from every cell` — two cells with hits on `b:0,p:3` and on `b:0,p:4`; after `clearPadHits(t, 0, 3)` only the `p:4` hits remain.
  - `notesLayout La menor` — `notesLayout({root:9, minor:true})` gives `[12]=-12, [13]=-10, [14]=-9, [15]=-7, [8]=-5, [9]=-4, [10]=-2, [11]=0`.
  - `midiToPad` — 36→0, 51→15, 35→−1, 52→−1.
  - `quantize` — `quantize(3.4) === 3`, `quantize(15.6) === 0`, `quantize(-0.3) === 0`.
  - `addPadsTrack inserts after` — the new track sits right after `after`, `type === 'pads'`, `cells.length === session.scenes.length`.
- [ ] **Step 2: Run** `cd app && node --test tests/desk-launchpad.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `launchpad.js` and the two `model.js` additions with the signatures above.
- [ ] **Step 4: Run** `npm test`. Expected: all pass (98 + 8).
- [ ] **Step 5: Commit** `feat(launchpad): modelo de pads, bancos y patrones`.

### Task 2: Example sounds

**Files:**
- Create: `app/js/desk/audio/padsounds.js`
- Test: `app/tests/desk-launchpad.test.js` (extend)

**Interfaces:**
- Produces:
  - `DEMO_PADS: [{gen, name}]` — 8 entries: `kick` Bombo, `snare` Caja, `hat` Charles, `clap` Palmada, `bass` Bajo, `pluck` Pluck, `bell` Campana, `vox` Voz «aa».
  - `async renderDemo(gen, sr=44100) → AudioBuffer` (uses `OfflineAudioContext`; the recipes are the ones in the sketch's `DEMOS`).
  - `seedDemo(track)` — sets `banks[0][i]` to `newPad({name, gen})` for i 0–7.
  - `async fillDemoBuffers(track)` — renders `buf` for every pad that has `gen` and no `buf`.
  - `demoPattern() → cell` — the sketch's starter pattern: Bombo 0/4/8/12, Caja 4/12, Charles even steps, Palmada 12/15, Bajo 0/3/6/10.

- [ ] **Step 1: Test** `seedDemo names` — after `seedDemo(t)`, `t.banks[0].slice(0,8).map(p => p.name)` equals the 8 names, and `t.banks[0][8].gen` is undefined. Also `demoPattern has 20 hits`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** `renderDemo` is browser-only; node tests cover only the pure functions.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(launchpad): sonidos de ejemplo`.

### Task 3: Playing pads (engine)

**Files:**
- Modify:
  - `app/js/desk/launchpad.js` (`padVoice`)
  - `app/js/desk/audio/instruments.js` (`padHit`)
  - `app/js/desk/audio/engine.js` (`playStep` branch, `padOn`)
- Test: `app/tests/desk-launchpad.test.js`

**Interfaces:**
- Consumes: the `Pad` and `Hit` shapes from Task 1.
- Produces:
  - `padVoice(pad, semis=0) → null | {rate, offset, length, atk, rel, vol, cutoff, rev}`
    - `rate = 2 ** ((pad.pitch + semis) / 12)`
    - `length = (end - start) * buf.duration / rate` (real seconds)
    - `offset = (rev ? 1 - end : start) * buf.duration`
    - `atk = max(.002, pad.atk * length)`
    - `rel = max(.005, pad.dec * length)`
    - `cutoff = 180 * 2 ** (pad.bright * 6.8)`
    - Returns `null` when `pad.buf` is null.
  - `inst.padHit(pad, t, semis, out) → {off()}` — builds source → lowpass → gain → out; uses a cached reversed buffer (`WeakMap`) when `rev`; `off()` releases in 40 ms (it does nothing if the pad is not `gate`).
  - In `playStep`: `else if (tk.type === 'pads') hitsAt(c, st).forEach(h => inst.padHit(tk.banks[h.b][h.p], t, h.semis || 0, out))`.
  - `engine.padOn(track, b, p, semis=0) → {off()}` (live, `ctx.currentTime + .005`; goes through `ensureTrack(track).in`). Exported in the engine's return object.

- [ ] **Step 1: Tests:**
  - `padVoice null for empty pad`
  - `padVoice pitch` — a pad with a 1 s buffer (`{duration:1}`), `pitch:12` → `rate === 2`, `length === .5`
  - `padVoice reverse offset` — `start:.2, end:.8, rev:true` → `offset ≈ .2`
  - `padVoice trim length` — `start:.25, end:.75`, pitch 0 → `length === .5`
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `padVoice`, `padHit`, the engine branch and `padOn`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS. Then in the browser (server `app`, port 5181), in the console:
  1. `addPadsTrack` + `seedDemo` + `fillDemoBuffers` + `cells[0] = demoPattern()`.
  2. Launch the scene.
  3. Check `engine.level(t) > 0` within 1 s, with no console errors.
- [ ] **Step 5: Commit** `feat(launchpad): el motor toca los pads`.

### Task 4: Saving and opening

**Files:**
- Modify: `app/js/desk/project.js`, `app/js/desk/storage.js`
- Test: `app/tests/desk-project.test.js`

**Interfaces:**
- `toProject`:
  - When `t.banks` exists, `o.banks = t.banks.map(bank => bank.map(p => p.gen ? withAudio({...p, buf: undefined}, ref) : withAudio(p, ref)))`. Demo pads keep `gen` and get no `audio`.
  - Strips `_` fields.
- `fromProject`: `o.banks = t.banks.map(bank => bank.map(p => withBuf(p, audios)))`.
- `storage.js` `stableIds`: `t.banks?.flat().forEach(fix)`.
- The UI calls `fillDemoBuffers` after loading (Task 5 wires it).

- [ ] **Step 1: Tests:**
  - `pads track round-trips` — a pads track with a recorded pad (fake buffer object) in bank 2, pad 7, and a demo pad with `gen:'kick'`. After `fromProject(toProject(s))`:
    - the bank 2 / pad 7 `buf` is the same object;
    - the demo pad has `gen === 'kick'` and no `buf`;
    - the hits array is equal;
    - there is exactly 1 audio in `audios`.
  - `old project without pads loads` — a doc with no pads track gives no error and no `banks` on the tracks.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(launchpad): guardar y abrir pads`.

### Task 5: Launchpad view

**Files:**
- Create: `app/js/desk/ui/launchpad.js`
- Modify:
  - `app/escritorio.html` (button `data-v="pads"` "Launchpad" in `#viewSeg`, after Mezcla; `<section id="padView" hidden>`)
  - `app/js/desk/main.js` (import and call `setupLaunchpad(app)`; in `setView`, `'pads'` keeps `session.mode = 'loops'`, shows `#padView`, hides `.grid-wrap`, `#songView`, `#mixView` and `.editor`; `app.render` calls `app.renderPads()` when `app.view === 'pads'`; `app.gridStep` gets an equivalent `app.padStep(s)` for the playhead)
  - `app/js/desk/ui/live.js` (`onMidi`: when `app.view === 'pads'` or the selected track is `pads`, call `app.padsMidi(on, d1)` and return; keydown: skip its own handling when `app.view === 'pads'`)
  - `app/js/desk/ui/controls.js` (`drawMini` type `'pads'`: one dot per hit at `x = s/16`, `y = p/16`, in the track colour)
  - `app/js/desk/launchpad.js` (`isSilent(data, thr=.01) → boolean`)
  - `app/css/desk.css` (`.lp-*` styles, taken from the sketch's CSS)
- Test: `app/tests/desk-launchpad.test.js` (`isSilent`)

**Interfaces:**
- Consumes: Tasks 1–4, `engine.recordSample(maxSecs, onLevel) → {stop(), finished}`, `autoTrim(data)` from `sampler.js`.
- Produces:
  - `setupLaunchpad(app)`, which defines `app.renderPads()`, `app.padStep(step)` and `app.padsMidi(on, note)`.
  - UI state: `app.lp = {bank, sel, mode:'pads'|'notes', armPad, armSteps}`.

Behaviour (match the sketch):
- **Entering the view:**
  - Use the selected track if it is `pads`, otherwise the first `pads` track.
  - If there is none, `addPadsTrack` after the last track, `seedDemo`, put `demoPattern()` in scene 0, and select it.
  - Always `await fillDemoBuffers(t)`.
- **The pattern being edited** is `t.cells[app.sel.s]`. It is created with `emptyPattern()` on the first hit, and then `app.redrawClips(t)` runs.
- **Recording:**
  - `recordSample(8, onLevel)` → `autoTrim` → normalise `vol = min(1, .8/peak)`, then set `name: 'Grabación N'`.
  - `isSilent` → toast «No se oyó nada: prueba otra vez más cerca del micro» and the pad is left unchanged.
  - Permission error → toast «No tengo permiso para usar el micrófono».
- **Grabar lo que toco:** only while `engine.isPlaying()`. `addHit(cell, bank, pad, quantize(engine.posSteps()), semis)`. In Notas mode, the hit goes to the selected pad with `semis`.
- **Borrar pad** → `clearPadHits`.
- **Copiar a otro pad** → the first empty pad of the bank.

- [ ] **Step 1: Test** `isSilent` — zeros → true; a sine at 0.5 → false.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3:** implement `isSilent`. **Step 4:** `npm test` PASS.
- [ ] **Step 5: Implement** the view and the wiring above.
- [ ] **Step 6: Browser check** (1440×900, `escritorio.html`):
  - The view opens with the 8 demo pads and the pattern.
  - Clicks and keys sound.
  - Notas mode shows note names in the project key.
  - Pattern toggles update the clip mini in Loops.
  - Grabar lo que toco adds hits.
  - Save → new → open restores everything.
  - No console errors.
  - Screenshot.
- [ ] **Step 7: Commit** `feat(launchpad): vista Launchpad`.

### Task 6: Manual, cache and release

**Files:**
- Modify:
  - `app/manual.html` — section `id="launchpad"`: record, edit, Notas, pattern, MIDI; add its table-of-contents link.
  - `app/sw.js` — cache `ls-v10`; add `js/desk/launchpad.js`, `js/desk/audio/padsounds.js`, `js/desk/ui/launchpad.js`.
- Delete: `app/boceto-launchpad.html` (never committed).

- [ ] **Step 1:** Write the manual section and bump the cache.
- [ ] **Step 2:** Run `npm test`. Expected: all pass.
- [ ] **Step 3:** Run the release steps from Global Constraints; the self-test JSON must show `"audio":"running"`.
- [ ] **Step 4:** Poll the live `sw.js` until it shows `ls-v10`, and check that `js/desk/ui/launchpad.js` returns 200.
