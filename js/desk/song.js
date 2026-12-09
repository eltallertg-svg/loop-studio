// Canción: para cada pista, qué loop (escena) suena en cada compás, o -1 si nada.
export const SONG_BARS = 32;

export const createSong = (tracks, bars = SONG_BARS) =>
  ({ bars, lanes: Object.fromEntries(tracks.map(t => [t.id, Array(bars).fill(-1)])) });

export function lane(song, t) {
  const l = song.lanes[t.id] ??= Array(song.bars).fill(-1);
  while (l.length < song.bars) l.push(-1);
  return l;
}

function grow(song, bars) {
  if (bars <= song.bars) return;
  song.bars = Math.ceil(bars / 8) * 8;
  Object.values(song.lanes).forEach(l => { while (l.length < song.bars) l.push(-1); });
}

/** Pone el loop `scene` de la pista en el compás `bar` (-1 lo borra). */
export function paint(song, t, bar, scene) {
  if (bar < 0 || (scene >= 0 && !t.cells[scene])) return false;
  grow(song, bar + 1);
  lane(song, t)[bar] = scene;
  return true;
}

export function sceneAt(song, t, bar) {
  const v = lane(song, t)[bar] ?? -1;
  return v >= 0 && t.cells[v] ? v : -1;
}

/** Número de compases hasta el último que tiene algo. */
export function songLength(song) {
  let n = 0;
  Object.values(song.lanes).forEach(l => { for (let i = l.length - 1; i >= n; i--) if (l[i] >= 0) { n = i + 1; break; } });
  return n;
}

/** Bloques seguidos del mismo loop en una pista. */
export function regions(song, t) {
  const out = [], l = lane(song, t);
  for (let i = 0; i < l.length; i++) {
    const s = sceneAt(song, t, i);
    if (s < 0) continue;
    const last = out.at(-1);
    if (last && last.scene === s && last.start + last.len === i) last.len++;
    else out.push({ start: i, len: 1, scene: s });
  }
  return out;
}

export function eraseRegion(song, t, bar) {
  const r = regions(song, t).find(r => bar >= r.start && bar < r.start + r.len);
  if (!r) return false;
  for (let i = r.start; i < r.start + r.len; i++) lane(song, t)[i] = -1;
  return true;
}

/** Añade una escena al final de la canción durante `bars` compases. Devuelve el compás donde empieza. */
export function appendSection(song, tracks, scene, bars) {
  const start = songLength(song);
  grow(song, start + bars);
  tracks.forEach(t => { for (let i = 0; i < bars; i++) lane(song, t)[start + i] = t.cells[scene] ? scene : -1; });
  return start;
}

/** Copia a la canción lo que está sonando ahora (grabar el arreglo desde la vista Loops). */
export function recordBar(song, tracks, bar) {
  grow(song, bar + 1);
  tracks.forEach(t => { lane(song, t)[bar] = t.playing >= 0 && t.cells[t.playing] ? t.playing : -1; });
}

export function demoSong(tracks) {
  const song = createSong(tracks);
  [[0, 4], [1, 8], [2, 8], [3, 4]].forEach(([s, n]) => appendSection(song, tracks, s, n));
  return song;
}
