export class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

export async function api(path, { method = 'GET', body } = {}) {
  let r;
  try {
    r = await fetch('/api/' + path.replace(/^\//, ''), {
      method, credentials: 'same-origin',
      headers: body !== undefined ? { 'content-type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'No connection. Check your internet and try again.');
  }
  let data = {};
  try { data = await r.json(); } catch { /* non-JSON */ }
  if (!r.ok) {
    if (r.status === 401 && !path.startsWith('auth/')) { window.dispatchEvent(new Event('signed-out')); }
    throw new ApiError(r.status, data.error || `Request failed (${r.status})`);
  }
  return data;
}
export const get = (p) => api(p);
export const post = (p, body = {}) => api(p, { method: 'POST', body });
export const patch = (p, body = {}) => api(p, { method: 'PATCH', body });
export const put = (p, body = {}) => api(p, { method: 'PUT', body });
export const del = (p) => api(p, { method: 'DELETE' });
