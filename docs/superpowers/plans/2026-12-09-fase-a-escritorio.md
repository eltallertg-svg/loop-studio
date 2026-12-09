# Fase A · LOOP STUDIO escritorio — plan

Diseño: `docs/superpowers/specs/2026-12-09-escritorio-design.md`. Referencia visual y sonora: `maqueta/escritorio.html`.

## Tarea 1 · Modelo y música (con pruebas primero)
- `app/js/desk/music.js`: `mtof`, `noteName`, `isBlack`, `rowsToNotes`, `fitRange(notes, low, rows)`, `quantizeStep(pos)`.
- `app/js/desk/model.js`: `INSTRUMENTS`, `LIBRARY`, `createSession()`, acciones puras: `placeLoop`, `moveLoop`,
  `toggleStep`, `toggleNoteAt`, `resizeNote`, `recordNote`, `setInstrument`, `addTrack`, `queueCell`,
  `launchScene`, `commitQueued`, `isAudible`.
- Pruebas: `tests/desk-music.test.js`, `tests/desk-model.test.js`.

## Tarea 2 · Sonido
- `app/js/desk/audio/instruments.js` (baterías con kits, 12 instrumentos, Karplus-Strong con caché).
- `app/js/desk/audio/loops.js` (loops de audio de ejemplo).
- `app/js/desk/audio/engine.js`: contexto, cadenas por pista, reverb, limitador y recorte suave en la salida,
  programador con margen, notas en vivo (on/off), entrada de audio y grabación de 1 compás, medidores.

## Tarea 3 · Interfaz
- `app/css/desk.css` (tokens compartidos con `tokens.css`).
- `app/js/desk/ui/`: `topbar.js`, `library.js`, `grid.js`, `editor.js` (pasos, notas, teclado, onda), `side.js`,
  `controls.js` (knob y slider), `keys.js` (teclado del ordenador y MIDI).
- `app/escritorio.html`, `app/js/desk/main.js`. Redirección desde `index.html` en pantallas anchas con ratón.

## Tarea 4 · App de Mac
- Ventana ~90 % del área visible, mínimo 1100 × 700, carga `escritorio.html`.
- `NSMicrophoneUsageDescription` y permiso de captura en WKWebView.
- Puente CoreMIDI → `window.loopStudioMidi(bytes)`.

## Tarea 5 · Verificación
- `npm test` verde; Playwright a 1440×900 y 1280×800, temas claro y oscuro, sin errores de consola.
- Prueba automática dentro de la app de Mac (audio, micro disponible, puente MIDI presente).
- Revisión final por un subagente; corregir lo importante; publicar web y reinstalar la app.
