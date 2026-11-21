import { post } from './api.js';

// Sends a parsed workbook to the server in small parts so each request stays inside
// Cloudflare's free-plan CPU budget. Returns a combined report.
export async function runWorkbookImport(data, onProgress = () => {}) {
  const report = { students: null, companies: 0, drives: 0, apps: 0, offers: 0, notFound: [] };
  const add = (r) => { report.companies += r.companies || 0; report.drives += r.drives || 0; report.apps += r.apps || 0; report.offers += r.offers || 0; report.notFound.push(...(r.notFound || [])); };
  const students = data.students || [];
  if (students.length) {
    let created = 0, updated = 0; const skipped = [];
    for (let i = 0; i < students.length; i += 75) {
      onProgress(`Students ${Math.min(i + 75, students.length)} / ${students.length}…`);
      const r = await post('students/import', { rows: students.slice(i, i + 75) }); created += r.created; updated += r.updated; skipped.push(...r.skipped);
    }
    report.students = { created, updated, skipped };
  }
  if ((data.companies || []).length || (data.drives || []).length) { onProgress('Companies and opportunities…'); add(await post('import-workbook', { companies: data.companies || [], drives: data.drives || [] })); }
  const apps = data.applications || [];
  for (let i = 0; i < apps.length; i += 200) { onProgress(`Applications ${Math.min(i + 200, apps.length)} / ${apps.length}…`); add(await post('import-workbook', { applications: apps.slice(i, i + 200) })); }
  const offers = data.offers || [];
  for (let i = 0; i < offers.length; i += 200) { onProgress(`Offers ${Math.min(i + 200, offers.length)} / ${offers.length}…`); add(await post('import-workbook', { offers: offers.slice(i, i + 200) })); }
  onProgress('');
  return report;
}

// Restores a JSON backup in parts of up to 400 records.
export async function runRestore(b, onProgress = () => {}) {
  const tables = ['students', 'companies', 'drives', 'apps', 'offers', 'notices', 'requests'];
  let first = true;
  for (const t of tables) {
    const list = Array.isArray(b[t]) ? b[t] : [];
    for (let i = 0; i < list.length; i += 400) {
      onProgress(`Restoring ${t} ${Math.min(i + 400, list.length)} / ${list.length}…`);
      await post('restore', { app: 'lsaws-placement', [t]: list.slice(i, i + 400), ...(first ? { settings: b.settings } : {}) });
      first = false;
    }
  }
  if (first && b.settings) await post('restore', { app: 'lsaws-placement', settings: b.settings });
  onProgress('');
}
