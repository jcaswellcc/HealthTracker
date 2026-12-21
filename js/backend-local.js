// Demo backend: stores everything in IndexedDB on this device only.
// Same interface as backend-firebase.js.

const DB_NAME = 'healthtracker-demo';
const LOCAL_UID = 'local-user';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('docs', { keyPath: 'key' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction('docs', mode);
    const store = t.objectStore('docs');
    const out = fn(store);
    t.oncomplete = () => resolve(out && out.result !== undefined ? out.result : out);
    t.onerror = () => reject(t.error);
  });
}

export function newId() {
  const a = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(a, b => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
}

export async function createLocalBackend() {
  const db = await openDb();
  const cache = new Map(); // collection -> Map(id -> doc)
  const listeners = new Map(); // collection -> Set(cb)
  const all = await tx(db, 'readonly', s => s.getAll());
  for (const row of all) {
    const [col, id] = row.key.split('/');
    if (!cache.has(col)) cache.set(col, new Map());
    cache.get(col).set(id, row.data);
  }
  const emit = col => {
    const docs = [...(cache.get(col) || new Map()).entries()].map(([id, d]) => ({ id, ...d }));
    (listeners.get(col) || []).forEach(cb => cb(docs));
  };
  const put = async (col, id, data) => {
    if (!cache.has(col)) cache.set(col, new Map());
    cache.get(col).set(id, data);
    emit(col);
    await tx(db, 'readwrite', s => s.put({ key: `${col}/${id}`, data }));
  };

  const user = { uid: LOCAL_UID, displayName: 'You (this device)', email: '' };

  const backend = {
    mode: 'demo',
    user,
    async init() { return user; },
    async signIn() { return user; },
    async signOut() {},
    onSync(cb) { cb({ pending: false }); return () => {}; },
    async getMyFamilyId() {
      const meta = cache.get('_meta')?.get('me');
      return meta?.familyId || null;
    },
    async createFamily(name) {
      const fid = newId();
      const code = newId().slice(0, 6).toUpperCase();
      await put('_family', 'doc', { name, members: [LOCAL_UID], inviteCode: code, createdAt: Date.now() });
      await put('_meta', 'me', { familyId: fid });
      return fid;
    },
    async joinFamily() { throw new Error('Joining a family needs cloud mode (Firebase). Demo mode is this device only.'); },
    family() {
      return {
        subscribe(cb) {
          const col = '_family';
          const fn = docs => cb(docs.find(d => d.id === 'doc') || null);
          if (!listeners.has(col)) listeners.set(col, new Set());
          listeners.get(col).add(fn);
          emit(col);
          return () => listeners.get(col).delete(fn);
        },
        async update(patch) {
          const cur = cache.get('_family')?.get('doc') || {};
          await put('_family', 'doc', { ...cur, ...patch });
        }
      };
    },
    col(name) {
      return {
        subscribe(cb) {
          if (!listeners.has(name)) listeners.set(name, new Set());
          listeners.get(name).add(cb);
          emit(name);
          return () => listeners.get(name).delete(cb);
        },
        async add(data) { const id = newId(); await put(name, id, data); return id; },
        async set(id, data) { await put(name, id, data); },
        async update(id, patch) {
          const cur = cache.get(name)?.get(id) || {};
          await put(name, id, { ...cur, ...patch });
        },
        async remove(id) {
          cache.get(name)?.delete(id);
          emit(name);
          await tx(db, 'readwrite', s => s.delete(`${name}/${id}`));
        },
        list() {
          return [...(cache.get(name) || new Map()).entries()].map(([id, d]) => ({ id, ...d }));
        }
      };
    },
    async wipeAll() {
      cache.clear();
      await tx(db, 'readwrite', s => s.clear());
    }
  };
  return backend;
}
