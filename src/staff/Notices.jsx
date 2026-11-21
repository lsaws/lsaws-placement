import { useState } from 'react';
import { useStore, PageHead } from './StaffApp.jsx';
import { Icon, Chip, Empty, Modal, Field, Toggles, useToast, confirm } from '../ui.jsx';
import { COURSES } from '../../shared/fields.js';
import { post, patch, del } from '../lib/api.js';
import { fmtDate } from '../lib/format.js';

export default function Notices() {
  const st = useStore(); const toast = useToast();
  const [edit, setEdit] = useState(null);
  const list = [...st.notices].sort((a, b) => (b.pinned - a.pinned) || String(b.date).localeCompare(String(a.date)));
  const save = async (v) => { try { const r = v.id ? await patch(`notices/${v.id}`, v) : await post('notices', v); st.merge('notices', [r.record]); toast(v.published === false ? 'Saved as hidden' : 'Notice published'); setEdit(null); } catch (e) { toast(e.message, { bad: true }); } };
  return <>
    <PageHead title="Notices" sub="Announcements on the student portal home page: pre-placement talks, training sessions, dress code, document reminders.">{st.canWrite && <button className="btn primary" onClick={() => setEdit({ published: true, audience: { courses: [], batches: [] } })}><Icon n="plus" />New notice</button>}</PageHead>
    <div className="card">{list.length ? list.map((n) => <div key={n.id} className="list-row" style={{ padding: '14px 18px', alignItems: 'flex-start' }}>
      <div className="grow"><div className="row wrap"><b className="serif" style={{ fontSize: 16 }}>{n.title}</b>{n.pinned && <Chip tone="brand">Pinned</Chip>}{n.published === false && <Chip>Hidden</Chip>}{n.audience?.courses?.length > 0 && <Chip tone="info">{n.audience.courses.join(', ')}</Chip>}<span className="xs muted">{fmtDate(n.date)}</span></div><div className="prose small mt8">{n.body}</div>{n.link && <a className="small" href={n.link} target="_blank" rel="noreferrer">{n.link}</a>}</div>
      {st.canWrite && <><button className="btn sm" onClick={() => setEdit(n)}><Icon n="edit" />Edit</button><button className="btn sm ghost" onClick={async () => { if (await confirm({ title: 'Delete notice?', body: n.title, danger: true, ok: 'Delete' })) { await del(`notices/${n.id}`); st.remove('notices', [n.id]); } }} aria-label="Delete"><Icon n="trash" /></button></>}
    </div>) : <Empty title="No notices yet">Post one and every student sees it when they sign in.</Empty>}</div>
    {edit && <Modal size="wide" title={edit.id ? 'Edit notice' : 'New notice'} onClose={() => setEdit(null)} footer={<><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn primary" disabled={!edit.title?.trim()} onClick={() => save(edit)}>{edit.id ? 'Save notice' : 'Publish notice'}</button></>}>
      <div className="col" style={{ gap: 12 }}>
        <Field label="Title" req><input className="input" value={edit.title || ''} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
        <Field label="Message"><textarea className="textarea" style={{ minHeight: 140 }} value={edit.body || ''} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></Field>
        <Field label="Link (optional)"><input className="input" type="url" value={edit.link || ''} onChange={(e) => setEdit({ ...edit, link: e.target.value })} /></Field>
        <Field label="Only for these programmes" hint="Leave all off for everyone"><Toggles options={COURSES} value={edit.audience?.courses || []} onChange={(c) => setEdit({ ...edit, audience: { ...(edit.audience || {}), courses: c } })} /></Field>
        <div className="row"><label className="check"><input type="checkbox" checked={!!edit.pinned} onChange={(e) => setEdit({ ...edit, pinned: e.target.checked })} />Pin to the top</label><label className="check"><input type="checkbox" checked={edit.published !== false} onChange={(e) => setEdit({ ...edit, published: e.target.checked })} />Visible to students</label></div>
      </div>
    </Modal>}
  </>;
}
