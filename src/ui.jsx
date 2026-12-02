import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { stageList, isClosed, reachedOffer, STUDENT_LABEL } from '../shared/stages.js';
import { timeLeft, fmtDeadline, istParts } from '../shared/time.js';

/* ---------- icons (inline, stroke) ---------- */
const P = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM22 19v-1a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  brief: 'M3 7h18v13H3zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18',
  building: 'M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h3a1 1 0 0 1 1 1v11M2 21h20M8 7h4M8 11h4M8 15h4',
  award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.2 13.9 7 22l5-3 5 3-1.2-8.1',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z',
  bell: 'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
  plus: 'M12 5v14M5 12h14',
  x: 'M18 6 6 18M6 6l12 12',
  check: 'M20 6 9 17l-5-5',
  down: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  up: 'M12 21V9M7 14l5-5 5 5M5 3h14',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  unlock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.9-1',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z',
  trash: 'M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15',
  more: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  filter: 'M3 4h18l-7 8v6l-4 2v-8z',
  menu: 'M3 6h18M3 12h18M3 18h18',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  calendar: 'M3 5h18v16H3zM16 3v4M8 3v4M3 10h18',
  file: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  key: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4',
  copy: 'M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  arrowL: 'M19 12H5M12 19l-7-7 7-7',
  arrowR: 'M5 12h14M12 5l7 7-7 7',
  image: 'M3 5h18v14H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 19',
  mail: 'M4 4h16v16H4zM22 6l-10 7L2 6',
  refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  columns: 'M3 3h18v18H3zM9 3v18M15 3v18',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  form: 'M9 3h6v3H9zM7 4.5H5v16.5h14V4.5h-2M8.5 11h7M8.5 15h7M8.5 18.5h4',
  external: 'M14 3h7v7M10 14 21 3M19 14v7H3V5h7',
  alert: 'M12 3 2 20h20zM12 10v4M12 17h.01',
};
export function Icon({ n, size = 16, className = '' }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n] || P.file} /></svg>;
}

/* ---------- toasts ---------- */
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [list, setList] = useState([]);
  const push = useCallback((msg, opts = {}) => {
    const id = Math.random().toString(36).slice(2);
    setList((l) => [...l, { id, msg, ...opts }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), opts.ms || (opts.bad ? 6000 : 3200));
  }, []);
  return <ToastCtx.Provider value={push}>{children}{createPortal(<div className="toasts" role="status">{list.map((t) => <div key={t.id} className={`toast ${t.bad ? 'bad' : ''}`}>{t.msg}{t.action && <button onClick={t.action.fn}>{t.action.label}</button>}</div>)}</div>, document.body)}</ToastCtx.Provider>;
}
export const useToast = () => useContext(ToastCtx);

/* ---------- modal / drawer ---------- */
export function Modal({ title, sub, onClose, children, footer, size = '' }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose?.(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${size}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-h"><div className="grow"><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button className="btn ghost icon sm" onClick={onClose} aria-label="Close"><Icon n="x" /></button></div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>, document.body);
}
export function Drawer({ onClose, head, children }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose?.(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return createPortal(<><div className="drawer-o" onClick={onClose} /><aside className="drawer" role="dialog" aria-modal="true"><div className="drawer-h">{head}</div><div className="drawer-b">{children}</div></aside></>, document.body);
}

// Imperative confirm: const ok = await confirm({...})
let confirmHost = null;
export function ConfirmHost() {
  const [st, setSt] = useState(null);
  const [typed, setTyped] = useState('');
  confirmHost = (o) => new Promise((res) => { setTyped(''); setSt({ ...o, res }); });
  if (!st) return null;
  const close = (v) => { st.res(v); setSt(null); };
  const blocked = st.typeToConfirm && typed.trim() !== st.typeToConfirm;
  return <Modal title={st.title} onClose={() => close(false)} footer={<><button className="btn" onClick={() => close(false)}>Cancel</button><button className={`btn ${st.danger ? 'danger solid' : 'primary'}`} disabled={blocked} onClick={() => close(true)}>{st.ok || 'Confirm'}</button></>}>
    <p style={{ margin: 0 }}>{st.body}</p>
    {st.typeToConfirm && <div className="field mt"><label>Type <b>{st.typeToConfirm}</b> to confirm</label><input className="input" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} /></div>}
  </Modal>;
}
export const confirm = (o) => (confirmHost ? confirmHost(o) : Promise.resolve(window.confirm(o.body)));

/* ---------- small pieces ---------- */
export const Chip = ({ tone = '', children, title }) => <span className={`chip ${tone}`} title={title}>{children}</span>;
export function Empty({ title, children, action }) { return <div className="empty"><h4>{title}</h4>{children && <p>{children}</p>}{action}</div>; }
export function Field({ label, hint, req, children, style }) { return <div className="field" style={style}>{label && <label>{label}{req && <span className="req"> *</span>}</label>}{children}{hint && <span className="hint">{hint}</span>}</div>; }
export function Spinner() { return <div className="center"><div className="spinner" /></div>; }
export function Tabs({ tabs, value, onChange }) {
  return <div className="tabs" role="tablist">{tabs.map((t) => <button key={t.k} role="tab" aria-selected={value === t.k} className={value === t.k ? 'on' : ''} onClick={() => onChange(t.k)}>{t.l}{t.n != null && <span className="n">{t.n}</span>}</button>)}</div>;
}
export function Seg({ items, value, onChange }) {
  return <div className="seg">{items.map((t) => <button key={t.k} className={value === t.k ? 'on' : ''} onClick={() => onChange(t.k)}>{t.l}{t.n != null && <span className="n">{t.n}</span>}</button>)}</div>;
}
export function Toggles({ options, value = [], onChange }) {
  const set = new Set(value);
  return <div className="toggles">{options.map((o) => { const v = typeof o === 'string' ? o : o.v, l = typeof o === 'string' ? o : o.l; return <button type="button" key={v} className={set.has(v) ? 'on' : ''} aria-pressed={set.has(v)} onClick={() => { const n = new Set(set); n.has(v) ? n.delete(v) : n.add(v); onChange([...n]); }}>{l}</button>; })}</div>;
}
export function SearchBox({ value, onChange, placeholder = 'Search…', style }) {
  return <div className="search" style={style}><Icon n="search" /><input className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} /></div>;
}
export function Menu({ items, label = 'Actions', icon = 'more' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => { if (!open) return; const c = (e) => !ref.current?.contains(e.target) && setOpen(false); document.addEventListener('mousedown', c); return () => document.removeEventListener('mousedown', c); }, [open]);
  return <div ref={ref} style={{ position: 'relative', display: 'inline-block' }} onClick={(e) => e.stopPropagation()}>
    <button className="btn ghost icon sm" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}><Icon n={icon} /></button>
    {open && <div className="card" style={{ position: 'absolute', right: 0, top: 32, zIndex: 30, minWidth: 200, padding: 4, boxShadow: 'var(--shadow)' }}>
      {items.filter(Boolean).map((it, i) => <button key={i} className={`btn ghost sm ${it.danger ? 'danger' : ''}`} style={{ width: '100%', justifyContent: 'flex-start', height: 32 }} onClick={() => { setOpen(false); it.fn(); }}>{it.icon && <Icon n={it.icon} />}{it.label}</button>)}
    </div>}
  </div>;
}

/* ---------- tables ---------- */
export function useSort(initial) {
  const [sort, setSort] = useState(initial);
  const th = (label, key, cls = '') => <th className={`sort ${cls}`} onClick={() => setSort((s) => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }))} aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>{label}{sort.key === key ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ''}</th>;
  return [sort, th, setSort];
}
// Visible 'Sort by' control. options: [{ k, dir, l }]. Column-header clicks still work; they show as 'Custom'.
export function SortMenu({ options, sort, onChange }) {
  const v = `${sort.key}:${sort.dir}`;
  const known = options.some((o) => `${o.k}:${o.dir}` === v);
  return <label className="sortmenu"><Icon n="filter" size={14} /><span className="muted">Sort</span>
    <select value={known ? v : ''} onChange={(e) => { const [key, dir] = e.target.value.split(':'); if (key) onChange({ key, dir }); }} aria-label="Sort by">
      {!known && <option value="">By column</option>}
      {options.map((o) => <option key={`${o.k}:${o.dir}`} value={`${o.k}:${o.dir}`}>{o.l}</option>)}
    </select></label>;
}
export function sortRows(rows, sort, getters = {}) {
  const g = getters[sort.key] || ((r) => r[sort.key]);
  const m = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = g(a), y = g(b);
    const xe = x === '' || x == null, ye = y === '' || y == null;
    if (xe && ye) return 0; if (xe) return 1; if (ye) return -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * m;
    return String(x).localeCompare(String(y), undefined, { numeric: true }) * m;
  });
}
export function usePager(rows, size = 50) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(page, pages);
  const items = rows.slice((p - 1) * size, p * size);
  const bar = rows.length > size ? <div className="pager"><span>{(p - 1) * size + 1}–{Math.min(p * size, rows.length)} of {rows.length}</span><span className="right" /><button className="btn sm" disabled={p <= 1} onClick={() => setPage(p - 1)}>Previous</button><button className="btn sm" disabled={p >= pages} onClick={() => setPage(p + 1)}>Next</button></div> : null;
  return { items, bar, reset: () => setPage(1) };
}
export function useSelection() {
  const [sel, setSel] = useState(new Set());
  return {
    sel, size: sel.size, has: (id) => sel.has(id),
    toggle: (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; }),
    setAll: (ids, on) => setSel((s) => { const n = new Set(s); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; }),
    clear: () => setSel(new Set()), ids: () => [...sel],
  };
}

/* ---------- stage rail (signature) ---------- */
export function stageTone(drive, s) {
  if (s === 'Withdrawn') return '';
  if (isClosed(s)) return 'bad';
  if (reachedOffer(drive, s)) return 'ok';
  const l = stageList(drive), i = l.indexOf(s);
  if (i <= 1) return 'info';
  return /shortlist/i.test(s) ? 'warn' : 'purple';
}
// Clickable summary cards that double as a quick filter (e.g. All / Placed / Unplaced)
export function QuickCards({ items, value, onChange }) {
  return <div className="qcards" role="group">{items.map((t) => <button key={t.k} type="button" className={value === t.k ? 'on' : ''} aria-pressed={value === t.k} onClick={() => onChange(t.k)}>
    <span className="ql"><i className="dot" style={{ color: t.dot || 'var(--rule-2)' }} />{t.l}</span><b>{t.n ?? 0}</b>
  </button>)}</div>;
}
export function Rail({ drive, stage, history = [], title }) {
  const l = stageList(drive);
  const closed = isClosed(stage);
  let at = l.indexOf(stage);
  if (closed) for (const h of history) { const i = l.indexOf(h.stage); if (i > at) at = i; }
  const win = reachedOffer(drive, stage);
  return <span className={`rail ${closed ? 'closed' : ''}`} title={title || stage}>{l.map((s, i) => <i key={s} className={i < at || (i === at && !closed) ? (win ? 'win' : 'on') : i === at && closed ? 'on at' : ''} />)}</span>;
}
export function StageChip({ drive, stage, student }) {
  const label = student ? (STUDENT_LABEL[stage] || stage) : stage;
  return <Chip tone={stageTone(drive, stage)}>{label}</Chip>;
}
// Vertical timeline used in the student portal and the application drawer
export function Track({ drive, app, studentView }) {
  const l = stageList(drive);
  const closed = isClosed(app.stage);
  const hist = app.history || [];
  const when = (s) => { const h = [...hist].reverse().find((x) => x.stage === s); return h ? new Date(h.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''; };
  // the last pipeline stage reached before a closing outcome
  let at = l.indexOf(app.stage);
  if (closed) for (const h of hist) { const i = l.indexOf(h.stage); if (i > at) at = i; }
  const steps = l.map((s, i) => ({ s, cls: i < at ? 'done' : i === at ? (closed ? 'done' : reachedOffer(drive, s) ? 'win' : 'now') : 'todo' }));
  const out = closed ? steps.slice(0, at + 1).concat([{ s: app.stage, cls: 'end' }]) : steps;
  return <div className="track">{out.map((x, i) => <div key={x.s + i} className={`st ${x.cls}`}><span className="bul">{(x.cls === 'done' || x.cls === 'win') && <Icon n="check" size={12} />}{x.cls === 'end' && <Icon n="x" size={12} />}</span><div><div className="lbl">{studentView ? (STUDENT_LABEL[x.s] || x.s) : x.s}</div>{x.cls !== 'todo' && when(x.s) && <div className="when">{when(x.s)}</div>}{drive.rounds?.[x.s]?.date && x.cls !== 'end' && <div className="when">Scheduled {drive.rounds[x.s].date}{drive.rounds[x.s].venue ? `, ${drive.rounds[x.s].venue}` : ''}</div>}</div></div>)}</div>;
}

export function useDebounced(v, ms = 150) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}
export const useMemoArr = useMemo;

/* ---------- images with graceful fallback ---------- */
export function Img({ src, alt = '', fallback = null, className = '', style }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  if (!src || bad) return fallback;
  return <img src={src} alt={alt} className={className} style={style} onError={() => setBad(true)} loading="lazy" />;
}
export function CompanyLogo({ company, name, logoV, id, size = 36 }) {
  const n = company?.name || name || '?';
  const v = company?.logoV ?? logoV; const cid = company?.id || id;
  const ini = n.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?';
  return <span className="clogo" style={{ width: size, height: size, fontSize: Math.max(10, size * 0.34) }}>
    <Img src={v && cid ? `/api/logo/${cid}?v=${v}` : ''} alt="" fallback={<span aria-hidden="true">{ini}</span>} />
  </span>;
}
export function BrandMark({ settings, size = 38, light }) {
  const s = settings || {};
  const fb = <span className="mark-txt">{(s.shortName || 'PC').slice(0, 4)}</span>;
  return <span className={`mark ${light ? 'light' : ''}`} style={{ width: size, height: size }}><Img src={s.icon || s.logo} alt="" fallback={fb} /></span>;
}

/* ---------- export menu: Excel + JSON ---------- */
export function ExportMenu({ label = 'Export', onExcel, onJson, extra = [] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => { if (!open) return; const c = (e) => !ref.current?.contains(e.target) && setOpen(false); document.addEventListener('mousedown', c); return () => document.removeEventListener('mousedown', c); }, [open]);
  return <div ref={ref} className="dd">
    <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}><Icon n="down" />{label}</button>
    {open && <div className="dd-menu">
      {onExcel && <button onClick={() => { setOpen(false); onExcel(); }}><b>Excel</b><span>.xlsx — opens in Excel / Google Sheets</span></button>}
      {onJson && <button onClick={() => { setOpen(false); onJson(); }}><b>JSON</b><span>.json — structured data for other systems</span></button>}
      {extra.map((x) => <button key={x.label} onClick={() => { setOpen(false); x.fn(); }}><b>{x.label}</b>{x.sub && <span>{x.sub}</span>}</button>)}
    </div>}
  </div>;
}

/* ---------- formatted text: a small, safe markdown subset ---------- */
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function inline(t) {
  let h = escHtml(t);
  h = h.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<em>$2</em>');
  h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  h = h.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  return h;
}
export function mdToHtml(src) {
  const lines = String(src || '').replace(/\r/g, '').split('\n');
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of lines) {
    const l = raw.trimEnd();
    let m;
    if ((m = l.match(/^\s*(?:[-*•▪●◦]|•)\s+(.*)/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    if ((m = l.match(/^\s*(\d+)[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[2])}</li>`); continue; }
    close();
    if ((m = l.match(/^#{1,3}\s+(.*)/))) { out.push(`<h4>${inline(m[1])}</h4>`); continue; }
    if (!l.trim()) { out.push(''); continue; }
    out.push(`<p>${inline(l)}</p>`);
  }
  close();
  return out.join('\n');
}
export function Markdown({ text, className = '' }) {
  if (!text || !String(text).trim()) return null;
  return <div className={`md ${className}`} dangerouslySetInnerHTML={{ __html: mdToHtml(text) }} />;
}
export function RichText({ value, onChange, placeholder, rows = 6, label }) {
  const ref = useRef();
  const [tab, setTab] = useState('write');
  const wrap = (pre, post = pre) => {
    const t = ref.current; if (!t) return;
    const a = t.selectionStart, b = t.selectionEnd, v = value || '';
    const sel = v.slice(a, b) || 'text';
    onChange(v.slice(0, a) + pre + sel + post + v.slice(b));
    setTimeout(() => { t.focus(); t.setSelectionRange(a + pre.length, a + pre.length + sel.length); }, 0);
  };
  const linePrefix = (fn) => {
    const t = ref.current; if (!t) return;
    const v = value || ''; const a = v.lastIndexOf('\n', t.selectionStart - 1) + 1; let b = v.indexOf('\n', t.selectionEnd); if (b < 0) b = v.length;
    const block = v.slice(a, b).split('\n').map((x, i) => fn(x.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''), i)).join('\n');
    onChange(v.slice(0, a) + block + v.slice(b));
    setTimeout(() => t.focus(), 0);
  };
  const tidy = () => onChange(String(value || '').replace(/\r/g, '').replace(/^\s*[•▪●◦]\s*/gm, '- ').replace(/\n{3,}/g, '\n\n').trim());
  return <div className="rte">
    <div className="rte-bar" role="toolbar" aria-label={`${label || 'Text'} formatting`}>
      <button type="button" title="Bold" onClick={() => wrap('**')}><b>B</b></button>
      <button type="button" title="Italic" onClick={() => wrap('*')}><i>I</i></button>
      <button type="button" title="Heading" onClick={() => linePrefix((x) => '### ' + x.replace(/^#+\s*/, ''))}>H</button>
      <button type="button" title="Bullet list" onClick={() => linePrefix((x) => '- ' + x)}>• List</button>
      <button type="button" title="Numbered list" onClick={() => linePrefix((x, i) => `${i + 1}. ` + x)}>1. List</button>
      <button type="button" title="Link" onClick={() => wrap('[', '](https://)')}>Link</button>
      <button type="button" title="Clean up pasted text (bullets, blank lines)" onClick={tidy}>Tidy paste</button>
      <span className="grow" />
      <button type="button" className={tab === 'write' ? 'on' : ''} onClick={() => setTab('write')}>Write</button>
      <button type="button" className={tab === 'preview' ? 'on' : ''} onClick={() => setTab('preview')}>Preview</button>
    </div>
    {tab === 'write' ? <textarea ref={ref} className="textarea rte-ta" rows={rows} value={value || ''} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />
      : <div className="rte-prev">{String(value || '').trim() ? <Markdown text={value} /> : <span className="muted small">Nothing to preview yet.</span>}</div>}
  </div>;
}
export function TagInput({ value = [], onChange, placeholder = 'Type and press Enter', suggestions = [] }) {
  const [t, setT] = useState('');
  const add = (x) => { const v = String(x).trim(); if (v && !value.includes(v)) onChange([...value, v]); setT(''); };
  const listId = useMemo(() => 'tl' + Math.random().toString(36).slice(2), []);
  return <div className="tags-in" onClick={(e) => e.currentTarget.querySelector('input')?.focus()}>
    {value.map((x) => <span key={x} className="chip brand">{x}<button type="button" aria-label={`Remove ${x}`} onClick={() => onChange(value.filter((y) => y !== x))}>×</button></span>)}
    <input value={t} list={listId} onChange={(e) => { const v = e.target.value; if (/[,;]$/.test(v)) add(v.slice(0, -1)); else setT(v); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(t); } if (e.key === 'Backspace' && !t && value.length) onChange(value.slice(0, -1)); }} onBlur={() => t && add(t)} placeholder={value.length ? '' : placeholder} />
    <datalist id={listId}>{suggestions.filter((x) => !value.includes(x)).map((x) => <option key={x} value={x} />)}</datalist>
  </div>;
}

/* ---------- v1.5 building blocks ---------- */
const ini = (t) => String(t || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
// Name cell with an initials avatar (tables)
export function Person({ name, sub, onName }) {
  return <div className="person"><span className="pav" aria-hidden="true">{ini(name)}</span><div className="who" style={{ minWidth: 0 }}>{onName ? <b><button type="button" className="linkish" onClick={onName}>{name || '—'}</button></b> : <b className="trunc">{name || '—'}</b>}{sub && <span className="trunc">{sub}</span>}</div></div>;
}
// Number card with a tinted icon square (Tabler-style)
export function Stat({ v, l, s, icon = 'chart', tone = '' }) {
  return <div className="stat"><span className={`sic ${tone}`}><Icon n={icon} size={18} /></span><div style={{ minWidth: 0 }}><div className="v">{v}</div><div className="l">{l}</div>{s ? <div className="s">{s}</div> : null}</div></div>;
}

/* ---------- time (IST engine in shared/time.js) ---------- */
// Re-render on a timer (one shared interval per period)
const ticks = new Map();
export function useNow(every = 30000) {
  const [t, setT] = useState(Date.now());
  useEffect(() => {
    let k = ticks.get(every);
    if (!k) { k = { subs: new Set(), id: null }; k.id = setInterval(() => k.subs.forEach((f) => f(Date.now())), every); ticks.set(every, k); }
    k.subs.add(setT);
    return () => { k.subs.delete(setT); if (!k.subs.size) { clearInterval(k.id); ticks.delete(every); } };
  }, [every]);
  return t;
}
// Live "Closes in 3h 20m" chip
export function Countdown({ deadline, closedLabel = 'Deadline passed', hideFar = false }) {
  const now = useNow(30000);
  const t = timeLeft(deadline, now);
  if (!t) return null;
  if (t.past) return <Chip tone="bad">{closedLabel}</Chip>;
  if (t.left > 45 * 86400000 || (hideFar && !t.urgent && t.left > 3 * 86400000)) return null; // far-off deadlines need no countdown
  return <Chip tone={t.tone === 'ok' ? '' : t.tone} title={`Closes ${fmtDeadline(deadline)} IST`}>{t.label}</Chip>;
}
// Date + time picker for deadlines, stored as 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:mm' (IST)
export function DeadlineInput({ value, onChange }) {
  const v = String(value || '');
  const day = v.slice(0, 10), time = /T\d{2}:\d{2}$/.test(v) ? v.slice(11, 16) : '';
  const put = (d, t) => onChange(d ? (t ? `${d}T${t}` : d) : '');
  return <div className="row" style={{ gap: 6 }}>
    <input className="input" type="date" value={day} onChange={(e) => put(e.target.value, time)} aria-label="Apply-by date" style={{ flex: '1 1 140px' }} />
    <input className="input" type="time" value={time} onChange={(e) => put(day, e.target.value)} disabled={!day} aria-label="Apply-by time" style={{ flex: '0 1 120px' }} />
  </div>;
}

// Live India-time clock: "10:59:32 am · Mon, 30 Nov". Small enough for the top bar.
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function Clock({ compact = false }) {
  const now = useNow(1000);
  const p = istParts(now);
  const h12 = p.h % 12 || 12, pad = (n) => String(n).padStart(2, '0');
  return <div className={`clock ${compact ? 'compact' : ''}`} role="timer" aria-label={`India time ${h12}:${pad(p.mi)} ${p.h < 12 ? 'am' : 'pm'}`} title="India Standard Time (IST). Deadlines and schedules use this time.">
    <span className="ck-dot" aria-hidden="true" />
    <span className="ck-t">{pad(h12)}<i className="ck-colon">:</i>{pad(p.mi)}{!compact && <span className="ck-s">:{pad(p.s)}</span>}</span>
    <span className="ck-ap">{p.h < 12 ? 'AM' : 'PM'}</span>
    {!compact && <span className="ck-d">{WD[p.wd]}, {p.d} {MO[p.mo - 1]}</span>}
  </div>;
}
