// Light / dark / follow-the-device theme, remembered per person on this device.
const KEY = 'lsp.theme';
const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
export function getTheme() { try { return localStorage.getItem(KEY) || 'light'; } catch { return 'light'; } }
export function applyTheme(t = getTheme()) {
  const dark = t === 'dark' || (t === 'system' && mq?.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
export function setTheme(t) { try { localStorage.setItem(KEY, t); } catch { /* private mode */ } applyTheme(t); }
mq?.addEventListener?.('change', () => { if (getTheme() === 'system') applyTheme('system'); });
