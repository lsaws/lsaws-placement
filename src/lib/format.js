import { fullName } from '../../shared/fields.js';
import { fmtDateIST, fmtDateTimeIST, todayIST, deadlineAt as deadlineAtX } from '../../shared/time.js';

export const name = (s) => (s ? fullName(s) || s.regNo || '—' : '—');
export const initials = (t) => String(t || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('');
// All dates and times are shown in India Standard Time, whatever the viewer's device is set to (see shared/time.js).
export function fmtDate(v, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!v) return '—';
  return fmtDateIST(String(v).length > 16 && !/T\d{2}:\d{2}$/.test(String(v)) ? v : String(v).slice(0, 10), opts);
}
export const fmtShort = (v) => fmtDate(v, { day: 'numeric', month: 'short' });
export function fmtDT(v) { return fmtDateTimeIST(v); }
export { fmtDeadline, timeLeft, deadlineAt, isPast, hasTime } from '../../shared/time.js';
export const pct = (v) => (v === '' || v == null ? '—' : `${+v}%`);
export const todayISO = () => todayIST();
export const daysLeft = (d) => { if (!d) return null; const t = deadlineAtX(d); return isNaN(t) ? null : Math.floor((t - Date.now()) / 86400000); };
export const lpa = (v) => (v === '' || v == null || isNaN(+v) ? (v || '—') : `${+v} LPA`);
export const num = (v) => (v === '' || v == null || isNaN(+v) ? null : +v);
export const ratio = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

// Find the header row: the first row (within the first 12) with at least 3 non-empty text cells that look like headers.
export function headerIndex(rows) {
  let best = 0, bestScore = -1;
  for (let i = 0; i < Math.min(12, rows.length); i++) {
    const r = rows[i] || [];
    const txt = r.filter((c) => typeof c === 'string' && c.trim() && c.length < 120).length;
    const filled = r.filter((c) => c !== '' && c != null).length;
    const score = txt >= 3 && txt / Math.max(1, filled) > 0.7 ? txt : -1;
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best;
}
export function copy(text) { try { navigator.clipboard.writeText(text); return true; } catch { return false; } }
