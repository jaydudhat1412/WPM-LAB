/* Shared backend API URL resolver and JSON fetch helper. */

export function isServedByPython() {
  const meta = document.querySelector('meta[name="tp-server"]');
  return !!meta && meta.getAttribute('content') === 'on';
}

export function getApiBaseUrl() {
  if (isServedByPython()) return '';
  const wsMeta = document.querySelector('meta[name="tp-ws-url"]');
  const wsUrl = wsMeta ? String(wsMeta.getAttribute('content') || '').trim() : '';
  if (!wsUrl) return null;
  return wsUrl
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/ws\/?$/i, '')
    .replace(/\/+$/, '');
}

export async function apiFetch(path, { method = 'GET', body = null, token = '' } = {}) {
  const base = getApiBaseUrl();
  if (base === null) {
    throw Object.assign(new Error('offline'), { offline: true });
  }

  const headers = {};
  if (body !== null) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let resp;
  try {
    resp = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw Object.assign(new Error('Could not reach the server.'), { offline: true, cause: err });
  }

  let data = {};
  try {
    data = await resp.json();
  } catch (err) {
    data = {};
  }

  return { ok: resp.ok, status: resp.status, data };
}
