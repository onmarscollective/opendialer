import { createDripState, takeDripBatch } from './workflow-drip.mjs';
import { routeNodeOutputs, validateWorkflowGraph } from './workflow-engine.mjs';
import { randomUUID } from 'node:crypto';

// Start a batch's delay only after all of its queued descendants finish.
function settleBarriers(queue, now) {
  return queue.map((entry) => {
    if (!entry.barrier || queue.some((other) => other.barriers?.includes(entry.barrier.id))) return entry;
    const { barrier, ...rest } = entry;
    return { ...rest, drip: { ...entry.drip, nextAt: now + barrier.delayMs } };
  });
}
function nextWake(queue, now) {
  if (queue.some((entry) => !entry.drip)) return now;
  const times = queue.filter((entry) => entry.drip && !entry.barrier).map((entry) => entry.drip.nextAt);
  return times.length ? Math.min(...times) : null;
}

// Call after provider completion or any server-side queue edit as well as before
// choosing ready work. This settles barriers whose descendants just finished.
export function settleDurableRun(run, now = Date.now()) {
  if (!run || !Array.isArray(run.queue) || !Number.isSafeInteger(now) || now < 0) throw new Error('Invalid workflow run.');
  const queue = settleBarriers(run.queue, now);
  return { ...run, queue, nextAt: nextWake(queue, now) };
}

// One isolated transition. Persist its returned queue and every handler effect
// together under a worker lock. Provider sends need separate uncertain markers.
export async function advanceDurableWorkflow(graph, run, handlers, now = Date.now(), choose) {
  validateWorkflowGraph(graph);
  if (!run || !Array.isArray(run.queue) || !Array.isArray(run.completed) || !Number.isSafeInteger(now) || now < 0) throw new Error('Invalid workflow run.');
  const currentQueue = settleBarriers(run.queue, now);
  const index = currentQueue.findIndex((entry) => !entry.drip || (!entry.barrier && entry.drip.nextAt <= now));
  if (index < 0) return { ...run, queue: currentQueue, nextAt: nextWake(currentQueue, now) };
  const delivery = currentQueue[index];
  const node = graph.nodes.find((entry) => entry.id === delivery.nodeId);
  if (!node || !Array.isArray(delivery.items)) throw new Error('Invalid workflow delivery.');
  // Validates input and prevents mutation of saved state by a handler.
  routeNodeOutputs({ nodes: [node], edges: [] }, node.id, { out: delivery.items });
  const remaining = currentQueue.filter((_, i) => i !== index);
  let outputs, pending = null;
  let barriers = delivery.barriers || [];
  if (node.type === 'drip') {
    const drip = delivery.drip || createDripState(delivery.items, node, now);
    const batch = takeDripBatch(drip, now, choose);
    outputs = { out: batch.items };
    if (!batch.done) {
      const id = randomUUID();
      pending = { nodeId: node.id, items: delivery.items, drip: batch.next, barriers, barrier: { id, delayMs: batch.next.nextAt - now } };
      barriers = [...barriers, id];
    }
  } else {
    const handler = handlers && Object.hasOwn(handlers, node.type) ? handlers[node.type] : undefined;
    if (typeof handler !== 'function') throw new Error(`No handler for node type: ${node.type}`);
    outputs = await handler(JSON.parse(JSON.stringify(delivery.items)), JSON.parse(JSON.stringify(node)));
  }
  const deliveries = routeNodeOutputs(graph, node.id, outputs).map((entry) => ({ ...entry, ...(barriers.length ? { barriers } : {}) }));
  const queue = settleBarriers([...remaining, ...deliveries, ...(pending ? [pending] : [])], now);
  return { ...run, queue, completed: [...run.completed, node.id], nextAt: nextWake(queue, now) };
}
