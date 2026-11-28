# LOOP STUDIO, fase 1: primera versión que suena. Plan de implementación

> **Para agentes:** SUB-SKILL REQUERIDA: usar superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans para implementar este plan tarea por tarea. Los pasos usan casillas (`- [ ]`).

**Objetivo:** una app web instalable en iPhone donde se programan batería, bajo y synth en patrones A–D, se ajusta el sonido con mandos y EQ de curva, y se mezcla con volumen, mute, solo, pan y reverb. Todo suena de verdad y funciona en tema oscuro y claro.

**Arquitectura:** módulos ES sin framework ni paso de compilación. El estado del proyecto vive en un objeto plano dentro de un pequeño *store* con suscripción. Las funciones puras (estado, música, EQ) se prueban con `node --test`. El motor de audio usa Tone.js (Transport para el tempo y el swing, nodos Tone para el canal) y se suscribe al store. La interfaz son componentes que leen del store y escriben con acciones. El aspecto se porta de la maqueta aprobada.

**Tecnología:** HTML, CSS y JavaScript (ES2022, módulos), Tone.js 15 copiado en `app/vendor/`, fuente Urbanist, PWA (manifest + service worker) y Node 24 solo para las pruebas.

**Spec:** `docs/2026-11-28-loop-studio-diseno.md`. Referencia visual y sonora: `maqueta/index.html`.

## Restricciones globales

- Plataforma principal: iPhone en **vertical**, Safari, con la app añadida a la pantalla de inicio. Medidas de referencia: 390 × 844 pt.
- Sin instalaciones para quien la usa: archivos estáticos y Tone.js servido localmente (`app/vendor/tone.js`), sin CDN en tiempo de ejecución salvo la fuente.
- El audio arranca solo tras un toque. Debe sonar aunque el interruptor de silencio del iPhone esté activado.
- Zonas táctiles de al menos 44 pt. Excepción documentada: los pasos de batería miden `(anchoPantalla − 44) / 8`, unos 43 pt a 390 pt.
- Textos en español, en frase normal, sin mayúsculas sostenidas en etiquetas, sin emojis.
- Signo menos tipográfico `−` (U+2212) en dB y semitonos.
- Colores de pista: bombo `#F2A93B`, caja `#4C8DF6`, hi-hat `#4FC3A1`, percusión `#A98BF0`, bajo `#F07A6A`, synth `#E6CF4E`.
- Ámbar `#F2A93B` y azul `#4C8DF6` como acentos.
- Tema oscuro por defecto. El selector Apariencia (Oscura/Clara) se guarda en `localStorage['loopstudio.theme']`.
- Tipografía Urbanist (400/500/600/700).
- Respetar `prefers-reduced-motion`.
- Rango de BPM: 60–200, entero. Patrones: `A`, `B`, `C`, `D`, de 1 compás de 16 pasos. Escala: La menor pentatónica de 6 filas.
- EQ de 3 bandas: graves 30–400 Hz, medios 200 Hz–6 kHz, agudos 2–16 kHz; ganancia ±15 dB en pasos de 0,5.

## Puntos a vigilar en la revisión

1. **El iPhone suspende el audio** al bloquear la pantalla o cambiar de app. Al volver, el siguiente toque debe reanudar el sonido sin recargar (Tarea 3).
2. **Cambiar de patrón mientras suena** debe esperar al final del compás, sin cortes ni pasos perdidos (Tareas 1 y 3).
3. **Combinaciones de mute y solo:** con varios solos suenan solo esos; un canal con solo y mute a la vez no suena (Tarea 1).
4. **Valores extremos de mandos y EQ** (resonancia al 100 %, +15 dB en tres bandas) no deben saturar: hay limitador en la salida y valores acotados (Tareas 1, 2 y 3).
5. **Cambiar BPM o pasos durante la reproducción** se aplica al instante sin reiniciar el compás (Tarea 3).

---

## Estructura de archivos

```
app/
  index.html              shell: barra de estado, vistas, nav, hojas
  manifest.webmanifest    PWA
  sw.js                   caché sin conexión
  icons/                  icon-180.png, icon-192.png, icon-512.png
  vendor/tone.js          Tone.js 15 (UMD, expone window.Tone)
  css/tokens.css          variables de los dos temas y colores de pista
  css/app.css             componentes (portados de la maqueta)
  js/main.js              arranque: store, motor, montar vistas, tema
  js/state.js             proyecto, store y acciones (puro)
  js/music.js             escalas, mapeos de mandos y formatos (puro)
  js/eq.js                geometría y límites del EQ (puro)
  js/audio/engine.js      Tone: canales, transporte, desbloqueo, medidores
  js/audio/voices.js      sonidos de batería, bajo y synth
  js/ui/knob.js           mando giratorio
  js/ui/fader.js          fader con medidor
  js/ui/eq-panel.js       panel de curva EQ
  js/ui/shell.js          nav, pestañas, reproducir, menú, tema, vista Canción
  js/ui/pattern-view.js   pestaña Patrón
  js/ui/mix-view.js       pestaña Mezcla
  package.json            {"type":"module","private":true}, sin dependencias
  tests/state.test.js
  tests/music.test.js
  tests/eq.test.js
.claude/launch.json        servidor "app" en el puerto 5175
```

---

### Tarea 1: estado del proyecto y acciones

**Archivos:**
- Crear: `app/package.json`, `app/js/state.js`
- Probar: `app/tests/state.test.js`
- Antes de empezar, inicializar git en la raíz de la sesión (`git init`, `.gitignore` con `.playwright-mcp/` y `.DS_Store`).

**Interfaces:**
- Produce:
  - `CHANNELS = ['kick','snare','hat','perc','bass','synth']`, `DRUMS = ['kick','snare','hat','perc']`, `PATTERN_IDS = ['A','B','C','D']`.
  - `createProject(): Project`.
  - `createStore(project): { get(): Project, update(fn: (p) => void, tag: string): void, subscribe(cb: (p, tag) => void): () => void }`.
  - Acciones que mutan el `Project` recibido:
    - `toggleStep(p, inst, i)`
    - `setNote(p, track, i, row)`: si `row` coincide con el valor actual, lo pone a `−1`.
    - `setBpm(p, v)`: redondea y acota a 60–200.
    - `setParam(p, path, v)`: `path` con puntos, por ejemplo `'sound.kick.tune'` o `'mix.hat.pan'`; acota a 0–1.
    - `setEqBand(p, ch, i, f, g)`: usa `clampBand` de la Tarea 2.
    - `resetEq(p, ch)`, `toggleMute(p, ch)`, `toggleSolo(p, ch)`, `queuePattern(p, id)`.
    - `commitQueuedPattern(p)`: si `p.queued`, pasa `current = queued` y `queued = null`.
  - `isAudible(p, ch): boolean`.
  - Forma de `Project`:
    ```
    { version:1, name:'Mi primera pista', bpm:112, swing:0, current:'A', queued:null,
      patterns:{ A|B|C|D: { drums:{kick,snare,hat,perc: boolean[16]}, bass:number[16], synth:number[16] } },
      sound:{ kick|snare|hat|perc:{tune,decay,tone}, bass|synth:{cut,res,decay} },
      mix:{ <ch>:{ vol, pan, rev, mute:boolean, solo:boolean, eq:[{f,g},{f,g},{f,g}] } } }
    ```
    En `bass` y `synth`, cada número es la fila de la nota (0–5) o `−1` si no hay nota.

- [ ] **Paso 1: escribir las pruebas que fallan** en `app/tests/state.test.js` (`node:test` + `node:assert/strict`):
  - `createProject: patrón A de ejemplo`:
    - `p.patterns.A.drums.kick` es `[1,0,0,0, 0,0,0,1, 1,0,1,0, 0,0,0,0]` como booleanos.
    - `snare` es `[0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1]`.
    - `hat` es `[1,0,1,0, 1,0,1,1, 1,0,1,0, 1,0,1,0]`.
    - `perc` es `[0,0,0,0, 0,0,1,0, 0,0,0,0, 0,1,0,0]`.
    - `bass` es `[5,-1,-1,5,-1,-1,3,-1,5,-1,-1,2,-1,-1,1,-1]`.
    - `synth` es `[-1,-1,2,-1,-1,-1,-1,-1,-1,-1,1,-1,-1,3,-1,-1]`.
    - B, C y D tienen todos los pasos en `false` y todas las notas en `−1`.
    - `bpm === 112`.
  - `createProject: mezcla inicial`:
    - `vol`: kick .85, snare .7, hat .5, perc .6, bass .7, synth .45.
    - `pan`: hat .62, perc .38, el resto .5.
    - `rev`: kick 0, snare .25, hat .1, perc .3, bass 0, synth .4.
    - `eq` es `[{f:100,g:0},{f:1000,g:0},{f:8000,g:0}]`.
  - `createProject: sonido inicial`: en la batería `{tune:.5,decay:.5,tone:1}`; bass `{cut:.45,res:.35,decay:.5}`; synth `{cut:.55,res:.2,decay:.5}`.
  - `setBpm acota y redondea`: 250 → 200; 30 → 60; 120.6 → 121.
  - `setNote alterna`: `setNote(p,'bass',1,4)` deja 4; repetirlo deja −1.
  - `setParam acota`: `setParam(p,'mix.kick.pan',1.4)` deja 1; con `−1` deja 0.
  - `isAudible`:
    - Sin solos, un canal en mute no suena.
    - Con solo en snare y hat, solo suenan esos dos.
    - Con solo y mute en snare, snare no suena.
  - `queuePattern + commitQueuedPattern`: `current` cambia solo tras el commit y `queued` vuelve a `null`.
  - `store.update notifica`: el suscriptor recibe `(p, 'bpm')` una vez y deja de recibir tras desuscribirse.

- [ ] **Paso 2: ejecutar y ver que fallan.** Comando: `node --test app/tests/`. Resultado esperado: FAIL, módulo no encontrado.
- [ ] **Paso 3: implementar `app/js/state.js`** con las interfaces anteriores. `createProject` construye arrays nuevos en cada llamada, sin compartir referencias.
- [ ] **Paso 4: ejecutar `node --test app/tests/`.** Resultado esperado: todo PASS.
- [ ] **Paso 5: commit.** `git add -A && git commit -m "feat: estado del proyecto y acciones"`

### Tarea 2: utilidades de música y de EQ

**Archivos:**
- Crear: `app/js/music.js`, `app/js/eq.js`
- Probar: `app/tests/music.test.js`, `app/tests/eq.test.js`

**Interfaces:**
- Produce en `music.js`:
  - `BASS_ROWS = [{name:'La',hz:110},{name:'Sol',hz:98},{name:'Mi',hz:82.41},{name:'Re',hz:73.42},{name:'Do',hz:65.41},{name:'La',hz:55}]`.
  - `SYNTH_ROWS`: las mismas notas con hz `880, 784, 659.25, 587.33, 523.25, 440`.
  - `tuneRatio(v) = 2 ** ((v − .5) * 2)`
  - `decayMult(v) = .3 + v * 1.4`
  - `toneHz(v) = 200 * 100 ** v`
  - `cutoffHz(v, kind)`: `'bass'` → `200 + v² * 4000`; `'synth'` → `300 + v² * 7000`.
  - `resQ(v, kind)`: `'bass'` → `.5 + v * 18`; `'synth'` → `.3 + v * 15`.
  - `panValue(v) = (v − .5) * 2`
  - `gainToDb(v)`: `−Infinity` si `v ≤ .001`.
  - `formatDb(db): string`
  - `formatKnob(path, v): string`
- Produce en `eq.js`:
  - `EQ_W = 340`, `EQ_H = 190`, `F_MIN = 20`, `F_MAX = 20000`, `G_MAX = 15`.
  - `BAND_LIMITS = [[30,400],[200,6000],[2000,16000]]`.
  - `freqToX(f)` (escala logarítmica) y `xToFreq(x)`.
  - `gainToY(g) = EQ_H/2 − g/G_MAX * (EQ_H/2 − 14)` y `yToGain(y)`.
  - `clampBand(i, f, g): {f, g}`: acota a los límites de la banda y redondea `g` a 0,5.
  - `defaultEq()`.

- [ ] **Paso 1: escribir las pruebas que fallan.**
  - `formatKnob('mix.kick.pan',.5)` → `'C'`; `(...,.35)` → `'I 30'`; `(...,.8)` → `'D 60'`.
  - `formatKnob('sound.kick.tune',.75)` → `'+6 st'`; `(...,.25)` → `'−6 st'`; `(...,.5)` → `'0 st'`.
  - `formatKnob('sound.kick.decay',.42)` → `'42%'`.
  - `formatDb(gainToDb(0))` → `'−∞'`; `formatDb(gainToDb(.7))` → `'−3.1'`; `formatDb(gainToDb(1))` → `'0.0'`.
  - `tuneRatio(1) === 2`, `tuneRatio(0) === .5`; `toneHz(1) === 20000`.
  - `freqToX(20) === 0`; `freqToX(20000) === 340`; `xToFreq(freqToX(1000))` ≈ 1000 (±0,01).
  - `gainToY(0) === 95`; `yToGain(gainToY(7.5))` ≈ 7.5.
  - `clampBand(0, 10, 20)` → `{f:30, g:15}`; `clampBand(1, 9000, −3.3)` → `{f:6000, g:−3.5}`; `clampBand(2, 1000, 0.2)` → `{f:2000, g:0}`.
- [ ] **Paso 2:** `node --test app/tests/` → FAIL.
- [ ] **Paso 3: implementar los dos módulos.**
- [ ] **Paso 4:** `node --test app/tests/` → PASS.
- [ ] **Paso 5: commit** `"feat: utilidades de música y EQ"`.

### Tarea 3: motor de audio

**Archivos:**
- Crear: `app/vendor/tone.js`, `app/js/audio/voices.js`, `app/js/audio/engine.js`
- Crear: `.claude/launch.json`, con la configuración `"app"`: `python3 -m http.server 5175 --directory app`.
- Crear: un `app/index.html` mínimo de prueba (lo sustituye la Tarea 4) que cargue `vendor/tone.js` y exponga `window.__engine`.

**Interfaces:**
- Consume: `state.js`, `music.js`, `eq.js`.
- Produce:
  - `createVoices(inputs)`, donde `inputs` es `{ [ch]: AudioNode }` (la entrada nativa de cada canal). Devuelve:
    - `kick(time, s)`, `snare(time, s)`, `hat(time, s, accent)` y `perc(time, s)`, con `s = project.sound[ch]`.
    - `bass(time, hz, dur, s)` y `synth(time, hz, dur, s)`.
  - `createEngine(store)`. Devuelve:
    - `unlock(): Promise<void>`
    - `start()`, `stop()`, `isPlaying(): boolean`
    - `onStep(cb: (step: number) => void)`: `step` vale `−1` al parar.
    - `level(ch): number` (0–1, para los medidores)
    - `preview(ch, row?)`: suena una vez, para tocar pasos con la reproducción parada.

- [ ] **Paso 1: descargar Tone.js.** `curl -L -o app/vendor/tone.js https://unpkg.com/tone@15/build/Tone.js` y comprobar que `head -c 200 app/vendor/tone.js` muestra código JS. Tone.js es MIT y se distribuye con la app.
- [ ] **Paso 2: implementar `voices.js`** portando los sonidos de la maqueta (`maqueta/index.html`, objeto `VOICES`).
  - Usar el contexto nativo `Tone.getContext().rawContext`.
  - Los parámetros salen de `music.js`: afinación y caída en la batería; filtro, resonancia y caída en bajo y synth.
  - Cada nodo creado por golpe se detiene con `stop()` y no se queda conectado.
- [ ] **Paso 3: implementar `engine.js`.**
  - **Cadena por canal:** `Tone.Gain(vol)` → lowshelf → peaking (Q 1,1) → highshelf → `Tone.Filter` lowpass (para la batería `toneHz`; en bajo y synth fijo a 20 kHz) → `Tone.Panner`. El panner va al maestro y, mediante `Tone.Gain(rev * .9)`, a un `Tone.Reverb` compartido (decay 2,4 s).
  - **Salida:** maestro = `Tone.Gain(.9)` → `Tone.Limiter(−1)` → destino.
  - **Medidores:** `Tone.Meter({normalRange:true})` por canal.
  - **Actualización de parámetros:** suscrito al store; cada cambio se aplica con `rampTo(valor, .02)`. Un canal que no es audible según `isAudible` lleva su ganancia a 0.
  - **Transporte:**
    - `Tone.Transport.bpm` sigue a `p.bpm`.
    - `Transport.swing = p.swing` y `swingSubdivision = '16n'`.
    - `scheduleRepeat` cada `'16n'`. En el paso 0, `commitQueuedPattern`.
    - Dispara las voces del patrón actual. Duración de las notas: bajo `semicorchea × 1,6`, synth `× 1,5`.
    - El acento del hi-hat va en los pasos con `step % 4 === 2`.
    - El paso se envía a la interfaz con `Tone.Draw.schedule`.
  - **`unlock()`:**
    - `await Tone.start()`.
    - Si existe `navigator.audioSession`, poner `navigator.audioSession.type = 'playback'`.
    - Reproducir en bucle un `<audio>` WAV silencioso de 0,5 s, generado en memoria como `Blob`, para saltar el interruptor de silencio.
    - Se registra en el primer `pointerdown` del documento y en cada `pointerdown` posterior si `Tone.getContext().state !== 'running'`. Esto cubre el punto 1 de la revisión.
- [ ] **Paso 4: verificar en el navegador.** Arrancar el servidor `app` y, con Playwright, abrir `http://localhost:5175`, hacer clic en un botón de prueba que llame a `unlock()` y `start()`, y evaluar:
  - `Tone.getContext().state === 'running'`.
  - Tras 1 s, `onStep` ha recibido pasos 0–15 en orden.
  - `queuePattern('B')` durante la reproducción solo cambia `current` cuando llega el paso 0.
  - Poner `mix.kick.eq` a +15 dB en las tres bandas y `sound.bass.res = 1`: ningún error en consola.
  - `setBpm(store, 180)` cambia `Tone.Transport.bpm.value` a 180 sin que el paso vuelva a 0.
  - Escuchar 10 s: suena el ritmo de ejemplo con bajo y synth.
- [ ] **Paso 5:** `node --test app/tests/` sigue en PASS. **Commit** `"feat: motor de audio con Tone.js"`.

### Tarea 4: interfaz base, temas y navegación

**Archivos:**
- Crear: `app/index.html` (definitivo), `app/css/tokens.css`, `app/css/app.css`, `app/js/main.js`, `app/js/ui/shell.js`

**Interfaces:**
- Consume: `createStore`, `createProject`, `createEngine`.
- Produce: `mountShell(root, store, engine): { showTab(id: 'pattern'|'song'|'mix'): void }`.
  - Cada vista ocupa un contenedor `<section class="view" data-view="...">`, que montan las Tareas 5 y 6.
  - La raíz `.screen` lleva la clase `theme-dark` o `theme-light`.

- [ ] **Paso 1: portar el estilo de la maqueta.**
  - `tokens.css`: variables de `.theme-dark` y `.theme-light`, colores de pista y luz ámbar, todo tal cual en la maqueta.
  - `app.css`: componentes. La app ocupa toda la pantalla con `env(safe-area-inset-*)`, sin el marco de teléfono ni la barra de estado falsa.
- [ ] **Paso 2: implementar `shell.js`.**
  - Barra flotante con Patrón, Canción y Mezcla, y el botón ámbar de reproducir y parar unido por el filtro *goo*. El icono cambia entre reproducir y parar.
  - La barra espaciadora también reproduce o para (útil en Mac).
  - Menú del proyecto con Apariencia (Oscura/Clara, guardada en `localStorage`) y estas entradas desactivadas con su fase: "Guardar proyecto · fase 2", "Abrir proyecto · fase 2", "Importar audio · fase 5", "Exportar canción · fase 4".
  - Vista Canción como pantalla vacía con el texto: "La línea de tiempo llega en la próxima fase. Mientras tanto, crea tus patrones A, B, C y D en Patrón."
- [ ] **Paso 3: implementar `main.js`.** Crea el store y el motor, monta el shell y aplica el tema guardado, con oscuro por defecto.
- [ ] **Paso 4: verificar con Playwright** a 390 × 844:
  - Las tres pestañas cambian de vista.
  - El menú abre y cierra.
  - Cambiar a Clara persiste tras recargar.
  - Reproducir y parar cambia el icono y el audio.
  - Hacer captura de cada tema.
- [ ] **Paso 5: commit** `"feat: interfaz base, temas y navegación"`.

### Tarea 5: pestaña Patrón con mandos

**Archivos:**
- Crear: `app/js/ui/knob.js`, `app/js/ui/pattern-view.js`

**Interfaces:**
- Consume: acciones de `state.js`, `formatKnob`, `BASS_ROWS`, `SYNTH_ROWS`, `engine.onStep`, `engine.preview`.
- Produce:
  - `createKnob({ path, label, def, bipolar, color }, store): HTMLElement`.
    - Arrastre: el valor cambia en `(dx − dy) / 160`.
    - Doble toque: vuelve a `def`.
    - Flechas: ±0,05.
    - `role="slider"` y `aria-valuetext` con `formatKnob`.
    - Mientras se arrastra, la etiqueta muestra el valor.
    - Los mandos bipolares dibujan el arco desde el centro.
  - `mountPattern(section, store, engine)`.

- [ ] **Paso 1: implementar `knob.js`** con el SVG de la maqueta (`knobHTML` y `renderKnobs`). Solo se repinta el propio mando cuando cambia su `path`.
- [ ] **Paso 2: implementar `pattern-view.js`.**
  - **Cabecera:** nombre del proyecto, "Patrón X de 4" y botón de grabar visible pero desactivado (fase 7).
  - **BPM:** grande; se cambia arrastrando en vertical (3 px por BPM) y con −/+. Al lado, el mando Swing (`path:'swing'`) y los 4 puntos de pulso.
  - **Patrones A–D:** con la reproducción parada se cambian al momento; durante la reproducción quedan en cola y el botón en cola parpadea suave hasta el paso 0.
  - **Selector de pista:** Batería, Bajo, Synth y Audio. Audio muestra: "Importar audio llega en la fase 5".
  - **Batería:** 4 instrumentos con botón de mando, M y S. La fila de mandos (Afinar, Caída, Tono y Reverb) viene abierta solo en el bombo. Los pasos van en 2 filas de 8 con el tamaño de la restricción global y resaltan cada pulso (pasos 0, 4, 8 y 12).
  - **Bajo y Synth:** mandos Filtro, Resonancia, Caída y Reverb sobre una cuadrícula de 6 × 16, con etiquetas de nota.
  - **Cabezal:** marca el paso que suena.
  - **Escucha previa:** tocar un paso o una nota con la reproducción parada llama a `engine.preview`.
- [ ] **Paso 3: verificar con Playwright** a 390 × 844:
  - Activar un paso cambia `store.get()`.
  - Arrastrar el mando Afinar del bombo 80 px hacia arriba deja `sound.kick.tune ≈ 1`.
  - El doble toque lo devuelve a `.5`.
  - Durante la reproducción, el cabezal avanza por los 16 pasos.
  - Pulsar B durante la reproducción no cambia la vista hasta el compás siguiente.
  - Medir con `getBoundingClientRect` que un paso mide al menos 43 px de ancho.
  - Hacer capturas en ambos temas.
- [ ] **Paso 4: commit** `"feat: pestaña Patrón con mandos"`.

### Tarea 6: pestaña Mezcla con EQ de curva

**Archivos:**
- Crear: `app/js/ui/fader.js`, `app/js/ui/eq-panel.js`, `app/js/ui/mix-view.js`

**Interfaces:**
- Consume: `createKnob`, `setParam`, `toggleMute`, `toggleSolo`, `setEqBand`, `resetEq`, `eq.js`, `formatDb`, `engine.level`.
- Produce:
  - `createFader(ch, store, engine): HTMLElement`: arrastre vertical a lo largo de toda la altura; el medidor se lee con `requestAnimationFrame` solo mientras suena.
  - `openEqPanel(screen, ch, store)`.
  - `mountMix(section, store, engine)`.

- [ ] **Paso 1: implementar `fader.js`.**
- [ ] **Paso 2: implementar `eq-panel.js`.**
  - La curva se calcula con 3 `BiquadFilterNode` de un `OfflineAudioContext(1,128,44100)` y `getFrequencyResponse` sobre 120 puntos, como en la maqueta.
  - Las asas se arrastran y aplican `setEqBand`.
  - El botón "Plano" llama a `resetEq`.
  - Cada banda muestra su ganancia y su frecuencia.
- [ ] **Paso 3: implementar `mix-view.js`.**
  - Arriba, "Salida" en dB, solo visual en esta fase y calculado con el `Tone.Meter` maestro.
  - 6 tiras de canal, cada una con:
    - mandos Pan (bipolar) y Reverb,
    - valor en dB,
    - fader,
    - M, S y EQ,
    - nombre.
- [ ] **Paso 4: verificar con Playwright.**
  - Arrastrar el fader de la caja a la mitad deja `mix.snare.vol ≈ .5` y la etiqueta en `'−6.0'` (±0,3).
  - Solo en el hi-hat: según `isAudible`, solo suena ese canal.
  - En el EQ del bajo, arrastrar el asa de medios hacia arriba sube `g` y la curva cambia.
  - "Plano" restaura `defaultEq()`.
  - Hacer capturas en ambos temas.
- [ ] **Paso 5: commit** `"feat: pestaña Mezcla con EQ de curva"`.

### Tarea 7: instalable en iPhone y prueba real

**Archivos:**
- Crear: `app/manifest.webmanifest`, `app/sw.js`, `app/icons/*`
- Modificar: `app/index.html` (metas y registro del service worker)

**Interfaces:**
- Consume: todo lo anterior. No produce interfaces nuevas.

- [ ] **Paso 1: preparar el manifest.**
  - `name: "Loop Studio"`, `display: "standalone"`, `orientation: "portrait"`, `background_color` y `theme_color` `#16171A`.
  - Iconos de 192 y 512.
  - En `index.html`: `apple-touch-icon` de 180, `apple-mobile-web-app-capable` y `viewport-fit=cover`.
  - El icono es un monograma geométrico sobre grafito con un punto ámbar, generado como SVG y convertido a PNG con una captura de Playwright.
- [ ] **Paso 2: implementar `sw.js`.** Precachea todos los archivos de `app/`, sirve primero desde caché y tiene una versión de caché `'ls-v1'` que se sube en cada entrega.
- [ ] **Paso 3: verificar con Playwright.**
  - El service worker se registra en localhost.
  - Con la red cortada, al recargar carga la app (salvo la fuente, que cae a la fuente del sistema).
  - `node --test app/tests/` en PASS.
- [ ] **Paso 4: prueba en un iPhone real.** La hace la persona usuaria y necesita HTTPS: antes, preguntarle dónde publicarlo (por ejemplo GitHub Pages o Netlify), porque publicar requiere su permiso. Lista de comprobación:
  - Añadir a la pantalla de inicio.
  - Suena con el interruptor de silencio activado.
  - 10 minutos sonando sin desajustes.
  - Cambio A → B sin cortes.
  - Mover mandos y la curva sin chasquidos.
  - Bloquear y desbloquear la pantalla y volver a reproducir.
- [ ] **Paso 5: commit** `"feat: PWA instalable"`.
