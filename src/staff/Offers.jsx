import { useMemo, useState } from 'react';
import { useStore, PageHead } from './StaffApp.jsx';
import { Icon, Chip, Empty, Modal, Field, Seg, SearchBox, ExportMenu, CompanyLogo, useSort, sortRows, usePager, useToast, confirm, useDebounced, SortMenu, Person } from '../ui.jsx';
import { OFFER_STATUS, DRIVE_TYPES } from '../../shared/stages.js';
import { fullName } from '../../shared/fields.js';
import { runWorkbookImport } from '../lib/importRun.js';
import { post, patch, del } from '../lib/api.js';
import { fmtDate, lpa, todayISO } from '../lib/format.js';
import { downloadXlsx, downloadJson, readAny } from '../lib/sheets.js';
import { parseEntity } from '../lib/workbook.js';
import StudentDrawer from './StudentDrawer.jsx';

const TONE = { Offered: 'info', Accepted: 'ok', Joined: 'gold', Declined: 'bad', Revoked: 'bad' };

export default function Offers() {
  const st = useStore();
  const [q, setQ] = useState(''); const dq = useDebounced(q);
  const [f, setF] = useState('');
  const [edit, setEdit] = useState(null);
  const [stu, setStu] = useState(null);
  const [sort, th, setSort] = useSort({ key: 'date', dir: 'desc' });
  const list = useMemo(() => sortRows(st.offers.map((o) => ({ o, s: st.sById.get(o.studentId) })).filter(({ o, s }) => (!f || o.status === f) && (!dq || `${s ? fullName(s) : ''} ${s?.regNo} ${o.company} ${o.role}`.toLowerCase().includes(dq.toLowerCase()))), sort,
    { date: (r) => r.o.offerDate || String(r.o.created || '').slice(0, 10), name: (r) => (r.s ? fullName(r.s).toLowerCase() : ''), company: (r) => r.o.company?.toLowerCase(), ctc: (r) => (r.o.ctc === '' || r.o.ctc == null ? '' : +r.o.ctc), status: (r) => r.o.status }), [st.offers, st.sById, f, dq, sort]);
  const pg = usePager(list, 60);
  const cnt = (k) => st.offers.filter((o) => !k || o.status === k).length;
  const [importing, setImporting] = useState(false);
  const expJ = () => downloadJson(`${st.settings.shortName}-offers-${todayISO()}.json`, { exportedAt: new Date().toISOString(), offers: list.map(({ o, s }) => ({ student: s ? fullName(s) : '', regNo: s?.regNo, email: s?.email, course: s?.course, specialisation: s?.spec1, batch: s?.batch, company: o.company, role: o.role, type: o.type, ctc: o.ctc, location: o.location, offerDate: o.offerDate, joiningDate: o.joiningDate, status: o.status, letter: o.letter, fromDrive: !!o.auto })) });
  const exp = () => downloadXlsx(`${st.settings.shortName}-offers-${todayISO()}.xlsx`, [{ name: 'Offers', rows: [['Student', 'Register No', 'Email', 'Programme', 'Major', 'Batch', 'Company', 'Role', 'Type', 'CTC (LPA)', 'Location', 'Offer date', 'Joining date', 'Status', 'Offer letter'], ...list.map(({ o, s }) => [s ? fullName(s) : '', s?.regNo, s?.email, s?.course, s?.spec1, s?.batch, o.company, o.role, o.type, o.ctc, o.location, o.offerDate, o.joiningDate, o.status, o.letter])] }]);
  return <>
    <PageHead title="Offers" sub="The offer register. Offers are recorded automatically when a candidate reaches Selected; add off-campus or PPO offers here.">
      <ExportMenu onExcel={exp} onJson={expJ} />
      {st.canWrite && <button className="btn" onClick={() => setImporting(true)}><Icon n="up" />Import</button>}
      {st.canWrite && <button className="btn primary" onClick={() => setEdit({ status: 'Offered', type: 'Full-time', offerDate: todayISO() })}><Icon n="plus" />Record an offer</button>}
    </PageHead>
    <div className="toolbar"><SearchBox value={q} onChange={setQ} placeholder="Search student or company…" style={{ flex: '1 1 260px', maxWidth: 380 }} /><Seg value={f} onChange={setF} items={[{ k: '', l: 'All', n: cnt('') }, ...OFFER_STATUS.filter((x) => cnt(x)).map((x) => ({ k: x, l: x, n: cnt(x) }))]} /><span className="grow" /><SortMenu sort={sort} onChange={setSort} options={[{ k: 'date', dir: 'desc', l: 'Newest first' }, { k: 'date', dir: 'asc', l: 'Oldest first' }, { k: 'ctc', dir: 'desc', l: 'Highest CTC' }, { k: 'company', dir: 'asc', l: 'Company A–Z' }, { k: 'name', dir: 'asc', l: 'Student A–Z' }]} /></div>
    <div className="card fill">{list.length ? <><div className="tbl-wrap"><table className="tbl"><thead><tr>{th('Student', 'name', 'sc1')}{th('Company', 'company')}<th>Role</th>{th('CTC', 'ctc', 'num')}{th('Offer date', 'date')}<th>Joining</th>{th('Status', 'status')}<th /></tr></thead><tbody>
      {pg.items.map(({ o, s }) => <tr key={o.id} className="click" onClick={() => st.canWrite && setEdit(o)}>
        <td className="sc1" onClick={(e) => { if (s) { e.stopPropagation(); setStu(s.id); } }}><Person name={s ? fullName(s) : 'Unknown student'} sub={`${s?.regNo || ''} · ${s?.course || ''}${s?.spec1 ? ' · ' + s.spec1 : ''}`} /></td>
        <td><div className="co-cell"><CompanyLogo company={st.cById.get(o.companyId)} name={o.company} size={28} /><div><b>{o.company}</b><div className="xs muted">{o.type}{o.auto ? ' · from drive' : ''}</div></div></div></td><td className="small">{o.role || '—'}</td><td className="num">{lpa(o.ctc)}</td><td className="nowrap">{fmtDate(o.offerDate)}</td><td className="nowrap">{fmtDate(o.joiningDate)}</td><td><Chip tone={TONE[o.status]}>{o.status}</Chip></td>
        <td className="small">{o.letter && <a href={o.letter} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Letter</a>}</td>
      </tr>)}
    </tbody></table></div>{pg.bar}</> : <Empty title="No offers yet">Move a candidate to “Selected” on an opportunity, or record an offer here.</Empty>}</div>
    {edit && <OfferEditor o={edit} onClose={() => setEdit(null)} />}
    {importing && <ImportOffers onClose={() => setImporting(false)} />}
    {stu && <StudentDrawer id={stu} onClose={() => setStu(null)} />}
  </>;
}

function OfferEditor({ o, onClose }) {
  const st = useStore(); const toast = useToast();
  const [v, setV] = useState(o);
  const [sq, setSq] = useState(o.studentId ? '' : '');
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const s = st.sById.get(v.studentId);
  const hits = sq.length > 1 ? st.students.filter((x) => `${fullName(x)} ${x.regNo}`.toLowerCase().includes(sq.toLowerCase())).slice(0, 8) : [];
  const save = async () => { try { const r = o.id ? await patch(`offers/${o.id}`, v) : await post('offers', v); st.merge('offers', [r.record]); if (r.students) st.merge('students', r.students); toast('Offer saved'); onClose(); } catch (e) { toast(e.message, { bad: true }); } };
  const remove = async () => { if (!(await confirm({ title: 'Delete this offer?', body: 'The student’s placement status is recalculated. If the candidate is still at “Selected” on the drive, move them back or the offer is created again on the next change.', danger: true, ok: 'Delete offer' }))) return; try { const r = await del(`offers/${o.id}`); st.remove('offers', [o.id]); if (r.students) st.merge('students', r.students); onClose(); } catch (e) { toast(e.message, { bad: true }); } };
  return <Modal size="wide" title={o.id ? 'Offer' : 'Record an offer'} onClose={onClose} footer={<>{o.id && st.isAdmin && <button className="btn danger" onClick={remove}>Delete</button>}<span className="grow" /><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!v.studentId || !v.company} onClick={save}>Save offer</button></>}>
    <Field label="Student" req>{s ? <div className="row"><b>{fullName(s)}</b><span className="muted small">{s.regNo}</span>{!o.id && <button className="btn sm ghost" onClick={() => setV({ ...v, studentId: '' })}>Change</button>}</div> : <><input className="input" value={sq} onChange={(e) => setSq(e.target.value)} placeholder="Type a name or register number" autoFocus />{hits.map((x) => <button key={x.id} className="btn ghost sm" style={{ justifyContent: 'flex-start' }} onClick={() => { setV({ ...v, studentId: x.id }); setSq(''); }}>{fullName(x)} · {x.regNo}</button>)}</>}</Field>
    <div className="form-grid mt">
      <Field label="Company" req><input className="input" list="co-list2" value={v.company || ''} onChange={set('company')} /><datalist id="co-list2">{st.companies.map((c) => <option key={c.id} value={c.name} />)}</datalist></Field>
      <Field label="Role"><input className="input" value={v.role || ''} onChange={set('role')} /></Field>
      <Field label="Type"><select className="select" value={v.type || ''} onChange={set('type')}>{[...DRIVE_TYPES, 'PPO'].map((x) => <option key={x}>{x}</option>)}</select></Field>
      <Field label="CTC (LPA)"><input className="input" inputMode="decimal" value={v.ctc || ''} onChange={set('ctc')} /></Field>
      <Field label="Location"><input className="input" value={v.location || ''} onChange={set('location')} /></Field>
      <Field label="Status"><select className="select" value={v.status} onChange={set('status')}>{OFFER_STATUS.map((x) => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Offer date"><input className="input" type="date" value={v.offerDate || ''} onChange={set('offerDate')} /></Field>
      <Field label="Joining date"><input className="input" type="date" value={v.joiningDate || ''} onChange={set('joiningDate')} /></Field>
      <Field label="Offer letter (Drive link)"><input className="input" type="url" value={v.letter || ''} onChange={set('letter')} /></Field>
    </div>
    <Field label="Remarks" style={{ marginTop: 14 }}><input className="input" value={v.remarks || ''} onChange={set('remarks')} /></Field>
  </Modal>;
}

function ImportOffers({ onClose }) {
  const st = useStore(); const toast = useToast();
  const [rows, setRows] = useState(null);
  const onFile = async (e) => { const f = e.target.files[0]; if (!f) return; try { setRows(parseEntity(await readAny(f), 'offers')); } catch (x) { toast('Could not read that file: ' + x.message, { bad: true }); } };
  const go = async () => { try { const r = await runWorkbookImport({ offers: rows }); await st.reload(); toast(`${r.offers} offers imported${r.notFound.length ? `, ${r.notFound.length} students not found` : ''}`, { bad: !!r.notFound.length }); onClose(); } catch (x) { toast(x.message, { bad: true }); } };
  return <Modal title="Import offers" sub="Off-campus offers, PPOs or last year’s register. Excel or JSON with Register No (or Email), Company, Role, Type, CTC (LPA), Offer date, Joining date, Status, Offer letter." size="wide" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!rows?.length} onClick={go}>Import {rows?.length || 0}</button></>}>
    <input type="file" accept=".xlsx,.xls,.csv,.json" onChange={onFile} />
    {rows && <div className="card mt" style={{ maxHeight: 300, overflow: 'auto' }}><table className="tbl"><thead><tr><th>Register no.</th><th>Company</th><th>Role</th><th>CTC</th><th>Status</th></tr></thead><tbody>{rows.map((r, i) => <tr key={i}><td>{r.regNo || r.email}</td><td>{r.company}</td><td>{r.role}</td><td>{r.ctc}</td><td>{r.status}</td></tr>)}</tbody></table></div>}
  </Modal>;
}
