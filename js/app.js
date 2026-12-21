// HealthTracker · Build 1 — boot, sign-in, family setup and routing.
import { firebaseConfig, APP_VERSION, BUILD } from './config.js';
import { state, onChange, startLive } from './store.js';
import { esc, toast } from './ui.js';
import * as views from './views/index.js';

const root = document.getElementById('app');
let current = null;

async function boot() {
  const cloud = !!firebaseConfig.apiKey;
  let backend;
  try {
    if (cloud) {
      const { createFirebaseBackend } = await import('./backend-firebase.js');
      backend = await createFirebaseBackend(firebaseConfig);
    } else {
      const { createLocalBackend } = await import('./backend-local.js');
      backend = await createLocalBackend();
    }
  } catch (e) {
    root.innerHTML = `<div class="wrap"><div class="banner warn">Couldn’t start: ${esc(e.message)}. Check your connection and reload.</div></div>`;
    return;
  }
  state.backend = backend;
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  const user = await backend.init();
  if (!user) return showSignIn(backend);
  await afterSignIn(backend, user);
}

function showSignIn(backend) {
  root.innerHTML = `<div class="wrap signin">
    <h1>Family Health</h1>
    <p class="note">Log health events for everyone in the family. The weather and indoor conditions are saved with each one, so you can look for patterns later.</p>
    <button class="btn primary block" id="signin">Sign in with Google</button>
    <p class="sub">HealthTracker ${APP_VERSION} · Build ${BUILD}</p></div>`;
  root.querySelector('#signin').onclick = async () => {
    try { const u = await backend.signIn(); if (u) afterSignIn(backend, u); }
    catch (e) { toast(e.code === 'auth/popup-closed-by-user' ? 'Sign-in cancelled' : `Sign-in failed: ${e.message}`); }
  };
}

async function afterSignIn(backend, user) {
  state.user = user;
  let fid = null;
  try { fid = await backend.getMyFamilyId(); } catch (e) { toast(`Couldn’t load your family: ${e.message}`); }
  if (!fid) return showFamilySetup(backend);
  start(backend, fid);
}

function showFamilySetup(backend) {
  const cloud = backend.mode === 'cloud';
  root.innerHTML = `<div class="wrap signin">
    <h1>Set up your family</h1>
    ${cloud ? '' : '<div class="banner warn"><strong>Demo mode.</strong> Everything stays on this device and isn’t backed up or shared. Add your Firebase settings to switch to the cloud.</div>'}
    <label class="field">Family name<input class="input" id="fname" placeholder="e.g. The Smiths" autocomplete="off"></label>
    <button class="btn primary block" id="create">Create family</button>
    ${cloud ? `<div class="sub" style="text-align:center">or</div>
    <label class="field">Invite code from a family member<input class="input mono" id="code" placeholder="ABC123" maxlength="6" autocapitalize="characters" autocomplete="off"></label>
    <button class="btn block" id="join">Join family</button>` : ''}</div>`;
  root.querySelector('#create').onclick = async () => {
    const name = root.querySelector('#fname').value.trim() || 'Our family';
    try { const fid = await backend.createFamily(name); start(backend, fid, true); } catch (e) { toast(e.message); }
  };
  root.querySelector('#join')?.addEventListener('click', async () => {
    try { const fid = await backend.joinFamily(root.querySelector('#code').value); start(backend, fid); } catch (e) { toast(e.message); }
  });
}

function start(backend, fid, isNew = false) {
  startLive(backend, fid);
  if (isNew) location.hash = '#/setup';
  window.addEventListener('hashchange', () => render());
  onChange(() => { if (current?.live) render(true); });
  render();
}

function parseHash() {
  const [path, qs] = (location.hash.slice(2) || 'home').split('?');
  const [name, ...rest] = path.split('/');
  return { name, args: rest.map(decodeURIComponent), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function render(isLiveUpdate = false) {
  const r = parseHash();
  if (state.ready && !state.people.length && r.name !== 'setup' && r.name !== 'settings') { location.hash = '#/setup'; return; }
  const view = views[r.name] || views.home;
  if (isLiveUpdate && (!current || current.name !== r.name || current.keepDom)) return; // forms keep their own DOM
  const y = window.scrollY;
  const out = view(r);
  current = { name: r.name, live: out.live !== false, keepDom: !!out.keepDom };
  root.innerHTML = out.html;
  out.mount?.(root);
  if (isLiveUpdate) window.scrollTo(0, y); else window.scrollTo(0, 0);
  document.title = out.title ? `${out.title} · Family Health` : 'Family Health';
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
boot();
