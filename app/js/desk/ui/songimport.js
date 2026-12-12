// Importar una canción entera (por ejemplo, de Suno): tempo, tonalidad, pista propia y vista Canción.
import { toast } from './controls.js';
import { addAudioTrack } from '../model.js';
import { songCell, placeSong } from '../songaudio.js';
import { detectTempo } from '../tempo.js';
import { chroma, detectKey, keyLong } from '../analysis.js';

export const SONG_MIN_SECS = 30;

/** Mezcla a mono un trozo [from, to) del audio, en muestras. */
function monoPart(buf, from, to) {
  const n = Math.max(0, to - from), out = new Float32Array(n), chs = buf.numberOfChannels;
  for (let c = 0; c < chs; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[from + i] / chs; }
  return out;
}

export function setupSongImport(app) {
  const { session, engine } = app;

  /** Analiza el audio y lo pone como canción en una pista nueva. */
  app.importSongBuffer = async (name, buf) => {
    toast('Analizando «' + name + '»: tempo y tonalidad…');
    await new Promise(r => setTimeout(r, 30)); // que se vea el aviso antes del cálculo
    const sr = buf.sampleRate;
    const tempo = detectTempo(monoPart(buf, 0, Math.min(buf.length, sr * 90)), sr);
    const mid = Math.floor(buf.length / 2), half = Math.min(buf.length / 2, sr * 30);
    const key = detectKey(chroma(monoPart(buf, Math.floor(mid - half), Math.floor(mid + half)), sr));
    if (engine.isPlaying()) app.stop();
    const t = addAudioTrack(session, name, session.tracks.at(-1));
    const cell = songCell(name, buf, tempo);
    t.cells[0] = cell;
    placeSong(session.song, t, 0, cell.bars);
    app.setBpm(tempo.bpm);
    if (key) session.key = { root: key.root, minor: key.minor };
    app.sel = { t: session.tracks.indexOf(t), s: 0 }; app.dirty = true;
    app.renderKey && app.renderKey();
    app.setView('song');
    toast(`«${name}»: ${cell.bars} compases · ${session.bpm} BPM${tempo.confidence < .3 ? ' (tempo aproximado)' : ''}${key ? ' · ' + keyLong(session.key) : ''}`);
    return t;
  };

  /** Desde un archivo (menú del proyecto o «Mis audios»). */
  app.importSong = async file => {
    let buf;
    try { buf = await engine.decode(await file.arrayBuffer()); }
    catch { toast('No se pudo leer ' + file.name); return null; }
    return app.importSongBuffer(file.name.replace(/\.[^.]+$/, ''), buf);
  };
}
