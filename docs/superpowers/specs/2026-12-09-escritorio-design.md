# LOOP STUDIO · Versión de escritorio — diseño

Aprobado por el usuario el 2026-12-09 a partir de la maqueta `maqueta/escritorio.html` («Sí, constrúyela» y «ponlo todo»).

## Intención

Una caja de loops para hacer música en el Mac, ancha y a pantalla casi completa, con la sensación de una app
profesional (referencia: Logic Pro / GarageBand) pero con el aspecto propio de LOOP STUDIO (grafito, ámbar,
un color por pista, números grandes, Urbanist). El usuario quiere tener loops, arrastrarlos, subir y bajar
volúmenes, tocar instrumentos, grabar guitarra y voz, y montar canciones completas.

La versión de iPhone sigue existiendo tal como está; la de escritorio es una interfaz aparte.

## Objetivos (todo lo pedido, por fases)

- **A. Base de escritorio** (esta fase): rejilla de loops (pistas × escenas), biblioteca con pestañas
  Instrumentos / Loops, arrastrar y soltar, volumen / panorama / M / S, editor inferior (pasos de batería,
  editor de notas, teclado tocable, forma de onda), 15 instrumentos sintetizados y 3 kits, grabación con pads,
  teclado del ordenador y MIDI, pista de guitarra / micrófono que graba 1 compás, importar WAV/MP3, temas
  oscuro y claro. App de Mac con ventana grande, permiso de micrófono y MIDI nativo (CoreMIDI).
- **B. Canción y mezclador**: vista Canción (línea de tiempo de escenas y bloques), mezclador completo con
  faders verticales y medidores.
- **C. Efectos y masterización**: EQ, compresor, delay, reverb y saturación «analógica» por pista;
  cadena de masterización en la salida con un ajuste automático.
- **D. Guardar, exportar y captura**: proyectos en IndexedDB, exportar WAV de la canción, captura de lo último
  que tocaste (estilo Flashback: notas MIDI y audio de entrada siempre en un búfer).
- **E. Sampler**: cargar un audio, cortarlo en trozos y tocarlo con el teclado o los pads.
- **F. Avanzado**: separar una canción en pistas (voz, batería, bajo, otros) en el propio equipo,
  detección de acordes, corrección de tono de la voz.

## No objetivos y anti-objetivos

- No admite plug-ins de terceros (AU/VST): una app web no puede cargarlos.
- No es una copia de Logic: misma idea de distribución, aspecto propio.
- Anti-objetivo: que se vuelva difícil. Cada pantalla debe seguir entendiéndose sin manual.

## Restricciones

- HTML/CSS/JS sin compilación, módulos ES, pruebas con `node --test`.
- La app de Mac es un WKWebView: Web MIDI no existe ahí (se usa CoreMIDI y se pasa a la página);
  `getUserMedia` sí funciona (comprobado: contexto seguro con el esquema propio).
- Sin dependencias nuevas en la fase A (Web Audio directo, como en la maqueta).

## Enfoques considerados (fase A)

1. **Interfaz de escritorio aparte, con su propio motor Web Audio** (elegido). Se porta la maqueta probada a
   módulos; el iPhone no se toca. Coste: dos modelos de proyecto hasta unificar en la fase D.
2. Migrar el iPhone al nuevo modelo de pistas × escenas a la vez. Más coherente, pero arriesga romper la app
   del iPhone que el usuario aún está probando.
3. Usar Tone.js también en escritorio. Innecesario: el programador con margen de la maqueta ya funciona y
   da más control sobre las notas sostenidas en vivo.

## Decisiones (mías, revisables)

- Entrada: `app/escritorio.html`. La web abre la versión de escritorio automáticamente en pantallas anchas con
  ratón; la app de Mac abre siempre la de escritorio.
- Ventana de Mac: al abrir ocupa ~90 % del área visible, mínimo 1100 × 700.
- Loops de 1 compás, 16 pasos; las notas tienen inicio, nota MIDI y duración en pasos.
- 5 escenas (Intro, Estrofa, Estribillo, Final, una libre); se podrán añadir más en la fase B.
- Los instrumentos son sintetizados; muestras reales se valoran en la fase E.
