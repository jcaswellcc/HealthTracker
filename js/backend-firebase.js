// Cloud backend: Firebase Auth (Google) + Firestore with an offline cache.
// The cloud copy is the source of truth; the device keeps a cache so the app
// works without signal and syncs when it reconnects.

const V = '11.0.2';
const base = `https://www.gstatic.com/firebasejs/${V}`;

export async function createFirebaseBackend(config) {
  const { initializeApp } = await import(`${base}/firebase-app.js`);
  const authMod = await import(`${base}/firebase-auth.js`);
  const fs = await import(`${base}/firebase-firestore.js`);

  const app = initializeApp(config);
  const auth = authMod.getAuth(app);
  await authMod.setPersistence(auth, authMod.browserLocalPersistence);
  const db = fs.initializeFirestore(app, {
    localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() })
  });

  let familyId = null;
  const pending = new Map(); // listener key -> bool
  const syncListeners = new Set();
  const emitSync = () => {
    const state = { pending: [...pending.values()].some(Boolean), online: navigator.onLine };
    syncListeners.forEach(cb => cb(state));
  };
  window.addEventListener('online', emitSync);
  window.addEventListener('offline', emitSync);

  const famRef = () => fs.doc(db, 'families', familyId);
  const colRef = name => fs.collection(db, 'families', familyId, name);
  const clean = obj => JSON.parse(JSON.stringify(obj)); // drop undefined

  const backend = {
    mode: 'cloud',
    user: null,
    init() {
      return new Promise(resolve => {
        authMod.getRedirectResult(auth).catch(() => {});
        const unsub = authMod.onAuthStateChanged(auth, u => {
          backend.user = u;
          unsub();
          resolve(u);
        });
      });
    },
    async signIn() {
      const provider = new authMod.GoogleAuthProvider();
      const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
      if (standalone) { await authMod.signInWithRedirect(auth, provider); return null; }
      const res = await authMod.signInWithPopup(auth, provider);
      backend.user = res.user;
      return res.user;
    },
    async signOut() { await authMod.signOut(auth); backend.user = null; },
    onSync(cb) { syncListeners.add(cb); emitSync(); return () => syncListeners.delete(cb); },

    async getMyFamilyId() {
      const snap = await fs.getDoc(fs.doc(db, 'users', backend.user.uid));
      familyId = snap.exists() ? snap.data().familyId || null : null;
      return familyId;
    },
    async createFamily(name) {
      const ref = fs.doc(fs.collection(db, 'families'));
      const code = randomCode();
      const batch = fs.writeBatch(db);
      batch.set(ref, { name, members: [backend.user.uid], admins: [backend.user.uid], inviteCode: code, createdAt: Date.now() });
      batch.set(fs.doc(db, 'invites', code), { familyId: ref.id, createdBy: backend.user.uid, createdAt: Date.now() });
      batch.set(fs.doc(db, 'users', backend.user.uid), { familyId: ref.id, name: backend.user.displayName || '', email: backend.user.email || '' });
      await batch.commit();
      familyId = ref.id;
      return familyId;
    },
    async joinFamily(code) {
      const inv = await fs.getDoc(fs.doc(db, 'invites', code.trim().toUpperCase()));
      if (!inv.exists()) throw new Error('That invite code wasn’t found. Check it and try again.');
      const fid = inv.data().familyId;
      await fs.updateDoc(fs.doc(db, 'families', fid), { members: fs.arrayUnion(backend.user.uid) });
      await fs.setDoc(fs.doc(db, 'users', backend.user.uid), { familyId: fid, name: backend.user.displayName || '', email: backend.user.email || '' });
      familyId = fid;
      return fid;
    },
    family() {
      return {
        subscribe(cb) {
          return fs.onSnapshot(famRef(), { includeMetadataChanges: true }, snap => {
            pending.set('_family', snap.metadata.hasPendingWrites); emitSync();
            cb(snap.exists() ? { id: snap.id, ...snap.data() } : null);
          });
        },
        update(patch) { return fs.updateDoc(famRef(), clean(patch)); }
      };
    },
    col(name) {
      return {
        subscribe(cb) {
          return fs.onSnapshot(colRef(name), { includeMetadataChanges: true }, snap => {
            pending.set(name, snap.metadata.hasPendingWrites); emitSync();
            cb(snap.docs.map(d => ({ id: d.id, ...d.data() })));
          });
        },
        async add(data) {
          const ref = fs.doc(colRef(name));
          fs.setDoc(ref, clean(data)); // resolves when the server confirms; don't block offline
          return ref.id;
        },
        async set(id, data) { fs.setDoc(fs.doc(colRef(name), id), clean(data)); },
        async update(id, patch) { fs.updateDoc(fs.doc(colRef(name), id), clean(patch)); },
        async remove(id) { fs.deleteDoc(fs.doc(colRef(name), id)); },
        list: null
      };
    }
  };
  return backend;
}

function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const a = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(a, b => chars[b % chars.length]).join('');
}
