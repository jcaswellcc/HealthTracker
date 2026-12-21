import { state, person, episode, homePlace } from '../store.js';
import { dailyHistory } from '../weather.js';
import { esc, icon, tabs, dayKey, toast } from '../ui.js';

let who = 'all', period = 90, includeNotes = false, question = '';
let prepared = null;

function inPeriod(e) { return Date.now() - new Date(e.at) <= period * 864e5; }

function stats(events, days) {
  const out = [];
  const bySym = {};
  events.forEach(e => (e.symptoms || []).forEach(s => { bySym[s] = (bySym[s] || 0) + 1; }));
  const top = Object.entries(bySym).sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (top.length) out.push(`Most logged symptoms: ${top.map(([s, n]) => `${s} (${n})`).join(', ')}.`);
  if (days?.length) {
    const evDays = new Set(events.map(e => dayKey(e.at)));
    const fastAll = days.filter(d => d.fastPressure).length / days.length;
    const evD = days.filter(d => evDays.has(d.date));
    if (evD.length >= 3) {
      const fastEv = evD.filter(d => d.fastPressure).length / evD.length;
      out.push(`Fast pressure changes on ${Math.round(fastEv * 100)}% of days with events, vs ${Math.round(fastAll * 100)}% of all days.`);
    }
  }
  const withIn = events.filter(e => e.conditions?.indoor?.humidity != null);
  if (withIn.length >= 3) {
    const avg = Math.round(withIn.reduce((a, e) => a + e.conditions.indoor.humidity, 0) / withIn.length);
    out.push(`Average indoor humidity when events were logged: ${avg}%.`);
  }
  return out;
}

async function prepare() {
  const events = state.events.filter(inPeriod).filter(e => who === 'all' || (e.personIds || []).includes(who));
  const alias = new Map(state.people.map((p, i) => [p.id, `Member ${String.fromCharCode(65 + i)}`]));
  const days = homePlace() ? await dailyHistory(homePlace(), Math.min(period, 92)) : null;
  const rows = events.slice().reverse().map(e => ({
    when: e.at, who: (e.personIds || []).map(p => alias.get(p) || '?'), type: e.type, symptoms: e.symptoms, severity: e.severity,
    tempC: e.tempC, medication: e.medication, place: e.place, tags: e.tags,
    illness: e.episodeId ? episode(e.episodeId)?.title : null,
    caughtFrom: e.caughtFrom ? alias.get(e.caughtFrom) || e.caughtFrom : null,
    outdoor: e.conditions?.outdoor ? (({ tempC, feelsC, humidity, pressureHpa, pressureTrend, conditions, aqi, pm25, pollen }) => ({ tempC, feelsC, humidity, pressureHpa, pressureTrend: pressureTrend?.label, conditions, aqi, pm25, pollen }))(e.conditions.outdoor) : null,
    indoor: e.conditions?.indoor ? (({ tempC, humidity, co2ppm, pm25 }) => ({ tempC, humidity, co2ppm, pm25 }))(e.conditions.indoor) : null,
    ...(includeNotes && e.notes ? { notes: e.notes } : {})
  }));
  const people = state.people.filter(p => who === 'all' || p.id === who).map(p => ({ member: alias.get(p.id), birthYear: p.birthYear || undefined }));
  const prompt = `You are helping a family look for patterns in their health log. Compare days with health events against days without them (the daily weather list covers every day, so use it as the baseline). For each possible connection, say how strong it is (strong / possible / weak), show the counts behind it, and say when there isn't enough data to tell. Consider: outdoor weather and fast pressure changes, indoor humidity and CO₂, air quality and pollen, illnesses spreading between family members, and the context tags. These are patterns to look into, not diagnoses; mention seeing a doctor for anything worrying.
${question ? `\nThe family's question: ${question}\n` : ''}
People: ${JSON.stringify(people)}
Health events (${rows.length}): ${JSON.stringify(rows)}
Daily outdoor weather at home${days ? ` (${days.length} days)` : ''}: ${days ? JSON.stringify(days.map(({ date, hi, lo, conditions, pressureSwing, fastPressure, humidityAvg }) => ({ date, hi, lo, conditions, pressureSwing, fastPressure, humidityAvg }))) : 'not available'}`;
  prepared = { prompt, count: rows.length, days: days?.length || 0, stats: stats(events, days), healthy: days ? days.filter(d => !new Set(events.map(e => dayKey(e.at))).has(d.date)).length : null };
}

export function insights() {
  const evs = state.events.filter(inPeriod).filter(e => who === 'all' || (e.personIds || []).includes(who));
  const enough = evs.length >= 10;
  const html = `<div class="wrap">
  <div><h1>Look for patterns</h1><div class="sub">Send your data to AI and ask what lines up</div></div>
  <div class="grid2">
    <label class="field">Who<select class="input" id="who"><option value="all">Whole family</option>${state.people.map(p => `<option value="${p.id}" ${who === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <label class="field">Period<select class="input" id="period">${[[30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last year']].map(([v, l]) => `<option value="${v}" ${period === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  </div>
  <div class="banner ${enough ? 'ok' : 'warn'}">${enough ? `<strong>Enough data:</strong> ${evs.length} events in this period.` : `<strong>Not much data yet:</strong> ${evs.length} event${evs.length === 1 ? '' : 's'} in this period. Patterns get more reliable after a few weeks of logging.`}</div>
  <label class="field">Ask your own question <span class="sub" style="font-weight:400">optional</span><textarea class="input" id="q" placeholder="e.g. Do the kids get sick more after hockey weekends?">${esc(question)}</textarea></label>
  <div class="row card pad"><span class="grow" style="font-size:14px">Include free-text notes</span><button class="switch" id="notes" aria-pressed="${includeNotes}" aria-label="Include free-text notes"><span></span></button></div>
  <button class="btn dark block" id="prep" style="height:50px">${icon('spark', 18)} Prepare analysis</button>
  <div class="sub" style="text-align:center;margin-top:-8px">Names are swapped for Member A, B, C… before anything leaves the app.</div>
  ${prepared ? `<div class="card pad" style="display:flex;flex-direction:column;gap:10px">
    <h2 style="margin:0">Ready: ${prepared.count} events${prepared.days ? `, ${prepared.days} days of weather (${prepared.healthy} without events as the baseline)` : ''}</h2>
    ${prepared.stats.length ? `<div class="note">${prepared.stats.map(esc).join('<br>')}</div>` : ''}
    <div class="grid2"><button class="btn primary" id="copy">Copy for AI</button><button class="btn" id="share">Share…</button></div>
    <a class="btn block" href="https://claude.ai/new" target="_blank" rel="noopener">Open Claude, then paste</a>
    <details><summary class="sub" style="cursor:pointer">See exactly what will be sent</summary><pre class="mono" style="white-space:pre-wrap;font-size:11px;max-height:240px;overflow:auto">${esc(prepared.prompt)}</pre></details>
  </div>` : ''}
  <div class="note">Built-in analysis inside the app (findings with “See the days” links) arrives in build step 7. Until then this prepares the same anonymized data for you to paste into Claude.</div>
  </div>${tabs('insights')}`;
  return {
    html, title: 'Insights', live: false,
    mount(el) {
      el.querySelector('#who').onchange = e => { who = e.target.value; prepared = null; rer(); };
      el.querySelector('#period').onchange = e => { period = +e.target.value; prepared = null; rer(); };
      el.querySelector('#q').oninput = e => { question = e.target.value; };
      el.querySelector('#notes').onclick = () => { includeNotes = !includeNotes; prepared = null; rer(); };
      el.querySelector('#prep').onclick = async e => { e.target.disabled = true; e.target.textContent = 'Preparing…'; question = el.querySelector('#q').value; await prepare(); rer(); };
      el.querySelector('#copy')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(prepared.prompt); toast('Copied. Paste it into Claude.'); } catch { toast('Couldn’t copy. Use Share instead.'); } });
      el.querySelector('#share')?.addEventListener('click', async () => { if (navigator.share) navigator.share({ title: 'Family health data', text: prepared.prompt }).catch(() => {}); else toast('Sharing isn’t available here. Use Copy.'); });
    }
  };
}
const rer = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
