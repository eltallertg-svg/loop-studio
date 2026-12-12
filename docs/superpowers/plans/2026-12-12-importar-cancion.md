# Importar canción Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import whole songs (Suno MP3/WAV) as long audio cells that play bar by bar at their own speed, with tempo/key detection, whole-song stem separation, and cutting bars into loops or Launchpad pads.

**Architecture:** An audio cell gains `bars` (default 1), `off` (seconds to the first downbeat) and `long` (imported song). Pure helpers live in new `js/desk/songaudio.js` (bar → buffer slice) and `js/desk/tempo.js` (tempo detection). The engine plays slice `k` of the cell on step 0 of every bar. The UI lives in new `js/desk/ui/songimport.js`.

**Tech Stack:** Vanilla ES modules, raw Web Audio, `node --test` (`cd app && npm test`).

**Spec:** `docs/superpowers/specs/2026-12-12-importar-cancion-design.md`

## Global Constraints

- Spanish UI copy. The look is graphite, amber and blue, Urbanist, no emojis. Desktop only.
- Files over **30 s** import as a song; shorter files import as a loop (1–8 bars).
- Tempo range **60–180 BPM**. The project tempo is set to `Math.round(bpm)`.
- Bar length `barSec(bpm) = 240 / bpm` (4/4).
- Existing projects (cells without `bars`) behave exactly as before.
- **Release steps:**
  1. `npm test`, then `bash desktop/build.sh`.
  2. Self-test, then install in /Applications.
  3. Commit on `escritorio` with the `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` line.
  4. Fast-forward `main` and push.
  5. Republish `gh-pages` (subtree of `app`). The cache goes to `ls-v11`.

## Review Focus

1. **Starting playback in the middle of a song region** (Canción view, playhead at bar 9 of a block that starts at bar 5) must play song bar 4, not bar 0. Test `cellBar` in Task 1.
2. **A song shorter than its painted block** (bars past the end of the buffer) must play silence, not throw. Test `audioSlice` past the end in Task 1.
3. **Silence, noise or free-tempo audio** gives low confidence. Tempo is still in range and the toast says «tempo aproximado». Test in Task 2.
4. **Separating a long song** must keep the stems the same length as the input and summing back to the input (no lost or doubled audio at chunk seams). Test in Task 4.
5. **Opening an old project** that has single-bar audio cells: same sound, no errors. Test in Task 1 (default `bars`).

---

### Task 1: Multi-bar audio cells in the engine

**Files:**
- Create: `app/js/desk/songaudio.js`
- Modify:
  - `app/js/desk/audio/engine.js` (audio branch of `playStep`; a per-track bar counter for Loops mode)
  - `app/js/desk/ui/library.js` (imported loops store `bars`)
  - `app/js/desk/model.js` (remove the duplicated doc comment above `addPadsTrack`)
- Test: `app/tests/desk-songaudio.test.js`

**Interfaces:**
- Produces:
  - `audioSlice(cell, k, projectBpm)` → `null | { offset, dur, rate }`
    - `bars = cell.bars || 1`
    - `barLen = barSec(cell.bpm || GEN_BPM)`
    - `offset = (cell.off || 0) + (k % bars) * barLen`
    - `dur = barLen`
    - `rate = projectBpm / (cell.bpm || GEN_BPM)`
    - Returns `null` when `offset >= cell.buf.duration`.
  - `cellBar(song, track, bar)` → bar index inside the region that contains `bar` (`bar - region.start`), or 0.
  - `loopBars(duration, bpm)` → `Math.max(1, Math.min(8, Math.round(duration / barSec(bpm))))`.
- Engine: when `tk.type === 'audio' && st === 0 && c.buf`:
  - `k = session.mode === 'song' ? cellBar(session.song, tk, bar) : tk._k`.
  - Then `src.start(t, slice.offset, slice.dur)` at `slice.rate`, stopping at `t + slice.dur / slice.rate + .01`.
  - In Loops mode, `tk._k` is reset to 0 when the track's `playing` changes at a bar start, and incremented after each bar.

- [ ] **Step 1: Tests**
  - `audioSlice bar k`: `{buf:{duration:20}, bpm:120, bars:8, off:.5}`, k=3 gives offset `.5 + 3*2 = 6.5`, `dur 2`, and `rate 1` at 120.
  - `audioSlice wraps`: `bars 4`, k=5 gives the same offset as k=1.
  - `audioSlice past end`: `{buf:{duration:3}, bpm:120, bars:4}`, k=2 gives `null`.
  - `audioSlice default single bar`: `{buf:{duration:2.14}, bpm:112}`, k=7 gives offset 0.
  - `cellBar mid-region`: a lane `[-1,0,0,0,0,-1,0,0]` (track with a cell at scene 0); bar 3 → 2; bar 7 → 1.
  - `loopBars`: 9 s at 120 BPM (2 s bars) gives 4 (actually 4.5 → 5; use 8 s → 4), and 100 s → 8.
- [ ] **Step 2:** Run them and watch them fail.
- [ ] **Step 3:** Implement. In library.js, `take()` stores `{ name, buf, bpm: app.session.bpm, bars: loopBars(buf.duration, app.session.bpm) }` and corrects `bpm` so that `bars * barSec(bpm) === duration`.
- [ ] **Step 4:** `npm test` passes. Browser check: an 8-bar imported loop plays all 8 bars.
- [ ] **Step 5:** Commit `feat(canción): audios de varios compases suenan enteros`.

### Task 2: Tempo detection

**Files:**
- Create: `app/js/desk/tempo.js`
- Test: `app/tests/desk-tempo.test.js`

**Interfaces:**
- Produces `detectTempo(data: Float32Array, sr)` → `{ bpm, off, confidence }`.
  - `bpm` is in [60, 180].
  - `off` is the seconds to the first downbeat (≥ 0).
  - `confidence` is in 0..1.
  - Method:
    1. Decimate to about 11 kHz.
    2. Onset envelope: positive spectral flux, frame 1024, hop 256.
    3. Autocorrelation over the lags for 60–180 BPM, weighted by `exp(-0.5*(log2(bpm/115)/0.9)**2)`.
    4. Parabolic refinement.
    5. Beat phase = argmax of the summed onset envelope on the grid.
    6. Downbeat = the one of the 4 phases with the most low-band (< 200 Hz) onset energy.
  - Low confidence means `confidence < .3`.

- [ ] **Step 1: Tests** (synthetic at 22050 Hz)
  - `clicks at 96 BPM`: 20 s of 10 ms noise bursts every 0.625 s, with a 60 Hz kick on every 4th beat starting at 0.3 s. Expect `|bpm − 96| ≤ 1` and `|off − 0.3| ≤ 0.03`.
  - `clicks at 140 BPM`: `|bpm − 140| ≤ 1.5`.
  - `silence`: `confidence < .3` and bpm in range.
- [ ] **Step 2:** Run them and watch them fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat(canción): detectar el tempo`.

### Task 3: Import a song

**Files:**
- Create: `app/js/desk/ui/songimport.js`
- Modify:
  - `app/js/desk/songaudio.js` (`songCell`, `placeSong`)
  - `app/js/desk/ui/library.js` (files > 30 s go to `app.importSong`)
  - `app/js/desk/ui/project.js` (menu item «Importar canción…» with a hidden file input)
  - `app/js/desk/main.js` (call `setupSongImport(app)`)
- Test: `app/tests/desk-songaudio.test.js`

**Interfaces:**
- `songCell(name, buf, tempo)` → `{ name, buf, bpm: tempo.bpm, off: tempo.off, bars: ceil((buf.duration − off) / barSec(bpm)), long: true }`.
- `placeSong(session, track, scene, bars)`:
  - Puts the cell in `track.cells[scene]` (the caller does that).
  - Paints `lane[0..bars-1] = scene` with `paint` from song.js.
- `app.importSong(file)` (async):
  1. Decode the file and say «Analizando la canción…».
  2. Run `detectTempo` on mono, at most the first 90 s.
  3. Run `detectKey(chroma(...))` on at most 60 s from the middle.
  4. `addAudioTrack(session, name, last)`, with `scene` = 0.
  5. Put in `songCell` and call `placeSong`.
  6. Set `session.bpm = round(bpm)` and `session.key`, then `app.dirty = true`.
  7. `app.renderKey()`, `app.setView('song')`.
  8. Toast «Tempo 96 BPM · La menor» (adding «tempo aproximado» when confidence is low).

- [ ] **Step 1: Tests**
  - `songCell bars`: duration 61.0, off .5, bpm 120 gives `bars 31` (ceil(60.5/2)).
  - `placeSong paints`: lane bars 0–30 = scene, and `song.bars ≥ 31`.
- [ ] **Step 2:** Run them and watch them fail.
- [ ] **Step 3:** Implement `songCell` and `placeSong`, then the UI.
- [ ] **Step 4:** `npm test` passes. Browser check with a generated 40 s WAV-like buffer: a new track appears, the Canción view is painted for the right number of bars, the tempo is set, and playback starts in tempo.
- [ ] **Step 5:** Commit `feat(canción): importar una canción entera`.

### Task 4: Separate a whole song

**Files:**
- Modify:
  - `app/js/desk/separate.js` (`separate(channels, sr, onProgress, { stereo } = {})` honours a forced stereo flag; new `separateLong`)
  - `app/js/desk/ui/tools.js` (`separateCell` uses `separateLong` for `c.long` or durations > 30 s; stem cells copy `bpm/off/bars/long` and their lanes copy the source lane)
- Test: `app/tests/desk-separate.test.js`

**Interfaces:**
- `separateLong(channels, sr, onProgress, { win = 20, overlap = 2 } = {})` → the same shape as `separate`.
  - Decides stereo once over the whole signal.
  - Processes windows of `win` s, stepping `win − overlap`.
  - Linear crossfade across the overlap.
  - `await` between windows.

- [ ] **Step 1: Test** `separateLong keeps length and sums back`: a 50 s synthetic stereo signal (8 kHz sr, to keep it fast) of sine + clicks, with `win 20, overlap 2`.
  - Every stem's length equals the input length.
  - The sum of the stems ≈ the input (max abs error < 1e-3) at samples 19 s, 20 s and 37 s (the seams).
- [ ] **Step 2:** Run it and watch it fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Test passes. Browser check: separate an imported 40 s song; progress advances; the stems are painted like the original.
- [ ] **Step 5:** Commit `feat(canción): separar una canción entera`.

### Task 5: Song editor and cutting

**Files:**
- Modify:
  - `app/js/desk/ui/editor.js` (`wave()` delegates to `app.songPanel(main, t, c, col)` when `c.long`)
  - `app/js/desk/ui/songimport.js` (`app.songPanel`)
  - `app/js/desk/ui/song.js` (region drawing for long cells: the waveform slice `[off + k0*barLen, …]`)
  - `app/js/desk/songaudio.js` (`sliceBars`)
  - `app/css/desk.css`
- Test: `app/tests/desk-songaudio.test.js`

**Interfaces:**
- `sliceBars(cell, from, count)` → `{ start, end }` in seconds, clamped to the buffer.
- The UI copies the samples into a new AudioBuffer:
  - **Crear loop:** `LIBRARY.audio.push({ name: `${c.name} · c.${from+1}`, buf, bpm: c.bpm, bars: count })` + `app.renderLib()`.
  - **Al Launchpad:** at most 8 s; uses `addPadsTrack` + `replaceSound` on the first empty pad (`buf`, `name`).
- The panel shows:
  - the waveform with a bar ruler (one line per bar, a number every 4 bars);
  - drag-to-select whole bars (at most 8 for Crear loop);
  - tempo: a number input, ½× and 2× buttons (they update `c.bpm` and `c.bars`), and «Usar este tempo en el proyecto»;
  - an «Inicio» nudge (± 10 ms buttons on `c.off`);
  - a note: «Si cambias el tempo del proyecto, la canción cambia de velocidad y de tono».

- [ ] **Step 1: Test** `sliceBars`: `{buf:{duration:30}, bpm:120, off:.5}`, from 3, count 2 gives `{start:6.5, end:10.5}`. Clamped near the end.
- [ ] **Step 2:** Run it and watch it fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test` passes. Browser check:
  - select 4 bars and Crear loop: it appears in Mis audios and plays 4 bars;
  - Al Launchpad fills a pad;
  - the tempo ½× updates the bars;
  - the Canción view regions show the right waveform slice;
  - no console errors.
- [ ] **Step 5:** Commit `feat(canción): editor de canción, cortar loops y llevar al Launchpad`.

### Task 6: Save, manual, release

**Files:**
- Test: `app/tests/desk-project.test.js` (`long audio cell round-trips` — `bars/off/long/bpm` preserved and `buf` restored)
- Modify:
  - `app/manual.html` (section `id="cancion-importada"` «Importar una canción», plus a TOC link; mention Suno and that changing the tempo changes the pitch)
  - `app/sw.js` (`ls-v11`, plus `js/desk/songaudio.js`, `js/desk/tempo.js` and `js/desk/ui/songimport.js`)

- [ ] **Step 1:** Write the round-trip test. It should already pass, since `cell()` copies fields; if it fails, fix `project.js`.
- [ ] **Step 2:** Update the manual and sw.js. `npm test` passes.
- [ ] **Step 3:** Run the release steps. Before release, in the browser: save and reopen a project with an imported 40 s song and its stems.
- [ ] **Step 4:** Check the live `sw.js` shows `ls-v11`.
