// End-to-end API check against a running server: npm run smoke
// Creates a throwaway user. Run with AI_PROVIDER=mock to avoid spending real API credits.
import assert from 'node:assert/strict';

const BASE = process.env.API_URL || 'http://localhost:4000/api';
let token;

async function api(path, { method = 'GET', json, form } = {}) {
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  if (json) headers['content-type'] = 'application/json';
  const res = await fetch(BASE + path, { method, headers, body: json ? JSON.stringify(json) : form });
  const isJson = res.headers.get('content-type')?.includes('json');
  return { status: res.status, body: isJson ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}
const step = (name) => console.log('ok -', name);

const config = (await api('/config')).body;
assert.equal(config.aiProvider, 'mock', 'Set AI_PROVIDER=mock before running the smoke test');

assert.equal((await api('/assets')).status, 401);
step('protected routes reject anonymous requests');

const email = `smoke-${Date.now()}@example.com`;
const password = 'smoke-test-password';
let r = await api('/auth/register', { method: 'POST', json: { name: 'Smoke', email, password } });
assert.equal(r.status, 201);
assert.equal(r.body.user.credits, 5);
step('register gives 5 credits');

assert.equal((await api('/auth/login', { method: 'POST', json: { email, password: 'wrong-password' } })).status, 401);
r = await api('/auth/login', { method: 'POST', json: { email, password } });
token = r.body.token;
assert.ok(token);
step('login');

r = await api('/ai/generate', { method: 'POST', json: { prompt: 'a red kite' } });
assert.equal(r.status, 201);
assert.equal(r.body.credits, 4);
const id = r.body.asset.id;
step('generate charges 1 credit');

assert.equal((await api('/ai/generate', { method: 'POST', json: { prompt: '' } })).status, 400);
assert.equal((await api('/ai/upscale', { method: 'POST', json: { assetId: '0'.repeat(24) } })).status, 404);
assert.equal((await api('/auth/me')).body.user.credits, 4);
step('failed requests are free');

r = await api('/ai/remove-background', { method: 'POST', json: { assetId: id } });
assert.equal(r.body.credits, 3);
const file = await api(`/assets/${id}/file`);
const form = new FormData();
form.set('image', new Blob([file.body], { type: 'image/png' }), 'a.png');
r = await api('/ai/upscale', { method: 'POST', form });
assert.equal(r.body.credits, 2);
step('background removal (by id) and upscale (by upload)');

const parallel = await Promise.all([1, 2, 3, 4].map((n) => api('/ai/generate', { method: 'POST', json: { prompt: `p${n}` } })));
const succeeded = parallel.filter((p) => p.status === 201).length;
assert.equal(succeeded, 2, `expected exactly 2 successes, got ${succeeded}`);
assert.equal((await api('/auth/me')).body.user.credits, 0);
assert.equal((await api('/ai/generate', { method: 'POST', json: { prompt: 'x' } })).status, 402);
step('parallel requests cannot overspend; 0 credits is blocked');

if (config.testTopup) {
  assert.equal((await api('/credits/topup', { method: 'POST' })).body.credits, 10);
  step('demo top-up');
}

r = await api('/designs', { method: 'POST', json: { name: 'S', width: 500, height: 500, background: '#fff', elements: [] } });
assert.equal(r.status, 201);
assert.equal((await api(`/designs/${r.body.design.id}`)).status, 200);
assert.ok((await api('/assets')).body.assets.length >= 5);
step('designs and gallery');

const owner = token;
token = undefined;
token = (await api('/auth/register', { method: 'POST', json: { name: 'Other', email: `other-${email}`, password } })).body.token;
assert.equal((await api(`/assets/${id}/file`)).status, 404);
assert.equal((await api(`/designs/${r.body.design.id}`)).status, 404);
token = owner;
step("users cannot read each other's data");

console.log('\nAll checks passed');
