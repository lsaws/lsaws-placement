import { useState } from 'react';
import { useStore } from './StaffApp.jsx';
import { Modal, Field, Icon, useToast, Chip } from '../ui.jsx';
import { headerIndex } from '../lib/format.js';
import { readAny, downloadXlsx, downloadJson } from '../lib/sheets.js';
import { rowsToProfiles } from '../lib/workbook.js';
import { FIELDS, FIELD, mapHeaders, splitName, titleCase, normReg } from '../../shared/fields.js';
import { post } from '../lib/api.js';

export default function ImportStudents({ onClose }) {
  const st = useStore(); const toast = useToast();
  const [sheets, setSheets] = useState(null);
  const [si, setSi] = useState(0);
  const [hIdx, setHIdx] = useState(0);
  const [map, setMap] = useState({});
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [fileName, setFileName] = useState('');

  const pickSheet = (all, i) => {
    const rows = all[i].rows; const h = headerIndex(rows);
    const { map: m } = mapHeaders(rows[h] || []);
    const byCol = {}; (rows[h] || []).forEach((hd, c) => { if (m[hd]) byCol[c] = m[hd]; });
    setSi(i); setHIdx(h); setMap(byCol);
  };
  const onFile = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const all = await readAny(f); setSheets(all); setFileName(f.name); let best = 0, bs = -1; all.forEach((s, i) => { const h = headerIndex(s.rows); const n = Object.keys(mapHeaders(s.rows[h] || []).map).length; if (n > bs) { bs = n; best = i; } }); pickSheet(all, best); } catch (x) { toast('Could not read that file: ' + x.message, { bad: true }); }
  };
  const rows = sheets?.[si]?.rows || [];
  const head = rows[hIdx] || [];
  const profiles = sheets ? rowsToProfiles(rows, hIdx, map) : [];
  const withReg = profiles.filter((p) => normReg(p.regNo));
  const known = new Set(st.students.map((s) => normReg(s.regNo)));
  const fresh = withReg.filter((p) => !known.has(normReg(p.regNo))).length;
  const hasReg = Object.values(map).includes('regNo');

  const run = async () => {
    setBusy(true);
    let created = 0, updated = 0; const skipped = [];
    try {
      for (let i = 0; i < profiles.length; i += 75) {
        const r = await post('students/import', { rows: profiles.slice(i, i + 75).map(({ __row, ...p }) => p), overwrite });
        created += r.created; updated += r.updated; skipped.push(...r.skipped.map((x) => ({ ...x, row: profiles[i + x.row - 2]?.__row || x.row })));
        st.merge('students', r.students);
      }
      setResult({ created, updated, skipped });
    } catch (x) { toast(x.message, { bad: true }); } finally { setBusy(false); }
  };
  const template = () => downloadXlsx('student-import-template.xlsx', [{ name: 'Students', rows: [FIELDS.map((f) => f.label), FIELDS.map((f) => ({ regNo: 'REG2025001', firstName: 'Asha', lastName: 'Raj', course: 'MBA', spec1: 'Marketing', spec2: 'Finance', gender: 'Female', email: 'asha@example.com', mobile: '9876543210', batch: st.settings.currentBatch })[f.key] || '')] }]);

  if (result) return <Modal title="Import finished" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
    <div className="stats" style={{ marginBottom: 12 }}><div className="stat"><div className="v">{result.created}</div><div className="l">new students</div></div><div className="stat"><div className="v">{result.updated}</div><div className="l">updated</div></div><div className="stat"><div className="v">{result.skipped.length}</div><div className="l">notes</div></div></div>
    {result.skipped.length > 0 && <div className="card pad" style={{ maxHeight: 260, overflow: 'auto' }}>{result.skipped.map((x, i) => <div key={i} className="small">Row {x.row}: {x.reason}</div>)}</div>}
  </Modal>;

  return <Modal title="Import students" sub="Upload the master data workbook (Google Form responses, specialisation list, or the template). Students are matched by register number, then email." size="xwide" onClose={onClose}
    footer={<><button className="btn ghost" onClick={template}><Icon n="down" />Excel template</button><button className="btn ghost" onClick={() => downloadJson('student-import-template.json', [Object.fromEntries(FIELDS.map((f) => [f.key, '']))])}>JSON template</button><span className="grow" />{sheets && <label className="check small"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />Overwrite existing values (otherwise only empty fields are filled)</label>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!hasReg || !withReg.length || busy} onClick={run}>{busy ? 'Importing…' : `Import ${withReg.length} rows`}</button></>}>
    <Field label="Excel, CSV or JSON file" hint="JSON: an array of students, or a file exported from this app"><input type="file" accept=".xlsx,.xls,.csv,.json" onChange={onFile} /></Field>
    {sheets && <>
      <div className="row wrap mt">
        <Field label="Sheet"><select className="select" value={si} onChange={(e) => pickSheet(sheets, +e.target.value)}>{sheets.map((s, i) => <option key={i} value={i}>{s.name} ({s.rows.length} rows)</option>)}</select></Field>
        <Field label="Header row"><select className="select" value={hIdx} onChange={(e) => { const h = +e.target.value; setHIdx(h); const { map: m } = mapHeaders(rows[h] || []); const bc = {}; (rows[h] || []).forEach((hd, c) => { if (m[hd]) bc[c] = m[hd]; }); setMap(bc); }}>{rows.slice(0, 12).map((r, i) => <option key={i} value={i}>Row {i + 1}: {r.filter(Boolean).slice(0, 3).join(' | ').slice(0, 60)}</option>)}</select></Field>
        <div className="grow" />
        <Chip tone="info">{withReg.length} rows with a register number</Chip><Chip tone="ok">{fresh} new</Chip><Chip>{withReg.length - fresh} existing</Chip>
      </div>
      {!hasReg && <div className="note bad mt">No column is matched to “University register number”. Pick it below.</div>}
      <h3 className="serif mt" style={{ fontSize: 16 }}>Column matching <span className="small muted" style={{ fontFamily: 'var(--sans)' }}>— check {fileName}; change any that are wrong</span></h3>
      <div className="tbl-wrap card mt8" style={{ maxHeight: 360 }}><table className="tbl"><thead><tr><th>Column in your file</th><th>Example</th><th>Saved as</th></tr></thead><tbody>
        {head.map((h, c) => String(h).trim() && <tr key={c}><td style={{ maxWidth: 280 }} className="trunc">{String(h)}</td><td className="small muted trunc" style={{ maxWidth: 220 }}>{String(rows[hIdx + 1]?.[c] ?? '')}</td><td style={{ width: 280 }}>
          <select className="select sm" value={map[c] || ''} onChange={(e) => setMap({ ...map, [c]: e.target.value || undefined })}><option value="">— Ignore —</option><option value="__name">Full name (split into first / last)</option>{FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select>
        </td></tr>)}
      </tbody></table></div>
      {Object.values(map).filter(Boolean).length !== new Set(Object.values(map).filter(Boolean)).size && <div className="note warn mt8">Two columns are saved into the same field; the one further right wins.</div>}
      <p className="xs muted mt8">{Object.values(map).filter((k) => FIELD[k]?.sensitive).length ? 'Aadhaar / PAN / passport are stored privately: only the placement team (not view-only users) and the student can see them.' : ''}</p>
    </>}
  </Modal>;
}
