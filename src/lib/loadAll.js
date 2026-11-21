import { get } from './api.js';

// Loads the placement data: settings first, then every table in pages of 300 records, 6 requests at a time.
export async function loadAll(onProgress = () => {}) {
  const meta = await get('bootstrap');
  const size = meta.pageSize || 300;
  const jobs = [];
  for (const [t, n] of Object.entries(meta.counts || {})) for (let o = 0; o < Math.max(n, 1); o += size) jobs.push({ t, o });
  const out = Object.fromEntries(Object.keys(meta.counts || {}).map((t) => [t, []]));
  const pages = {};
  let done = 0, next = 0;
  const total = Object.values(meta.counts || {}).reduce((a, b) => a + b, 0);
  const worker = async () => {
    while (next < jobs.length) {
      const j = jobs[next++];
      const rows = await get(`data/${j.t}?offset=${j.o}&limit=${size}`);
      pages[`${j.t}:${j.o}`] = rows; done += rows.length;
      onProgress(done, total);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, jobs.length) }, worker));
  for (const j of jobs) out[j.t].push(...(pages[`${j.t}:${j.o}`] || []));
  return { ...meta, ...out };
}
