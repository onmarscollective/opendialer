// Pure transitions only. The worker MUST persist each result under its per-run
// lock and verify ownership before performing the next action. A worker must
// perform opt-out and permission checks immediately before preparing a send.
// Never invoke Twilio while holding a database transaction or an app-wide lock.
const validId = (value) => typeof value === 'string' && /^[\w-]{1,100}$/.test(value);

export function prepareSmsAttempt(current, { attemptId, nodeId, leadId, to, text }) {
  if (current != null) throw new Error('A text attempt already exists; do not send it again.');
  if (!validId(attemptId) || !validId(nodeId) || !validId(leadId) || typeof to !== 'string' || !/^\+[1-9]\d{6,14}$/.test(to) || typeof text !== 'string' || !text.trim() || text.length > 1600) throw new Error('Invalid text attempt.');
  // This state is committed BEFORE the provider request. A crash or a lost
  // response is therefore ambiguous and must never cause an automatic retry.
  return { phase: 'uncertain', attemptId, nodeId, leadId, to, text };
}

export function confirmSmsSubmitted(current, attemptId, sid) {
  if (!current || current.phase !== 'uncertain' || current.attemptId !== attemptId) throw new Error('Text attempt ownership changed.');
  if (typeof sid !== 'string' || !/^SM[0-9a-fA-F]{32}$/.test(sid)) throw new Error('A valid provider message ID is required.');
  return { ...current, phase: 'submitted', sid };
}

// Operator can explicitly skip an ambiguous attempt or mark it submitted
// after checking Twilio. Neither decision ever sends a message.
export function resolveSmsAttempt(current, attemptId, decision, sid) {
  if (!current || current.phase !== 'uncertain' || current.attemptId !== attemptId) throw new Error('Text attempt no longer needs review.');
  if (decision === 'submitted') return confirmSmsSubmitted(current, attemptId, sid);
  if (decision === 'skip') return { ...current, phase: 'skipped' };
  throw new Error('Choose submitted or skip.');
}

// Completion and advancing the workflow queue must be saved in the same atomic
// checkpoint. Do not clear the attempt before that checkpoint succeeds.
export function finishSmsAttempt(current, attemptId) {
  if (!current || current.attemptId !== attemptId || !['submitted', 'skipped'].includes(current.phase)) throw new Error('Text attempt is not ready to continue.');
  return { phase: 'finished', attemptId, nodeId: current.nodeId, leadId: current.leadId, result: current.phase, ...(current.sid ? { sid: current.sid } : {}) };
}
