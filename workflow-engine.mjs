// Data-only graph primitives. The caller owns persistence, scheduling and side effects.
// This module is intentionally independent of leads, campaigns and external providers.
const validId = (id) => typeof id === 'string' && /^[\w-]{1,80}$/.test(id);

export function validateWorkflowGraph(graph) {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) throw new Error('Workflow requires nodes and edges.');
  if (graph.nodes.length > 100 || graph.edges.length > 300) throw new Error('Workflow is too large.');
  const ids = new Set();
  for (const node of graph.nodes) {
    if (!node || !validId(node.id) || ids.has(node.id)) throw new Error('Node IDs must be valid and unique.');
    ids.add(node.id);
  }
  const adjacency = new Map([...ids].map((id) => [id, []]));
  const edges = new Set();
  for (const edge of graph.edges) {
    if (!edge || !ids.has(edge.from) || !ids.has(edge.to) || !validId(edge.port)) throw new Error('Invalid workflow connection.');
    const key = JSON.stringify([edge.from, edge.port, edge.to]);
    if (edges.has(key)) throw new Error('Duplicate workflow connection.');
    edges.add(key); adjacency.get(edge.from).push(edge.to);
  }
  const visited = new Set(), visiting = new Set();
  function visit(id) {
    if (visiting.has(id)) throw new Error('Workflow contains a cycle.');
    if (visited.has(id)) return;
    visiting.add(id);
    for (const next of adjacency.get(id)) visit(next);
    visiting.delete(id); visited.add(id);
  }
  for (const id of ids) visit(id);
  return true;
}

// Returns independent downstream deliveries, retaining structured JSON items.
// Branch ports without a corresponding connection produce no deliveries.
export function routeNodeOutputs(graph, nodeId, outputs) {
  validateWorkflowGraph(graph);
  if (!graph.nodes.some((node) => node.id === nodeId)) throw new Error('Unknown workflow node.');
  if (!outputs || typeof outputs !== 'object' || Array.isArray(outputs)) throw new Error('Node outputs must be an object of item arrays.');
  for (const [port, items] of Object.entries(outputs)) {
    if (!validId(port) || !Array.isArray(items)) throw new Error('Each output must be an array of items.');
    for (const item of items) {
      if (item === null || typeof item !== 'object' || Array.isArray(item)) throw new Error('Each workflow item must be an object.');
      // Reject values that cannot be persisted faithfully as JSON.
      let encoded;
      try { encoded = JSON.stringify(item); } catch { throw new Error('Workflow items must be JSON serializable.'); }
      if (encoded === undefined || !isJsonValue(item)) throw new Error('Workflow items must be JSON serializable.');
    }
  }
  return graph.edges.filter((edge) => edge.from === nodeId && Object.hasOwn(outputs, edge.port) && outputs[edge.port].length).map((edge) => ({
    nodeId: edge.to,
    from: nodeId,
    port: edge.port,
    items: JSON.parse(JSON.stringify(outputs[edge.port])),
  }));
}

// A manual trigger starts with an empty item when no input was supplied.
export function createWorkflowRun(graph, startNodeId, items = [{}]) {
  validateWorkflowGraph(graph);
  if (!graph.nodes.some((node) => node.id === startNodeId)) throw new Error('Unknown workflow node.');
  routeNodeOutputs(graph, startNodeId, { out: items });
  return { queue: [{ nodeId: startNodeId, items: JSON.parse(JSON.stringify(items)) }], completed: [] };
}

// Process one delivery at a time. The caller can serialize the returned state
// between steps; provider calls and durable checkpoints remain its responsibility.
export async function advanceWorkflow(graph, state, handlers) {
  validateWorkflowGraph(graph);
  if (!state || !Array.isArray(state.queue) || !Array.isArray(state.completed)) throw new Error('Invalid workflow state.');
  if (!state.queue.length) return state;
  const [delivery, ...remaining] = state.queue;
  const node = graph.nodes.find((entry) => entry.id === delivery?.nodeId);
  if (!node || !Array.isArray(delivery.items)) throw new Error('Invalid workflow delivery.');
  // Validate and isolate the input before giving it to a node handler.
  routeNodeOutputs({ nodes: [node], edges: [] }, node.id, { out: delivery.items });
  const handler = handlers && Object.hasOwn(handlers, node.type) ? handlers[node.type] : undefined;
  if (typeof handler !== 'function') throw new Error(`No handler for node type: ${node.type}`);
  const outputs = await handler(JSON.parse(JSON.stringify(delivery.items)), node);
  const next = routeNodeOutputs(graph, node.id, outputs);
  return { ...state, queue: [...remaining, ...next], completed: [...state.completed, node.id], results: [...(state.results || []), { nodeId: node.id, outputs: JSON.parse(JSON.stringify(outputs)) }] };
}

function isJsonValue(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return Array.from({ length: value.length }, (_, i) => Object.hasOwn(value, i) && isJsonValue(value[i])).every(Boolean);
  if (typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false;
  return Object.values(value).every(isJsonValue);
}
