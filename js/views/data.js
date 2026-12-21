import { state, person, exportJSON, exportCSV, importBackup, parseCSV, guessMapping, proposeFromRows, commitImport, undoImport, FIELDS } from '../store.js';
import { esc, icon, backBtn, toast } from '../ui.js';

let pendingFile = null; // { name, headers, rows, mapping, nameMap, fillWeather }

export function data() {
  const cloud = state.backend.mode === 'cloud';
  const last = localStorage.getItem('healthtracker.lastExport');
  const ago = last ? Math.floor((Date.now() - new Date(last)) / 864e5) : null;
  const imports = state.imports.slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const html = `<div class="wrap">
  <div class="row">${backBtn('#/settings')}<h1 class="grow" style="font-size:20px">Backup &amp; import</h1></div>
  ${cloud
    ? `<div class="banner ok"><strong>Saved in the cloud.</strong> Every change syncs to your Firebase project. The nightly server backup runs once the backup function is deployed (see README). You can also download your own copy below.</div>`
    : `<div class="banner warn"><strong>Demo mode: this device only.</strong> ${ago == null ? 'You haven’t downloaded a backup yet.' : `Last backup downloaded ${ago === 0 ? 'today' : ago + ' day' + (ago > 1 ? 's' : '') + ' ago'}.`} Download one and keep it in Google Drive.</div>`}
  <div class="card pad" style="display:flex;flex-direction:column;gap:6px"><strong style="font-size:14px">${state.events.length} events · ${state.people.length} people · ${state.episodes.length} illnesses · ${state.attachments.length} photos</strong></div>
  <div><div class="label">Export</div><div class="grid3">
    <button class="btn" style="height:64px;flex-direction:column;gap:0" id="json">Full backup<span class="sub">.json + photos</span></button>
    <button class="btn" style="height:64px;flex-direction:column;gap:0" id="csv">Spreadsheet<span class="sub">.csv</span></button>
    <a class="btn" style="height:64px;flex-direction:column;gap:0" href="#/summary/${state.people[0]?.id || ''}">Doctor PDF<span class="sub">.pdf</span></a>
  </div></div>
  <div><div class="label">Import</div><div class="card list">
    <label class="item" style="cursor:pointer"><span class="badge" style="background:var(--teal-lt);color:var(--teal-dk)">CSV</span><span class="grow"><span style="font-size:14px;font-weight:600">Spreadsheet or CSV</span><br><span class="sub">Match your columns to date, who, symptoms, temp. You review every row before it’s added.</span></span>${icon('next', 16)}<input type="file" accept=".csv,text/csv" id="csvin" hidden></label>
    <label class="item" style="cursor:pointer"><span class="badge" style="background:var(--orange-lt);color:var(--orange-ink)">JSON</span><span class="grow"><span style="font-size:14px;font-weight:600">A HealthTracker backup</span><br><span class="sub">Merges: adds what’s missing, never overwrites what’s here.</span></span>${icon('next', 16)}<input type="file" accept=".json,application/json" id="jsonin" hidden></label>
    <div class="item" style="opacity:.6"><span class="badge" style="background:#EDE9FE;color:#5B21B6">AI</span><span class="grow"><span style="font-size:14px;font-weight:600">Notes or a photo of a paper log</span><br><span class="sub">Comes with the AI step of the build plan.</span></span></div>
    <div class="item" style="opacity:.6"><span class="badge" style="background:#DBEAFE;color:#1E40AF">HA</span><span class="grow"><span style="font-size:14px;font-weight:600">Home Assistant history</span><br><span class="sub">Comes with the server functions step.</span></span></div>
  </div><div class="sub" style="margin-top:8px">Past weather is filled in automatically for imported events.</div></div>
  ${imports.length ? `<div><div class="label">Recent imports</div><div class="card list">${imports.slice(0, 8).map(i => {
    const canUndo = !i.undone && i.undoUntil && new Date(i.undoUntil) > new Date();
    return `<div class="item"><span class="grow"><span style="font-size:14px">${esc(i.fileName || i.source)}</span><br><span class="sub">${new Date(i.createdAt).toLocaleDateString()} · ${i.count ?? 0} events${i.undone ? ' · undone' : ''}</span></span>${canUndo ? `<button class="btn sm" data-undo="${i.id}">Undo</button>` : ''}</div>`;
  }).join('')}</div></div>` : ''}
  </div>`;
  return {
    html, title: 'Backup & import',
    mount(el) {
      el.querySelector('#json').onclick = () => { exportJSON(); toast('Backup downloaded'); };
      el.querySelector('#csv').onclick = () => exportCSV();
      el.querySelector('#csvin').onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        const rows = parseCSV(await f.text());
        if (rows.length < 2) return toast('That file has no rows to import');
        pendingFile = { name: f.name, headers: rows[0], rows: rows.slice(1), mapping: guessMapping(rows[0]), nameMap: {}, fillWeather: true, decisions: {} };
        location.hash = '#/importcsv';
      };
      el.querySelector('#jsonin').onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        try {
          const added = await importBackup(JSON.parse(await f.text()));
          toast(`Added ${added.events} events, ${added.people} people, ${added.episodes} illnesses, ${added.attachments} photos`);
        } catch (err) { toast(err.message || 'That file couldn’t be read'); }
      };
      el.querySelectorAll('[data-undo]').forEach(b => b.onclick = async () => {
        if (!confirm('Remove every event added by this import?')) return;
        const n = await undoImport(b.dataset.undo); toast(`Removed ${n} imported events`);
      });
    }
  };
}

export function importcsv() {
  if (!pendingFile) { location.hash = '#/data'; return { html: '' }; }
  const pf = pendingFile;
  const props = proposeFromRows(pf.headers, pf.rows, pf.mapping, pf.nameMap);
  props.forEach(p => { if (pf.decisions[p.row] === 'skip') p.skip = true; if (pf.decisions[p.row] === 'keep' && p.duplicate) p.skip = false; });
  const ready = props.filter(p => !p.skip && !p.issues.length);
  const look = props.filter(p => !p.skip && p.issues.length);
  const dup = props.filter(p => p.duplicate);
  const unknownNames = [...new Set(props.flatMap(p => p.issues.filter(i => i.kind === 'person' && i.name).map(i => i.name)))];
  const html = `<div class="wrap">
  <div class="row">${backBtn('#/data')}<div class="grow"><h1 style="font-size:20px">Review import</h1><div class="sub">${esc(pf.name)} · ${pf.rows.length} rows</div></div></div>
  <div class="grid3" style="text-align:center">
    <div class="banner ok" style="padding:10px 0"><div style="font-size:20px;font-weight:700">${ready.length}</div><div style="font-size:11px">Ready</div></div>
    <div class="banner warn" style="padding:10px 0"><div style="font-size:20px;font-weight:700">${look.length}</div><div style="font-size:11px">Need a look</div></div>
    <div class="banner" style="padding:10px 0;background:#EEF0EE"><div style="font-size:20px;font-weight:700">${dup.length}</div><div style="font-size:11px">Already in app</div></div>
  </div>
  <div><div class="label">Your columns → app fields</div><div class="card pad"><table class="map">${pf.headers.map((h, i) => `<tr><td class="mono" style="width:45%">${esc(h)}</td><td><select class="input" data-map="${i}" style="height:36px">${FIELDS.map(([k, l]) => `<option value="${k}" ${pf.mapping[i] === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`).join('')}</table></div></div>
  ${unknownNames.length ? `<div><div class="label">Who is who?</div><div class="card pad">${unknownNames.map(n => `<label class="row" style="margin:4px 0"><span class="grow mono">${esc(n)}</span><select class="input" data-name="${esc(n)}" style="width:55%;height:36px"><option value="">Choose…</option>${state.people.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>`).join('')}</div></div>` : ''}
  ${look.length ? `<div><div class="label">Need a look</div><div style="display:flex;flex-direction:column;gap:8px">${look.slice(0, 30).map(p => `<div class="card pad" style="border-color:#E8B98F">
    <div style="font-size:13px;font-weight:600">Row ${p.row} · ${esc(p.raw.join(' · ').slice(0, 80))}</div>
    <div style="font-size:12px;color:var(--orange-ink);margin-top:2px">${p.issues.map(i => esc(i.text)).join('; ')}</div>
    <div class="row" style="margin-top:8px"><button class="btn sm" data-skip="${p.row}">Skip row</button><span class="sub">Fix the name or column above, or skip.</span></div></div>`).join('')}${look.length > 30 ? `<div class="sub">…and ${look.length - 30} more</div>` : ''}</div></div>` : ''}
  ${dup.length ? `<div class="note">${dup.length} row${dup.length > 1 ? 's look' : ' looks'} like an event already in the app (same person, type and within 2 hours) and will be skipped.</div>` : ''}
  ${ready.length ? `<div><div class="label">Preview</div><div class="card list">${ready.slice(0, 5).map(p => `<div class="item" style="font-size:13px"><span class="grow">${new Date(p.ev.at).toLocaleDateString()} · ${esc(p.ev.personIds.map(id => person(id)?.name).join(', '))} · ${esc(p.ev.symptoms.join(', ') || p.ev.medication || p.ev.type)}${p.ev.tempC ? ` · ${p.ev.tempC}°C` : ''}${p.info.length ? ` <span class="sub">(${esc(p.info.map(i => i.text).join('; '))})</span>` : ''}</span></div>`).join('')}</div></div>` : ''}
  <div class="row card pad"><span class="grow"><span style="font-size:14px">Fill in past weather</span><br><span class="sub">Weather for each date at home</span></span><button class="switch" id="fw" aria-pressed="${pf.fillWeather}" aria-label="Fill in past weather"><span></span></button></div>
  <button class="btn primary block" id="go" style="height:50px" ${ready.length ? '' : 'disabled'}>Import ${ready.length} event${ready.length === 1 ? '' : 's'}</button>
  <div class="sub" style="text-align:center">You can undo an import from Backup &amp; import for 30 days.</div>
  </div>`;
  return {
    html, title: 'Review import', live: false,
    mount(el) {
      const rer = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
      el.querySelectorAll('[data-map]').forEach(s => s.onchange = () => { pf.mapping[+s.dataset.map] = s.value; rer(); });
      el.querySelectorAll('[data-name]').forEach(s => s.onchange = () => { if (s.value) { pf.nameMap[s.dataset.name.toLowerCase()] = s.value; rer(); } });
      el.querySelectorAll('[data-skip]').forEach(b => b.onclick = () => { pf.decisions[b.dataset.skip] = 'skip'; rer(); });
      el.querySelector('#fw').onclick = () => { pf.fillWeather = !pf.fillWeather; rer(); };
      el.querySelector('#go').onclick = async e => {
        e.target.disabled = true; e.target.textContent = 'Importing…';
        const { count } = await commitImport(props, { source: 'csv', fileName: pf.name, fillWeather: pf.fillWeather });
        pendingFile = null;
        toast(`Imported ${count} events${pf.fillWeather ? '. Past weather is being filled in.' : ''}`);
        location.hash = '#/calendar';
      };
    }
  };
}
