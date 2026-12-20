import { routeNodeOutputs, validateWorkflowGraph } from './workflow-engine.mjs';

// State transitions only: callers persist each returned value before performing
// the next external operation. Credentials must never be included in a job.
function check(job) {
  if (!job || !job.run || !Array.isArray(job.run.queue) || !Array.isArray(job.run.completed)) throw new Error('Invalid workflow job.');
  if ('token' in job || 'credentials' in job) throw new Error('Credentials cannot be stored in a workflow job.');
}
function checkPending(job, status) {
  check(job);
  if (job.status !== status || !job.pending || job.run.queue[0]?.nodeId !== job.pending.nodeId) throw new Error('Apify job is not in the expected state.');
}
export function prepareApifyStart(job, nodeId, at = new Date().toISOString()) {
  check(job);
  if (job.status !== 'running' || job.pending || !nodeId || job.run.queue[0]?.nodeId !== nodeId) throw new Error('Apify node is not ready to start.');
  return { ...structuredClone(job), status: 'uncertain', pending: { nodeId, startedAt: at } };
}
export function confirmApifyStart(job, { runId, datasetId }) {
  checkPending(job, 'uncertain');
  const valid = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
  if (!valid(runId) || !valid(datasetId)) throw new Error('Invalid Apify run or dataset ID.');
  return { ...structuredClone(job), status: 'waiting', pending: { ...job.pending, runId, datasetId } };
}
export function applyApifyStatus(job, status) {
  checkPending(job, 'waiting');
  if (['READY', 'RUNNING', 'STARTING', 'ABORTING', 'TIMING-OUT'].includes(status)) return structuredClone(job);
  if (status === 'SUCCEEDED') return { ...structuredClone(job), status: 'fetching' };
  if (['FAILED', 'ABORTED', 'TIMED-OUT'].includes(status)) return { ...structuredClone(job), status: 'failed', error: `Apify run ${status.toLowerCase()}.` };
  throw new Error('Unknown Apify run status.');
}
export function applyApifyDataset(job, graph, items) {
  checkPending(job, 'fetching');
  validateWorkflowGraph(graph);
  if (!Array.isArray(items) || items.length > 1000 || JSON.stringify(items).length > 1_000_000) throw new Error('Apify dataset is too large.');
  const barriers = job.run.queue[0].barriers || [];
  const next = routeNodeOutputs(graph, job.pending.nodeId, { out: items }).map((entry) => ({ ...entry, ...(barriers.length ? { barriers } : {}) }));
  const result = structuredClone(job);
  result.run.queue = [...result.run.queue.slice(1), ...next];
  result.run.completed.push(job.pending.nodeId);
  result.run.results = [...(result.run.results || []), { nodeId: job.pending.nodeId, outputs: { out: structuredClone(items) } }];
  if (JSON.stringify(result.run).length > 2_000_000) throw new Error('Workflow run is too large.');
  delete result.pending;
  result.status = 'running';
  return result;
}
