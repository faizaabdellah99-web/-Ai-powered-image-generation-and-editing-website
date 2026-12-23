const KEY = 'framelab.token';
let token = null;
try { token = localStorage.getItem(KEY); } catch { /* storage unavailable */ }
let onUnauthorized = () => {};

export const getToken = () => token;
export function setToken(value) {
  token = value;
  try { value ? localStorage.setItem(KEY, value) : localStorage.removeItem(KEY); } catch { /* ignore */ }
}
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

// Fast routes (generate, upscale). Slightly above backend socket timeout (30 s).
const FETCH_TIMEOUT_MS = 32_000;

// Keep this above REMBG_TIMEOUT_MS + 10 s in backend/.env.
const REMBG_FETCH_TIMEOUT_MS = 620_000;

async function request(path, { method = 'GET', json, form, blob, timeoutMs } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (json) headers['content-type'] = 'application/json';

  const ms = timeoutMs ?? FETCH_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: json ? JSON.stringify(json) : form,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err.name === 'AbortError' || err.name === 'TimeoutError';
    throw Object.assign(
      new Error(isTimeout ? 'Taking too long. Try again.' : "Can't reach the server. Check that it's running."),
      { status: isTimeout ? 504 : 0, credits: null },
    );
  }
  clearTimeout(timer);

  if (res.ok) return blob ? res.blob() : res.json();

  // Error payloads may include updated credits so the UI stays in sync.
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) onUnauthorized();

  const message = data.error || `Something went wrong (${res.status})`;
  throw Object.assign(new Error(message), {
    status: res.status,
    credits: typeof data.credits === 'number' ? data.credits : null,
  });
}

function imageForm(file, extra = {}) {
  const form = new FormData();
  form.set('image', file, file.name || 'image.png');
  for (const [k, v] of Object.entries(extra)) form.set(k, v);
  return form;
}

export const api = {
  config:           ()         => request('/config'),
  register:         (json)     => request('/auth/register',        { method: 'POST', json }),
  login:            (json)     => request('/auth/login',           { method: 'POST', json }),
  me:               ()         => request('/auth/me'),
  topup:            ()         => request('/credits/topup',        { method: 'POST' }),
  unlockCredits:    ()         => request('/credits/unlock',       { method: 'POST' }),
  generate:         (json)     => request('/ai/generate',          { method: 'POST', json }),
  removeBackground: (assetId)  => request('/ai/remove-background', { method: 'POST', json: { assetId }, timeoutMs: REMBG_FETCH_TIMEOUT_MS }),
  upscale:          (assetId)  => request('/ai/upscale',           { method: 'POST', json: { assetId } }),
  assets:           (kind = '', page = 1) => request(`/assets?kind=${kind}&page=${page}`),
  upload:           (file, kind = 'upload') => request('/assets',  { method: 'POST', form: imageForm(file, { kind }) }),
  assetBlob:        (id)       => request(`/assets/${id}/file`,    { blob: true }),
  deleteAsset:      (id)       => request(`/assets/${id}`,         { method: 'DELETE' }),
  designs:          ()         => request('/designs'),
  design:           (id)       => request(`/designs/${id}`),
  saveDesign:       (id, json) => request(id ? `/designs/${id}` : '/designs', { method: id ? 'PUT' : 'POST', json }),
  deleteDesign:     (id)       => request(`/designs/${id}`,        { method: 'DELETE' }),
};
