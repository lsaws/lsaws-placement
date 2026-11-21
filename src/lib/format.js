import { fullName } from '../../shared/fields.js';

export const name = (s) => (s ? fullName(s) || s.regNo || '—' : '—');
export const initials = (t) => String(t || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('');
export function fmtDate(v, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!v) return '—';
  const d = new Date(String(v).length === 10 ? v + 'T00:00:00' : v);
  return isNaN(d) ? String(v) : d.toLocaleDateString('en-IN', opts);
}
export const fmtShort = (v) => fmtDate(v, { day: 'numeric', month: 'short' });
export function fmtDT(v) { if (!v) return '—'; const d = new Date(v); return isNaN(d) ? v : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
export const pct = (v) => (v === '' || v == null ? '—' : `${+v}%`);
export const todayISO = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export const daysLeft = (d) => (d ? Math.round((new Date(d + 'T23:59:59') - new Date()) / 86400000) : null);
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
