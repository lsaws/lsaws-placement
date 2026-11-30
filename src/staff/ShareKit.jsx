import { useMemo, useState } from 'react';
import { useStore } from './StaffApp.jsx';
import { Modal, Icon, Field, Seg, useToast } from '../ui.jsx';
import { fmtDate, lpa, copy } from '../lib/format.js';
import { describeEligibility } from '../../shared/eligibility.js';
import { fmtDeadline } from '../../shared/time.js';

// Ready-to-send announcement for an opportunity: WhatsApp / email text with the portal link and (if connected) the Google Form link.
export default function ShareKit({ d, onClose }) {
  const st = useStore(); const toast = useToast();
  const portal = `${location.origin}/student/opportunities/${d.id}`;
  const form = d.form?.enabled !== false && d.form?.formUrl ? d.form.formUrl : '';
  const [via, setVia] = useState(form ? 'both' : 'portal');
  const text = useMemo(() => {
    const pay = d.ctcText || (d.ctc ? lpa(d.ctc) : '') || (d.stipend ? `Stipend ${d.stipend}` : '');
    const elig = describeEligibility(d.eligibility);
    const L = [
      `*${d.companyName}* is hiring — ${d.role || d.title}`,
      '',
      d.type && `Type: ${d.type}`,
      pay && `Pay: ${pay}`,
      d.location && `Location: ${d.location}${d.workMode ? ` (${d.workMode})` : ''}`,
      d.roles?.length > 0 && `Roles: ${d.roles.map((r) => r.name + (r.ctc ? ` (${lpa(r.ctc)})` : '')).join(', ')}${d.roleMode === 'multi' && d.roles.length > 1 ? ' — apply for more than one, in order of preference' : ' — choose one'}`,
      d.driveDate && `Drive date: ${fmtDate(d.driveDate)}`,
      elig.length && `Eligibility: ${elig.join('; ')}`,
      d.deadline && `Apply by: *${fmtDeadline(d.deadline)} IST*`,
      '',
      (via === 'portal' || via === 'both') && `Apply on the placement portal: ${portal}`,
      (via === 'form' || via === 'both') && form && `${via === 'both' ? 'Or apply through the Google Form' : 'Apply through the Google Form'}: ${form}`,
      '',
      `— ${st.settings.shortName} ${st.settings.unit}`,
    ];
    return L.filter((x) => typeof x === 'string').join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }, [d, via, portal, form, st.settings]);
  const plain = text.replace(/\*/g, '');
  const subject = `${d.companyName} — ${d.role || d.title}${d.deadline ? ` · apply by ${fmtDeadline(d.deadline, { short: true })}` : ''}`;

  return <Modal title="Share this opportunity" onClose={onClose} footer={<>
    <button className="btn" onClick={() => { copy(portal); toast('Portal link copied'); }}><Icon n="link" />Copy portal link</button>
    {form && <button className="btn" onClick={() => { copy(form); toast('Form link copied'); }}><Icon n="link" />Copy form link</button>}
    <span className="grow" />
    <a className="btn" href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plain)}`}><Icon n="mail" />Email</a>
    <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><Icon n="send" />WhatsApp</a>
    <button className="btn primary" onClick={() => { copy(text); toast('Message copied'); }}><Icon n="copy" />Copy message</button>
  </>}>
    {form ? <Field label="Students apply through"><Seg value={via} onChange={setVia} items={[{ k: 'both', l: 'Portal or form' }, { k: 'portal', l: 'Portal only' }, { k: 'form', l: 'Google Form only' }]} /></Field>
      : <p className="small muted" style={{ marginTop: 0 }}>Connect a Google Form in the opportunity’s <b>Google Form</b> tab to add the form link here too.</p>}
    {d.status !== 'Open' && <p className="small" style={{ color: 'var(--warn)' }}>This opportunity is “{d.status}”, so students can’t apply on the portal yet. Set it to Open before sharing.</p>}
    <textarea className="textarea" readOnly value={text} rows={14} style={{ height: 300, lineHeight: 1.5 }} onFocus={(e) => e.target.select()} />
    <p className="xs muted mt8">Students who aren’t signed in are taken to the sign-in page first, then straight to this opportunity.</p>
  </Modal>;
}
