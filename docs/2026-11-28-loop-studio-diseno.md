# LOOP STUDIO: documento de diseño

Fecha: 28-11-2026 · Estado: pendiente de aprobación
Maqueta de referencia: `maqueta/index.html`

## 1. Intención

LOOP STUDIO es una app musical que funciona en el navegador. Con ella, una persona hace una **canción completa en el iPhone**, desde la batería hasta el archivo WAV final. Tiene que verse y sentirse como un producto profesional, al nivel de Ableton, Logic o una MPC, pero con muchos menos controles a la vista. Se construye por fases y cada fase entrega algo que suena y se puede usar.

## 2. Objetivos

- Crear un ritmo, un bajo y un sintetizador en pocos minutos, sin conocimientos de música: una escala fija evita las notas que desafinan.
- Combinar varios patrones (A, B, C, D) y ordenarlos en una línea de tiempo para formar intro, estrofa, estribillo y final.
- Importar audio WAV o MP3 y mezclarlo con lo demás.
- Mezclar con volumen, mute, solo, panorama y reverb.
- Ajustar el sonido en detalle con mandos giratorios minimalistas y un ecualizador de curva por pista.
- Importar una canción completa y separarla en voz, batería, bajo y otros, para quitar la voz o cualquier instrumento.
- Guardar y recuperar proyectos.
- Exportar la canción completa a WAV.

**No son objetivos por ahora**
- Grabar voz o instrumentos con el micrófono.
- Plugins y efectos complejos.
- Automatización.
- Colaboración en tiempo real.
- Sincronizar proyectos en la nube.

**Fracasaría, aunque funcionara técnicamente, si:**
- Pierde el tempo o tiene cortes de audio en el iPhone.
- Hace falta un manual para hacer el primer ritmo.
- Parece una plantilla genérica: degradados por todas partes, emojis o controles de aspecto barato.
- Se pierde un proyecto guardado.

## 3. Restricciones

- **Plataforma:** iPhone en **vertical**, en Safari, como plataforma principal. Después se adapta a iPad y a Mac con la misma base.
- **Tecnología:** HTML, CSS y JavaScript, sin instalar nada. Se puede añadir a la pantalla de inicio como app (PWA) para usarla a pantalla completa y para que Safari no borre los datos.
- **Primer sonido:** Safari solo deja sonar el audio después de que el usuario toque algo. El primer toque de reproducir o de un paso activa el audio.
- **Interruptor de silencio del iPhone:** si está activado, puede silenciar el audio de la web. Se resolverá con la técnica habitual de desbloquear el audio mediante un elemento `<audio>`.
- **Tamaño mínimo:** todo lo que se pulsa mide al menos 44 puntos. En la maqueta los pasos miden unos 38 y hay que agrandarlos.

## 4. Enfoques considerados

**Cómo se monta la canción** (lo eligió el usuario)
1. **Cadena de patrones (A A B A).** Es la más sencilla, pero la estructura de la canción se ve poco.
2. **Línea de tiempo con bloques.** **Elegida.** Muestra la canción entera de un vistazo y permite que el audio importado dure varios compases.
3. **Escenas para tocar en directo.** Es divertida, pero no sirve bien para terminar una canción.

**Orientación** (lo eligió el usuario)
- **Vertical, con pestañas abajo.** **Elegida.** Los 16 pasos se muestran en 2 filas de 8.
- Horizontal. Descartada.

**Tecnología de audio** (decisión mía)
1. **Web Audio con Tone.js.** **Elegida.** Mantiene el tempo con precisión, trae sintetizadores y permite generar el WAV sin reproducir en tiempo real.
2. **Web Audio sin bibliotecas.** Supone mucho más trabajo y más riesgo de que el tempo se desajuste.
3. **Un framework de interfaz como React.** Es innecesario para este tamaño. Se usarán módulos de JavaScript sin framework.

**Separación de canciones en voz e instrumentos** (lo eligió el usuario)
1. **En el propio iPhone, con un modelo de IA.** **Elegida.** El audio no sale del teléfono, es gratis y funciona sin conexión. La pega es que el modelo se descarga una vez (entre 80 y 170 MB) y separar una canción tarda varios minutos.
2. **Con un servicio externo.** Descartada por ahora: cuesta dinero, obliga a subir la canción y necesita cuenta y servidor. Podría añadirse más adelante como "modo rápido".

**Estética** (lo eligió el usuario)
- La app tendrá **las dos versiones, oscura y clara**. El selector está en el menú del proyecto, en "Apariencia".

## 5. Lo decidido sobre la experiencia

**Estructura de pantallas.** La barra flotante de abajo tiene tres pestañas: **Patrón**, **Canción** y **Mezcla**. Pegado a ella, y unido con una forma líquida, está el botón ámbar de **reproducir y parar**, que siempre está visible.

**Patrón**
- **Arriba:** el nombre del proyecto, el botón de grabar, el menú y el BPM en números grandes. El BPM se cambia arrastrando el número o con los botones de menos y más.
- **Debajo:** los patrones A, B, C y D, y las pistas Batería, Bajo, Synth y Audio.
- **Batería:** cuatro instrumentos (bombo, caja, hi-hat y percusión). Cada uno tiene 16 pasos en 2 filas de 8, con M y S propios.
- **Bajo y Synth:** una cuadrícula de 6 notas en la escala de La menor pentatónica por 16 pasos. Admite una nota por paso.
- **Audio:** la forma de onda del archivo y el botón "Importar WAV o MP3". Debajo, la **canción separada**: cuatro canales (Voz, Batería, Bajo y Otros), cada uno con su forma de onda, M y S. Para quitar la voz basta con silenciar su canal.

**Mandos giratorios.** Son minimalistas: un aro fino con el arco del valor en el color de la pista. Se giran arrastrando hacia arriba o hacia abajo, con doble toque vuelven al valor inicial y mientras se mueven muestran el valor.
- **Junto al BPM:** Swing.
- **Cada instrumento de batería:** Afinar, Caída, Tono y Reverb. Se despliegan con un botón propio en cada instrumento.
- **Bajo y Synth:** Filtro, Resonancia, Caída y Reverb.
- **Mezcla:** Pan y Reverb en cada canal.

**Curvas de sonido (EQ).** En Mezcla, cada canal tiene un botón EQ que abre un panel con la curva de frecuencias. Tiene tres puntos que se arrastran (graves, medios y agudos) y ajustan frecuencia y ganancia hasta ±15 dB. El botón "Plano" deja la curva como estaba.

**Canción**
- Arriba, la duración en números grandes y una barra proporcional con las secciones de la canción.
- Debajo, la línea de tiempo por compases, con una fila por pista y bloques de colores que se arrastran, se alargan y se duplican.

**Mezcla**
- El nivel de salida en grande.
- Un fader vertical por canal, con vúmetro, mute y solo.

**Menú del proyecto:** Apariencia, Guardar, Abrir, Importar audio y Exportar WAV.

**Estilo visual**
- **Tipografía:** Urbanist, una geométrica muy legible. Los números grandes son el elemento protagonista.
- **Formas:** píldoras con borde fino, tarjetas muy redondeadas y una única luz ámbar difusa en la esquina superior derecha.
- **Colores de las pistas:**

| Pista | Color | Código |
|---|---|---|
| Bombo | ámbar | #F2A93B |
| Caja | azul | #4C8DF6 |
| Hi-hat | verde agua | #4FC3A1 |
| Percusión | violeta | #A98BF0 |
| Bajo | coral | #F07A6A |
| Synth | amarillo | #E6CF4E |

- **Movimiento:** solo en respuesta a lo que hace el usuario (cambio de pestaña, apertura del menú, pulsación de pasos). Respeta la opción "reducir movimiento" del sistema.

## 6. Fases

| Fase | Qué entrega | Cómo sabemos que está hecha |
|---|---|---|
| 0 | Maqueta de estilo (hecha) | Aprobada |
| **1** | **Primera versión que suena:** batería de 16 pasos, bajo y synth, BPM y swing, patrones A a D, mandos de sonido, mezclador con volumen, mute, solo, pan, reverb y EQ de curva, los dos temas, instalable como app | Suena estable en un iPhone real durante 10 minutos sin desajustes; con el patrón A sonando se puede cambiar al B sin cortes; mover un mando o la curva no produce chasquidos |
| 2 | Guardar y abrir proyectos en el dispositivo (IndexedDB) y exportar o importar el proyecto como archivo | Cerrar y reabrir la app conserva todo, incluidos los mandos y las curvas |
| 3 | Pestaña Canción: línea de tiempo con bloques que se arrastran, se alargan y se duplican | Se monta una canción de 16 compases solo con el dedo |
| 4 | Exportar la canción a WAV, que se guarda en Archivos o se comparte | El WAV suena igual que en la app |
| 5 | Importar WAV o MP3, con su forma de onda y ajuste al tempo | Un loop importado queda sincronizado con la batería |
| 6 | Separar una canción en el iPhone en Voz, Batería, Bajo y Otros, con mute y solo por canal y una barra de progreso | Una canción de 3 minutos se separa en un iPhone reciente sin que la app se cierre, y al silenciar la Voz queda la base |
| 7 | Grabar patrones en directo | Lo tocado queda en el patrón ajustado a la rejilla de pasos |
| 8 | Adaptación a iPad y Mac | Diseño a dos columnas y atajos de teclado |

## 7. Decisiones mías para que las revises

1. **"Grabar patrones" significa** que, con la grabación activada, tocas unos pads mientras suena el patrón y cada golpe se coloca en el paso más cercano. No es grabar el micrófono.
2. **Ajuste del audio importado al BPM:**
   - Primero, la duración se encaja en compases enteros y el archivo se acelera o se frena. Esto también cambia el tono, como en un tocadiscos.
   - Más adelante, una opción de mayor calidad que cambie la velocidad sin cambiar el tono.
3. **La escala fija** del bajo y del synth es La menor pentatónica. Más adelante se podrá elegir tonalidad y escala.
4. **Tamaño de los patrones:** cada uno dura 1 compás de 16 pasos. Los patrones de 2 y 4 compases se dejan para después de la fase 3.
5. **Proyecto de ejemplo:** el proyecto nuevo arranca con el ritmo de la maqueta ya cargado, para que suene desde el primer toque.
6. **Tema por defecto:** el oscuro. La opción "Automática", que sigue al sistema, queda para más adelante.
7. **Modelo de separación:** Demucs (versión htdemucs o equivalente) ejecutado con ONNX Runtime Web. Usará la tarjeta gráfica del iPhone (WebGPU) cuando esté disponible y, si no, el procesador. La canción se procesa por trozos para no agotar la memoria. El modelo se descarga solo cuando alguien separa su primera canción y se guarda en el dispositivo.
8. **Aviso de derechos:** al separar una canción, la app recordará que es para práctica y uso personal.
9. **El EQ tiene tres bandas:** graves (30–400 Hz), medios (200 Hz–6 kHz) y agudos (2–16 kHz). Más bandas, si hacen falta, después de la fase 1.

## 8. Lo que queda a criterio de quien lo construya

- La organización interna del código en módulos (audio, estado, vistas).
- Los parámetros exactos de los sonidos de batería y sintetizador.
- Los detalles de las animaciones.
