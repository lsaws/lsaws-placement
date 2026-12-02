// Text out of the files people drop into "Fill from JD". The PDF and Word readers load only when needed.
import { pdfPageText, docxXmlToText, htmlToText } from '../../shared/doctext.js';

export const JD_ACCEPT = '.pdf,.docx,.txt,.md,.eml,.html,.htm,.rtf';

export async function readDocText(file) {
  const n = file.name.toLowerCase();
  if (n.endsWith('.pdf')) {
    const pdfjs = await import('pdfjs-dist');
    const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    pdfjs.GlobalWorkerOptions.workerSrc = worker;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pages = [];
    for (let i = 1; i <= Math.min(doc.numPages, 20); i++) { const pg = await doc.getPage(i); pages.push(pdfPageText((await pg.getTextContent()).items)); }
    const text = pages.join('\n\n').trim();
    if (text.replace(/\s/g, '').length < 40) throw new Error(`${file.name} looks like a scanned image (no text inside). Paste the text instead.`);
    return text;
  }
  if (n.endsWith('.docx')) {
    const { unzipSync, strFromU8 } = await import('fflate');
    const z = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => f.name === 'word/document.xml' });
    if (!z['word/document.xml']) throw new Error(`${file.name} is not a readable Word file.`);
    return docxXmlToText(strFromU8(z['word/document.xml']));
  }
  if (n.endsWith('.doc')) throw new Error(`${file.name} is an old Word format. Save it as .docx or PDF and try again.`);
  if (/\.(png|jpe?g|gif|webp|heic)$/.test(n)) throw new Error(`${file.name} is a picture; there is no text to read. Paste the text instead.`);
  const t = await file.text();
  if (/\.(html?|eml)$/.test(n) && /<\w+[^>]*>/.test(t)) return htmlToText(t);
  if (n.endsWith('.rtf')) return t.replace(/\\par[d]?/g, '\n').replace(/\{\\[^{}]*\}|\\[a-z]+-?\d* ?|[{}]/g, '').trim();
  return t;
}
