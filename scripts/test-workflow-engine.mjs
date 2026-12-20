import assert from 'node:assert/strict';
import { advanceWorkflow, createWorkflowRun, routeNodeOutputs, validateWorkflowGraph } from '../workflow-engine.mjs';
import { dataNodeHandlers } from '../workflow-nodes.mjs';

const graph = {
  nodes: [{ id: 'schedule', type: 'trigger' }, { id: 'inputs', type: 'set' }, { id: 'yes', type: 'sink' }, { id: 'no', type: 'sink' }, { id: 'other', type: 'sink' }],
  edges: [{ from: 'schedule', port: 'out', to: 'inputs' }, { from: 'inputs', port: 'yes', to: 'yes' }, { from: 'inputs', port: 'no', to: 'no' }, { from: 'other', port: 'yes', to: 'no' }],
};
assert.equal(validateWorkflowGraph(graph), true);
assert.throws(() => validateWorkflowGraph({ ...graph, edges: [...graph.edges, { from: 'yes', port: 'out', to: 'schedule' }] }), /cycle/);
assert.throws(() => validateWorkflowGraph({ ...graph, edges: [...graph.edges, graph.edges[0]] }), /Duplicate/);
const outputs = { yes: [{ location: { city: 'Austin' }, count: 2 }] };
const routes = routeNodeOutputs(graph, 'inputs', outputs);
assert.deepEqual(routes.map((r) => r.nodeId), ['yes']);
routes[0].items[0].location.city = 'Dallas';
assert.equal(outputs.yes[0].location.city, 'Austin');
assert.throws(() => routeNodeOutputs(graph, 'inputs', { yes: [{ x: undefined }] }), /JSON/);
assert.throws(() => routeNodeOutputs(graph, 'inputs', { yes: [{ x: [,,] }] }), /JSON/);
let state = { queue: [{ nodeId: 'schedule', items: [{}] }], completed: [] };
const handlers = {
  trigger: (items) => ({ out: items }),
  set: () => ({ yes: [{ campaigns: ['first', 'enterprise'], criteria: { city: 'Austin' } }] }),
  sink: () => ({}),
};
while (state.queue.length) state = JSON.parse(JSON.stringify(await advanceWorkflow(graph, state, handlers)));
assert.deepEqual(state.completed, ['schedule', 'inputs', 'yes']);
await assert.rejects(() => advanceWorkflow(graph, { queue: [{ nodeId: 'inputs', items: [{}] }], completed: [] }, {}), /No handler/);
const manualGraph = {
  nodes: [{ id: 'manual', type: 'manual' }, { id: 'set', type: 'set', values: { campaign: 'Enterprise', location: { city: 'Austin' } } }, { id: 'filter', type: 'filter', field: 'location.city', operator: 'equals', value: 'Austin' }, { id: 'matched', type: 'manual' }, { id: 'unmatched', type: 'manual' }],
  edges: [{ from: 'manual', port: 'out', to: 'set' }, { from: 'set', port: 'out', to: 'filter' }, { from: 'filter', port: 'yes', to: 'matched' }, { from: 'filter', port: 'no', to: 'unmatched' }],
};
let run = createWorkflowRun(manualGraph, 'manual');
assert.deepEqual(run.queue[0].items, [{}]);
while (run.queue.length) run = JSON.parse(JSON.stringify(await advanceWorkflow(manualGraph, run, dataNodeHandlers)));
assert.deepEqual(run.completed, ['manual', 'set', 'filter', 'matched']);
const split = dataNodeHandlers.filter([{ location: { city: 'Austin' } }, { location: { city: 'Dallas' } }], manualGraph.nodes[2]);
assert.equal(split.yes.length, 1);
assert.equal(split.no.length, 1);
assert.throws(() => createWorkflowRun(manualGraph, 'missing'), /Unknown/);
console.log('Workflow graph and lead-independent execution tests passed.');
