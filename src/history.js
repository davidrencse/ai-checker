function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('trace-workspace', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('analyses', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function historyStore(action, value) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('analyses', action === 'getAll' ? 'readonly' : 'readwrite');
      const request = transaction.objectStore('analyses')[action](...(value === undefined ? [] : [value]));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error || new Error('History storage was interrupted.'));
    });
  } finally { db.close(); }
}
