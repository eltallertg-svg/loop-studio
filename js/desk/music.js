// Utilidades musicales de la versión de escritorio (sin dependencias, probadas con node --test).

export const STEPS = 16;
const NAMES = ['Do','Do#','Re','Re#','Mi','Fa','Fa#','Sol','Sol#','La','La#','Si'];

export const mtof = m => 440 * 2 ** ((m - 69) / 12);
export const noteName = m => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
export const isBlack = m => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);

/** Convierte una fila por paso (índice de fila o -1) en notas {s, m, l}. */
export function rowsToNotes(rows, midiByRow) {
  const out = [];
  rows.forEach((r, i) => {
    if (r < 0) return;
    let l = 1;
    while (i + l < STEPS && rows[i + l] < 0 && l < 4) l++;
    out.push({ s: i, m: midiByRow[r], l });
  });
  return out;
}

/** Devuelve la nota más grave de una vista de `rows` filas en la que quepan todas las notas. */
export function fitRange(notes, low, rows) {
  if (!notes.length) return low;
  const ms = notes.map(n => n.m), mn = Math.min(...ms), mx = Math.max(...ms);
  if (mn >= low && mx < low + rows) return low;
  return Math.max(12, Math.min(Math.floor(mn / 12) * 12, mx - rows + 1));
}

/** Paso dentro del compás más cercano a una posición en pasos (con decimales). */
export const stepAt = pos => ((Math.round(pos) % STEPS) + STEPS) % STEPS;

/** Duración en pasos entre dos posiciones: al menos 1, como mucho un compás. */
export const lengthBetween = (from, to) => Math.min(STEPS, Math.max(1, Math.round(to - from)));

/** Primera nota Do que tocan las teclas A W S… para un instrumento. */
export const defaultOctave = inst => Math.ceil(inst.low / 12) * 12 + (inst.cat === 'Bajos' ? 0 : 12);
