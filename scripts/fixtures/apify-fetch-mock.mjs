// Test-only Node --import preload; production server has no endpoint override.
import { appendFileSync } from 'node:fs';
const original = globalThis.fetch;
globalThis.fetch = async (url, options = {}) => {
  const address = String(url);
  if (!address.startsWith('https://api.apify.com/v2/')) return original(url, options);
  if (address.includes('/acts/')) {
    appendFileSync(process.env.APIFY_MOCK_LOG, `${address.includes('lost') ? 'lost' : address.includes('slow') ? 'slow' : 'success'}\n`);
    if (address.includes('lost')) throw new Error('Connection lost after acceptance');
    if (address.includes('slow')) { await new Promise((r) => setTimeout(r, 8000)); return Response.json({ data: { id: 'slowrun1', defaultDatasetId: 'dataset1' } }); }
    return Response.json({ data: { id: 'run1', defaultDatasetId: 'dataset1' } });
  }
  if (address.includes('/actor-runs/')) return Response.json({ data: { status: 'SUCCEEDED' } });
  if (address.includes('/datasets/')) return Response.json([{ title: 'Test Business', phoneNumber: '+12025550999' }]);
  return new Response('', { status: 404 });
};
