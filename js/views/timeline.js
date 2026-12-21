import { state, person, colourOf, episode, eventsFor, TYPES, saveEpisode } from '../store.js';
import { esc, icon, tabs, fmtTime, fmtDay, fmtWhen, typeBadge, condLine, dayKey, toast } from '../ui.js';

let typeFilter = 'All';

function row(e) {
  const who = (e.personIds || []).map(person).filter(Boolean);
  const title = e.type === 'Meds' ? (e.medication || 'Medication') : (e.symptoms?.length ? e.symptoms.join(', ') : e.notes?.slice(0, 40) || e.type);
  const photos = state.attachments.filter(a => a.eventId === e.id).length;
  return `<a class="card pad" href="#/edit/${e.id}" style="display:block;color:var(--ink)">
    <div class="row" style="justify-content:space-between">
      <div class="row" style="min-width:0">${typeBadge(e.type)}<strong style="font-size:14px">${esc(title)}${e.tempC ? ` ${e.tempC}°C` : ''}</strong></div>
      <span class="sub" style="flex-shrink:0">${fmtTime(e.at)}</span></div>
    ${e.notes ? `<div style="font-size:13px;color:var(--ink2);margin-top:6px">${esc(e.notes)}</div>` : ''}
    <div class="sub" style="margin-top:6px">${[who.length > 1 || !currentPid ? who.map(p => p.name).join(', ') : null, e.severity ? `Severity ${e.severity}` : null, e.place, (e.tags || []).join(', ') || null, condLine(e.conditions) || null, photos ? `${photos} photo${photos > 1 ? 's' : ''}` : null].filter(Boolean).map(esc).join(' · ')}</div>
  </a>`;
}

let currentPid = null;

export function timeline({ args }) {
  const pid = args[0] && person(args[0]) ? args[0] : null;
  currentPid = pid;
  const p = pid ? person(pid) : null;
  let evs = pid ? eventsFor(pid) : state.events;
  if (typeFilter !== 'All') evs = evs.filter(e => e.type === typeFilter);
  const eps = state.episodes.filter(ep => !pid || (ep.people || []).includes(pid)).sort((a, b) => (b.start || '').localeCompare(a.start || ''));
  const activeEp = eps.filter(ep => !ep.end);
  const lastMed = (pid ? eventsFor(pid) : state.events).find(e => e.type === 'Meds' || e.medication);
  const inActive = new Set(evs.filter(e => activeEp.some(ep => ep.id === e.episodeId)).map(e => e.id));
  const rest = evs.filter(e => !inActive.has(e.id));
  let lastDay = '';
  const year = new Date().getFullYear();
  const html = `<div class="wrap">
  <div class="row">
    ${p ? `<div class="avatar" style="width:44px;height:44px;background:${colourOf(p).bg};color:${colourOf(p).fg}">${esc(p.name[0])}</div>` : ''}
    <div class="grow"><h1 style="font-size:22px">${esc(p ? p.name : 'Everyone')}</h1>
    <div class="sub">${(pid ? eventsFor(pid) : state.events).filter(e => new Date(e.at).getFullYear() === year).length} events · ${eps.filter(ep => new Date(ep.start).getFullYear() === year).length} illnesses this year</div></div>
    <a class="icon-btn primary" href="#/add${pid ? '?person=' + pid : ''}" aria-label="Add event">${icon('plus', 20)}</a>
  </div>
  <div class="scroller"><a class="chip ${!pid ? 'on' : ''}" href="#/timeline">Everyone</a>${state.people.map(x => `<a class="chip ${x.id === pid ? 'on' : ''}" href="#/timeline/${x.id}"><span class="dot" style="background:${colourOf(x).fg}"></span>${esc(x.name)}</a>`).join('')}</div>
  ${pid ? `<div class="grid2">
    <a class="btn" href="#/summary/${pid}">${icon('doc', 16)} Doctor summary</a>
    <div class="banner info" style="padding:6px 10px;text-align:center;font-size:12px">${lastMed ? `<strong>${esc(lastMed.medication || 'Meds')} last given</strong><br>${fmtWhen(lastMed.at)}` : 'No medication logged'}</div>
  </div>` : ''}
  <div class="scroller">${['All', ...TYPES].map(t => `<button class="chip ${t === typeFilter ? 'on' : ''}" data-type="${esc(t)}">${esc(t)}</button>`).join('')}</div>
  ${activeEp.map(ep => {
    const epEvs = evs.filter(e => e.episodeId === ep.id);
    const firstP = person((ep.people || [])[0]);
    const caught = pid ? (ep.spread || []).find(s => s.personId === pid && s.from) : null;
    return `<div class="card" style="border:1.5px solid #E8B98F;overflow:hidden">
      <div class="row" style="background:#FDF3EA;padding:10px 14px">
        <div class="grow"><div style="font-weight:700;font-size:14px">${esc(ep.title)} · ${fmtDay(ep.start)} – now</div>
        <div style="font-size:12px;color:#6B4A2E">${caught ? `Caught from ${esc(person(caught.from)?.name || '?')} · ` : ''}${(ep.people || []).map(x => person(x)?.name).filter(Boolean).map(esc).join(' → ')}</div></div>
        <button class="btn sm" style="border-color:var(--orange);color:var(--orange-ink)" data-resolve="${ep.id}">Resolve</button>
      </div>
      <div class="list">${epEvs.map(e => `<a class="item" href="#/edit/${e.id}" style="align-items:flex-start"><span class="sub" style="width:54px">${fmtDay(e.at)}<br>${fmtTime(e.at)}</span><span class="grow"><span style="font-size:13px;font-weight:600">${esc(e.type === 'Meds' ? e.medication || 'Medication' : (e.symptoms || []).join(', ') || e.type)}${e.tempC ? ` ${e.tempC}°C` : ''}</span><br><span class="sub">${esc([!pid ? (e.personIds || []).map(x => person(x)?.name).join(', ') : null, e.severity ? 'Severity ' + e.severity : null, e.place, condLine(e.conditions)].filter(Boolean).join(' · '))}</span></span></a>`).join('') || '<div class="item sub">No events in this filter</div>'}</div>
    </div>`;
  }).join('')}
  ${rest.length ? rest.map(e => {
    const d = dayKey(e.at); const head = d !== lastDay ? `<div class="label" style="margin-top:6px">${fmtDay(e.at)}</div>` : ''; lastDay = d;
    return head + row(e);
  }).join('') : (activeEp.length ? '' : `<div class="empty">No events yet.<br><a href="#/add${pid ? '?person=' + pid : ''}">Add the first one</a></div>`)}
  </div>${tabs('timeline')}`;
  return {
    html, title: p ? p.name : 'Timeline',
    mount(el) {
      el.querySelectorAll('[data-type]').forEach(b => b.onclick = () => { typeFilter = b.dataset.type; window.dispatchEvent(new HashChangeEvent('hashchange')); });
      el.querySelectorAll('[data-resolve]').forEach(b => b.onclick = async () => {
        const ep = episode(b.dataset.resolve);
        await saveEpisode({ ...ep, end: new Date().toISOString() });
        toast(`${ep.title} marked resolved`, { label: 'Undo', run: () => saveEpisode({ ...ep, end: null }) });
      });
    }
  };
}
