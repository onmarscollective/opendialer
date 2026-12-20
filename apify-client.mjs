// Narrow Apify client. Callers must durably mark a start as uncertain before
// calling startActor: a network failure can occur after Apify accepted it.
const base = 'https://api.apify.com/v2';
export function isPermanentDatasetError(error) {
  return ['Apify dataset is too large.', 'Apify response exceeded the size limit.', 'Apify returned invalid dataset items.', 'Workflow run is too large.'].includes(error?.message);
}
const identifier = /^[A-Za-z0-9_-]{1,100}(?:~[A-Za-z0-9_-]{1,100})?$/;
function id(value) {
  if (typeof value !== 'string' || !identifier.test(value)) throw new Error('Invalid Apify identifier.');
  return encodeURIComponent(value);
}
async function request(path, token, options, fetcher) {
  if (typeof token !== 'string' || !token) throw new Error('Connect Apify first.');
  const response = await fetcher(`${base}${path}`, { ...options, headers: { authorization: `Bearer ${token}`, ...(options.body ? { 'content-type': 'application/json' } : {}) }, signal: AbortSignal.timeout(30000), redirect: 'error' });
  if (!response.ok) { const error = new Error(`Apify request failed (HTTP ${response.status}).`); error.status = response.status; throw error; }
  if (!response.body) return response.json(); // Test doubles may provide json() only.
  const reader = response.body.getReader();
  const chunks = []; let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4_000_000) { await reader.cancel(); throw new Error('Apify response exceeded the size limit.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8')); }
  catch { throw new Error('Apify returned invalid JSON.'); }
}
export async function startActor({ token, actor, input, maxItems, maxTotalChargeUsd }, fetcher = fetch) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Actor input must be an object.');
  if (!Number.isInteger(maxItems) || maxItems < 1 || maxItems > 1000) throw new Error('Choose an item limit from 1 to 1,000.');
  if (typeof maxTotalChargeUsd !== 'number' || !Number.isFinite(maxTotalChargeUsd) || maxTotalChargeUsd <= 0 || maxTotalChargeUsd > 1000) throw new Error('Choose a positive spending limit up to $1,000.');
  const query = new URLSearchParams({ maxItems: String(maxItems), maxTotalChargeUsd: String(maxTotalChargeUsd), restartOnError: 'false' });
  const result = await request(`/acts/${id(actor)}/runs?${query}`, token, { method: 'POST', body: JSON.stringify(input) }, fetcher);
  if (!result?.data?.id || !result?.data?.defaultDatasetId) throw new Error('Apify did not return a run and dataset ID.');
  id(result.data.id); id(result.data.defaultDatasetId);
  return { runId: result.data.id, datasetId: result.data.defaultDatasetId };
}
export async function getActorRun({ token, runId }, fetcher = fetch) {
  const result = await request(`/actor-runs/${id(runId)}`, token, { method: 'GET' }, fetcher);
  if (typeof result?.data?.status !== 'string') throw new Error('Apify returned an invalid run status.');
  return result.data.status;
}
export async function getDatasetItems({ token, datasetId, limit }, fetcher = fetch) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('Choose an item limit from 1 to 1,000.');
  const result = await request(`/datasets/${id(datasetId)}/items?${new URLSearchParams({ limit: String(limit), clean: 'true' })}`, token, { method: 'GET' }, fetcher);
  if (!Array.isArray(result) || result.length > limit || result.some((item) => !item || typeof item !== 'object' || Array.isArray(item))) throw new Error('Apify returned invalid dataset items.');
  return result;
}
