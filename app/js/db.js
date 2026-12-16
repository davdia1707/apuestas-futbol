// Almacenamiento en el propio móvil (IndexedDB). Tu historial NO sale del teléfono:
// haz copias con "Exportar copia" en Ajustes.
const DB_NAME = 'apuestas-futbol';
const VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('bets')) db.createObjectStore('bets', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('odds')) db.createObjectStore('odds', { keyPath: 'fixtureId' });
      if (!db.objectStoreNames.contains('evals')) db.createObjectStore('evals', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const r = fn(s);
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : r);
    t.onerror = () => reject(t.error);
  }));
}

export const db = {
  all: store => tx(store, 'readonly', s => s.getAll()),
  get: (store, key) => tx(store, 'readonly', s => s.get(key)),
  put: (store, val, key) => tx(store, 'readwrite', s => (key !== undefined ? s.put(val, key) : s.put(val))),
  del: (store, key) => tx(store, 'readwrite', s => s.delete(key)),
  clear: store => tx(store, 'readwrite', s => s.clear()),
};

export function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
