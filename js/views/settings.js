import { state, colourOf, savePerson, col, places, PERSON_COLOURS } from '../store.js';
import { geocode, haSettings, testHomeAssistant } from '../weather.js';
import { esc, icon, backBtn, toast } from '../ui.js';
import { APP_VERSION, BUILD } from '../config.js';
import { syncLine } from './home.js';

function peopleEditor() {
  return `<div class="card list" id="people">${state.people.map(p => `<div class="item">
    <button class="avatar" data-colour="${p.id}" style="border:none;cursor:pointer;background:${colourOf(p).bg};color:${colourOf(p).fg}" aria-label="Change ${esc(p.name)}’s colour">${esc(p.name[0])}</button>
    <input class="input grow" data-name="${p.id}" value="${esc(p.name)}" aria-label="Name" style="height:40px">
    <input class="input" data-year="${p.id}" value="${p.birthYear || ''}" placeholder="Born" inputmode="numeric" aria-label="Birth year (optional)" style="width:76px;height:40px">
  </div>`).join('')}
  <form class="item" id="addperson"><input class="input grow" name="n" placeholder="Add a family member" style="height:40px" autocomplete="off"><button class="btn sm primary" type="submit">Add</button></form></div>`;
}

function placesEditor() {
  return `<div class="card list">${places().map((pl, i) => `<div class="item"><span class="grow"><span style="font-size:14px">${i === 0 ? '<strong>Home</strong> · ' : ''}${esc(pl.name)}</span><br><span class="sub">${pl.lat}, ${pl.lon}</span></span><button class="btn sm" data-delplace="${i}">Remove</button></div>`).join('')}
    <div class="item" style="flex-wrap:wrap"><input class="input grow" id="placeq" placeholder="${places().length ? 'Add school, work…' : 'Home town, e.g. Dunnville'}" style="height:40px"><button class="btn sm" id="placefind">Find</button><button class="btn sm" id="placeme">Use my location</button></div>
    <div id="placeres"></div></div>`;
}

function mountShared(el) {
  el.querySelector('#addperson')?.addEventListener('submit', async e => {
    e.preventDefault();
    const n = e.target.n.value.trim(); if (!n) return;
    await savePerson({ name: n, colour: state.people.length }); e.target.n.value = '';
  });
  el.querySelectorAll('[data-name]').forEach(i => i.onchange = () => { const p = state.people.find(x => x.id === i.dataset.name); if (i.value.trim()) savePerson({ ...p, name: i.value }); });
  el.querySelectorAll('[data-year]').forEach(i => i.onchange = () => { const p = state.people.find(x => x.id === i.dataset.year); savePerson({ ...p, birthYear: parseInt(i.value, 10) || null }); });
  el.querySelectorAll('[data-colour]').forEach(b => b.onclick = () => { const p = state.people.find(x => x.id === b.dataset.colour); savePerson({ ...p, colour: ((p.colour ?? 0) + 1) % PERSON_COLOURS.length }); });
  const addPlace = async pl => {
    const list = [...places()];
    if (!list.length) pl.name = pl.name || 'Home';
    list.push(pl);
    await state.backend.family().update({ places: list });
    toast(`${pl.name} added`);
  };
  el.querySelector('#placefind')?.addEventListener('click', async () => {
    const q = el.querySelector('#placeq').value.trim(); if (!q) return;
    const res = await geocode(q);
    el.querySelector('#placeres').innerHTML = res.length ? res.map((r, i) => `<button class="item" style="width:100%;border:none;background:none;text-align:left;cursor:pointer" data-pick="${i}">${esc(r.name)}</button>`).join('') : '<div class="item sub">No matches (or no connection).</div>';
    el.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
      const r = res[+b.dataset.pick];
      const label = places().length ? prompt('Name this place (e.g. School, Work):', 'School') : null;
      addPlace({ ...r, name: label ? `${label}` : r.name, town: r.name });
    });
  });
  el.querySelector('#placeme')?.addEventListener('click', () => {
    if (!navigator.geolocation) return toast('Location isn’t available here');
    navigator.geolocation.getCurrentPosition(pos => {
      const label = places().length ? prompt('Name this place (e.g. School, Work):', 'School') : 'Home';
      if (label) addPlace({ name: label, lat: Math.round(pos.coords.latitude * 1e3) / 1e3, lon: Math.round(pos.coords.longitude * 1e3) / 1e3 });
    }, () => toast('Couldn’t get your location'), { timeout: 10000 });
  });
  el.querySelectorAll('[data-delplace]').forEach(b => b.onclick = async () => {
    const list = [...places()]; list.splice(+b.dataset.delplace, 1);
    await state.backend.family().update({ places: list });
  });
}

export function setup() {
  const done = state.people.length && places().length;
  const html = `<div class="wrap">
  <h1>Welcome${state.family?.name ? ', ' + esc(state.family.name) : ''}</h1>
  <p class="note">Two quick things and you’re ready to log.</p>
  <div><div class="label">1 · Who’s in the family?</div>${peopleEditor()}<div class="sub" style="margin-top:6px">Tap the circle to change someone’s colour. Birth year is optional and only used for age in summaries.</div></div>
  <div><div class="label">2 · Where’s home?</div>${placesEditor()}<div class="sub" style="margin-top:6px">Used to fetch the outdoor weather for each event. Only the town-level location is stored.</div></div>
  <a class="btn primary block" href="#/home" style="height:50px;${done ? '' : 'opacity:.5;pointer-events:none'}" aria-disabled="${!done}">${done ? 'Start logging' : 'Add a person and home first'}</a>
  </div>`;
  return { html, title: 'Set up', mount: mountShared };
}

export function settings() {
  const ha = haSettings.get() || {};
  const cloud = state.backend.mode === 'cloud';
  const html = `<div class="wrap">
  <div class="row">${backBtn('#/home')}<h1 class="grow" style="font-size:20px">Family &amp; settings</h1></div>
  <div><div class="label">Family members</div>${peopleEditor()}</div>
  <div><div class="label">Places (for weather)</div>${placesEditor()}</div>
  <div><div class="label">Home Assistant · indoor air</div>
  <div class="card pad" style="display:flex;flex-direction:column;gap:10px">
    <div class="note">Stored on this device only. Make a long-lived token in Home Assistant (your profile → Security), and add this app’s address under <span class="mono">http: cors_allowed_origins</span> in configuration.yaml.</div>
    <label class="field">Home Assistant URL<input class="input" id="haurl" value="${esc(ha.url || '')}" placeholder="https://homeassistant.local:8123" autocomplete="off"></label>
    <label class="field">Long-lived access token<input class="input mono" id="hatoken" type="password" value="${esc(ha.token || '')}" autocomplete="off"></label>
    <div class="grid2">
      <label class="field">Temperature entity<input class="input mono" id="hatemp" value="${esc(ha.temp || '')}" placeholder="sensor.living_room_temperature"></label>
      <label class="field">Humidity entity<input class="input mono" id="hahum" value="${esc(ha.humidity || '')}" placeholder="sensor.living_room_humidity"></label>
      <label class="field">CO₂ entity<input class="input mono" id="haco2" value="${esc(ha.co2 || '')}" placeholder="sensor.co2"></label>
      <label class="field">PM2.5 entity<input class="input mono" id="hapm" value="${esc(ha.pm25 || '')}" placeholder="sensor.pm25"></label>
    </div>
    <div class="grid2"><button class="btn primary" id="hasave">Save &amp; test</button><button class="btn" id="haclear">Disconnect</button></div>
    <div class="sub" id="hamsg"></div>
  </div></div>
  <div><div class="label">Your data</div><div class="card list">
    <div class="item"><span class="row grow sub" style="gap:6px">${syncLine()}</span></div>
    <a class="item" href="#/data"><span class="grow"><span style="font-size:14px">Backup &amp; import</span><br><span class="sub">Download a backup, export a spreadsheet, import records</span></span>${icon('next', 16)}</a>
  </div></div>
  ${cloud ? `<div><div class="label">Invite family</div><div class="card pad row"><span class="grow"><span style="font-size:14px">Invite code</span><br><span class="mono" style="font-size:20px;font-weight:700;letter-spacing:.1em">${esc(state.family?.inviteCode || '—')}</span></span><button class="btn sm" id="sharecode">Share</button></div>
    <div class="sub" style="margin-top:6px">They sign in with Google, choose “Join family” and enter this code.</div></div>
  <div><div class="label">Account</div><div class="card list"><div class="item"><span class="grow" style="font-size:14px">${esc(state.user?.email || state.user?.displayName || '')}</span><button class="btn sm" id="signout">Sign out</button></div></div></div>` : `<div class="banner warn"><strong>Demo mode:</strong> data is stored on this device only. To share with family and back up to the cloud, add your Firebase settings (see README in the repo).</div>`}
  <div class="sub" style="text-align:center">HealthTracker ${APP_VERSION} · Build ${BUILD}</div>
  </div>`;
  return {
    html, title: 'Settings',
    mount(el) {
      mountShared(el);
      el.querySelector('#hasave').onclick = async () => {
        const cfg = { url: el.querySelector('#haurl').value.trim(), token: el.querySelector('#hatoken').value.trim(), temp: el.querySelector('#hatemp').value.trim(), humidity: el.querySelector('#hahum').value.trim(), co2: el.querySelector('#haco2').value.trim(), pm25: el.querySelector('#hapm').value.trim() };
        haSettings.set(cfg);
        const msg = el.querySelector('#hamsg'); msg.textContent = 'Testing…';
        const r = await testHomeAssistant(cfg);
        msg.textContent = r === 'ok' ? 'Connected. Indoor readings will be saved with events logged at home.' : r;
      };
      el.querySelector('#haclear').onclick = () => { haSettings.clear(); toast('Home Assistant disconnected on this device'); window.dispatchEvent(new HashChangeEvent('hashchange')); };
      el.querySelector('#sharecode')?.addEventListener('click', () => {
        const text = `Join our family on HealthTracker: open ${location.origin}${location.pathname}, sign in with Google, choose “Join family” and enter code ${state.family.inviteCode}`;
        if (navigator.share) navigator.share({ text }).catch(() => {}); else navigator.clipboard.writeText(text).then(() => toast('Invite copied'));
      });
      el.querySelector('#signout')?.addEventListener('click', async () => { await state.backend.signOut(); location.hash = ''; location.reload(); });
    }
  };
}
