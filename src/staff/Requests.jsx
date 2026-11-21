import { useState } from 'react';
import { useStore, PageHead } from './StaffApp.jsx';
import { Chip, Empty, Seg, useToast } from '../ui.jsx';
import { fullName, FIELD } from '../../shared/fields.js';
import { patch } from '../lib/api.js';
import { fmtDT } from '../lib/format.js';
import StudentDrawer from './StudentDrawer.jsx';

export default function Requests() {
  const st = useStore(); const toast = useToast();
  const [f, setF] = useState('Open');
  const [reply, setReply] = useState({});
  const [stu, setStu] = useState(null);
  const list = st.requests.filter((r) => !f || r.status === f).sort((a, b) => String(b.created).localeCompare(String(a.created)));
  const act = async (r, status, unlock) => {
    try { const x = await patch(`requests/${r.id}`, { status, reply: reply[r.id] || '', unlock }); st.merge('requests', [x.request]); if (x.students) st.merge('students', x.students); toast(unlock ? 'Profile unlocked — the student can edit now' : `Marked ${status.toLowerCase()}`); } catch (e) { toast(e.message, { bad: true }); }
  };
  return <>
    <PageHead title="Correction requests" sub="Students with a locked profile ask for corrections here. Fix the profile yourself, or unlock it so they can." />
    <div className="toolbar"><Seg value={f} onChange={setF} items={['Open', 'Done', 'Declined', ''].map((k) => ({ k, l: k || 'All', n: st.requests.filter((r) => !k || r.status === k).length }))} /></div>
    <div className="card">{list.length ? list.map((r) => { const s = st.sById.get(r.studentId); return <div key={r.id} className="list-row" style={{ padding: '14px 18px', alignItems: 'flex-start' }}>
      <div className="grow">
        <div className="row wrap"><button className="btn ghost sm" style={{ padding: 0, height: 'auto' }} onClick={() => s && setStu(s.id)}><b>{s ? fullName(s) : 'Deleted student'}</b></button><span className="xs muted">{s?.regNo} · {fmtDT(r.created)}</span><Chip tone={r.status === 'Open' ? 'warn' : r.status === 'Done' ? 'ok' : ''}>{r.status}</Chip></div>
        {r.fields?.length > 0 && <div className="small muted mt8">Fields: {r.fields.map((k) => FIELD[k]?.label || k).join(', ')}</div>}
        <div className="prose mt8">{r.message}</div>
        {r.reply && <div className="note mt8">Reply: {r.reply}</div>}
        {r.status === 'Open' && st.canWrite && <div className="row wrap mt8"><input className="input" style={{ flex: '1 1 260px' }} placeholder="Reply to the student (optional)" value={reply[r.id] || ''} onChange={(e) => setReply({ ...reply, [r.id]: e.target.value })} /><button className="btn" onClick={() => s && setStu(s.id)}>Open profile</button><button className="btn" onClick={() => act(r, 'Done', true)}>Unlock for student</button><button className="btn primary" onClick={() => act(r, 'Done')}>Mark done</button><button className="btn ghost" onClick={() => act(r, 'Declined')}>Decline</button></div>}
      </div>
    </div>; }) : <Empty title={f === 'Open' ? 'No open requests' : 'Nothing here'}>{f === 'Open' ? 'When a student asks for a correction, it appears here.' : ''}</Empty>}</div>
    {stu && <StudentDrawer id={stu} onClose={() => setStu(null)} />}
  </>;
}
