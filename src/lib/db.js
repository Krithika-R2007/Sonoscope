// Field library in IndexedDB. Nothing leaves the device unless cloud sync is switched on.
export const DB_NAME = 'sonoscope';
const VERSION = 1;

let dbp = null;
export function openDb() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const rec = db.createObjectStore('recordings', { keyPath: 'id' });
      rec.createIndex('createdAt', 'createdAt');
      rec.createIndex('environmentType', 'environmentType');
      db.createObjectStore('analyses', { keyPath: 'recordingId' });
      db.createObjectStore('search', { keyPath: 'token' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbp = null; };
      resolve(db);
    };
    req.onerror = () => { dbp = null; reject(req.error); };
    req.onblocked = () => reject(new Error('The library is open in another tab.'));
  });
  return dbp;
}

const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
const val = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export const tokenize = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .split(/[^a-z0-9]+/).filter((t) => t.length > 1);

export function tokensFor(rec, analysis) {
  const parts = [rec.name, rec.environmentType, rec.collection, ...(analysis?.events || []).flatMap((e) => [e.label, e.category])];
  return [...new Set(parts.flatMap(tokenize))];
}

async function indexTokens(tx, id, tokens, add) {
  const store = tx.objectStore('search');
  for (const token of tokens) {
    const row = (await val(store.get(token))) || { token, ids: [] };
    const ids = new Set(row.ids);
    if (add) ids.add(id); else ids.delete(id);
    if (ids.size) store.put({ token, ids: [...ids] }); else store.delete(token);
  }
}

export async function saveListening(rec, analysis) {
  const db = await openDb();
  const tx = db.transaction(['recordings', 'analyses', 'search'], 'readwrite');
  tx.objectStore('recordings').put(rec);
  tx.objectStore('analyses').put({ ...analysis, recordingId: rec.id });
  await indexTokens(tx, rec.id, tokensFor(rec, analysis), true);
  await done(tx);
}

export async function listRecordings() {
  const db = await openDb();
  const tx = db.transaction('recordings');
  const out = [];
  await new Promise((res, rej) => {
    const cur = tx.objectStore('recordings').index('createdAt').openCursor(null, 'prev');
    cur.onsuccess = () => {
      const c = cur.result;
      if (!c) return res();
      const { audioBlob, ...light } = c.value; // keep listings light
      out.push({ ...light, hasAudio: !!audioBlob });
      c.continue();
    };
    cur.onerror = () => rej(cur.error);
  });
  return out;
}

export async function getRecording(id) {
  const db = await openDb();
  return val(db.transaction('recordings').objectStore('recordings').get(id));
}

export async function getAnalysis(id) {
  const db = await openDb();
  return val(db.transaction('analyses').objectStore('analyses').get(id));
}

export async function updateRecording(id, patch) {
  const db = await openDb();
  const rec = await getRecording(id);
  const analysis = await getAnalysis(id);
  if (!rec) return;
  const next = { ...rec, ...patch };
  const tx = db.transaction(['recordings', 'search'], 'readwrite');
  await indexTokens(tx, id, tokensFor(rec, analysis), false);
  tx.objectStore('recordings').put(next);
  await indexTokens(tx, id, tokensFor(next, analysis), true);
  await done(tx);
  return next;
}

export async function deleteRecording(id) {
  const db = await openDb();
  const rec = await getRecording(id);
  const analysis = await getAnalysis(id);
  const tx = db.transaction(['recordings', 'analyses', 'search'], 'readwrite');
  if (rec) await indexTokens(tx, id, tokensFor(rec, analysis), false);
  tx.objectStore('recordings').delete(id);
  tx.objectStore('analyses').delete(id);
  await done(tx);
}

// Prefix search on the inverted index; every query token must match.
export async function search(query) {
  const tokens = tokenize(query);
  if (!tokens.length) return null;
  const db = await openDb();
  const store = db.transaction('search').objectStore('search');
  let result = null;
  for (const t of tokens) {
    const rows = await val(store.getAll(IDBKeyRange.bound(t, `${t}\uffff`)));
    const ids = new Set(rows.flatMap((r) => r.ids));
    result = result ? new Set([...result].filter((x) => ids.has(x))) : ids;
  }
  return result;
}

export function deleteDatabase(name = DB_NAME) {
  return new Promise((resolve, reject) => {
    if (name === DB_NAME && dbp) { dbp.then((d) => d.close()).catch(() => {}); dbp = null; }
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve(false);
  });
}

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
