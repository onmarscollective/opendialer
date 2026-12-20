// Reports describe current lead state, not historical revenue or call attribution.
// Caller supplies only the current workspace's data.
export function campaignReport(items, node, workspace) {
  if (!Array.isArray(items) || !workspace || !Array.isArray(workspace.leads)) throw new Error('Campaign report requires workspace leads.');
  if (typeof node?.campaignsField !== 'string' || !/^[\w.-]{1,200}$/.test(node.campaignsField)) throw new Error('Choose a campaigns input field.');
  const names = new Set();
  for (const item of items) {
    const campaigns = node.campaignsField.split('.').reduce((value, key) => value != null && Object.hasOwn(value, key) ? value[key] : undefined, item);
    if (!Array.isArray(campaigns) || !campaigns.length || campaigns.length > 50 || campaigns.some((name) => typeof name !== 'string' || !name.trim() || name.length > 160)) throw new Error('Campaigns must be a non-empty list of names.');
    for (const name of campaigns) names.add(name);
  }
  if (names.size > 50) throw new Error('Choose at most 50 campaigns.');
  const stages = ['New', 'Follow-up', 'Meeting booked', 'Won', 'Lost'];
  const reports = [...names].map((campaign) => {
    const leads = workspace.leads.filter((lead) => Array.isArray(lead.campaigns) && lead.campaigns.includes(campaign));
    const stageCounts = Object.fromEntries(stages.map((stage) => [stage, leads.filter((lead) => lead.status === stage).length]));
    return { campaign, leadCount: leads.length, stages: stageCounts, doNotCall: leads.filter((lead) => lead.dnc === true).length };
  });
  return { out: reports };
}
