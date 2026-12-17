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

async function request(path, { method = 'GET', json, form, blob } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (json) headers['content-type'] = 'application/json';
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: json ? JSON.stringify(json) : form });
  } catch {
    throw new Error('Cannot reach the server');
  }
  if (res.ok) return blob ? res.blob() : res.json();
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) onUnauthorized();
  throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
}

function imageForm(file, extra = {}) {
  const form = new FormData();
  form.set('image', file, file.name || 'image.png');
  for (const [k, v] of Object.entries(extra)) form.set(k, v);
  return form;
}

export const api = {
  config: () => request('/config'),
  register: (json) => request('/auth/register', { method: 'POST', json }),
  login: (json) => request('/auth/login', { method: 'POST', json }),
  me: () => request('/auth/me'),
  topup: () => request('/credits/topup', { method: 'POST' }),
  generate: (json) => request('/ai/generate', { method: 'POST', json }),
  removeBackground: (assetId) => request('/ai/remove-background', { method: 'POST', json: { assetId } }),
  upscale: (assetId) => request('/ai/upscale', { method: 'POST', json: { assetId } }),
  assets: (kind = '', page = 1) => request(`/assets?kind=${kind}&page=${page}`),
  upload: (file, kind = 'upload') => request('/assets', { method: 'POST', form: imageForm(file, { kind }) }),
  assetBlob: (id) => request(`/assets/${id}/file`, { blob: true }),
  deleteAsset: (id) => request(`/assets/${id}`, { method: 'DELETE' }),
  designs: () => request('/designs'),
  design: (id) => request(`/designs/${id}`),
  saveDesign: (id, json) => request(id ? `/designs/${id}` : '/designs', { method: id ? 'PUT' : 'POST', json }),
  deleteDesign: (id) => request(`/designs/${id}`, { method: 'DELETE' }),
};
