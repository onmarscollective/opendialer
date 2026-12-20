import assert from 'node:assert/strict';
import { campaignReport } from '../workflow-reports.mjs';
const workspace = { leads: [
  { id: '1', campaigns: ['First', 'Enterprise'], status: 'Won', dnc: false },
  { id: '2', campaigns: ['First'], status: 'Follow-up', dnc: true },
  { id: '3', campaigns: ['Other'], status: 'New' },
] };
const results = campaignReport([{ criteria: { campaigns: ['First', 'Enterprise', 'First'] } }], { campaignsField: 'criteria.campaigns' }, workspace).out;
assert.equal(results.length, 2);
assert.equal(results[0].leadCount, 2);
assert.equal(results[0].stages.Won, 1);
assert.equal(results[0].doNotCall, 1);
assert.equal(results[1].leadCount, 1);
assert.throws(() => campaignReport([{}], { campaignsField: 'campaigns' }, workspace), /non-empty/);
assert.throws(() => campaignReport([{ campaigns: ['First'] }], { campaignsField: '' }, workspace), /field/);
console.log('Cross-campaign current-state report tests passed.');
