import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Server integration tests run in isolated working directories.
const root = fileURLToPath(new URL('../', import.meta.url));
export function copyServerModules(dir) {
  for (const file of ['workflow-engine.mjs', 'workflow-nodes.mjs', 'workflow-reports.mjs', 'workflow-durable.mjs', 'workflow-drip.mjs', 'workflow-sms.mjs', 'apify-client.mjs', 'apify-job.mjs', 'posthog-diagnostics.mjs']) copyFileSync(join(root, file), join(dir, file));
}
