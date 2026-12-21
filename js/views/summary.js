import { state, person, eventsFor, episode } from '../store.js';
import { esc, backBtn, fmtWhen, toast } from '../ui.js';

const RANGES = [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['180', 'Last 6 months'], ['illness', 'Current illness']];

export function summary({ args, query }) {
  const p = person(args[0]);
  if (!p) return { html: `<div class="wrap">${backBtn('#/timeline')}<div class="empty">Pick someone from the Timeline first.</div></div>` };
  const range = query.range || '30';
  const all = eventsFor(p.id);
  const activeEp = state.episodes.find(ep => !ep.end && (ep.people || []).includes(p.id));
  const from = range === 'illness' && activeEp ? new Date(activeEp.start) : new Date(Date.now() - (+range || 30) * 864e5);
  const evs = all.filter(e => new Date(e.at) >= from).slice().reverse();
  const temps = evs.filter(e => e.tempC != null);
  const meds = evs.filter(e => e.medication);
  const photos = new Set(state.attachments.map(a => a.eventId));
  const when = d => new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const shade = t => (t >= 39 ? '#F6C9A0' : t >= 38 ? '#FBE3CC' : t >= 37.5 ? '#FDF3EA' : '#F5F6F4');
  const html = `<div class="wrap">
  <div class="row no-print">${backBtn(`#/timeline/${p.id}`)}<h1 class="grow" style="font-size:20px">Doctor summary</h1></div>
  <div class="grid2 no-print">
    <label class="field">For<select class="input" id="who">${state.people.map(x => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <label class="field">Covering<select class="input" id="range">${RANGES.map(([v, l]) => `<option value="${v}" ${v === range ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  </div>
  <div class="paper" id="paper">
    <div class="row" style="justify-content:space-between;align-items:flex-start;border-bottom:2px solid var(--ink);padding-bottom:8px">
      <div><div style="font-family:'Space Grotesk',Inter,sans-serif;font-size:19px;font-weight:700">${esc(p.name)} · health summary</div>
      <div class="sub">${from.toLocaleDateString()} – ${new Date().toLocaleDateString()} · made ${fmtWhen(new Date())}</div></div>
      <div class="sub" style="text-align:right">Family Health<br>Tracker</div></div>
    ${activeEp ? `<h3 style="color:var(--orange-ink)">Current illness</h3><p>${esc(activeEp.title)} since ${new Date(activeEp.start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} (day ${Math.max(1, Math.ceil((Date.now() - new Date(activeEp.start)) / 864e5))}). ${esc([...new Set(all.filter(e => e.episodeId === activeEp.id).flatMap(e => e.symptoms || []))].join(', '))}.${(activeEp.spread || []).find(s => s.personId === p.id && s.from) ? ` Likely caught from ${esc(person((activeEp.spread.find(s => s.personId === p.id)).from)?.name || (activeEp.spread.find(s => s.personId === p.id)).from)}.` : ''}</p>` : ''}
    ${temps.length ? `<h3>Temperatures</h3><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:6px;text-align:center">${temps.map(e => `<div style="background:${shade(e.tempC)};border-radius:6px;padding:6px 0"><div style="font-weight:700">${e.tempC}</div><div class="sub" style="font-size:10px">${when(e.at)}</div></div>`).join('')}</div>` : ''}
    ${meds.length ? `<h3>Medications given</h3><p>${meds.map(e => `${esc(e.medication)}: ${when(e.at)}`).join('<br>')}</p>` : ''}
    <h3>Events (${evs.length})</h3>
    <p>${evs.length ? evs.map(e => `${when(e.at)}: ${esc([e.type !== 'Illness' ? e.type : null, e.medication || null, (e.symptoms || []).join(', ') || null, e.severity ? `severity ${e.severity}/5` : null, e.tempC ? e.tempC + '°C' : null, e.notes || null, photos.has(e.id) ? '(photo in app)' : null].filter(Boolean).join(' · '))}`).join('<br>') : 'No events logged in this period.'}</p>
    <div class="sub" style="margin-top:16px;border-top:1px solid var(--line);padding-top:6px">Logged by family members in the HealthTracker app. Not a medical record.</div>
  </div>
  <div class="grid2 no-print"><button class="btn" id="pdf">Save PDF / Print</button><button class="btn primary" id="share">Share…</button></div>
  </div>`;
  return {
    html, title: `${p.name} summary`,
    mount(el) {
      el.querySelector('#who').onchange = e => { location.hash = `#/summary/${e.target.value}?range=${range}`; };
      el.querySelector('#range').onchange = e => { location.hash = `#/summary/${p.id}?range=${e.target.value}`; };
      el.querySelector('#pdf').onclick = () => window.print();
      el.querySelector('#share').onclick = async () => {
        const text = el.querySelector('#paper').innerText;
        if (navigator.share) navigator.share({ title: `${p.name} health summary`, text }).catch(() => {});
        else { await navigator.clipboard.writeText(text).catch(() => {}); toast('Summary copied'); }
      };
    }
  };
}
