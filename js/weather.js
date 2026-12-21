// Outdoor conditions from Open-Meteo (free, no key) and indoor readings from
// Home Assistant. Every function fails soft: it returns null instead of throwing,
// so saving an event never depends on a network call working.

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const AIR = 'https://air-quality-api.open-meteo.com/v1/air-quality';

const CODES = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Showers', 81: 'Showers',
  82: 'Heavy showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm', 99: 'Thunderstorm'
};
export const describe = code => CODES[code] ?? '—';

async function getJson(url, ms = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; } finally { clearTimeout(t); }
}

const round = (v, d = 1) => (v == null || Number.isNaN(v) ? null : Math.round(v * 10 ** d) / 10 ** d);

function trend(series, idx) {
  if (!series || idx < 3) return null;
  const d = series[idx] - series[idx - 3];
  return { change3h: round(d), label: d <= -2 ? 'falling fast' : d < -0.6 ? 'falling' : d >= 2 ? 'rising fast' : d > 0.6 ? 'rising' : 'steady' };
}

// Conditions right now, for a place {lat, lon}.
export async function currentOutdoor(place) {
  if (!place?.lat) return null;
  const q = `latitude=${place.lat}&longitude=${place.lon}&timezone=auto`;
  const [w, a] = await Promise.all([
    getJson(`${FORECAST}?${q}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,surface_pressure,wind_speed_10m&hourly=surface_pressure&past_days=1&forecast_days=1`),
    getJson(`${AIR}?${q}&current=us_aqi,pm2_5,alder_pollen,birch_pollen,grass_pollen,ragweed_pollen`)
  ]);
  if (!w?.current) return null;
  const c = w.current;
  const idx = w.hourly?.time?.findIndex(t => t >= c.time.slice(0, 13) + ':00') ?? -1;
  const pollen = a?.current ? Math.max(0, ...['alder_pollen', 'birch_pollen', 'grass_pollen', 'ragweed_pollen'].map(k => a.current[k] ?? 0)) : null;
  return {
    source: 'open-meteo', at: c.time, place: place.name || null,
    tempC: round(c.temperature_2m), feelsC: round(c.apparent_temperature), humidity: c.relative_humidity_2m,
    pressureHpa: round(c.surface_pressure), pressureTrend: trend(w.hourly?.surface_pressure, idx),
    windKmh: round(c.wind_speed_10m), code: c.weather_code, conditions: describe(c.weather_code),
    aqi: a?.current?.us_aqi ?? null, pm25: round(a?.current?.pm2_5), pollen: round(pollen)
  };
}

const dayCache = new Map();

// Conditions at a past date/time (for imports and back-dated events).
export async function historicalOutdoor(place, when) {
  if (!place?.lat) return null;
  const d = new Date(when);
  const day = d.toISOString().slice(0, 10);
  const ageDays = (Date.now() - d.getTime()) / 864e5;
  const q = `latitude=${place.lat}&longitude=${place.lon}&timezone=auto&start_date=${day}&end_date=${day}&hourly=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,surface_pressure,wind_speed_10m`;
  // The archive lags a few days; recent dates come from the forecast API's past days.
  // One request per place and day, shared by every event on that day.
  const key = `${place.lat},${place.lon},${day}`;
  if (!dayCache.has(key)) dayCache.set(key, ageDays > 6 ? getJson(`${ARCHIVE}?${q}`) : getJson(`${FORECAST}?${q}`));
  const w = await dayCache.get(key);
  if (!w?.hourly?.time?.length) return null;
  const h = Math.min(23, d.getHours());
  const H = w.hourly;
  return {
    source: 'open-meteo-history', at: H.time[h], place: place.name || null,
    tempC: round(H.temperature_2m[h]), feelsC: round(H.apparent_temperature[h]), humidity: H.relative_humidity_2m[h],
    pressureHpa: round(H.surface_pressure[h]), pressureTrend: trend(H.surface_pressure, h),
    windKmh: round(H.wind_speed_10m[h]), code: H.weather_code[h], conditions: describe(H.weather_code[h]),
    aqi: null, pm25: null, pollen: null
  };
}

// Daily summary for the weather log: past N days + today.
export async function dailyHistory(place, days = 14) {
  if (!place?.lat) return null;
  const q = `latitude=${place.lat}&longitude=${place.lon}&timezone=auto&past_days=${days - 1}&forecast_days=1`;
  const w = await getJson(`${FORECAST}?${q}&daily=temperature_2m_max,temperature_2m_min,weather_code,wind_speed_10m_max&hourly=surface_pressure,relative_humidity_2m`);
  if (!w?.daily) return null;
  const D = w.daily, H = w.hourly;
  return D.time.map((date, i) => {
    const hrs = H.time.map((t, j) => (t.startsWith(date) ? j : -1)).filter(j => j >= 0);
    const p = hrs.map(j => H.surface_pressure[j]);
    let swing = 0;
    for (let k = 3; k < p.length; k++) swing = Math.max(swing, Math.abs(p[k] - p[k - 3]));
    const rh = hrs.map(j => H.relative_humidity_2m[j]);
    return {
      date, hi: round(D.temperature_2m_max[i], 0), lo: round(D.temperature_2m_min[i], 0),
      code: D.weather_code[i], conditions: describe(D.weather_code[i]), windMax: round(D.wind_speed_10m_max[i], 0),
      pressureSwing: round(swing), fastPressure: swing >= 2, humidityAvg: rh.length ? Math.round(rh.reduce((a, b) => a + b, 0) / rh.length) : null
    };
  });
}

// Daily summary for any date range (years if needed): archive data up to a week ago,
// plus the forecast API's recent days. Used for the "All time" AI export.
export async function dailyRange(place, startISO, endISO) {
  if (!place?.lat) return null;
  const base = `latitude=${place.lat}&longitude=${place.lon}&timezone=auto&daily=temperature_2m_max,temperature_2m_min,weather_code,wind_speed_10m_max&hourly=surface_pressure,relative_humidity_2m`;
  const cut = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const parts = [];
  if (startISO <= cut) parts.push(getJson(`${ARCHIVE}?${base}&start_date=${startISO}&end_date=${endISO < cut ? endISO : cut}`, 30000));
  if (endISO > cut) parts.push(getJson(`${FORECAST}?${base}&past_days=7&forecast_days=1`));
  const res = (await Promise.all(parts)).filter(Boolean);
  const out = new Map();
  for (const w of res) for (const d of summarize(w)) if (d.date >= startISO && d.date <= endISO && d.hi != null) out.set(d.date, d);
  return out.size ? [...out.values()].sort((a, b) => a.date.localeCompare(b.date)) : null;
}

function summarize(w) {
  if (!w?.daily) return [];
  const D = w.daily, H = w.hourly;
  const byDay = new Map();
  H.time.forEach((t, j) => { const k = t.slice(0, 10); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(j); });
  return D.time.map((date, i) => {
    const hrs = byDay.get(date) || [];
    const p = hrs.map(j => H.surface_pressure[j]).filter(v => v != null);
    let swing = 0;
    for (let k = 3; k < p.length; k++) swing = Math.max(swing, Math.abs(p[k] - p[k - 3]));
    const rh = hrs.map(j => H.relative_humidity_2m[j]).filter(v => v != null);
    return {
      date, hi: round(D.temperature_2m_max[i], 0), lo: round(D.temperature_2m_min[i], 0),
      code: D.weather_code[i], conditions: describe(D.weather_code[i]), windMax: round(D.wind_speed_10m_max[i], 0),
      pressureSwing: round(swing), fastPressure: swing >= 2, humidityAvg: rh.length ? Math.round(rh.reduce((a, b) => a + b, 0) / rh.length) : null
    };
  });
}

// Look up a town name → {name, lat, lon}.
export async function geocode(name) {
  const r = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=5&language=en&format=json`);
  return (r?.results || []).map(x => ({ name: `${x.name}${x.admin1 ? ', ' + x.admin1 : ''}`, lat: round(x.latitude, 4), lon: round(x.longitude, 4) }));
}

// ---- Home Assistant (indoor) ----
// Settings live on this device only: {url, token, temp, humidity, co2, pm25} (entity ids).
const HA_KEY = 'healthtracker.ha';
export const haSettings = {
  get() { try { return JSON.parse(localStorage.getItem(HA_KEY)) || null; } catch { return null; } },
  set(v) { localStorage.setItem(HA_KEY, JSON.stringify(v)); },
  clear() { localStorage.removeItem(HA_KEY); }
};

async function haState(cfg, entity) {
  if (!entity) return null;
  try {
    const r = await fetch(`${cfg.url.replace(/\/$/, '')}/api/states/${entity}`, { headers: { Authorization: `Bearer ${cfg.token}` } });
    if (!r.ok) return null;
    const j = await r.json();
    const v = parseFloat(j.state);
    return Number.isNaN(v) ? null : v;
  } catch { return null; }
}

export async function currentIndoor() {
  const cfg = haSettings.get();
  if (!cfg?.url || !cfg?.token) return null;
  const [tempC, humidity, co2ppm, pm25] = await Promise.all([haState(cfg, cfg.temp), haState(cfg, cfg.humidity), haState(cfg, cfg.co2), haState(cfg, cfg.pm25)]);
  if ([tempC, humidity, co2ppm, pm25].every(v => v == null)) return null;
  return { source: 'home-assistant', at: new Date().toISOString(), tempC: round(tempC), humidity: round(humidity, 0), co2ppm: round(co2ppm, 0), pm25: round(pm25) };
}

export async function testHomeAssistant(cfg) {
  try {
    const r = await fetch(`${cfg.url.replace(/\/$/, '')}/api/`, { headers: { Authorization: `Bearer ${cfg.token}` } });
    return r.ok ? 'ok' : `Home Assistant answered ${r.status}`;
  } catch (e) {
    return 'Couldn’t reach Home Assistant from this browser. Check the URL, and add this app’s address to http: cors_allowed_origins in configuration.yaml.';
  }
}
