// Exportar la canción: se renderiza sin conexión con el mismo motor (instrumentos, efectos y mastering)
// y se guarda como WAV. En la app de Mac el archivo pasa a un diálogo nativo de guardar.
import { createEngine } from './engine.js';
import { barSec } from './loops.js';
import { songLength } from '../song.js';
import { STEPS } from '../music.js';
import { encodeWav } from '../wav.js';

export async function renderSong(session, onProgress, sampleRate = 44100) {
  const len = songLength(session.song);
  if (!len) throw new Error('vacía');
  const clone = {
    ...session, mode: 'song', loopSong: false, songPos: 0, arrRec: null,
    tracks: session.tracks.map(t => ({ ...t, playing: -1, queued: null, pendingRec: null, inOn: false })),
  };
  const secs = len * barSec(session.bpm) + 3;
  const oc = new OfflineAudioContext(2, Math.ceil(secs * sampleRate), sampleRate);
  const eng = createEngine(clone, {}, { ctx: oc });
  // Se programa por tramos de 2 compases mientras se renderiza: así nunca hay miles de nodos a la vez.
  const total = len * STEPS, chunk = STEPS * 2, sd = barSec(session.bpm) / STEPS, t0 = .05;
  eng.scheduleAll(Math.min(chunk, total), t0);
  for (let from = chunk; from < total; from += chunk) {
    const at = Math.max(0, t0 + from * sd - .5);
    oc.suspend(Math.floor(at * sampleRate / 128) * 128 / sampleRate).then(() => {
      eng.scheduleAll(Math.min(from + chunk, total), t0, from);
      onProgress?.(from / total);
      oc.resume();
    });
  }
  return oc.startRendering();
}

export function bufferToWav(buf, bits = 16) {
  const ch = []; for (let c = 0; c < buf.numberOfChannels; c++) ch.push(buf.getChannelData(c));
  return encodeWav(ch, buf.sampleRate, bits);
}

/** Entrega un archivo al usuario: diálogo nativo en la app de Mac, descarga en el navegador. */
export async function deliverFile(name, arrayBuffer, mime = 'audio/wav') {
  const native = window.webkit?.messageHandlers?.saveFile;
  if (native) {
    const bytes = new Uint8Array(arrayBuffer); let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    native.postMessage({ name, base64: btoa(bin) });
    return 'native';
  }
  const url = URL.createObjectURL(new Blob([arrayBuffer], { type: mime }));
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'download';
}
