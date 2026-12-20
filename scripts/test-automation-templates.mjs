import assert from 'node:assert/strict';
import { automationTemplates, createAutomationFromTemplate } from '../src/automation-templates.ts';

const expected = {
  'apify-leads': ['set', 'apify', 'map_fields', 'import_leads'],
  'drip-sms': ['set', 'get_leads', 'drip', 'send_text'],
  'campaign-report': ['set', 'campaign_report', 'collect', 'send_email'],
};
assert.equal(automationTemplates.length, Object.keys(expected).length);
for (const template of automationTemplates) {
  const first = createAutomationFromTemplate(template, `au_${template.id}`, 'Asia/Jakarta');
  const second = createAutomationFromTemplate(template, 'au_second', 'UTC');
  assert.equal(first.on, false);
  assert.deepEqual(first.nodes.slice(1).map((node) => node.step.type), expected[template.id]);
  assert.deepEqual(first.edges, first.nodes.slice(1).map((node, i) => ({ from: first.nodes[i].id, port: 'out', to: node.id })));
  assert.equal(first.schedule?.timezone, first.trigger === 'schedule' ? 'Asia/Jakarta' : undefined);
  first.nodes[1].step.json = '{"changed":true}';
  assert.notEqual(first.nodes[1].step.json, second.nodes[1].step.json, 'copies must be independent');
}
const apify = createAutomationFromTemplate(automationTemplates[0], 'au_apify', 'UTC');
assert.equal(apify.nodes[2].step.actor, '');
assert.equal(apify.nodes[4].step.campaign, '');
const sms = createAutomationFromTemplate(automationTemplates[1], 'au_sms', 'UTC');
assert.equal(sms.nodes.at(-1).step.text, '');
assert.deepEqual(JSON.parse(sms.nodes[1].step.json).campaigns, []);
const report = createAutomationFromTemplate(automationTemplates[2], 'au_report', 'UTC');
assert.equal(report.nodes.at(-1).step.to, '');
console.log('Automation template graph, safety defaults and independent copies passed.');
