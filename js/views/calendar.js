import { state, person, colourOf, SEVERITY } from '../store.js';
import { esc, icon, tabs, fmtTime, dayKey, typeBadge, condLine } from '../ui.js';

let hidden = new Set();
let selected = dayKey(new Date());
let mode = 'month';
const SHADE = ['transparent', '#FDF3EA', '#FBE3CC', '#F6C9A0', '#F1AE76', '#E98F4F'];

const visibleEvents = () => state.events.filter(e => (e.personIds || []).some(p => !hidden.has(p)));

function byDay() {
  const m = new Map();
  for (const e of visibleEvents()) {
    const k = dayKey(e.at);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(e);
  }
  return m;
}

function monthGrid(y, mo, days) {
  const first = new Date(y, mo, 1), n = new Date(y, mo + 1, 0).getDate();
  const today = dayKey(new Date());
  let cells = '';
  for (let i = 0; i < first.getDay(); i++) cells += '<div></div>';
  for (let d = 1; d <= n; d++) {
    const k = dayKey(new Date(y, mo, d));
    const evs = days.get(k) || [];
    const sev = evs.length ? Math.max(1, ...evs.map(e => e.severity || 1)) : 0;
    const who = [...new Set(evs.flatMap(e => e.personIds || []))].filter(p => !hidden.has(p)).map(person).filter(Boolean);
    const temps = evs.map(e => e.conditions?.outdoor?.tempC).filter(v => v != null);
    cells += `<button type="button" data-day="${k}" class="${k === selected ? 'sel' : ''}" style="background:${SHADE[sev]}" aria-label="${new Date(y, mo, d).toDateString()}, ${evs.length} events">
      <span class="n" style="${k === today ? 'font-weight:800;text-decoration:underline' : ''}${k > today ? ';color:#6B7672' : ''}">${d}</span>
      <span class="tp">${temps.length ? Math.round(temps[0]) + '°' : ''}</span>
      <span class="dots">${who.slice(0, 4).map(p => `<span style="background:${colourOf(p).fg}"></span>`).join('')}</span></button>`;
  }
  return `<div class="cal">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => `<div class="wd">${d}</div>`).join('')}${cells}</div>`;
}

function yearGrid(y, days) {
  const months = Array.from({ length: 12 }, (_, m) => {
    const n = new Date(y, m + 1, 0).getDate();
    let count = 0, worst = 0, sick = 0;
    for (let d = 1; d <= n; d++) {
      const evs = days.get(dayKey(new Date(y, m, d))) || [];
      if (evs.length) { sick++; count += evs.length; worst = Math.max(worst, ...evs.map(e => e.severity || 1)); }
    }
    return { m, count, sick, worst };
  });
  const max = Math.max(1, ...months.map(x => x.sick));
  return `<div class="grid3">${months.map(x => `<button type="button" class="card" data-month="${x.m}" style="padding:10px;text-align:left;cursor:pointer;background:${SHADE[Math.min(5, x.worst)] === 'transparent' ? '#fff' : SHADE[Math.min(5, x.worst)]}">
    <div style="font-weight:600;font-size:13px">${new Date(y, x.m, 1).toLocaleString(undefined, { month: 'short' })}</div>
    <div class="sub">${x.sick} sick day${x.sick === 1 ? '' : 's'}</div>
    <div style="height:6px;border-radius:3px;background:#E7EAE8;margin-top:6px"><div style="height:6px;border-radius:3px;background:var(--orange);width:${Math.round(x.sick / max * 100)}%"></div></div></button>`).join('')}</div>`;
}

export function calendar({ query }) {
  const ref = query.m ? new Date(query.m + '-01T12:00') : new Date();
  const y = ref.getFullYear(), mo = ref.getMonth();
  const days = byDay();
  const monthEvents = visibleEvents().filter(e => { const d = new Date(e.at); return d.getFullYear() === y && (mode === 'year' || d.getMonth() === mo); });
  const prev = mode === 'year' ? `${y - 1}-${String(mo + 1).padStart(2, '0')}` : new Date(y, mo - 1, 15).toISOString().slice(0, 7);
  const next = mode === 'year' ? `${y + 1}-${String(mo + 1).padStart(2, '0')}` : new Date(y, mo + 1, 15).toISOString().slice(0, 7);
  const sel = (days.get(selected) || []).slice().sort((a, b) => a.at.localeCompare(b.at));
  const html = `<div class="wrap">
  <div class="row">
    <a class="icon-btn" style="border:none;background:none" href="#/calendar?m=${prev}" aria-label="Previous">${icon('back')}</a>
    <div class="grow" style="text-align:center"><h1 style="font-size:22px">${mode === 'year' ? y : ref.toLocaleString(undefined, { month: 'long', year: 'numeric' })}</h1>
    <div class="sub">${monthEvents.length} events</div></div>
    <a class="icon-btn" style="border:none;background:none" href="#/calendar?m=${next}" aria-label="Next">${icon('next')}</a>
  </div>
  <div class="grid2" style="background:#E7EAE8;border-radius:12px;padding:4px;gap:4px">
    <button class="btn sm" data-mode="month" style="${mode === 'month' ? '' : 'background:transparent;border-color:transparent'}">Month</button>
    <button class="btn sm" data-mode="year" style="${mode === 'year' ? '' : 'background:transparent;border-color:transparent'}">Year</button>
  </div>
  <div class="chips"><button class="chip ${hidden.size ? '' : 'on'}" data-all>Everyone</button>${state.people.map(p => `<button class="chip" data-p="${p.id}" aria-pressed="${!hidden.has(p.id)}" style="${hidden.has(p.id) ? 'opacity:.55' : ''}"><span class="dot" style="background:${colourOf(p).fg}"></span>${esc(p.name)}</button>`).join('')}</div>
  <div class="card" style="padding:10px 8px">${mode === 'year' ? yearGrid(y, days) : monthGrid(y, mo, days)}
    <div class="row sub" style="margin-top:10px;padding:0 6px;flex-wrap:wrap;font-size:11px">Shading = worst severity that day: ${[1, 3, 5].map(s => `<span style="width:14px;height:14px;border-radius:4px;background:${SHADE[s]};border:1px solid #F1E4D8"></span>${SEVERITY[s - 1].toLowerCase()}`).join(' ')}</div></div>
  ${mode === 'month' ? `<div class="card pad">
    <div class="row" style="justify-content:space-between"><h2 style="margin:0">${new Date(selected + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</h2>
    <a href="#/add" class="sub">+ Add</a></div>
    ${sel.length ? sel.map(e => `<a class="row" href="#/edit/${e.id}" style="padding:8px 0;color:var(--ink);align-items:flex-start">
      <span class="dot" style="margin-top:5px;background:${colourOf(person(e.personIds?.[0])).fg}"></span>
      <span class="grow"><span style="font-size:13px">${esc((e.personIds || []).map(p => person(p)?.name).join(', '))} · ${esc(e.type === 'Meds' ? e.medication || 'Meds' : (e.symptoms || []).join(', ') || e.type)}${e.tempC ? ` ${e.tempC}°C` : ''}</span><br><span class="sub">${fmtTime(e.at)}${condLine(e.conditions) ? ' · ' + esc(condLine(e.conditions)) : ''}</span></span>${typeBadge(e.type)}</a>`).join('') : '<div class="sub" style="padding-top:6px">No health events.</div>'}
  </div>` : ''}
  </div>${tabs('calendar')}`;
  return {
    html, title: 'Calendar',
    mount(el) {
      const rerender = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
      el.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { selected = b.dataset.day; rerender(); });
      el.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { mode = b.dataset.mode; rerender(); });
      el.querySelectorAll('[data-month]').forEach(b => b.onclick = () => { mode = 'month'; location.hash = `#/calendar?m=${y}-${String(+b.dataset.month + 1).padStart(2, '0')}`; });
      el.querySelector('[data-all]').onclick = () => { hidden = new Set(); rerender(); };
      el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const id = b.dataset.p; hidden.has(id) ? hidden.delete(id) : hidden.add(id); rerender(); });
    }
  };
}
