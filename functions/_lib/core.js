// Core helpers: schema, responses, crypto, sessions, passwords.
export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
export const json = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
export const now = () => new Date().toISOString();
export const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); // IST date
export const listEnv = (v) => String(v || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
export const rid = (p = '') => p + Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join('');
export const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY,name TEXT,role TEXT NOT NULL,student_id TEXT,pw TEXT,status TEXT NOT NULL DEFAULT 'active',must_change INTEGER NOT NULL DEFAULT 0,created TEXT,last_login TEXT)`,
  `CREATE TABLE IF NOT EXISTS students(id TEXT PRIMARY KEY,reg_no TEXT,email TEXT,data TEXT NOT NULL,updated TEXT)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS students_reg ON students(reg_no)`,
  `CREATE INDEX IF NOT EXISTS students_email ON students(email)`,
  `CREATE TABLE IF NOT EXISTS companies(id TEXT PRIMARY KEY,data TEXT NOT NULL,updated TEXT)`,
  `CREATE TABLE IF NOT EXISTS drives(id TEXT PRIMARY KEY,data TEXT NOT NULL,updated TEXT)`,
  `CREATE TABLE IF NOT EXISTS apps(id TEXT PRIMARY KEY,drive_id TEXT NOT NULL,student_id TEXT NOT NULL,data TEXT NOT NULL,updated TEXT)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS apps_pair ON apps(drive_id,student_id)`,
  `CREATE INDEX IF NOT EXISTS apps_student ON apps(student_id)`,
  `CREATE TABLE IF NOT EXISTS offers(id TEXT PRIMARY KEY,student_id TEXT NOT NULL,drive_id TEXT,data TEXT NOT NULL,updated TEXT)`,
  `CREATE INDEX IF NOT EXISTS offers_student ON offers(student_id)`,
  `CREATE TABLE IF NOT EXISTS notices(id TEXT PRIMARY KEY,data TEXT NOT NULL,updated TEXT)`,
  `CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY,student_id TEXT NOT NULL,data TEXT NOT NULL,updated TEXT)`,
  `CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT NOT NULL,updated TEXT)`,
  `CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT,ts TEXT,actor TEXT,action TEXT,target TEXT,detail TEXT)`,
  `CREATE INDEX IF NOT EXISTS audit_ts ON audit(ts)`,
  `CREATE TABLE IF NOT EXISTS intake(id TEXT PRIMARY KEY,drive_id TEXT NOT NULL,data TEXT NOT NULL,updated TEXT)`,
  `CREATE INDEX IF NOT EXISTS intake_drive ON intake(drive_id)`,
  `CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY,mime TEXT,data TEXT NOT NULL,updated TEXT)`,
];
let schemaReady = false;
// Local verification only (COUNT_QUERIES=1 in .dev.vars): wraps the DB to count round-trips per request.
export function countingDB(db, counter) {
  const wrapStmt = (st) => new Proxy(st, { get(t, k) { if (k === '__target') return t; const v = t[k]; if (k === 'bind') return (...a) => wrapStmt(t.bind(...a)); if (['run', 'first', 'all', 'raw'].includes(k)) return (...a) => { counter.n++; return v.apply(t, a); }; return typeof v === 'function' ? v.bind(t) : v; } });
  return new Proxy(db, { get(t, k) { const v = t[k]; if (k === 'prepare') return (q) => wrapStmt(t.prepare(q)); if (k === 'batch') return (stmts) => { counter.n++; return t.batch(stmts.map((x) => x.__target || x)); }; return typeof v === 'function' ? v.bind(t) : v; } });
}
export async function ensureSchema(env) {
  if (schemaReady) return;
  if (!env.DB) throw new HttpError(500, 'Database binding "DB" is missing. Add it in Cloudflare Pages → Settings → Bindings, then redeploy.');
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
  schemaReady = true;
}

export const parse = (row) => { if (!row) return null; try { return JSON.parse(row.data); } catch { return null; } };
export async function readBody(request) {
  const text = await request.text();
  if (text.length > 8_000_000) throw new HttpError(413, 'Request too large');
  if (!text) return {};
  try { return JSON.parse(text); } catch { throw new HttpError(400, 'Invalid JSON'); }
}
export async function audit(env, actor, action, target = '', detail = '') {
  try { await env.DB.prepare('INSERT INTO audit(ts,actor,action,target,detail) VALUES(?,?,?,?,?)').bind(now(), actor || '', action, String(target).slice(0, 200), String(detail).slice(0, 500)).run(); } catch { /* never block on audit */ }
}
// Raw JSON helpers: let SQLite build JSON text so the Worker only concatenates strings (no parse/stringify).
export async function rawArray(env, sql, binds = []) {
  const rows = await env.DB.prepare(sql).bind(...binds).raw();
  return '[' + rows.map((r) => r[0]).join(',') + ']';
}
export const rawJson = (obj, raw = {}) => {
  let s = JSON.stringify(obj);
  const extra = Object.entries(raw).filter(([, v]) => v != null).map(([k, v]) => `${JSON.stringify(k)}:${v}`).join(',');
  if (extra) s = s === '{}' ? `{${extra}}` : s.slice(0, -1) + ',' + extra + '}';
  return new Response(s, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
};
export const chunk = (arr, n = 90) => { const o = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; };
export async function batchRun(env, stmts) {
  for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
}

/* ---------- crypto ---------- */
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
export function timingEq(a, b) { a = String(a); b = String(b); if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

const COOKIE = 'lsp_session';
const SESSION_DAYS = 14;
function secret(env) {
  if (!env.SESSION_SECRET || String(env.SESSION_SECRET).length < 24) throw new HttpError(500, 'SESSION_SECRET is not set (or shorter than 24 characters) in Cloudflare Pages → Settings → Variables and Secrets.');
  return env.SESSION_SECRET;
}
export async function makeSession(env, email) {
  const payload = b64u(enc.encode(JSON.stringify({ e: email, x: Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400 })));
  return `${payload}.${await hmac(secret(env), payload)}`;
}
export async function readSession(env, request) {
  const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m || !env.SESSION_SECRET) return null;
  const [payload, sig] = m[1].split('.');
  if (!payload || !sig || !timingEq(sig, await hmac(env.SESSION_SECRET, payload))) return null;
  try { const p = JSON.parse(fromB64u(payload)); return p.x > Date.now() / 1000 ? p.e : null; } catch { return null; }
}
export const sessionCookie = (val, request) => `${COOKIE}=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

// PBKDF2 password hashing: "pbkdf2$iter$salt$hash"
// Free plan allows 10 ms CPU per request; 20k PBKDF2-SHA256 rounds take ~5 ms. Sign-in is also rate-limited.
const ITER = 20000;
export async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, key, 256);
  return `pbkdf2$${ITER}$${b64u(salt)}$${b64u(bits)}`;
}
export const needsRehash = (stored) => !String(stored || '').startsWith(`pbkdf2$${ITER}$`);
export async function verifyPassword(pw, stored) {
  if (!stored || !stored.startsWith('pbkdf2$')) return false;
  const [, iter, saltB, hashB] = stored.split('$');
  const salt = Uint8Array.from(atob(saltB.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: +iter }, key, 256);
  return timingEq(b64u(bits), hashB);
}
export function tempPassword() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => a[b % a.length]).join('');
}
export function checkNewPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  if (pw.length > 200) throw new HttpError(400, 'Password is too long');
}

export async function verifyGoogle(env, credential) {
  if (!env.GOOGLE_CLIENT_ID) throw new HttpError(400, 'Google sign-in is not set up on this site yet. Use email and password.');
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential));
  if (!r.ok) throw new HttpError(401, 'Google sign-in could not be verified');
  const t = await r.json();
  if (t.aud !== env.GOOGLE_CLIENT_ID) throw new HttpError(401, 'Sign-in was issued for a different app');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(t.iss)) throw new HttpError(401, 'Bad token issuer');
  if (String(t.email_verified) !== 'true') throw new HttpError(401, 'Google email is not verified');
  if (+t.exp < Date.now() / 1000) throw new HttpError(401, 'Sign-in expired, try again');
  return { email: String(t.email).toLowerCase(), name: t.name || t.email };
}

// Simple attempt limiter stored in kv: max `max` attempts per key per 15 minutes.
export async function rateLimit(env, key, max = 8) {
  const k = 'rl:' + key, r = await env.DB.prepare('SELECT v FROM kv WHERE k=?').bind(k).first();
  const t = Date.now();
  let s = { n: 0, t };
  if (r) { try { s = JSON.parse(r.v); } catch { /* reset */ } }
  if (t - s.t > 15 * 60e3) s = { n: 0, t };
  s.n++;
  await env.DB.prepare('INSERT INTO kv(k,v,updated) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v,updated=excluded.updated').bind(k, JSON.stringify(s), now()).run();
  if (s.n > max) throw new HttpError(429, 'Too many attempts. Wait 15 minutes and try again.');
}
export async function clearRate(env, key) { await env.DB.prepare('DELETE FROM kv WHERE k=?').bind('rl:' + key).run(); }
