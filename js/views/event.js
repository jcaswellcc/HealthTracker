import { state, person, colourOf, activeEpisodes, episode, saveEvent, deleteEvent, saveEpisode, addPhoto, col, places, TYPES, SYMPTOMS, TAGS, LOCATIONS, SEVERITY } from '../store.js';
import { esc, icon, backBtn, localInputValue, toast, condLine } from '../ui.js';

const SYN = [
  ['Fever', /fever|temperature|hot to the touch/i], ['Cough', /cough/i], ['Runny nose', /runny|stuffy|congest|snot/i],
  ['Sore throat', /sore throat|throat/i], ['Headache', /head ?ache|migraine/i], ['Stomach ache', /stomach|tummy|belly/i],
  ['Vomiting', /vomit|throw(ing|n)? up|threw up|puk/i], ['Diarrhea', /diarrh|runs/i], ['Rash', /rash|hives|spots/i],
  ['Itchy eyes', /itchy eye|eyes? (are )?itch/i], ['Sneezing', /sneez/i], ['Tired', /tired|exhaust|letharg|sleepy/i],
  ['Earache', /ear ?ache|ear (hurts|pain)/i], ['Wheezing', /wheez/i]
];
const MEDS = /ibuprofen|advil|motrin|acetaminophen|tylenol|tempra|benadryl|claritin|reactine|aerius|antibiotic|amoxicillin|ventolin|puffer|inhaler/i;

function parseSpeech(text, f) {
  const t = text.toLowerCase();
  const ids = state.people.filter(p => new RegExp(`\\b${p.name.toLowerCase().replace(/[^a-z0-9 ]/g, '')}\\b`).test(t)).map(p => p.id);
  if (/everyone|whole family|all of us/.test(t)) f.personIds = state.people.map(p => p.id); else if (ids.length) f.personIds = ids;
  SYN.forEach(([s, re]) => { if (re.test(t) && !f.symptoms.includes(s)) f.symptoms.push(s); });
  const m = t.match(/(\d{2,3}(?:[.,]\d)?)\s*(?:degrees|°|c\b|f\b)?/);
  if (m) { let v = parseFloat(m[1].replace(',', '.')); if (v > 50) v = Math.round((v - 32) * 5 / 9 * 10) / 10; if (v >= 34 && v <= 43) f.tempC = v; }
  const med = t.match(MEDS);
  if (med && /gave|took|had|dose/.test(t)) { f.type = 'Meds'; f.medication = med[0].replace(/^\w/, c => c.toUpperCase()); }
  else if (/fell|cut|scrap|bruis|sprain|burn|broke/.test(t)) f.type = 'Injury';
  else if (f.symptoms.length) f.type = f.type || 'Illness';
  LOCATIONS.forEach(l => { if (t.includes(l.split(' ')[0].toLowerCase())) f.place = l; });
  f.notes = text;
}

function suggestTitle(f) {
  const s = f.symptoms;
  if (s.some(x => /Vomit|Diarrhea|Stomach/.test(x))) return 'Stomach bug';
  if (s.some(x => /Cough|Runny|Sore throat|Sneez/.test(x))) return 'Cold';
  if (s.includes('Fever')) return 'Fever';
  if (s.includes('Rash')) return 'Rash';
  return f.type === 'Injury' ? 'Injury' : 'Illness';
}

function form(f, isEdit) {
  const eps = activeEpisodes();
  const chip = (on, attrs, label, cls = '') => `<button type="button" class="chip ${cls} ${on ? 'on' : ''}" ${attrs} aria-pressed="${on}">${label}</button>`;
  const photos = isEdit ? state.attachments.filter(a => a.eventId === f.id) : [];
  return `<form class="wrap" id="evform" novalidate>
  <div class="row">${backBtn(isEdit ? 'javascript:history.back()' : '#/home', 'Cancel')}<h1 class="grow" style="font-size:20px">${isEdit ? 'Edit event' : 'New health event'}</h1>
  <button type="button" class="icon-btn" id="mic" style="background:var(--ink);color:#fff" aria-label="Fill in by voice">${icon('mic', 18)}</button></div>
  <div id="voicebox" class="banner info" hidden></div>

  <div><h2>Who <span class="sub" style="font-weight:400">· pick one or more</span></h2><div class="chips" id="who">
    ${state.people.map(p => chip(f.personIds.includes(p.id), `data-person="${p.id}"`, `<span class="dot" style="background:${colourOf(p).fg}"></span>${esc(p.name)}`)).join('')}
    ${state.people.length > 1 ? chip(false, 'data-everyone', 'Everyone') : ''}</div></div>

  <div><h2>Type</h2><div class="chips" id="type">${TYPES.map(t => chip(f.type === t, `data-v="${esc(t)}"`, esc(t), 'sq')).join('')}</div></div>

  <div id="medbox" ${f.type === 'Meds' ? '' : 'hidden'}><label class="field">Medication and dose<input class="input" name="medication" value="${esc(f.medication || '')}" placeholder="e.g. Children’s ibuprofen, dose from label" list="medlist"></label>
  <datalist id="medlist">${[...new Set(state.events.map(e => e.medication).filter(Boolean))].map(m => `<option value="${esc(m)}">`).join('')}</datalist></div>

  <div><h2>Symptoms</h2><div class="chips" id="sym">${[...new Set([...SYMPTOMS, ...f.symptoms])].map(s => chip(f.symptoms.includes(s), `data-v="${esc(s)}"`, esc(s), 'tag')).join('')}</div>
  <input class="input" id="othersym" placeholder="Other symptom, then Enter" style="margin-top:8px"></div>

  <div><h2>How bad? <span class="sub" style="font-weight:400" id="sevlabel">${f.severity ? '· ' + SEVERITY[f.severity - 1] : '· optional'}</span></h2>
  <div class="sev" id="sev">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-v="${n}" class="${f.severity === n ? 'on' : ''}" aria-label="Severity ${n}, ${SEVERITY[n - 1]}" aria-pressed="${f.severity === n}">${n}</button>`).join('')}</div></div>

  <div><h2>Where</h2><div class="chips" id="place">${[...new Set([...LOCATIONS, ...places().map(p => p.name.split(',')[0]).filter(n => !LOCATIONS.includes(n))])].map(l => chip(f.place === l, `data-v="${esc(l)}"`, esc(l))).join('')}</div></div>

  <div class="grid2">
    <label class="field">Part of illness<select class="input" name="episodeId">
      <option value="">None</option>${eps.map(ep => `<option value="${ep.id}" ${f.episodeId === ep.id ? 'selected' : ''}>${esc(ep.title)} (${new Date(ep.start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})</option>`).join('')}
      ${f.episodeId && !eps.some(e => e.id === f.episodeId) && episode(f.episodeId) ? `<option value="${f.episodeId}" selected>${esc(episode(f.episodeId).title)} (ended)</option>` : ''}
      <option value="new">+ New illness</option></select></label>
    <label class="field">Caught from?<select class="input" name="caughtFrom">
      <option value="">Unknown / n.a.</option>${state.people.map(p => `<option value="${p.id}" ${f.caughtFrom === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
      ${['School / daycare', 'Work', 'Outside the family'].map(o => `<option ${f.caughtFrom === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
  </div>
  <label class="field" id="newepbox" hidden>Name the illness<input class="input" name="newEpisodeTitle" placeholder="e.g. Cold"></label>

  <div><h2>Anything else going on? <span class="sub" style="font-weight:400">· optional</span></h2><div class="chips" id="tags">${TAGS.map(t => chip(f.tags.includes(t), `data-v="${esc(t)}"`, esc(t), 'tag')).join('')}</div></div>

  <div class="grid2">
    <label class="field">When<input class="input" type="datetime-local" name="at" value="${localInputValue(f.at)}"></label>
    <label class="field">Temp °C (optional)<input class="input" name="tempC" inputmode="decimal" value="${f.tempC ?? ''}" placeholder="38.2"></label>
  </div>
  <label class="field">Notes<textarea class="input" name="notes">${esc(f.notes || '')}</textarea></label>

  <div><div class="chips" id="photos">${photos.map(a => `<div style="position:relative"><img src="${a.dataUrl}" alt="${esc(a.name)}" style="width:72px;height:72px;object-fit:cover;border-radius:10px"><button type="button" class="chip" data-delphoto="${a.id}" style="position:absolute;top:-8px;right:-8px;min-height:28px;padding:0 8px" aria-label="Remove photo">✕</button></div>`).join('')}</div>
  <label class="btn block" style="border-style:dashed;margin-top:8px">${icon('camera', 18)} Add photo or doctor’s note<input type="file" accept="image/*" multiple id="photoin" hidden></label>
  <div class="sub" id="photonote"></div></div>

  ${isEdit && f.conditions ? `<div class="banner info"><strong>Conditions saved with this event</strong><br>${esc(condLine(f.conditions))}</div>` : '<div class="banner info"><strong>Conditions attach automatically</strong><br>Outdoor weather for the place and time, plus indoor readings from Home Assistant when at home.</div>'}

  <button class="btn primary block" type="submit" style="height:50px">${isEdit ? 'Save changes' : 'Save event'}</button>
  ${isEdit ? `<button class="btn danger block" type="button" id="del">${icon('trash', 18)} Delete event</button>` : ''}
  </form>`;
}

function blank(query) {
  const f = { personIds: [], type: 'Illness', symptoms: [], severity: null, place: 'Home', episodeId: '', caughtFrom: '', tags: [], at: new Date().toISOString(), tempC: null, notes: '', medication: '' };
  if (query.person && person(query.person)) f.personIds = [query.person];
  if (state.people.length === 1) f.personIds = [state.people[0].id];
  const q = query.quick;
  if (q === 'Gave meds') f.type = 'Meds';
  else if (q === 'Same as last' && state.events[0]) {
    const l = state.events[0];
    Object.assign(f, { personIds: [...(l.personIds || [])], type: l.type, symptoms: [...(l.symptoms || [])], medication: l.medication || '', place: l.place || 'Home', episodeId: l.episodeId && !episode(l.episodeId)?.end ? l.episodeId : '', severity: l.severity || null });
  } else if (q) f.symptoms = [q];
  const ep = activeEpisodes().find(e => f.personIds.some(p => (e.people || []).includes(p)));
  if (ep && !f.episodeId && f.type === 'Illness') f.episodeId = ep.id;
  return f;
}

function mountForm(el, f, isEdit) {
  const form = el.querySelector('#evform');
  const pending = [];
  const toggle = (box, attr, arr) => el.querySelector(box).addEventListener('click', e => {
    const b = e.target.closest(`[${attr}]`); if (!b) return;
    const v = b.getAttribute(attr); const i = arr.indexOf(v);
    if (i >= 0) arr.splice(i, 1); else arr.push(v);
    b.classList.toggle('on', i < 0); b.setAttribute('aria-pressed', i < 0);
  });
  toggle('#who', 'data-person', f.personIds);
  el.querySelector('[data-everyone]')?.addEventListener('click', () => {
    f.personIds.splice(0, f.personIds.length, ...state.people.map(p => p.id));
    el.querySelectorAll('[data-person]').forEach(b => { b.classList.add('on'); b.setAttribute('aria-pressed', true); });
  });
  toggle('#sym', 'data-v', f.symptoms);
  toggle('#tags', 'data-v', f.tags);
  const single = (box, key, after) => el.querySelector(box).addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    const v = key === 'severity' ? +b.dataset.v : b.dataset.v;
    f[key] = f[key] === v && key === 'severity' ? null : v;
    el.querySelectorAll(`${box} [data-v]`).forEach(x => { const on = String(f[key]) === x.dataset.v; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    after?.();
  });
  single('#type', 'type', () => { el.querySelector('#medbox').hidden = f.type !== 'Meds'; });
  single('#sev', 'severity', () => { el.querySelector('#sevlabel').textContent = f.severity ? '· ' + SEVERITY[f.severity - 1] : '· optional'; });
  single('#place', 'place');
  const other = el.querySelector('#othersym');
  other.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return; e.preventDefault();
    const v = other.value.trim(); if (!v) return;
    if (!f.symptoms.includes(v)) f.symptoms.push(v);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip tag on'; b.dataset.v = v; b.textContent = v; b.setAttribute('aria-pressed', 'true');
    el.querySelector('#sym').appendChild(b); other.value = '';
  });
  const epSel = form.episodeId;
  epSel.addEventListener('change', () => {
    el.querySelector('#newepbox').hidden = epSel.value !== 'new';
    if (epSel.value === 'new' && !form.newEpisodeTitle.value) form.newEpisodeTitle.value = suggestTitle(f);
  });
  if (f.episodeId) epSel.value = f.episodeId;

  el.querySelector('#photoin').addEventListener('change', e => {
    for (const file of e.target.files) pending.push(file);
    el.querySelector('#photonote').textContent = pending.length ? `${pending.length} photo${pending.length > 1 ? 's' : ''} will be added when you save` : '';
  });
  el.querySelectorAll('[data-delphoto]').forEach(b => b.onclick = async () => {
    if (!confirm('Remove this photo?')) return;
    await col('attachments').remove(b.dataset.delphoto); b.parentElement.remove();
  });

  // Voice
  const mic = el.querySelector('#mic');
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  mic.onclick = () => {
    const box = el.querySelector('#voicebox');
    if (!SR) { box.hidden = false; box.textContent = 'Voice entry isn’t supported in this browser. Try Chrome on Android or Safari on iPhone, or use your keyboard’s dictation button in Notes.'; return; }
    const rec = new SR(); rec.lang = navigator.language || 'en-CA'; rec.interimResults = true;
    box.hidden = false; box.textContent = 'Listening… e.g. “Kid 1 has a fever of 38.6 and a sore throat”';
    rec.onresult = ev => {
      const text = [...ev.results].map(r => r[0].transcript).join(' ');
      box.textContent = `“${text}”`;
      if (ev.results[ev.results.length - 1].isFinal) {
        const keep = { at: f.at };
        parseSpeech(text, f); Object.assign(f, keep);
        const fresh = form.querySelector('[name=notes]'); fresh.value = f.notes;
        const html = document.createElement('div'); html.innerHTML = formHtmlFor(f, isEdit);
        el.querySelector('#evform').replaceWith(html.firstElementChild);
        mountForm(el, f, isEdit);
        el.querySelector('#voicebox').hidden = false;
        el.querySelector('#voicebox').textContent = `Filled in from: “${text}”. Check it, then save.`;
      }
    };
    rec.onerror = e2 => { box.textContent = e2.error === 'not-allowed' ? 'Microphone permission was denied.' : 'Didn’t catch that. Tap the mic and try again.'; };
    rec.start();
  };

  if (isEdit) el.querySelector('#del').onclick = async () => {
    if (!confirm('Delete this event? This can’t be undone (it stays in older backups).')) return;
    await deleteEvent(f.id); toast('Event deleted'); history.back();
  };

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!f.personIds.length) { toast('Pick who this is for'); el.querySelector('#who').scrollIntoView({ block: 'center' }); return; }
    const at = form.at.value ? new Date(form.at.value) : new Date();
    const t = parseFloat(String(form.tempC.value).replace(',', '.'));
    let tempC = Number.isNaN(t) ? null : t;
    if (tempC && tempC > 50) tempC = Math.round((tempC - 32) * 5 / 9 * 10) / 10;
    let episodeId = epSel.value;
    const caughtFrom = form.caughtFrom.value || null;
    if (episodeId === 'new') {
      episodeId = await saveEpisode({ title: form.newEpisodeTitle.value.trim() || suggestTitle(f), people: [...f.personIds], start: at.toISOString(), spread: f.personIds.map(pid => ({ personId: pid, from: caughtFrom, date: at.toISOString() })) });
    } else if (episodeId) {
      const ep = episode(episodeId);
      const add = f.personIds.filter(p => !(ep.people || []).includes(p));
      if (add.length) await saveEpisode({ ...ep, people: [...(ep.people || []), ...add], spread: [...(ep.spread || []), ...add.map(pid => ({ personId: pid, from: caughtFrom, date: at.toISOString() }))] });
    }
    const ev = {
      ...(isEdit ? f : {}), id: isEdit ? f.id : undefined,
      personIds: f.personIds, type: f.type, symptoms: f.symptoms, severity: f.severity, place: f.place,
      episodeId: episodeId || null, caughtFrom, tags: f.tags, at: at.toISOString(), tempC,
      notes: form.notes.value.trim(), medication: f.type === 'Meds' || form.medication?.value ? (form.medication?.value.trim() || null) : null
    };
    const timeChanged = isEdit && (f._origAt !== ev.at || f._origPlace !== ev.place);
    delete ev._origAt; delete ev._origPlace;
    const id = await saveEvent(ev, { refreshConditions: !isEdit || timeChanged || !f.conditions });
    for (const file of pending) { try { await addPhoto(id, file); } catch { toast('A photo couldn’t be added'); } }
    toast(isEdit ? 'Changes saved' : 'Event saved');
    location.hash = `#/timeline/${f.personIds[0]}`;
  });
}

let formHtmlFor = form;

export function add({ query }) {
  if (!state.people.length) return { html: '<div class="wrap"><div class="empty">Add family members first in <a href="#/settings">Settings</a>.</div></div>' };
  const f = blank(query);
  return { html: form(f, false), title: 'New event', keepDom: true, mount: el => { mountForm(el, f, false); if (query.voice) el.querySelector('#mic').click(); } };
}

export function edit({ args }) {
  const e = state.events.find(x => x.id === args[0]);
  if (!e) return { html: `<div class="wrap">${backBtn('#/timeline')}<div class="empty">${state.ready ? 'That event wasn’t found. It may have been deleted.' : 'Loading…'}</div></div>`, live: true };
  const f = { tags: [], symptoms: [], personIds: [], ...JSON.parse(JSON.stringify(e)), _origAt: e.at, _origPlace: e.place };
  return { html: form(f, true), title: 'Edit event', keepDom: true, mount: el => mountForm(el, f, true) };
}
