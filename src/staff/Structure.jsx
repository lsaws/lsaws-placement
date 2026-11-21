import { useMemo, useState } from 'react';
import { useStore, PageHead } from './StaffApp.jsx';
import { Icon, Chip, Field, TagInput, ExportMenu, Empty, useToast, confirm } from '../ui.jsx';
import { BATCH_STATUS, autoStructure, cleanStructure, DEFAULT_SPECS } from '../../shared/structure.js';
import { COURSES } from '../../shared/fields.js';
import { put } from '../lib/api.js';
import { downloadXlsx, downloadJson, readSheets } from '../lib/sheets.js';
import { todayISO } from '../lib/format.js';

const nid = (p) => p + Math.random().toString(36).slice(2, 8);

export default function Structure() {
  const st = useStore(); const toast = useToast();
  const [v, setV] = useState(() => JSON.parse(JSON.stringify(st.settings.structure || { batches: [] })));
  const [busy, setBusy] = useState(false);
  const W = st.isAdmin;
  const dirty = JSON.stringify(v) !== JSON.stringify(st.settings.structure || { batches: [] });
  const counts = useMemo(() => {
    const c = {};
    for (const s of st.allStudents) { const b = s.batch || '—'; c[b] = c[b] || { n: 0, p: {} }; c[b].n++; const p = s.course || '—'; c[b].p[p] = (c[b].p[p] || 0) + 1; }
    return c;
  }, [st.allStudents]);
  const unknown = useMemo(() => {
    const names = new Set(v.batches.map((b) => b.name));
    const missB = [...new Set(st.allStudents.map((s) => s.batch).filter((b) => b && !names.has(b)))];
    const missP = [];
    for (const s of st.allStudents) { const b = v.batches.find((x) => x.name === s.batch); if (b && s.course && !b.programmes.some((p) => p.name === s.course)) missP.push(`${s.batch} › ${s.course}`); }
    return { missB, missP: [...new Set(missP)], noBatch: st.allStudents.filter((s) => !s.batch).length };
  }, [v, st.allStudents]);

  const setB = (i, patch) => setV({ ...v, batches: v.batches.map((b, k) => (k === i ? { ...b, ...patch } : b)) });
  const setP = (i, j, patch) => setB(i, { programmes: v.batches[i].programmes.map((p, k) => (k === j ? { ...p, ...patch } : p)) });
  const save = async (next = v, current = st.settings.currentBatch) => {
    setBusy(true);
    try { const r = await put('settings', { structure: cleanStructure(next), batches: next.batches.map((b) => b.name), currentBatch: current }); st.set({ settings: r.settings }); setV(r.settings.structure); toast('Structure saved'); } catch (e) { toast(e.message, { bad: true }); } finally { setBusy(false); }
  };
  const rows = () => [['Batch', 'Batch status', 'Programme', 'Departments / sections', 'Specialisations', 'Intake'], ...v.batches.flatMap((b) => (b.programmes.length ? b.programmes : [{ name: '' }]).map((p) => [b.name, b.status, p.name, (p.departments || []).join(', '), (p.specialisations || []).join(', '), p.intake || '']))];
  const importFile = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      let next;
      if (/\.json$/i.test(f.name)) { const j = JSON.parse(await f.text()); next = cleanStructure(j.structure || j); }
      else {
        const sh = (await readSheets(f))[0]; const [h, ...r] = sh.rows; const ix = (n) => h.findIndex((x) => String(x).toLowerCase().startsWith(n));
        const out = { batches: [] };
        for (const row of r) {
          const bn = String(row[ix('batch')] || '').trim(); if (!bn) continue;
          let b = out.batches.find((x) => x.name === bn); if (!b) { b = { id: nid('b'), name: bn, status: String(row[ix('batch status')] || 'Placement season'), programmes: [] }; out.batches.push(b); }
          const pn = String(row[ix('programme')] || '').trim(); if (!pn) continue;
          b.programmes.push({ id: nid('p'), name: pn, departments: String(row[ix('department')] || ''), specialisations: String(row[ix('special')] || ''), intake: String(row[ix('intake')] ?? '') });
        }
        next = cleanStructure(out);
      }
      if (!next.batches.length) return toast('No batches found in that file', { bad: true });
      setV(next); toast('Loaded — review and click Save structure');
    } catch (x) { toast('Could not read that file: ' + x.message, { bad: true }); }
  };

  return <>
    <PageHead title="Batches & programmes" sub="The academic structure: each batch, its programmes, their departments / sections and specialisations. Student profiles, filters, eligibility rules and reports all use these lists.">
      <ExportMenu onExcel={() => downloadXlsx(`${st.settings.shortName}-structure-${todayISO()}.xlsx`, [{ name: 'Structure', rows: rows() }])} onJson={() => downloadJson(`${st.settings.shortName}-structure-${todayISO()}.json`, { structure: v })} />
      {W && <label className="btn"><Icon n="up" />Import<input type="file" hidden accept=".xlsx,.xls,.csv,.json" onChange={importFile} /></label>}
      {W && <button className="btn" onClick={async () => { if (await confirm({ title: 'Fill in from student records?', body: 'Adds every batch, programme, department and specialisation that appears on student profiles. Nothing is removed.', ok: 'Fill in' })) setV(autoStructure(st.allStudents, v)); }}><Icon n="refresh" />Fill in from student data</button>}
      {W && <button className="btn primary" disabled={!dirty || busy} onClick={() => save()}>Save structure</button>}
    </PageHead>
    {!W && <div className="note mb">Only the placement head can change the structure.</div>}
    {(unknown.missB.length > 0 || unknown.missP.length > 0 || unknown.noBatch > 0) && <div className="note warn mb">
      {unknown.missB.length > 0 && <div>Students are in batches not listed here: <b>{unknown.missB.join(', ')}</b>.</div>}
      {unknown.missP.length > 0 && <div>Programmes used by students but missing: <b>{unknown.missP.slice(0, 6).join(', ')}</b>{unknown.missP.length > 6 ? '…' : ''}.</div>}
      {unknown.noBatch > 0 && <div>{unknown.noBatch} students have no batch. Set it in Students (tick them → Set batch).</div>}
      {W && <button className="btn sm mt8" onClick={() => setV(autoStructure(st.allStudents, v))}>Add what’s missing</button>}
    </div>}

    {v.batches.map((b, i) => <section key={b.id} className="tree-batch">
      <header>
        <input className="input" style={{ width: 130, fontWeight: 700, fontFamily: 'var(--serif)', fontSize: 16 }} value={b.name} disabled={!W} onChange={(e) => setB(i, { name: e.target.value })} aria-label="Batch name" />
        <select className="select" style={{ width: 170 }} value={b.status} disabled={!W} onChange={(e) => setB(i, { status: e.target.value })} aria-label="Batch status">{BATCH_STATUS.map((x) => <option key={x}>{x}</option>)}</select>
        <Chip tone="info">{counts[b.name]?.n || 0} students</Chip>
        {st.settings.currentBatch === b.name ? <Chip tone="brand">Current placement batch</Chip> : W && <button className="btn sm ghost" onClick={() => save(v, b.name)}>Make current</button>}
        <span className="grow" />
        {W && <button className="btn sm" onClick={() => setB(i, { programmes: [...b.programmes, { id: nid('p'), name: '', departments: [], specialisations: [] }] })}><Icon n="plus" />Programme</button>}
        {W && <button className="btn sm ghost" aria-label="Remove batch" onClick={async () => { if ((counts[b.name]?.n || 0) && !(await confirm({ title: `Remove batch ${b.name}?`, body: `${counts[b.name].n} students still carry this batch. They keep it on their profile; it just disappears from the lists.`, danger: true, ok: 'Remove' }))) return; setV({ ...v, batches: v.batches.filter((_, k) => k !== i) }); }}><Icon n="trash" /></button>}
      </header>
      {b.programmes.map((p, j) => <div key={p.id} className="tree-prog">
        <div>
          <Field label="Programme"><input className="input" list="prog-list" value={p.name} disabled={!W} onChange={(e) => setP(i, j, { name: e.target.value, specialisations: p.specialisations?.length ? p.specialisations : (DEFAULT_SPECS[e.target.value] || []) })} /></Field>
          <div className="xs muted mt8">{counts[b.name]?.p[p.name] || 0} students{p.intake ? ` of ${p.intake} intake` : ''}</div>
          <Field label="Intake" style={{ marginTop: 8 }}><input className="input sm" inputMode="numeric" value={p.intake || ''} disabled={!W} onChange={(e) => setP(i, j, { intake: e.target.value })} /></Field>
        </div>
        <Field label="Departments / sections" hint="e.g. MBA, MBA BA, Section A">{W ? <TagInput value={p.departments || []} onChange={(x) => setP(i, j, { departments: x })} /> : <div className="row wrap">{(p.departments || []).map((x) => <Chip key={x}>{x}</Chip>)}</div>}</Field>
        <Field label="Specialisations" hint="Offered as major / minor">{W ? <TagInput value={p.specialisations || []} onChange={(x) => setP(i, j, { specialisations: x })} suggestions={DEFAULT_SPECS[p.name] || []} /> : <div className="row wrap">{(p.specialisations || []).map((x) => <Chip key={x}>{x}</Chip>)}</div>}</Field>
        {W && <button className="btn ghost icon sm" style={{ marginTop: 24 }} aria-label="Remove programme" onClick={() => setB(i, { programmes: b.programmes.filter((_, k) => k !== j) })}><Icon n="x" /></button>}
      </div>)}
      {!b.programmes.length && <p className="muted small" style={{ padding: '12px 16px', margin: 0 }}>No programmes yet.</p>}
    </section>)}
    {!v.batches.length && <div className="card"><Empty title="No batches yet" action={W && <button className="btn primary" onClick={() => setV(autoStructure(st.allStudents, v))}>Fill in from student data</button>}>Add a batch, or build the structure from the students already imported.</Empty></div>}
    {W && <div className="row"><button className="btn" onClick={() => setV({ ...v, batches: [{ id: nid('b'), name: '', status: 'Upcoming', programmes: COURSES.map((c) => ({ id: nid('p'), name: c, departments: [c], specialisations: DEFAULT_SPECS[c] || [] })) }, ...v.batches] })}><Icon n="plus" />Add batch</button>{dirty && <span className="small muted">Unsaved changes</span>}</div>}
    <datalist id="prog-list">{COURSES.map((c) => <option key={c} value={c} />)}</datalist>
  </>;
}
