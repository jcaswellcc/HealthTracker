// App state, live data and data operations (save, export, import, undo).
import { currentOutdoor, currentIndoor, historicalOutdoor } from './weather.js';

export const state = {
  backend: null, user: null, familyId: null,
  family: null, people: [], events: [], episodes: [], imports: [], attachments: [],
  sync: { pending: false, online: true }, ready: false
};

const listeners = new Set();
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
let raf = 0;
const changed = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => listeners.forEach(f => f())); };

const COLS = ['people', 'events', 'episodes', 'imports', 'attachments'];
const unsubs = [];

export function startLive(backend, familyId) {
  state.backend = backend; state.familyId = familyId;
  unsubs.splice(0).forEach(u => u());
  unsubs.push(backend.family().subscribe(f => { state.family = f; changed(); }));
  for (const c of COLS) {
    unsubs.push(backend.col(c).subscribe(docs => {
      if (c === 'events') docs.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
      if (c === 'people') docs.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
      state[c] = docs; state.ready = true; changed();
    }));
  }
  unsubs.push(backend.onSync(s => { state.sync = { ...state.sync, ...s }; changed(); }));
}

export const col = name => state.backend.col(name);

// ---------- lookups ----------
export const person = id => state.people.find(p => p.id === id);
export const episode = id => state.episodes.find(e => e.id === id);
export const eventsFor = pid => state.events.filter(e => (e.personIds || []).includes(pid));
export const activeEpisodes = () => state.episodes.filter(e => !e.end).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
export const places = () => state.family?.places || [];
export const homePlace = () => places()[0] || null;
export const placeByName = n => places().find(p => p.name === n) || homePlace();

export const PERSON_COLOURS = [
  { fg: '#0F766E', bg: '#E0F2EF' }, { fg: '#6D28D9', bg: '#EDE9FE' }, { fg: '#B45309', bg: '#FDEBD8' },
  { fg: '#1D4ED8', bg: '#DBEAFE' }, { fg: '#BE185D', bg: '#FCE7F3' }, { fg: '#4D7C0F', bg: '#ECFCCB' }
];
export const colourOf = p => PERSON_COLOURS[(p?.colour ?? 0) % PERSON_COLOURS.length];

export const TYPES = ['Illness', 'Injury', 'Allergy', 'Meds', 'Doctor visit', 'Mood / sleep', 'Other'];
export const SYMPTOMS = ['Fever', 'Cough', 'Runny nose', 'Sore throat', 'Headache', 'Stomach ache', 'Vomiting', 'Diarrhea', 'Rash', 'Itchy eyes', 'Sneezing', 'Tired', 'Earache', 'Wheezing'];
export const TAGS = ['Poor sleep', 'Sick contact', 'New food', 'Outing', 'Stressful day', 'Pets', 'Travel', 'Exercise'];
export const LOCATIONS = ['Home', 'School', 'Daycare', 'Work', 'Away / travel'];
export const SEVERITY = ['Mild', 'Noticeable', 'Moderate', 'Bad', 'Severe'];

// ---------- people ----------
export async function savePerson(p) {
  const data = { name: p.name.trim(), colour: p.colour ?? state.people.length, role: p.role || 'member', order: p.order ?? state.people.length, birthYear: p.birthYear || null };
  if (p.id) await col('people').update(p.id, data); else await col('people').add(data);
}

// ---------- events ----------
// Saves an event and attaches outdoor + indoor conditions. Conditions are fetched
// after the save, so a slow or missing network never blocks logging.
export async function saveEvent(ev, { refreshConditions = true } = {}) {
  const now = new Date().toISOString();
  const data = { ...ev, updatedAt: now, createdBy: ev.createdBy || state.user?.uid || null };
  delete data.id;
  let id = ev.id;
  if (id) await col('events').set(id, data); else id = await col('events').add(data);
  if (refreshConditions) attachConditions(id, data);
  return id;
}

// Weather lookups are queued (3 at a time) so a large import doesn't flood the weather service.
const queue = []; let running = 0;
function pump() {
  while (running < 3 && queue.length) {
    running++;
    const job = queue.shift();
    job().finally(() => { running--; setTimeout(pump, 120); });
  }
}
function attachConditions(id, data) {
  return new Promise(resolve => { queue.push(() => attachConditionsNow(id, data).catch(() => {}).then(resolve)); pump(); });
}

async function attachConditionsNow(id, data) {
  const place = placeByName(data.place) || homePlace();
  const at = new Date(data.at);
  const recent = Math.abs(Date.now() - at.getTime()) < 2 * 3600e3;
  const [outdoor, indoor] = await Promise.all([
    recent ? currentOutdoor(place) : historicalOutdoor(place, at),
    recent && (data.place || 'Home') === 'Home' ? currentIndoor() : Promise.resolve(null)
  ]);
  if (outdoor || indoor) await col('events').update(id, { conditions: { outdoor: outdoor || null, indoor: indoor || null } });
}

export async function deleteEvent(id) {
  await col('events').remove(id);
  for (const a of state.attachments.filter(a => a.eventId === id)) await col('attachments').remove(a.id);
}

export async function saveEpisode(ep) {
  const data = { title: ep.title, people: ep.people || [], start: ep.start, end: ep.end || null, spread: ep.spread || [] };
  if (ep.id) { await col('episodes').update(ep.id, data); return ep.id; }
  return col('episodes').add(data);
}

// Photos are compressed on the device and stored in Firestore (≤ ~800 KB each),
// so they sync and back up with everything else without extra setup.
export async function addPhoto(eventId, file) {
  const dataUrl = await compressImage(file);
  return col('attachments').add({ eventId, name: file.name || 'photo.jpg', dataUrl, at: new Date().toISOString() });
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width: w, height: h } = img;
      const max = 1400;
      if (Math.max(w, h) > max) { const s = max / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s); }
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      let q = 0.75, out = c.toDataURL('image/jpeg', q);
      while (out.length > 800_000 && q > 0.3) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
      URL.revokeObjectURL(img.src);
      resolve(out);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// ---------- export ----------
export function snapshot() {
  return {
    app: 'HealthTracker', format: 1, exportedAt: new Date().toISOString(),
    family: state.family ? { name: state.family.name, places: state.family.places || [] } : null,
    people: state.people, events: state.events, episodes: state.episodes, imports: state.imports, attachments: state.attachments
  };
}

export function download(name, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

export function exportJSON() {
  download(`healthtracker-backup-${stamp()}.json`, JSON.stringify(snapshot(), null, 1));
  localStorage.setItem('healthtracker.lastExport', new Date().toISOString());
}

const csvCell = v => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportCSV() {
  const head = ['date', 'time', 'person', 'type', 'symptoms', 'severity', 'temp_c', 'medication', 'place', 'illness', 'tags', 'notes', 'outdoor_temp_c', 'outdoor_conditions', 'pressure_hpa', 'pressure_trend', 'outdoor_humidity', 'aqi', 'indoor_temp_c', 'indoor_humidity', 'indoor_co2'];
  const rows = [head];
  for (const e of state.events) {
    for (const pid of e.personIds || []) {
      const d = new Date(e.at), o = e.conditions?.outdoor || {}, i = e.conditions?.indoor || {};
      rows.push([d.toISOString().slice(0, 10), d.toTimeString().slice(0, 5), person(pid)?.name || '', e.type, (e.symptoms || []).join('; '), e.severity ?? '', e.tempC ?? '', e.medication || '', e.place || '', episode(e.episodeId)?.title || '', (e.tags || []).join('; '), e.notes || '', o.tempC ?? '', o.conditions || '', o.pressureHpa ?? '', o.pressureTrend?.label || '', o.humidity ?? '', o.aqi ?? '', i.tempC ?? '', i.humidity ?? '', i.co2ppm ?? '']);
    }
  }
  download(`healthtracker-events-${stamp()}.csv`, rows.map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv');
}

// ---------- import ----------
export function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(c => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some(c => c.trim() !== '')) rows.push(row);
  return rows;
}

export const FIELDS = [
  ['date', 'Date', /^(date|day|when)$/i], ['time', 'Time', /^time$/i], ['datetime', 'Date and time', /date.?time|timestamp/i],
  ['person', 'Who', /^(who|person|name|kid|child|member|patient)$/i], ['type', 'Type', /^(type|kind|category)$/i],
  ['symptoms', 'Symptoms', /symptom|what.?happened|issue|problem|complaint/i], ['severity', 'Severity (1–5)', /sever|how.?bad/i],
  ['temp', 'Temperature', /^temp|fever|temperature/i], ['medication', 'Medication', /med|drug|dose/i],
  ['place', 'Where', /^(where|place|location)$/i], ['notes', 'Notes', /note|comment|detail/i], ['skip', '(Ignore)', null]
];

export function guessMapping(headers) {
  return headers.map(h => {
    const f = FIELDS.find(([, , re]) => re && re.test(h.trim()));
    return f ? f[0] : 'skip';
  });
}

function parseDate(dateStr, timeStr) {
  const s = `${dateStr || ''} ${timeStr || ''}`.trim();
  if (!s) return null;
  let d = new Date(s.replace(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2})/, '$1T$2')); // ISO with T works in every browser, incl. Safari
  if (Number.isNaN(d.getTime())) {
    const m = (dateStr || '').match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/); // d/m/y or m/d/y
    if (m) {
      let [, a, b, y] = m; y = y.length === 2 ? '20' + y : y;
      const [mm, dd] = +a > 12 ? [b, a] : [a, b];
      d = new Date(`${y}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T${timeStr || '12:00'}`);
    }
  }
  if (Number.isNaN(d.getTime())) return null;
  if (!timeStr && !/\d:\d/.test(dateStr)) d.setHours(12, 0, 0, 0);
  return d;
}

// Turns raw rows into proposed events with issues flagged for review.
export function proposeFromRows(headers, rows, mapping, nameMap = {}) {
  const idx = k => mapping.indexOf(k);
  const get = (r, k) => (idx(k) >= 0 ? (r[idx(k)] || '').trim() : '');
  return rows.map((r, n) => {
    const issues = [];
    const d = idx('datetime') >= 0 ? parseDate(get(r, 'datetime')) : parseDate(get(r, 'date'), get(r, 'time'));
    if (!d) issues.push({ kind: 'date', text: `Date couldn’t be read (“${get(r, 'date') || get(r, 'datetime')}”)` });
    const rawWho = get(r, 'person');
    const names = rawWho.split(/\s*(?:&|\+|,|\band\b)\s*/i).filter(Boolean);
    const personIds = [];
    const unknown = [];
    for (const nm of names) {
      const mapped = nameMap[nm.toLowerCase()];
      const p = mapped ? person(mapped) : state.people.find(x => x.name.toLowerCase() === nm.toLowerCase());
      if (p) personIds.push(p.id); else unknown.push(nm);
    }
    if (/^(both|all|everyone|family|both kids)$/i.test(rawWho)) unknown.splice(0);
    if (!rawWho) issues.push({ kind: 'person', text: 'No person in this row' });
    unknown.forEach(u => issues.push({ kind: 'person', name: u, text: `Unknown name “${u}”` }));
    let tempC = null;
    const t = parseFloat(get(r, 'temp').replace(',', '.'));
    if (!Number.isNaN(t)) {
      if (t > 50) { tempC = Math.round((t - 32) * 5 / 9 * 10) / 10; issues.push({ kind: 'note', text: `${t}°F converted to ${tempC}°C`, info: true }); }
      else tempC = t;
    }
    const symptomsText = get(r, 'symptoms');
    const symptoms = SYMPTOMS.filter(s => new RegExp(s.split(' ')[0], 'i').test(symptomsText));
    if (tempC >= 38 && !symptoms.includes('Fever')) symptoms.push('Fever');
    const typeRaw = get(r, 'type');
    const type = TYPES.find(x => x.toLowerCase() === typeRaw.toLowerCase()) || (get(r, 'medication') && !symptomsText ? 'Meds' : 'Illness');
    const sev = parseInt(get(r, 'severity'), 10);
    const ev = {
      personIds, type, symptoms, severity: sev >= 1 && sev <= 5 ? sev : null, tempC,
      medication: get(r, 'medication') || null, place: get(r, 'place') || 'Home',
      notes: [symptomsText && !symptoms.length ? symptomsText : symptomsText, get(r, 'notes')].filter(Boolean).join(' — '),
      at: d ? d.toISOString() : null, tags: []
    };
    const dup = d && state.events.find(e => e.type === ev.type && Math.abs(new Date(e.at) - d) < 2 * 3600e3 && (e.personIds || []).some(p => personIds.includes(p)));
    return { row: n + 2, raw: r, ev, issues: issues.filter(i => !i.info), info: issues.filter(i => i.info), duplicate: !!dup, skip: !!dup };
  });
}

export async function commitImport(proposals, { source, fileName, fillWeather }) {
  const batchId = await col('imports').add({ source, fileName, createdAt: new Date().toISOString(), createdBy: state.user?.uid || null, count: 0, undone: false });
  let count = 0;
  for (const p of proposals) {
    if (p.skip || p.issues.length || !p.ev.at || !p.ev.personIds.length) continue;
    await saveEvent({ ...p.ev, importBatchId: batchId }, { refreshConditions: fillWeather });
    count++;
  }
  await col('imports').update(batchId, { count, undoUntil: new Date(Date.now() + 30 * 864e5).toISOString() });
  return { batchId, count };
}

export async function undoImport(batchId) {
  const evs = state.events.filter(e => e.importBatchId === batchId);
  for (const e of evs) await deleteEvent(e.id);
  await col('imports').update(batchId, { undone: true });
  return evs.length;
}

// Restores a HealthTracker JSON backup by merging: records whose id already exists are kept as they are.
export async function importBackup(json) {
  if (json?.app !== 'HealthTracker') throw new Error('This file isn’t a HealthTracker backup.');
  const have = { people: new Set(state.people.map(x => x.id)), events: new Set(state.events.map(x => x.id)), episodes: new Set(state.episodes.map(x => x.id)), attachments: new Set(state.attachments.map(x => x.id)) };
  const added = { people: 0, events: 0, episodes: 0, attachments: 0 };
  for (const c of Object.keys(added)) {
    for (const doc of json[c] || []) {
      if (!doc.id || have[c].has(doc.id)) continue;
      const { id, ...data } = doc;
      await col(c).set(id, data);
      added[c]++;
    }
  }
  if (json.family?.places?.length && !places().length) await state.backend.family().update({ places: json.family.places });
  return added;
}
