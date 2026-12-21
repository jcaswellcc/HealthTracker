// Small UI helpers: escaping, icons, formatting, toasts, the tab bar.
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const P = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  cloud: '<path d="M7 18a4 4 0 1 1 1-7.9A5 5 0 0 1 17.6 11 3.5 3.5 0 0 1 17 18z"/>',
  spark: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  next: '<path d="M9 18l6-6-6-6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  doc: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M9 14h6M9 18h4"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'
};
export const icon = (name, size = 22, extra = '') => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${P[name] || ''}</svg>`;

export function tabs(active) {
  const t = [['home', 'Home', 'home'], ['timeline', 'Timeline', 'list'], ['calendar', 'Calendar', 'cal'], ['weather', 'Weather', 'cloud'], ['insights', 'Insights', 'spark']];
  return `<nav class="tabs" aria-label="Main">${t.map(([r, l, i]) => `<a href="#/${r}" class="${active === r ? 'on' : ''}" ${active === r ? 'aria-current="page"' : ''}>${icon(i)}${l}</a>`).join('')}</nav>`;
}

export const backBtn = (href, label = 'Back') => `<a href="${href}" class="icon-btn" style="border:none;background:none;margin-left:-10px" aria-label="${esc(label)}">${icon('back')}</a>`;

const dtf = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const tf = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
export const fmtDay = d => {
  const x = new Date(d), today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (x.toDateString() === today.toDateString()) return 'Today';
  if (x.toDateString() === y.toDateString()) return 'Yesterday';
  return dtf.format(x);
};
export const fmtTime = d => tf.format(new Date(d));
export const fmtWhen = d => `${fmtDay(d)} ${fmtTime(d)}`;
export const dayKey = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export const localInputValue = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

export function toast(msg, action) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { el.remove(); action.run(); };
  document.body.appendChild(el);
  setTimeout(() => el.remove(), action ? 7000 : 3200);
}

export const TYPE_STYLE = {
  'Illness': ['#FDEBD8', '#8A3A06'], 'Injury': ['#DBEAFE', '#1E40AF'], 'Allergy': ['#EDE9FE', '#5B21B6'],
  'Meds': ['#E0F2EF', '#0B5E58'], 'Doctor visit': ['#FCE7F3', '#9D174D'], 'Mood / sleep': ['#EEF0EE', '#3E4946'], 'Other': ['#EEF0EE', '#3E4946']
};
export const typeBadge = t => { const [bg, fg] = TYPE_STYLE[t] || TYPE_STYLE.Other; return `<span class="badge" style="background:${bg};color:${fg}">${esc(t)}</span>`; };

export const condLine = c => {
  if (!c) return '';
  const o = c.outdoor, i = c.indoor, parts = [];
  if (o) parts.push(`${o.tempC ?? '?'}°C ${o.conditions?.toLowerCase() || ''}`.trim(), o.pressureTrend?.label && o.pressureTrend.label !== 'steady' ? `pressure ${o.pressureTrend.label}` : null, o.aqi != null ? `AQI ${o.aqi}` : null);
  if (i) parts.push(i.humidity != null ? `indoor ${i.humidity}% RH` : null, i.co2ppm != null ? `CO₂ ${i.co2ppm}` : null);
  return parts.filter(Boolean).join(' · ');
};
