const KEY = 'canvasai.token';
let token = null;
try { token = localStorage.getItem(KEY); } catch { /* storage unavailable */ }
let onUnauthorized = () => {};

export const getToken = () => token;
export function setToken(value) {
  token = value;
  try { value ? localStorage.setItem(KEY, value) : localStorage.removeItem(KEY); } catch { /* ignore */ }
}
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

// Default browser-side fetch timeout for fast routes (generate, upscale).
// Must exceed the backend socket timeout (30 s) so the backend always has
// time to respond with a JSON error before the browser aborts.
const FETCH_TIMEOUT_MS = 32_000;

// Timeout ladder for remove-background (local CPU inference + first-run model download):
//   rembg fetch abort   REMBG_TIMEOUT_MS (600 s, set in backend .env)
//   route socket close  REMBG_TIMEOUT_MS + 10 s  = 610 s
//   browser fetch abort REMBG_TIMEOUT_MS + 20 s  = 620 s  <-- this constant
//
// If you change REMBG_TIMEOUT_MS in the backend .env, update this value to
// match: (REMBG_TIMEOUT_MS + 20_000).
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
      new Error(isTimeout ? 'Request timed out - please try again.' : 'Cannot reach the server'),
      { status: isTimeout ? 504 : 0, credits: null },
    );
  }
  clearTimeout(timer);

  if (res.ok) return blob ? res.blob() : res.json();

  // Parse the error body - it may carry a `credits` field so the UI can re-sync.
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) onUnauthorized();

  const message = data.error || `Request failed (${res.status})`;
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
  // 620 s browser timeout matches the backend rembg ladder (600 s fetch + 10 s socket + 10 s margin).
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
