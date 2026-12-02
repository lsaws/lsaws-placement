// Turning documents into plain text with line breaks the JD reader can use. No dependencies here:
// the PDF and Word libraries hand their raw pieces to these functions (browser and tests share them).

// pdf.js text items of one page → lines. Items carry transform[5] (y) and hasEOL.
export function pdfPageText(items) {
  const lines = []; let cur = ''; let lastY = null; let lastX = null;
  for (const it of items || []) {
    if (typeof it.str !== 'string') continue;
    const y = it.transform ? Math.round(it.transform[5]) : lastY;
    const x = it.transform ? it.transform[4] : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && cur.trim()) { lines.push(cur); cur = ''; }
    else if (cur && lastX !== null && x !== null && x - lastX > 18 && !/\s$/.test(cur) && it.str && !/^\s/.test(it.str)) cur += ' ';
    cur += it.str;
    if (it.hasEOL) { lines.push(cur); cur = ''; }
    lastY = y; lastX = x !== null ? x + (it.width || 0) : null;
  }
  if (cur.trim()) lines.push(cur);
  return lines.map((l) => l.replace(/\s+$/, '')).join('\n');
}

// word/document.xml → text. Paragraphs become lines; list paragraphs get "- ".
export function docxXmlToText(xml) {
  const ent = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const out = [];
  for (const p of String(xml || '').split(/<\/w:p>/)) {
    let t = '';
    for (const m of p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br[^>]*\/>/g)) t += m[1] !== undefined ? ent(m[1]) : m[0].startsWith('<w:tab') ? '\t' : '\n';
    t = t.trim();
    out.push(t ? (/<w:numPr>/.test(p) ? '- ' : '') + t : '');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// HTML (e.g. a pasted email) → text
export function htmlToText(html) {
  return String(html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h\d)>/gi, '\n').replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\n{3,}/g, '\n\n').trim();
}
