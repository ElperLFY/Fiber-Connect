const DB_NAME = 'fiber-connect-local';
const DB_VERSION = 1;
const PROJECT_STORE = 'projects';

let databasePromise;

function openDatabase() {
  if (!('indexedDB' in globalThis)) return Promise.reject(new Error('IndexedDB is unavailable in this browser.'));
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECT_STORE)) db.createObjectStore(PROJECT_STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Unable to open local project storage.'));
    request.onblocked = () => reject(new Error('Project storage upgrade is blocked by another open tab.'));
  });
  return databasePromise;
}

export async function saveProject(project, { overwrite = true } = {}) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(PROJECT_STORE, 'readwrite');
    const store = transaction.objectStore(PROJECT_STORE);
    // add() is atomic and rejects a duplicate project ID.
    if (overwrite) store.put(project);
    else store.add(project);
    transaction.oncomplete = () => resolve(project.id);
    transaction.onerror = () => reject(transaction.error || new Error('Project could not be saved.'));
    transaction.onabort = () => reject(transaction.error || new Error('Project save was aborted.'));
  });
}

export async function loadProject(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(PROJECT_STORE, 'readonly').objectStore(PROJECT_STORE).get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error('Project could not be loaded.'));
  });
}

export async function listProjects() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(PROJECT_STORE, 'readonly').objectStore(PROJECT_STORE).getAll();
    request.onsuccess = () => resolve((request.result || []).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    request.onerror = () => reject(request.error || new Error('Projects could not be listed.'));
  });
}

export async function deleteProject(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(PROJECT_STORE, 'readwrite');
    transaction.objectStore(PROJECT_STORE).delete(id);
    transaction.oncomplete = () => resolve(true);
    transaction.onerror = () => reject(transaction.error || new Error('Project could not be deleted.'));
  });
}
