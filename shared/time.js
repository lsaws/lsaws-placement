// One time engine for the whole portal (server and browser): everything is India Standard Time (UTC+05:30, no daylight saving),
// whatever time zone the viewer's device or the server happens to be in.
//
// Deadlines are stored as 'YYYY-MM-DD' (closes at 11:59 pm that day) or 'YYYY-MM-DDTHH:mm' (closes at that minute), both IST.

export const TZ = 'Asia/Kolkata';
export const TZ_LABEL = 'IST';
const OFF = '+05:30';
const OFF_MS = 330 * 60000;

const pad = (n) => String(n).padStart(2, '0');

// IST wall-clock parts of an instant
export function istParts(ms = Date.now()) {
  const d = new Date(ms + OFF_MS);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), wd: d.getUTCDay() };
}
export const todayIST = (ms = Date.now()) => { const p = istParts(ms); return `${p.y}-${pad(p.mo)}-${pad(p.d)}`; };
export const nowLocalIST = (ms = Date.now()) => { const p = istParts(ms); return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`; };

// 'YYYY-MM-DD' | 'YYYY-MM-DDTHH:mm' (IST) → epoch ms of the closing moment
export function deadlineAt(v) {
  const s = String(v || '').trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return Date.parse(`${s}:00${OFF}`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return Date.parse(`${s}T23:59:59${OFF}`);
  const t = Date.parse(s);
  return isNaN(t) ? NaN : t;
}
export const hasTime = (v) => /T\d{2}:\d{2}$/.test(String(v || ''));
export const isPast = (v, ms = Date.now()) => { const t = deadlineAt(v); return !isNaN(t) && ms > t; };

// Clean a deadline typed or imported in any of the usual shapes → 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:mm' (IST)
export function normDeadline(v) {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date && !isNaN(v)) {
    // spreadsheet cells: the browser's local wall clock is what the cell showed
    const r = new Date(Math.round(v.getTime() / 60000) * 60000);
    const day = `${r.getFullYear()}-${pad(r.getMonth() + 1)}-${pad(r.getDate())}`;
    return r.getHours() === 0 && r.getMinutes() === 0 ? day : `${day}T${pad(r.getHours())}:${pad(r.getMinutes())}`;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})/);
  if (m) return `${m[1]}T${pad(+m[2])}:${m[3]}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

// Spreadsheet Date objects: SheetJS builds them so the browser's LOCAL calendar day equals the cell's day
// (sometimes a few seconds early). Reading them with toISOString() shifts IST dates back a day; read local parts instead.
export function dateToYMD(v) {
  if (!(v instanceof Date) || isNaN(v)) return '';
  const r = new Date(v.getTime() + 30000);
  return `${r.getFullYear()}-${pad(r.getMonth() + 1)}-${pad(r.getDate())}`;
}

// Time remaining until a deadline, for chips like "Closes in 3h 20m"
export function timeLeft(v, ms = Date.now()) {
  const t = deadlineAt(v);
  if (isNaN(t)) return null;
  const left = t - ms;
  if (left <= 0) return { left, past: true, label: 'Closed', tone: 'bad' };
  const min = Math.floor(left / 60000), h = Math.floor(min / 60), d = Math.floor(h / 24);
  const label = d >= 2 ? `${d} days left` : h >= 24 ? `1 day ${h - 24}h left` : h >= 1 ? `Closes in ${h}h ${min % 60}m` : `Closes in ${Math.max(1, min)} min`;
  return { left, past: false, label, tone: h < 24 ? 'bad' : d < 3 ? 'warn' : 'ok', urgent: h < 24 };
}

const fmt = (ms, opts) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...opts }).format(ms);
export function fmtDateIST(v, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!v) return '—';
  const s = String(v);
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T12:00:00${OFF}`) : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) ? Date.parse(`${s}:00${OFF}`) : Date.parse(s);
  return isNaN(ms) ? s : fmt(ms, opts);
}
export function fmtTimeIST(v) {
  const ms = typeof v === 'number' ? v : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(v)) ? Date.parse(`${v}:00${OFF}`) : Date.parse(v);
  return isNaN(ms) ? '' : fmt(ms, { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?([ap])m/i, (_, x) => ` ${x.toLowerCase()}m`);
}
// Timestamps (ISO instants) → "28 Nov, 4:31 pm"
export function fmtDateTimeIST(v) {
  if (!v) return '—';
  const ms = Date.parse(v);
  return isNaN(ms) ? String(v) : `${fmt(ms, { day: 'numeric', month: 'short' })}, ${fmtTimeIST(ms)}`;
}
// Deadlines → "5 Dec 2026, 5:00 pm" or "5 Dec 2026, 11:59 pm"
export function fmtDeadline(v, { short = false } = {}) {
  if (!v) return '—';
  const s = normDeadline(v) || String(v);
  const day = fmtDateIST(s.slice(0, 10), short ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
  return `${day}, ${hasTime(s) ? fmtTimeIST(s) : '11:59 pm'}`;
}
