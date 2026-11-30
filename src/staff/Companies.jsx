import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useStore, PageHead } from './StaffApp.jsx';
import { Icon, Empty, Modal, Field, SearchBox, Chip, CompanyLogo, ExportMenu, useToast, confirm, useDebounced, SortMenu, useSort, sortRows } from '../ui.jsx';
import { runWorkbookImport } from '../lib/importRun.js';
import { post, patch, del, api } from '../lib/api.js';
import { lpa, todayISO } from '../lib/format.js';
import { downloadXlsx, downloadJson, readAny } from '../lib/sheets.js';
import { parseEntity } from '../lib/workbook.js';
import { ACTIVE_OFFER } from '../../shared/stages.js';
import { DS_TONE, driveWhen } from './Drives.jsx';

const INDUSTRIES = ['BFSI', 'FMCG', 'IT services', 'Consulting', 'E-commerce', 'Retail', 'Manufacturing', 'Healthcare', 'Hospitality', 'EdTech', 'Media', 'Real estate', 'Logistics', 'Telecom', 'Automobile', 'Other'];

// Resize any picked image to a square-ish PNG/WebP of at most 256px so logos stay small.
export async function fileToLogo(file) {
  if (!/^image\//.test(file.type)) throw new Error('Pick an image file (PNG, JPG, WebP or SVG)');
  if (file.type === 'image/svg+xml') { if (file.size > 250000) throw new Error('SVG must be under 250 KB'); return await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); }); }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That image could not be read')); i.src = url; });
    const max = 256, k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const webp = c.toDataURL('image/webp', 0.9);
    return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

export default function Companies() {
  const st = useStore(); const nav = useNavigate(); const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(''); const dq = useDebounced(q);
  const [ind, setInd] = useState('');
  const [edit, setEdit] = useState(null);
  const [open, setOpen] = useState(null);
  const [importing, setImporting] = useState(false);
  useEffect(() => { const c = params.get('c'); if (c) { setOpen(c); setParams({}, { replace: true }); } }, [params, setParams]);
  const [sort, , setSort] = useSort({ key: 'recent', dir: 'desc' });
  const all = useMemo(() => st.companies.map((c) => {
    const ds = st.allDrives.filter((d) => d.companyId === c.id || (!d.companyId && d.companyName === c.name));
    const offers = st.offers.filter((o) => (o.companyId === c.id || o.company === c.name) && ACTIVE_OFFER.includes(o.status));
    const apps = ds.reduce((n, d) => n + (st.appsByDrive.get(d.id) || []).length, 0);
    return { c, ds, offers, apps, last: ds.map(driveWhen).filter(Boolean).sort().pop() || String(c.created || '').slice(0, 10), best: Math.max(0, ...ds.map((d) => +d.ctc || 0), ...offers.map((o) => +o.ctc || 0)) };
  }), [st.companies, st.allDrives, st.offers, st.appsByDrive]);
  const rows = all.filter(({ c }) => (!ind || c.industry === ind) && (!dq || `${c.name} ${c.industry} ${c.city}`.toLowerCase().includes(dq.toLowerCase())))
  const rowsSorted = sortRows(rows, sort, { recent: (r) => r.last, name: (r) => r.c.name.toLowerCase(), drives: (r) => r.ds.length, best: (r) => r.best || '' });
  const xRows = () => [['Company', 'Industry', 'City', 'Website', 'HR name', 'HR role', 'HR email', 'HR phone', 'Opportunities', 'Applications', 'Active offers', 'Best CTC (LPA)', 'Notes'], ...rowsSorted.map(({ c, ds, offers, apps, best }) => [c.name, c.industry, c.city, c.website, c.contacts?.[0]?.name, c.contacts?.[0]?.role, c.contacts?.[0]?.email, c.contacts?.[0]?.phone, ds.length, apps, offers.length, best || '', c.notes])];
  const industries = [...new Set(st.companies.map((c) => c.industry).filter(Boolean))];
  const r = open && all.find((x) => x.c.id === open);

  return <>
    <PageHead title="Companies" sub="Recruiters the placement cell works with: logos, HR contacts and hiring history.">
      <ExportMenu onExcel={() => downloadXlsx(`${st.settings.shortName}-companies-${todayISO()}.xlsx`, [{ name: 'Companies', rows: xRows() }])} onJson={() => downloadJson(`${st.settings.shortName}-companies-${todayISO()}.json`, { exportedAt: new Date().toISOString(), companies: rows.map(({ c, ds, offers }) => ({ ...c, opportunities: ds.map((d) => ({ role: d.role, status: d.status, ctc: d.ctc })), activeOffers: offers.length })) })} />
      {st.canWrite && <button className="btn" onClick={() => setImporting(true)}><Icon n="up" />Import</button>}
      {st.canWrite && <button className="btn primary" onClick={() => setEdit({ contacts: [{}] })}><Icon n="plus" />Add company</button>}
    </PageHead>
    <div className="toolbar"><SearchBox value={q} onChange={setQ} placeholder="Search companies…" style={{ flex: '1 1 260px', maxWidth: 380 }} />{industries.length > 0 && <select className="select" style={{ width: 'auto' }} value={ind} onChange={(e) => setInd(e.target.value)} aria-label="Industry"><option value="">All industries</option>{industries.map((x) => <option key={x}>{x}</option>)}</select>}<SortMenu sort={sort} onChange={setSort} options={[{ k: 'recent', dir: 'desc', l: 'Latest opportunity first' }, { k: 'name', dir: 'asc', l: 'Name A–Z' }, { k: 'drives', dir: 'desc', l: 'Most opportunities' }, { k: 'best', dir: 'desc', l: 'Highest CTC' }]} /><span className="small muted right">{rows.length} companies · {st.companies.filter((c) => c.logoV).length} with logo</span></div>
    <div className="card fill">{rows.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th className="sc1">Company</th><th>Industry</th><th>HR contact</th><th className="num">Opportunities</th><th className="num">Applications</th><th className="num">Offers</th><th className="num">Best CTC</th></tr></thead><tbody>
      {rowsSorted.map(({ c, ds, offers, apps, best }) => <tr key={c.id} className="click" onClick={() => setOpen(c.id)}><td className="sc1" style={{ minWidth: 240 }}><div className="co-cell"><CompanyLogo company={c} size={34} /><div><b>{c.name}</b>{c.city && <div className="xs muted">{c.city}</div>}</div></div></td><td className="small">{c.industry || '—'}</td><td className="small">{c.contacts?.[0]?.name || '—'}{c.contacts?.[0]?.email && <div className="xs muted">{c.contacts[0].email}</div>}</td><td className="num">{ds.length}</td><td className="num">{apps}</td><td className="num">{offers.length}</td><td className="num">{best ? lpa(best) : '—'}</td></tr>)}
    </tbody></table></div> : <Empty title="No companies yet">Companies are added automatically when you create an opportunity. You can also add or import them here.</Empty>}</div>
    {edit && <CompanyEditor c={edit} onClose={() => setEdit(null)} />}
    {importing && <ImportCompanies onClose={() => setImporting(false)} />}
    {r && <Modal size="wide" title={r.c.name} sub={[r.c.industry, r.c.city].filter(Boolean).join(' · ')} onClose={() => setOpen(null)} footer={st.canWrite && <><button className="btn danger" onClick={async () => { if (!(await confirm({ title: `Delete ${r.c.name}?`, body: 'Opportunities and offers keep the company name; only this directory entry and its logo are removed.', danger: true, ok: 'Delete' }))) return; await del(`companies/${r.c.id}`); st.remove('companies', [r.c.id]); setOpen(null); }}>Delete</button><span className="grow" /><button className="btn primary" onClick={() => { setEdit(r.c); setOpen(null); }}><Icon n="edit" />Edit</button></>}>
      <div className="row mb" style={{ gap: 16 }}><CompanyLogo company={r.c} size={72} />{st.canWrite && <LogoButtons c={r.c} />}{r.c.website && <a href={r.c.website} target="_blank" rel="noreferrer" className="small">{r.c.website}</a>}</div>
      <div className="grid2">
        <div><h3 className="serif" style={{ fontSize: 15 }}>Contacts</h3>{(r.c.contacts || []).filter((x) => x.name || x.email).map((x, i) => <div key={i} className="list-row"><div className="grow"><b>{x.name || '—'}</b> <span className="xs muted">{x.role}</span><div className="small">{x.email} {x.phone}</div></div></div>)}{!r.c.contacts?.some((x) => x.name || x.email) && <p className="muted small">No contacts saved.</p>}{r.c.notes && <><h3 className="serif mt" style={{ fontSize: 15 }}>Notes</h3><div className="prose small">{r.c.notes}</div></>}</div>
        <div><h3 className="serif" style={{ fontSize: 15 }}>Opportunities</h3>{r.ds.map((d) => <div key={d.id} className="list-row" style={{ cursor: 'pointer' }} onClick={() => nav(`/staff/opportunities/${d.id}`)}><div className="grow"><b>{d.role}</b><div className="xs muted">{d.type} · {(st.appsByDrive.get(d.id) || []).length} applied{d.ctc ? ` · ${lpa(d.ctc)}` : ''}</div></div><Chip tone={DS_TONE[d.status]}>{d.status}</Chip></div>)}{!r.ds.length && <p className="muted small">None yet.</p>}</div>
      </div>
    </Modal>}
  </>;
}

function LogoButtons({ c, onChange }) {
  const st = useStore(); const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    setBusy(true);
    try { const dataUrl = await fileToLogo(f); const r = await post(`companies/${c.id}/logo`, { dataUrl }); st.merge('companies', [r.record]); onChange?.(r.record); toast('Logo saved'); } catch (x) { toast(x.message, { bad: true }); } finally { setBusy(false); }
  };
  const remove = async () => { try { const r = await api(`companies/${c.id}/logo`, { method: 'DELETE' }); st.merge('companies', [r.record]); onChange?.(r.record); } catch (x) { toast(x.message, { bad: true }); } };
  return <div className="row"><label className="btn sm"><Icon n="image" />{busy ? 'Uploading…' : c.logoV ? 'Change logo' : 'Upload logo'}<input type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={pick} /></label>{c.logoV && <button className="btn sm ghost" onClick={remove}>Remove</button>}</div>;
}

function CompanyEditor({ c, onClose }) {
  const st = useStore(); const toast = useToast();
  const [v, setV] = useState({ ...c, contacts: c.contacts?.length ? c.contacts : [{}] });
  const [pending, setPending] = useState(null);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const setC = (i, k, x) => { const l = [...v.contacts]; l[i] = { ...l[i], [k]: x }; setV({ ...v, contacts: l }); };
  const save = async () => {
    try {
      const r = c.id ? await patch(`companies/${c.id}`, v) : await post('companies', v);
      let rec = r.record;
      if (pending) { const x = await post(`companies/${rec.id}/logo`, { dataUrl: pending }); rec = x.record; }
      st.merge('companies', [rec]); toast('Company saved'); onClose();
    } catch (e) { toast(e.message, { bad: true }); }
  };
  return <Modal size="wide" title={c.id ? `Edit ${c.name}` : 'Add company'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!v.name?.trim()} onClick={save}>Save company</button></>}>
    <div className="row mb" style={{ gap: 14 }}>
      {pending ? <span className="clogo" style={{ width: 64, height: 64 }}><img src={pending} alt="" /></span> : <CompanyLogo company={v} name={v.name} size={64} />}
      {c.id ? <LogoButtons c={st.cById.get(c.id) || c} onChange={(rec) => setV({ ...v, logoV: rec.logoV })} /> : <label className="btn sm"><Icon n="image" />{pending ? 'Change logo' : 'Upload logo'}<input type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) try { setPending(await fileToLogo(f)); } catch (x) { toast(x.message, { bad: true }); } }} /></label>}
      <span className="xs muted">PNG / JPG / WebP / SVG. Resized automatically. Shown to students on opportunities.</span>
    </div>
    <div className="form-grid"><Field label="Company name" req><input className="input" value={v.name || ''} onChange={set('name')} /></Field><Field label="Industry"><input className="input" list="ind-list" value={v.industry || ''} onChange={set('industry')} /><datalist id="ind-list">{INDUSTRIES.map((x) => <option key={x} value={x} />)}</datalist></Field><Field label="City"><input className="input" value={v.city || ''} onChange={set('city')} /></Field><Field label="Website"><input className="input" type="url" value={v.website || ''} onChange={set('website')} placeholder="https://" /></Field></div>
    <h3 className="serif mt" style={{ fontSize: 15 }}>HR contacts</h3>
    {v.contacts.map((x, i) => <div key={i} className="row wrap mb8"><input className="input" style={{ flex: '1 1 150px' }} placeholder="Name" value={x.name || ''} onChange={(e) => setC(i, 'name', e.target.value)} /><input className="input" style={{ flex: '1 1 120px' }} placeholder="Role" value={x.role || ''} onChange={(e) => setC(i, 'role', e.target.value)} /><input className="input" style={{ flex: '1 1 180px' }} placeholder="Email" value={x.email || ''} onChange={(e) => setC(i, 'email', e.target.value)} /><input className="input" style={{ flex: '1 1 130px' }} placeholder="Phone" value={x.phone || ''} onChange={(e) => setC(i, 'phone', e.target.value)} /><button className="btn ghost icon" onClick={() => setV({ ...v, contacts: v.contacts.filter((_, j) => j !== i) })} aria-label="Remove contact"><Icon n="x" /></button></div>)}
    <button className="btn sm" onClick={() => setV({ ...v, contacts: [...v.contacts, {}] })}><Icon n="plus" />Add contact</button>
    <Field label="Notes" style={{ marginTop: 14 }}><textarea className="textarea" value={v.notes || ''} onChange={set('notes')} /></Field>
  </Modal>;
}

function ImportCompanies({ onClose }) {
  const st = useStore(); const toast = useToast();
  const [rows, setRows] = useState(null);
  const onFile = async (e) => { const f = e.target.files[0]; if (!f) return; try { const sheets = await readAny(f); setRows(parseEntity(sheets, 'companies').map((r, i) => { const raw = sheets.find((s) => /compan/i.test(s.name)) || sheets[0]; return r; })); } catch (x) { toast('Could not read that file: ' + x.message, { bad: true }); } };
  const go = async () => { try { const r = await runWorkbookImport({ companies: rows }); await st.reload(); toast(`${rows.length} companies imported (${r.companies} new)`); onClose(); } catch (x) { toast(x.message, { bad: true }); } };
  return <Modal title="Import companies" sub="Excel or JSON with columns Company, Industry, City, HR name, HR email, HR phone. Existing companies (same name) are updated." size="wide" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!rows?.length} onClick={go}>Import {rows?.length || 0}</button></>}>
    <input type="file" accept=".xlsx,.xls,.csv,.json" onChange={onFile} />
    {rows && <div className="card mt" style={{ maxHeight: 300, overflow: 'auto' }}><table className="tbl"><thead><tr><th>Company</th><th>Industry</th><th>HR</th></tr></thead><tbody>{rows.map((r, i) => <tr key={i}><td>{r.name}</td><td>{r.industry}</td><td>{r.contacts?.[0]?.name} {r.contacts?.[0]?.email}</td></tr>)}</tbody></table></div>}
  </Modal>;
}
