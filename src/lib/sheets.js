import * as XLSX from 'xlsx';

export function downloadXlsx(filename, sheets) {
  // sheets: [{ name, rows: [[header...], [...]], widths? }]
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    ws['!cols'] = (s.rows[0] || []).map((h, i) => ({ wch: Math.min(48, Math.max(10, ...s.rows.slice(0, 200).map((r) => String(r[i] ?? '').length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  }
  XLSX.writeFile(wb, filename);
}
export function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
// JSON → the same sheet shape the Excel readers use. Accepts an array of objects, {students:[...]}, or a full backup.
export function jsonToSheets(data) {
  const toRows = (arr) => { const keys = [...new Set(arr.flatMap((o) => Object.keys(o || {})))].filter((k) => typeof arr.find((o) => o && o[k] != null)?.[k] !== 'object'); return [keys, ...arr.map((o) => keys.map((k) => o?.[k] ?? ''))]; };
  if (Array.isArray(data)) return [{ name: 'Students', rows: toRows(data) }];
  return Object.entries(data).filter(([, v]) => Array.isArray(v) && v.length && typeof v[0] === 'object').map(([k, v]) => ({ name: k.charAt(0).toUpperCase() + k.slice(1), rows: toRows(v) }));
}
export async function readAny(file) {
  if (/\.json$/i.test(file.name)) return jsonToSheets(JSON.parse(await file.text()));
  return readSheets(file);
}
export async function readSheets(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  return wb.SheetNames.map((n) => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true, blankrows: false }) }));
}
