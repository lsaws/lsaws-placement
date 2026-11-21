import { Fragment } from 'react';
import { FIELDS, SECTIONS } from '../../shared/fields.js';
import { optionsFor } from '../../shared/structure.js';
import { Field, Icon } from '../ui.jsx';
import { fmtDate, pct } from '../lib/format.js';

export function FieldInput({ f, value, onChange, disabled, options }) {
  const v = value ?? '';
  const ch = (e) => onChange(e.target.value);
  if (options) return <select className="select" value={v} onChange={ch} disabled={disabled}><option value="">Select…</option>{options.map((o) => <option key={o}>{o}</option>)}{v && !options.includes(v) && <option>{v}</option>}</select>;
  if (f.type === 'select') return <select className="select" value={v} onChange={ch} disabled={disabled}><option value="">Select…</option>{f.options.map((o) => <option key={o}>{o}</option>)}{v && !f.options.includes(v) && <option>{v}</option>}</select>;
  if (f.type === 'yesno') return <select className="select" value={v} onChange={ch} disabled={disabled}><option value="">Select…</option><option>Yes</option><option>No</option></select>;
  if (f.type === 'textarea') return <textarea className="textarea" value={v} onChange={ch} disabled={disabled} />;
  const type = { date: 'date', email: 'email', url: 'url', tel: 'tel' }[f.type] || 'text';
  const im = ['pct', 'number', 'year'].includes(f.type) ? 'decimal' : f.type === 'tel' ? 'numeric' : undefined;
  return <input className="input" type={type} inputMode={im} value={v} onChange={ch} disabled={disabled} placeholder={f.type === 'url' ? 'https://drive.google.com/…' : f.type === 'pct' ? 'e.g. 72.5' : undefined} />;
}

// editable: array of keys the user may edit (null = all). hideSensitive: drop KYC section.
export function ProfileForm({ value, onChange, editable = null, hideSensitive = false, showLocked = true, structure = null }) {
  const opts = (k) => { if (!structure) return null; const o = optionsFor(structure, k, value); return o && o.length ? o : null; };
  const can = (k) => !editable || editable.includes(k);
  return <div className="col" style={{ gap: 22 }}>
    {SECTIONS.filter((s) => !(hideSensitive && s.key === 'kyc')).map((sec) => {
      const fs = FIELDS.filter((f) => f.section === sec.key && (showLocked || can(f.key)));
      if (!fs.length) return null;
      return <section key={sec.key}>
        <h3 className="serif" style={{ fontSize: 16, marginBottom: 10 }}>{sec.label}</h3>
        <div className="form-grid">{fs.map((f) => <Field key={f.key} label={<>{f.label}{!can(f.key) && <span title="Managed by the placement cell" style={{ color: 'var(--muted)', marginLeft: 4, verticalAlign: '-2px' }}><Icon n="lock" size={12} /></span>}</>} req={f.required} style={f.type === 'textarea' ? { gridColumn: '1 / -1' } : undefined}>
          <FieldInput f={f} value={value[f.key]} options={opts(f.key)} disabled={!can(f.key)} onChange={(x) => onChange({ ...value, [f.key]: x })} />
        </Field>)}</div>
      </section>;
    })}
  </div>;
}

export function displayValue(f, v) {
  if (v === '' || v == null) return <span className="muted">—</span>;
  if (f.type === 'pct') return pct(v);
  if (f.type === 'date') return fmtDate(v);
  if (f.type === 'url') return <a href={v} target="_blank" rel="noreferrer">Open link</a>;
  return String(v);
}
export function ProfileView({ value, hideSensitive }) {
  return <div className="col" style={{ gap: 18 }}>
    {SECTIONS.filter((s) => !(hideSensitive && s.key === 'kyc')).map((sec) => {
      const fs = FIELDS.filter((f) => f.section === sec.key);
      return <section key={sec.key} className="card pad">
        <h3>{sec.label}</h3>
        <dl className="kv">{fs.map((f) => <Fragment key={f.key}><dt>{f.label}</dt><dd>{displayValue(f, value[f.key])}</dd></Fragment>)}</dl>
      </section>;
    })}
  </div>;
}
