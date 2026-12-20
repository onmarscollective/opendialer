import { randomInt } from 'node:crypto';

// These functions are deliberately pure transitions. Persist the returned state
// atomically with downstream deliveries under the run's worker lock.
export function createDripState(items, options, now = Date.now()) {
  const { batchSize, minMinutes, maxMinutes } = options || {};
  if (!Array.isArray(items) || items.length > 1000 || items.some((item) => !item || typeof item !== 'object' || Array.isArray(item))) throw new Error('Drip needs a list of at most 1,000 items.');
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 1000) throw new Error('Batch size must be between 1 and 1,000.');
  if (!Number.isInteger(minMinutes) || !Number.isInteger(maxMinutes) || minMinutes < 1 || maxMinutes < minMinutes || maxMinutes > 10080) throw new Error('Choose an interval from 1 to 10,080 minutes.');
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('Invalid start time.');
  return { items: JSON.parse(JSON.stringify(items)), offset: 0, batchSize, minMinutes, maxMinutes, nextAt: now };
}

// A caller must never persist `next` without also persisting the delivery.
// External sends require their own uncertain-delivery handling, not a retry.
export function takeDripBatch(state, now = Date.now(), choose = randomInt) {
  if (!state || !Array.isArray(state.items) || !Number.isInteger(state.offset) || state.offset < 0 || state.offset > state.items.length || !Number.isInteger(state.batchSize) || state.batchSize < 1 || state.batchSize > 1000 || !Number.isInteger(state.minMinutes) || !Number.isInteger(state.maxMinutes) || state.minMinutes < 1 || state.maxMinutes < state.minMinutes || state.maxMinutes > 10080 || !Number.isSafeInteger(state.nextAt) || !Number.isSafeInteger(now)) throw new Error('Invalid Drip state.');
  if (state.offset >= state.items.length || now < state.nextAt) return { items: [], next: state, done: state.offset >= state.items.length };
  const offset = Math.min(state.offset + state.batchSize, state.items.length);
  const items = JSON.parse(JSON.stringify(state.items.slice(state.offset, offset)));
  const done = offset === state.items.length;
  const minutes = done ? 0 : choose(state.minMinutes, state.maxMinutes + 1);
  if (!Number.isInteger(minutes) || (!done && (minutes < state.minMinutes || minutes > state.maxMinutes))) throw new Error('Invalid random interval.');
  return { items, next: { ...state, offset, nextAt: done ? now : now + minutes * 60000 }, done };
}
