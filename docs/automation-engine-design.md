# Automation engine: n8n reference

Reference reviewed: n8n master commit `3f616c8`, available locally at `Y:\Git\n8n-workflow-reference`. This is an architecture reference, not a copy of n8n source. Its repository's Sustainable Use License and separate enterprise terms require review before reusing code.

## Observations

- `packages/core/src/execution-engine/workflow-execute.ts` initializes a run with an execution stack and a default empty JSON item; it does not require a lead to start. It also tracks waiting work and execution results.
- `packages/workflow/src/interfaces.ts` defines execution items with JSON data, optional binary data, and metadata. Nodes exchange items rather than assuming the run represents one lead.
- `packages/nodes-base/nodes/Schedule` implements a schedule trigger and tests time zones and cron expressions. Set and HTTP Request are separate nodes under `packages/nodes-base/nodes`.

## Direction for Open Dialer

1. Define a workspace-scoped run independent of any lead, with an execution ID, trigger metadata, node inputs/outputs, status and errors. A lead or campaigns can be part of the data, but are not mandatory.
2. Represent node data as collections of structured JSON items. Preserve data types and branch outputs across waits and restarts; support references to earlier node outputs.
3. Define a registry for configurable trigger and action nodes, their input/output ports, validation and execution. Use the existing canvas as the editor.
4. Adapt existing lead-based triggers and actions through a compatibility layer. Require a lead only for actions that need one; allow workspace and multi-campaign nodes to run independently.
5. Add schedule and manual triggers; input-setting, filter/branch, campaign query, report, and email nodes; then Apify, deduplication, campaign import and Drip nodes. Enable credentials per workspace and keep external effects behind durable job ownership and explicit failure states.
6. Test no-lead runs, structured data, branching/merging, multiple campaigns, schedules and time zones, restarts, multi-worker concurrency and provider failures before adding optional editable templates.

Do not automatically retry an external action whose result is uncertain. Clearly surface that state for review to avoid duplicate paid runs or sends.

## App actions and shared rules

Open Dialer already has authenticated routes for adding and importing leads, updating lead stages and maintaining the do-not-call list. Automation nodes should call shared server-side operations, not make HTTP requests to their own server or store user session credentials. Extract and test those operations before introducing nodes that modify data, and carry workspace and actor permissions through each run.

CSV import and the manual workflow import node now share the same batch import operation, including normalized-phone deduplication and suppression. Manual lead creation also checks both. Other mutation paths still need review. Run history must distinguish completed operations, failures and external outcomes that cannot be confirmed.
