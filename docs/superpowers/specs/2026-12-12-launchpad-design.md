# Launchpad — diseño

Fecha: 2026-12-12 · Versión de escritorio de LOOP STUDIO (`app/escritorio.html`)

## Para qué

El usuario quiere una caja de pads: grabar con el micro del ordenador cualquier sonido en cada pad, editarlo como en las cajas profesionales, tocarlo y grabar lo que toca para hacer música con sus propios sonidos, sin depender de los que trae la app. Aprobó el boceto interactivo (`app/boceto-launchpad.html`, que no se sube al repositorio) como referencia de lo que quiere. El nombre de la vista es **Launchpad**, por decisión del usuario.

## Objetivos

- Vista nueva **Launchpad**, junto a Loops, Canción y Mezcla.
- 16 pads (4×4) y 4 bancos (A–D): 64 sonidos por pista Launchpad.
- Grabar en un pad con el micro: «Grabar en un pad» y luego tocar el pad, o «● Grabar aquí» en el editor. Para al tocar otra vez o a los 8 s. El silencio del principio y del final se recorta solo, y el volumen se ajusta.
- Editor del pad elegido: forma de onda; inicio y fin; Tono (±24 semitonos); Volumen; Ataque; Caída; Brillo; Normal o Al revés; Suena entero o Mientras pulsas; copiar a otro pad; borrar.
- Modo **Notas**: el sonido del pad elegido se reparte por los 16 pads en las notas de la tonalidad del proyecto (`session.key`), con la tónica marcada.
- Tocar con el ratón, con 16 teclas (1-4, Q-R, A-F, Z-V; solo con la vista Launchpad abierta) y con el teclado MIDI. Las notas 36–51 van a los pads; en modo Notas, cualquier nota toca el sonido afinado.
- Patrón de 16 pasos, una fila por pad del banco. Clic para poner o quitar un golpe. **Grabar lo que toco**: con la música sonando, lo que tocas se guarda cuantizado a semicorcheas, también en modo Notas (con su tono).
- El patrón es un loop normal: aparece en la caja de Loops, se lanza por escenas, va a la vista Canción, a la Mezcla (con sus efectos) y se exporta a WAV.
- Todo se guarda con el proyecto, incluidas las grabaciones.
- Al empezar, el banco A trae 8 sonidos de ejemplo (Bombo, Caja, Charles, Palmada, Bajo, Pluck, Campana, Voz «aa»), para que suene desde el primer momento.

## Lo que no entra

- Luces sincronizadas en un Launchpad físico (salida MIDI a los LED del aparato).
- La versión de móvil (PWA): solo escritorio.
- Lanzar loops o escenas desde los pads (eso ya lo hace la caja de Loops).
- Efectos en directo mientras mantienes un pad (stutter, filtro). Se puede añadir después.

## Lo que no puede pasar

- Perder una grabación: al guardar y abrir el proyecto debe volver exactamente igual.
- Que se note retraso al tocar los pads.
- Copiar el aspecto o la marca de Novation: estilo propio de la app (grafito, ámbar y azul, Urbanist, sin emojis).

## Formas de construirlo

1. **Tipo de pista nuevo `pads` y vista Launchpad (elegida).** La pista guarda los 64 sonidos y sus ajustes. Cada celda de la pista es un patrón. Encaja con todo lo que ya existe: escenas, Canción, Mezcla, efectos, exportar, proyectos.
2. **Ampliar los 4 pads de la pista de batería a 16.** Es menos trabajo, pero la batería tiene 4 carriles fijos con sus sonidos de kit y su editor. Mezclarlo complicaría las dos cosas y no daría los bancos ni el modo Notas.
3. **Página aparte, como el boceto.** Es rápida, pero no se guarda con el proyecto ni entra en las canciones. Va contra el para qué.

Elegí la 1: el usuario habló del resultado y dejó la forma de construirlo en mis manos.

## Diseño

### Datos
- La pista tiene `{ type: 'pads', name: 'Launchpad', banks: [4][16] }`.
- Cada pad es `{ name, buf, gen?, c, start, end, pitch, vol, atk, dec, bright, rev, gate }`.
  - `gen` marca un sonido de ejemplo: se regenera al cargar y no se guarda como audio.
  - Un pad vacío tiene `buf: null`.
- Una celda (patrón) es `{ name, len: 16, hits: [{ b, p, s, semis? }] }`, donde `b` es el banco, `p` el pad, `s` el paso y `semis` el tono en modo Notas.
- Guardado:
  - En `project.js` se añade `banks` y cada pad se convierte con `withAudio` y `withBuf`.
  - En `storage.js` hay que reasignar `audio` dentro de `t.banks`.
  - Los campos que empiezan por `_` no se guardan, como hasta ahora.

### Sonido
- Una función de pad en `instruments.js` (aparte de `drumSample`):
  - un `AudioBufferSourceNode` con `playbackRate` = 2^(semitonos/12), con o sin inversión;
  - después un filtro paso bajo y una envolvente de ganancia.
- Va a la entrada de la pista (`ensureTrack(t).in`), así le llegan efectos, volumen y panorama.
- En vivo, «Mientras pulsas» corta el sonido al soltar.
- El motor (`engine.js`, `playStep`) toca los `hits` del paso en curso para las pistas `pads`, igual que la batería. Así funcionan también la vista Canción y `scheduleAll` (exportar).

### Grabación
- Reutiliza la grabación de muestras del motor (`recordSample`) con la entrada elegida. Después recorta el silencio y ajusta el volumen.

### Vista
- La distribución del boceto: pads a la izquierda, editor a la derecha y patrón debajo.
- La vista muestra la pista Launchpad elegida. Si no hay ninguna, la crea al entrar.
- El patrón que se edita es el de la celda seleccionada de esa pista. Si está vacía, se crea al poner el primer golpe.
- En la caja de Loops, la celda muestra una miniatura de los golpes, como la batería.

### Manual y pruebas
- **Manual:** una sección «Launchpad» y su enlace en el índice.
- **Pruebas:**
  - modelo y patrón;
  - guardar y abrir el proyecto con grabaciones en varios bancos;
  - recorte de silencio;
  - correspondencia de notas en modo Notas;
  - el motor programa los golpes de un patrón.

## Lo que decide quien lo construya

- Cómo se editan el volumen y la probabilidad por paso. Esto entra si cabe; si no, va a una mejora posterior.
- La forma exacta de las miniaturas en la caja de Loops.
- Los conflictos de teclas con atajos que ya existan. La barra espaciadora sigue siendo reproducir.
