// Where the records are kept, and who is logged in.
// - firebase-applet-config.json filled in: Firestore with email and password logins.
// - left empty: trial mode, this browser only, no logins.
import config from '../firebase-applet-config.json';

const shared = Boolean(config.apiKey && config.projectId);
let auth, au, fs, db, appMod, member = null;

export const isShared = () => shared;
export const currentEmail = () => auth?.currentUser?.email || '';

export function saveFile({ filename, data, type = 'application/octet-stream' }) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// ---- logging in ----
export async function logIn(email, password) {
  await au.signInWithEmailAndPassword(auth, email, password);
  location.reload();
}
export async function logOut() {
  await au.signOut(auth);
  location.reload();
}
export const sendReset = email => au.sendPasswordResetEmail(auth, email);

export async function changePassword(oldOne, newOne) {
  const user = auth.currentUser;
  await au.reauthenticateWithCredential(user, au.EmailAuthProvider.credential(user.email, oldOne));
  await au.updatePassword(user, newOne);
  if (member.temp) {
    await fs.updateDoc(fs.doc(db, 'members', user.uid), { temp: false });
    member.temp = false;
  }
}

// ---- manager: logins for staff ----
// A second Firebase app makes the account, so the manager stays logged in.
export async function createLogin(staff, email, password) {
  const maker = appMod.initializeApp(config, 'maker-' + Date.now());
  try {
    const makerAuth = au.initializeAuth(maker, { persistence: au.inMemoryPersistence });
    const { user } = await au.createUserWithEmailAndPassword(makerAuth, email, password);
    try {
      await fs.setDoc(fs.doc(db, 'members', user.uid), { email, staff, role: 'staff', active: true, temp: true });
    } catch (e) {
      await au.deleteUser(user).catch(() => {});
      throw e;
    }
  } finally {
    await appMod.deleteApp(maker).catch(() => {});
  }
}
export const setLogin = (uid, active) => fs.updateDoc(fs.doc(db, 'members', uid), { active });

// ---- opening ----
export async function openStore() {
  if (!shared) return { state: 'ready', db: openLocal(), member: null };
  [appMod, au, fs] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
  const app = appMod.initializeApp(config);
  auth = au.getAuth(app);
  db = fs.getFirestore(app, config.firestoreDatabaseId || '(default)');
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) return { state: 'signin' };
  const snap = await fs.getDoc(fs.doc(db, 'members', user.uid));
  if (!snap.exists()) return { state: 'blocked', reason: 'This login has not been given access yet. Ask the Incubation Manager.' };
  member = { ...snap.data() };
  if (member.active !== true) return { state: 'blocked', reason: 'This login has been turned off. Ask the Incubation Manager.' };
  return { state: 'ready', db: firestoreDb(), member };
}

function firestoreDb() {
  // The app understands these codes; everything else reads as a connection problem.
  const fail = e => { throw { code: { 'permission-denied': 'invalid_argument', 'resource-exhausted': 'quota_exceeded' }[e.code] || 'unavailable' }; };
  const online = () => { if (!navigator.onLine) throw { code: 'unavailable' }; };
  const wrap = d => ({ id: d.id, exists: d.exists(), data: () => d.data() });
  const build = (name, p) => fs.query(fs.collection(db, name), ...p.where.map(w => fs.where(...w)), ...(p.order ? [fs.orderBy(...p.order)] : []), ...(p.max ? [fs.limit(p.max)] : []));
  return {
    doc: path => ({
      set: async body => { online(); await fs.setDoc(fs.doc(db, path), body).catch(fail); },
      delete: async () => { online(); await fs.deleteDoc(fs.doc(db, path)).catch(fail); },
      onSnapshot: (next, error) => fs.onSnapshot(fs.doc(db, path), d => next(wrap(d)), error),
    }),
    collection: name => query({
      watch: (p, next, error) => fs.onSnapshot(build(name, p), s => next({ docs: s.docs.map(wrap) }), error),
      all: async () => (await fs.getDocs(build(name, { where: [] }))).docs.map(wrap),
    }),
  };
}

function openLocal() {
  const KEY = 'ciie-monitoring', listeners = [];
  let all = {};
  try { all = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* starts empty */ }
  const tell = () => listeners.forEach(f => f());
  const write = next => {
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { throw { code: 'quota_exceeded' }; }
    all = next;
    tell();
  };
  addEventListener('storage', e => { if (e.key === KEY) { all = JSON.parse(e.newValue || '{}'); tell(); } });
  const docs = (name, where = []) => Object.keys(all)
    .filter(k => k.startsWith(name + '/') && where.every(([f, , v]) => all[k][f] === v))
    .map(k => ({ id: k.slice(name.length + 1), exists: true, data: () => all[k] }));
  return {
    doc: path => ({
      set: async body => write({ ...all, [path]: body }),
      delete: async () => { const { [path]: _, ...rest } = all; write(rest); },
    }),
    collection: name => query({
      watch: (p, next) => { const send = () => next({ docs: docs(name, p.where) }); listeners.push(send); setTimeout(send); },
      all: async () => docs(name),
    }),
  };
}

function query(source, p = { where: [], max: 1000 }) {
  return {
    where: (...w) => query(source, { ...p, where: [...p.where, w] }),
    orderBy: (...order) => query(source, { ...p, order }),
    limit: max => query(source, { ...p, max }),
    onSnapshot: (next, error) => source.watch(p, next, error),
    getAll: () => source.all(),
  };
}
