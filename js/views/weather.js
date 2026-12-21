import { state, homePlace } from '../store.js';
import { dailyHistory, currentIndoor } from '../weather.js';
import { esc, tabs, dayKey } from '../ui.js';

let range = 14;
const cache = new Map(); // `${range}|${lat}` -> {at, days}
let indoor = null;

function chart(days) {
  const evDays = new Set(state.events.map(e => dayKey(e.at)));
  const his = days.map(d => d.hi), los = days.map(d => d.lo);
  const top = Math.max(...his) + 2, bot = Math.min(...los) - 2, span = Math.max(1, top - bot);
  const y = t => ((top - t) / span) * 150;
  const zero = top > 0 && bot < 0 ? `<div style="position:absolute;left:0;right:0;top:${y(0)}px;border-top:1px dashed #C9D0CC"></div>` : '';
  return `<div class="chart" style="grid-template-columns:repeat(${days.length},minmax(0,1fr))">${zero}
    ${days.map(d => `<div class="col" title="${d.date}: ${d.lo}° to ${d.hi}°">
      ${d.fastPressure ? '<div style="position:absolute;left:-2px;right:-2px;top:0;bottom:0;background:#EDE9FE"></div>' : ''}
      <div style="position:absolute;left:15%;right:15%;top:${y(d.hi)}px;height:${Math.max(3, y(d.lo) - y(d.hi))}px;border-radius:4px;background:${d.hi > 0 ? '#5EB3A8' : '#7FA7D6'}"></div>
      ${evDays.has(d.date) ? `<div style="position:absolute;left:50%;margin-left:-4px;top:${Math.max(0, y(d.hi) - 13)}px;width:8px;height:8px;border-radius:4px;background:#B45309"></div>` : ''}
    </div>`).join('')}</div>`;
}

export function weather() {
  const place = homePlace();
  const key = `${range}|${place?.lat}`;
  const c = cache.get(key);
  const evCount = d => state.events.filter(e => dayKey(e.at) === d).length;
  const list = c?.days ? c.days.slice().reverse().slice(0, 10) : [];
  const html = `<div class="wrap">
  <div><h1>Weather log</h1><div class="sub">${place ? esc(place.name) : 'No home location set'} · outdoor from Open-Meteo${indoor ? ' · indoor from Home Assistant' : ''}</div></div>
  ${!place ? '<a class="banner warn" href="#/settings">Set your home location in Settings to see the weather log.</a>' : ''}
  <div class="grid3" style="background:#E7EAE8;border-radius:12px;padding:4px;gap:4px">${[14, 30, 60].map(r => `<button class="btn sm" data-range="${r}" style="${r === range ? '' : 'background:transparent;border-color:transparent'}">${r} days</button>`).join('')}</div>
  ${indoor ? `<div class="card pad row"><div class="grow"><strong style="font-size:14px">Indoors now</strong><div class="sub">${indoor.tempC ?? '—'}°C · humidity ${indoor.humidity ?? '—'}%${indoor.co2ppm != null ? ` · CO₂ ${indoor.co2ppm} ppm` : ''}${indoor.pm25 != null ? ` · PM2.5 ${indoor.pm25}` : ''}</div></div></div>` : ''}
  ${place ? `<div class="card pad">
    <div class="row sub" style="justify-content:space-between;margin-bottom:8px"><span>Daily low–high (°C)</span>
    <span class="row" style="gap:10px"><span class="row" style="gap:4px"><span style="width:10px;height:10px;background:#EDE9FE"></span>Fast pressure change</span><span class="row" style="gap:4px"><span class="dot" style="background:#B45309"></span>Event</span></span></div>
    ${c?.days ? chart(c.days) : `<div class="empty">${c ? 'Weather unavailable right now. Check your connection.' : 'Loading…'}</div>`}
    ${c?.days ? `<div class="row sub" style="justify-content:space-between;margin-top:6px"><span>${c.days[0].date.slice(5)}</span><span>Today</span></div>` : ''}
  </div>` : ''}
  ${list.length ? `<div class="card list">${list.map(d => `<div class="item" style="display:grid;grid-template-columns:64px 1fr auto">
    <strong style="font-size:13px">${d.date === dayKey(new Date()) ? 'Today' : new Date(d.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}</strong>
    <span><span style="font-size:13px">${esc(d.conditions)} · ${d.lo}° to ${d.hi}°</span><br><span class="sub">${d.fastPressure ? `Pressure swing ${d.pressureSwing} hPa · ` : ''}Humidity ${d.humidityAvg ?? '—'}% · wind ${d.windMax} km/h</span></span>
    <span style="font-size:12px;font-weight:600;color:${evCount(d.date) ? 'var(--orange-ink)' : 'var(--muted)'}">${evCount(d.date) ? evCount(d.date) + ' event' + (evCount(d.date) > 1 ? 's' : '') : 'None'}</span></div>`).join('')}</div>` : ''}
  </div>${tabs('weather')}`;
  return {
    html, title: 'Weather',
    async mount(el) {
      el.querySelectorAll('[data-range]').forEach(b => b.onclick = () => { range = +b.dataset.range; window.dispatchEvent(new HashChangeEvent('hashchange')); });
      if (place && (!c || Date.now() - c.at > 30 * 60e3)) {
        const days = await dailyHistory(place, range);
        cache.set(key, { at: Date.now(), days });
        if (location.hash.startsWith('#/weather')) window.dispatchEvent(new HashChangeEvent('hashchange'));
      }
      if (!indoor) { indoor = await currentIndoor(); if (indoor && location.hash.startsWith('#/weather')) window.dispatchEvent(new HashChangeEvent('hashchange')); }
    }
  };
}
