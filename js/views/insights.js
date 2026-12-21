import { state, person, episode, homePlace, download } from '../store.js';
import { dailyHistory, dailyRange } from '../weather.js';
import { esc, icon, tabs, dayKey, toast } from '../ui.js';

let who = 'all', period = 90, includeNotes = false, question = '';
let prepared = null;

function inPeriod(e) { return period === 'all' || Date.now() - new Date(e.at) <= period * 864e5; }
const csvCell = v => { const t = v == null ? '' : Array.isArray(v) ? v.join('; ') : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const toCSV = (head, rows) => [head.join(','), ...rows.map(r => head.map(h => csvCell(r[h])).join(','))].join('\n');
const PASTE_LIMIT = 100000; // characters; bigger than this is better attached as a file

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
  let days = null;
  if (homePlace()) {
    if (period !== 'all' && period <= 92) days = await dailyHistory(homePlace(), period);
    else {
      const first = events.length ? events[events.length - 1].at.slice(0, 10) : new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
      const from = period === 'all' ? first : new Date(Date.now() - period * 864e5).toISOString().slice(0, 10);
      days = await dailyRange(homePlace(), from, new Date().toISOString().slice(0, 10));
    }
  }
  const rows = events.slice().reverse().map(e => {
    const o = e.conditions?.outdoor || {}, i = e.conditions?.indoor || {};
    return {
      when: e.at.slice(0, 16), who: (e.personIds || []).map(p => alias.get(p) || '?'), type: e.type, symptoms: e.symptoms, severity: e.severity,
      temp_c: e.tempC, medication: e.medication, place: e.place, tags: e.tags,
      illness: e.episodeId ? episode(e.episodeId)?.title : null,
      caught_from: e.caughtFrom ? alias.get(e.caughtFrom) || e.caughtFrom : null,
      out_temp_c: o.tempC, out_conditions: o.conditions, out_humidity: o.humidity, pressure_hpa: o.pressureHpa, pressure_trend: o.pressureTrend?.label, aqi: o.aqi, pollen: o.pollen,
      in_temp_c: i.tempC, in_humidity: i.humidity, in_co2: i.co2ppm, in_pm25: i.pm25,
      notes: includeNotes ? e.notes : null
    };
  });
  const evHead = ['when', 'who', 'type', 'symptoms', 'severity', 'temp_c', 'medication', 'place', 'tags', 'illness', 'caught_from', 'out_temp_c', 'out_conditions', 'out_humidity', 'pressure_hpa', 'pressure_trend', 'aqi', 'pollen', 'in_temp_c', 'in_humidity', 'in_co2', 'in_pm25', ...(includeNotes ? ['notes'] : [])];
  const people = state.people.filter(p => who === 'all' || p.id === who).map(p => `${alias.get(p.id)}${p.birthYear ? ` (born ${p.birthYear})` : ''}`);
  const span = rows.length ? `${rows[0].when.slice(0, 10)} to ${rows[rows.length - 1].when.slice(0, 10)}` : 'no events';
  const prompt = `You are helping a family look for patterns in their health log (${span}). Compare days with health events against days without them: the daily weather table covers every day, so use it as the baseline. For each possible connection, say how strong it is (strong / possible / weak), show the counts behind it, and say when there isn't enough data to tell. Consider: season and outdoor weather, fast pressure changes, humidity, indoor air, illnesses spreading between family members, recurring illnesses per person, and changes over the years. These are patterns to look into, not diagnoses; mention seeing a doctor for anything worrying. If the data is large, analyse it with code.
${question ? `\nThe family's question: ${question}\n` : ''}
People: ${people.join(', ')}

=== health_events.csv (${rows.length} rows) ===
${toCSV(evHead, rows)}

=== daily_weather_at_home.csv (${days?.length || 0} days) ===
${days ? toCSV(['date', 'hi', 'lo', 'conditions', 'pressureSwing', 'fastPressure', 'humidityAvg', 'windMax'], days) : 'not available'}
`;
  prepared = { prompt, count: rows.length, days: days?.length || 0, stats: stats(events, days), healthy: days ? days.filter(d => !new Set(events.map(e => dayKey(e.at))).has(d.date)).length : null };
}

export function insights() {
  const evs = state.events.filter(inPeriod).filter(e => who === 'all' || (e.personIds || []).includes(who));
  const enough = evs.length >= 10;
  const html = `<div class="wrap">
  <div><h1>Look for patterns</h1><div class="sub">Send your data to AI and ask what lines up</div></div>
  <div class="grid2">
    <label class="field">Who<select class="input" id="who"><option value="all">Whole family</option>${state.people.map(p => `<option value="${p.id}" ${who === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <label class="field">Period<select class="input" id="period">${[[30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last year'], ['all', 'All time']].map(([v, l]) => `<option value="${v}" ${String(period) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  </div>
  <div class="banner ${enough ? 'ok' : 'warn'}">${enough ? `<strong>Enough data:</strong> ${evs.length} events in this period.` : `<strong>Not much data yet:</strong> ${evs.length} event${evs.length === 1 ? '' : 's'} in this period. Patterns get more reliable after a few weeks of logging.`}</div>
  <label class="field">Ask your own question <span class="sub" style="font-weight:400">optional</span><textarea class="input" id="q" placeholder="e.g. Do the kids get sick more after hockey weekends?">${esc(question)}</textarea></label>
  <div class="row card pad"><span class="grow" style="font-size:14px">Include free-text notes</span><button class="switch" id="notes" aria-pressed="${includeNotes}" aria-label="Include free-text notes"><span></span></button></div>
  <button class="btn dark block" id="prep" style="height:50px">${icon('spark', 18)} Prepare analysis</button>
  <div class="sub" style="text-align:center;margin-top:-8px">Names are swapped for Member A, B, C… before anything leaves the app.</div>
  ${prepared ? `<div class="card pad" style="display:flex;flex-direction:column;gap:10px">
    <h2 style="margin:0">Ready: ${prepared.count} events${prepared.days ? `, ${prepared.days} days of weather (${prepared.healthy} without events as the baseline)` : ''}</h2>
    ${prepared.stats.length ? `<div class="note">${prepared.stats.map(esc).join('<br>')}</div>` : ''}
    ${prepared.prompt.length > PASTE_LIMIT ? `<div class="banner info">This is a lot of data (${Math.round(prepared.prompt.length / 1000)}k characters), too much to paste. Download the file and attach it in Claude instead.</div>` : ''}
    <button class="btn ${prepared.prompt.length > PASTE_LIMIT ? 'primary' : ''} block" id="dl">Download file for AI (.txt)</button>
    <div class="grid2"><button class="btn ${prepared.prompt.length > PASTE_LIMIT ? '' : 'primary'}" id="copy">Copy for AI</button><button class="btn" id="share">Share…</button></div>
    <a class="btn block" href="https://claude.ai/new" target="_blank" rel="noopener">Open Claude, then paste or attach</a>
    <details><summary class="sub" style="cursor:pointer">See exactly what will be sent</summary><pre class="mono" style="white-space:pre-wrap;font-size:11px;max-height:240px;overflow:auto">${esc(prepared.prompt.slice(0, 6000))}${prepared.prompt.length > 6000 ? '\n…' : ''}</pre></details>
  </div>` : ''}
  <div class="note">Built-in analysis inside the app (findings with “See the days” links) arrives in build step 7. Until then this prepares the same anonymized data for you to paste into Claude.</div>
  </div>${tabs('insights')}`;
  return {
    html, title: 'Insights', live: false,
    mount(el) {
      el.querySelector('#who').onchange = e => { who = e.target.value; prepared = null; rer(); };
      el.querySelector('#period').onchange = e => { period = e.target.value === 'all' ? 'all' : +e.target.value; prepared = null; rer(); };
      el.querySelector('#q').oninput = e => { question = e.target.value; };
      el.querySelector('#notes').onclick = () => { includeNotes = !includeNotes; prepared = null; rer(); };
      el.querySelector('#prep').onclick = async e => { e.target.disabled = true; e.target.textContent = 'Preparing…'; question = el.querySelector('#q').value; await prepare(); rer(); };
      el.querySelector('#dl')?.addEventListener('click', () => { download(`healthtracker-ai-export-${period === 'all' ? 'all-time' : period + 'd'}-${new Date().toISOString().slice(0, 10)}.txt`, prepared.prompt, 'text/plain'); toast('Downloaded. Attach it in a new Claude chat.'); });
      el.querySelector('#copy')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(prepared.prompt); toast('Copied. Paste it into Claude.'); } catch { toast('Couldn’t copy. Use Share instead.'); } });
      el.querySelector('#share')?.addEventListener('click', async () => { if (navigator.share) navigator.share({ title: 'Family health data', text: prepared.prompt }).catch(() => {}); else toast('Sharing isn’t available here. Use Copy.'); });
    }
  };
}
const rer = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
