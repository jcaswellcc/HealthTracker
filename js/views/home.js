import { state, activeEpisodes, person, colourOf, eventsFor, homePlace } from '../store.js';
import { currentOutdoor, currentIndoor } from '../weather.js';
import { esc, icon, tabs, fmtWhen, fmtDay } from '../ui.js';

let cond = { at: 0, outdoor: null, indoor: null, loading: false };

export function syncLine() {
  if (state.backend?.mode === 'demo') return '<span class="dot" style="background:#D97706"></span>Demo mode · this device only';
  if (!state.sync.online) return '<span class="dot" style="background:#D97706"></span>Offline · changes will sync later';
  if (state.sync.pending) return '<span class="dot" style="background:#D97706"></span>Saving changes…';
  return '<span class="dot" style="background:#16A34A"></span>All changes synced';
}

function condHtml() {
  const o = cond.outdoor, i = cond.indoor;
  const out = o ? `<div class="t">${o.tempC}°C</div><div class="d">${esc(o.conditions)} · feels ${o.feelsC}°<br>Pressure ${esc(o.pressureTrend?.label || '—')}${o.aqi != null ? ` · AQI ${o.aqi}` : ''}</div>`
    : `<div class="d" style="margin-top:6px">${cond.loading ? 'Loading…' : homePlace() ? 'Weather unavailable right now' : 'Set your home location in Settings'}</div>`;
  const ins = i ? `<div class="t">${i.tempC ?? '—'}°C</div><div class="d">Humidity ${i.humidity ?? '—'}%${i.humidity != null && i.humidity < 30 ? ' (dry)' : ''}<br>${i.co2ppm != null ? `CO₂ ${i.co2ppm} ppm` : ''}${i.pm25 != null ? ` · PM2.5 ${i.pm25}` : ''}</div>`
    : `<div class="d" style="margin-top:6px">Connect Home Assistant in Settings to see indoor air</div>`;
  return `<div><div class="k">Outdoors${homePlace() ? ' · ' + esc(homePlace().name.split(',')[0]) : ''}</div>${out}</div><div><div class="k">Indoors · Home Assistant</div>${ins}</div>`;
}

async function refreshConditions(el) {
  if (cond.loading || Date.now() - cond.at < 10 * 60e3) return;
  cond.loading = true;
  const [o, i] = await Promise.all([currentOutdoor(homePlace()), currentIndoor()]);
  cond = { at: Date.now(), outdoor: o, indoor: i, loading: false };
  const box = document.getElementById('cond');
  if (box) box.innerHTML = condHtml();
}

function status(p) {
  const recent = eventsFor(p.id).filter(e => Date.now() - new Date(e.at) < 3 * 864e5);
  if (!recent.length) return 'No events in 3 days';
  const e = recent[0];
  const what = e.symptoms?.length ? e.symptoms.slice(0, 2).join(', ') : e.medication || e.type;
  return `${what} · ${fmtDay(e.at).toLowerCase()}`;
}

export function home() {
  const fam = state.family;
  const eps = activeEpisodes();
  const quick = [['Fever', '#B45309'], ['Cough', '#B45309'], ['Headache', '#6D28D9'], ['Gave meds', '#0F766E'], ['Same as last', '#5B6763']];
  const html = `<div class="wrap">
  <div class="row">
    <div class="grow"><h1>${esc(fam?.name || 'Family Health')}</h1><div class="sub row" style="gap:6px;margin-top:3px">${syncLine()}</div></div>
    <a class="icon-btn" href="#/settings" aria-label="Settings">${icon('gear', 20)}</a>
    <a class="icon-btn primary" href="#/add" aria-label="Add health event">${icon('plus', 20)}</a>
  </div>
  ${state.backend.mode === 'demo' ? '<a href="#/data" class="banner warn">Demo mode: data is only on this device. Download a backup now and then from <strong>Backup &amp; import</strong>.</a>' : ''}
  <a href="#/weather" class="weather-card" id="cond">${condHtml()}</a>
  <div><h2>Quick log</h2><div class="scroller">
    <a class="icon-btn" style="background:var(--ink);color:#fff;border-radius:12px" href="#/add?voice=1" aria-label="Log by voice">${icon('mic', 20)}</a>
    ${quick.map(([l, c]) => `<a class="chip sq" style="height:44px" href="#/add?quick=${encodeURIComponent(l)}"><span class="dot" style="background:${c}"></span>${l}</a>`).join('')}
  </div></div>
  ${eps.length ? `<div><h2>Active illness</h2><div style="display:flex;flex-direction:column;gap:8px">${eps.map(ep => {
    const days = Math.max(1, Math.ceil((Date.now() - new Date(ep.start)) / 864e5));
    const chain = (ep.people || []).map(pid => person(pid)).filter(Boolean);
    return `<a class="card pad" href="#/timeline/${chain[0]?.id || ''}" style="color:var(--ink)">
      <div class="row"><strong class="grow">${esc(ep.title)}</strong><span style="font-size:12px;font-weight:600;color:var(--orange-ink)">Day ${days}</span></div>
      <div class="row" style="margin-top:8px;font-size:12px;flex-wrap:wrap">${chain.map((p, i) => `${i ? '<span aria-hidden="true">→</span>' : ''}<span class="badge" style="background:${colourOf(p).bg};color:${colourOf(p).fg}">${esc(p.name)}</span>`).join('')}<span class="grow"></span><span class="sub">since ${fmtDay(ep.start)}</span></div></a>`;
  }).join('')}</div></div>` : ''}
  <div class="grid2">${state.people.map(p => `<a class="card row" href="#/timeline/${p.id}" style="padding:10px 12px;color:var(--ink)">
    <div class="avatar" style="background:${colourOf(p).bg};color:${colourOf(p).fg}">${esc(p.name[0] || '?')}</div>
    <div class="grow"><div style="font-weight:600;font-size:14px">${esc(p.name)}</div><div class="sub">${esc(status(p))}</div></div></a>`).join('')}</div>
  ${state.events.length ? `<div><h2>Latest</h2><div class="card list">${state.events.slice(0, 3).map(e => `<a class="item" href="#/edit/${e.id}"><span class="grow"><span style="font-size:14px;font-weight:500">${esc((e.personIds || []).map(id => person(id)?.name).filter(Boolean).join(', '))} · ${esc(e.symptoms?.join(', ') || e.medication || e.type)}</span><br><span class="sub">${fmtWhen(e.at)}</span></span></a>`).join('')}</div></div>` : ''}
  <a class="btn dark block" href="#/insights">${icon('spark', 18)} Look for patterns with AI</a>
  </div>${tabs('home')}`;
  return { html, title: 'Home', mount: el => refreshConditions(el) };
}
