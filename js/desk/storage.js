// Proyectos guardados en IndexedDB: el documento en «projects» y cada audio en «audio».
// Los audios se guardan una sola vez (por su id) y se borran cuando ya nadie los usa.
const DB = 'loopstudio-desk', VERSION = 1;
let dbp = null;

function db() {
  return dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('projects', { keyPath: 'id' });
      d.createObjectStore('audio', { keyPath: 'key' }).createIndex('pid', 'pid');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbp = null; rej(r.error); };
  });
}
const done = tx => new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); });
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

/** Cambia las referencias 'a0', 'a1'… del documento por ids estables de cada audio. */
function stableIds(doc, audios) {
  const map = new Map(), byId = new Map();
  audios.forEach((buf, k) => { buf._sid ??= uid(); map.set(k, buf._sid); byId.set(buf._sid, buf); });
  const fix = o => { if (o && o.audio) o.audio = map.get(o.audio); if (o && o.origAudio) o.origAudio = map.get(o.origAudio); };
  doc.tracks.forEach(t => { t.cells.forEach(fix); fix(t.sample); Object.values(t.pads || {}).forEach(fix); (t.banks || []).flat().forEach(fix); });
  doc.myAudio.forEach(a => { a.audio = map.get(a.audio); });
  return byId;
}

export async function saveProject(project, doc, audios) {
  const d = await db(), byId = stableIds(doc, audios);
  project.id ??= uid();
  const pid = project.id;
  const have = new Set(await req(d.transaction('audio').objectStore('audio').index('pid').getAllKeys(pid)));
  const tx = d.transaction(['projects', 'audio'], 'readwrite'), as = tx.objectStore('audio');
  tx.objectStore('projects').put({ id: pid, name: project.name, updated: Date.now(), doc });
  byId.forEach((buf, sid) => {
    const key = pid + '/' + sid;
    if (have.delete(key)) return;
    const channels = []; for (let c = 0; c < buf.numberOfChannels; c++) channels.push(new Float32Array(buf.getChannelData(c)));
    as.put({ key, pid, sid, sampleRate: buf.sampleRate, channels });
  });
  have.forEach(key => as.delete(key));
  await done(tx);
  return pid;
}

export async function listProjects() {
  const d = await db(), all = await req(d.transaction('projects').objectStore('projects').getAll());
  return all.map(({ id, name, updated }) => ({ id, name, updated })).sort((a, b) => b.updated - a.updated);
}

export async function loadProject(pid) {
  const d = await db(), tx = d.transaction(['projects', 'audio']);
  const p = await req(tx.objectStore('projects').get(pid));
  if (!p) return null;
  const rows = await req(tx.objectStore('audio').index('pid').getAll(pid)), audios = new Map();
  rows.forEach(r => {
    const buf = new AudioBuffer({ length: r.channels[0].length, numberOfChannels: r.channels.length, sampleRate: r.sampleRate });
    r.channels.forEach((ch, i) => buf.copyToChannel(ch, i));
    buf._sid = r.sid; audios.set(r.sid, buf);
  });
  return { project: { id: p.id, name: p.name, updated: p.updated }, doc: p.doc, audios };
}

export async function deleteProject(pid) {
  const d = await db(), keys = await req(d.transaction('audio').objectStore('audio').index('pid').getAllKeys(pid));
  const tx = d.transaction(['projects', 'audio'], 'readwrite');
  tx.objectStore('projects').delete(pid); keys.forEach(k => tx.objectStore('audio').delete(k));
  await done(tx);
}
