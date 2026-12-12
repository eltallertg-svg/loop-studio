# Importar canción: diseño

Fecha: 2026-12-12 · Versión de escritorio de LOOP STUDIO

## Para qué

El usuario quiere meter en Loop Studio canciones completas que hizo en Suno (MP3 o WAV de 2 a 4 minutos) y trabajar encima de ellas:
- tocar y grabar loops y el Launchpad a tiempo con la canción;
- separarla en pistas para quitar o remezclar la voz, la batería o el bajo;
- cortar trozos para convertirlos en loops o en sonidos de pads.

Aprobó la propuesta: «Sí, prepáralo».

## Cómo funciona hoy (y por qué no sirve)

- «Mis audios» trata cualquier archivo como un loop de 1 a 8 compases. Calcula un `bpm` ficticio para encajar el archivo en esos compases.
- El motor (`engine.js`, `playStep`) solo toca **un compás** de cada celda de audio. Al ritmo `session.bpm / c.bpm`, la reproducción se corta al final del primer compás.
- Una canción de 3 minutos sonaría unas 10 veces más rápido y cortada.
- **Error que ya existe:** un loop importado de 2 a 8 compases solo hace sonar su primer compás, acelerado.

## Objetivos

- **Importar canción:**
  - Al soltar o elegir en «Mis audios» un archivo de **más de 30 s**, entra como canción. Los más cortos siguen entrando como loop.
  - También se puede con «Importar canción…» en el menú del proyecto.
  - Crea una pista de audio con el nombre del archivo. La canción se pone en la primera escena libre de esa pista y se pinta en la vista Canción desde el compás 1, durante todos sus compases.
  - Después se abre la vista Canción.
- **Tempo y tonalidad:**
  - Detecta el tempo (60–180 BPM) y dónde empieza el primer compás.
  - Pone el tempo del proyecto al de la canción (redondeado a entero) y la tonalidad del proyecto a la de la canción.
  - Un aviso dice lo que ha detectado.
  - En el editor de la canción el tempo se puede corregir a mano: un campo numérico, ½× y 2×, y mover el inicio del primer compás.
- **Reproducción a su velocidad:**
  - Cada compás del proyecto toca el compás correspondiente de la canción, sin cortes, a ritmo `session.bpm / c.bpm`. Con el tempo detectado eso es 1 (o como mucho un 0,5 % por el redondeo, inaudible).
  - En la vista Canción, el compás de la canción que suena es la posición dentro del bloque pintado: si recortas o mueves bloques, suena el trozo que toca.
  - En Loops, la celda recorre todos sus compases y vuelve a empezar.
- **Separar la canción entera:** «Separar pistas» funciona con la canción completa. Procesa por trozos, enseña el progreso sin bloquear la app y crea pistas largas, una por parte (Batería, Bajo, Voz, Resto), pintadas igual que la original.
- **Cortar trozos:**
  - En el editor de la canción se eligen compases arrastrando sobre la onda, con una regla de compases.
  - **Crear loop**: añade la selección a «Mis audios» como loop (de 1 a 8 compases).
  - **Al Launchpad**: pone la selección (como mucho 8 s) en el primer pad vacío de la pista Launchpad. Si no hay pista, la crea.
- **Arreglar el error de los loops de varios compases:** los loops importados guardan cuántos compases tienen (`bars`) y suenan enteros.
- Se guarda con el proyecto, se exporta a WAV y está explicado en el manual.

## Lo que no entra

- Cambiar el tempo sin cambiar el tono (time-stretch). Si el usuario cambia el tempo del proyecto después, la canción va más rápida o más lenta y cambia de tono, como un tocadiscos. El editor lo avisa.
- Leer de Suno las partes ya separadas. Si las descarga, se importan una a una como canción y encajan por tener la misma duración.
- La versión de móvil.

## Lo que no puede pasar

- Que la canción suene acelerada, cortada o desfasada respecto a los loops.
- Que la app se quede congelada durante minutos al separar o al detectar el tempo.
- Perder la canción o sus pistas separadas al guardar y abrir el proyecto.

## Formas de construirlo

1. **Celda de audio larga, tocada compás a compás (elegida).** Una celda de audio normal con `bars` y `off` (inicio del primer compás, en segundos). En cada compás, el motor toca el compás que corresponde con fuentes seguidas y a tiempo exacto, así que sin huecos. Encaja con escenas, Canción, Mezcla, exportar, guardar y separar sin piezas nuevas en la interfaz, y arregla de paso el error de los loops de varios compases.
2. **Una sola fuente continua por bloque.** Suena perfectamente continua, pero hay que buscar la posición al empezar a mitad de canción, al saltar o al cambiar de bloque, y llevar el control de cuándo pararla. Es más código y da más errores con el arranque desde cualquier compás.
3. **Pista especial «canción» fuera del sistema de escenas.** No se podría lanzar desde Loops ni cortar en bloques, y habría que duplicar la mezcla y la exportación.

Elegí la 1: el usuario habló del resultado y dejó la forma de construirlo en mis manos.

## Diseño

- **Modelo:** celda de audio `{ name, buf, bpm, bars, off?, long? }`.
  - `bars` = número de compases. Por defecto 1, así los proyectos antiguos no cambian.
  - `long: true` marca una canción importada (para la interfaz).
  - Al importar un loop, `bars` se calcula como hasta ahora (redondeo a 1–8 compases) y se guarda.
- **Motor:** para una celda de audio con `bars > 1`, en el paso 0 de cada compás:
  - `k` = índice de compás dentro de la celda.
    - En Canción, `k` = compás actual − inicio del bloque (usando `regions`).
    - En Loops, `k` = compases desde que se lanzó la celda, módulo `bars`.
  - Se toca desde `off + k · barSec(c.bpm)` durante `barSec(c.bpm)` de audio.
  - Con `bars = 1` se comporta como hasta ahora.
- **Tempo:** `detectTempo(mono, sr) → { bpm, off, confidence }` en un módulo nuevo y probado con node.
  - Envolvente de ataques (flujo espectral sobre la señal reducida a unos 11 kHz).
  - Autocorrelación en 60–180 BPM con preferencia suave por la zona de 90–130.
  - Fase del pulso con más energía de ataques. El primer tiempo de compás es la fase, de las 4, con más ataques graves.
- **Tonalidad:** `chroma` y `detectKey` de `analysis.js` sobre la canción, como mucho 60 s del centro.
- **Separar por trozos:**
  - Se decide una vez si el audio es estéreo de verdad.
  - Se procesa en ventanas de unos 20 s con unos 2 s de solape y fundido.
  - La interfaz respira entre trozos y la barra de progreso avanza por trozo.
  - `separate` acepta una opción para forzar estéreo o mono.
- **Editor de la canción** (pestaña Audio de una celda larga):
  - onda completa con regla de compases;
  - tempo detectado (editable, ½×, 2×) e inicio;
  - selección de compases arrastrando;
  - botones Crear loop, Al Launchpad y Separar pistas.
- **Vista Canción:** cada bloque de una celda larga dibuja el trozo de onda que le toca.
- **Guardar:** el audio va por referencia, como hasta ahora; `bars`, `off` y `long` se guardan en el documento.

## Lo que decide quien lo construya

- Los umbrales exactos de la detección de tempo, el tamaño de las ventanas de separación y el fundido.
- Cómo se ve la selección de compases y la regla.
- El texto exacto de los avisos.
- **Riesgo:** una canción estéreo de 3 min ocupa unos 63 MB en memoria y en el almacenamiento, y las 4 pistas separadas, unos 250 MB más. Hay que comprobar en la app de Mac que guardar y abrir funcionan con ese tamaño.
