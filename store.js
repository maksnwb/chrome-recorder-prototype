// IndexedDB helpers. "chunks" holds locked parts, "settings" holds the public key only.
const openDb = () => new Promise((resolve, reject) => {
  const q = indexedDB.open('recorder', 1);
  q.onupgradeneeded = () => {
    q.result.createObjectStore('chunks', { autoIncrement: true });
    q.result.createObjectStore('settings');
  };
  q.onsuccess = () => resolve(q.result);
  q.onerror = () => reject(q.error);
});

async function run(store, mode, action) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      // strict durability: the write counts only once it is on the disk, not in a cache
      const tx = db.transaction(store, mode, { durability: 'strict' });
      const q = action(tx.objectStore(store));
      tx.oncomplete = () => resolve(q.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

const addChunk = (chunk) => run('chunks', 'readwrite', (s) => s.add(chunk));
const allChunks = () => run('chunks', 'readonly', (s) => s.getAll());
const clearChunks = () => run('chunks', 'readwrite', (s) => s.clear());
const getSetting = (key) => run('settings', 'readonly', (s) => s.get(key));
const setSetting = (key, value) => run('settings', 'readwrite', (s) => s.put(value, key));
