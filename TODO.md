# To do

## Automation building blocks first

Architecture notes from the n8n reference: [automation-engine-design.md](docs/automation-engine-design.md).

- [ ] Redesign workflow runs around a general workspace-scoped context, not a mandatory lead or single campaign. Support structured values and collections passed between nodes; a lead can be supplied when a trigger or action needs one.
- [ ] Let nodes retrieve and combine leads, calls, outcomes and metrics across user-selected campaigns. Support scheduled reports to a specified recipient, including monthly reports spanning multiple campaigns.
- [ ] Preserve existing lead-triggered workflows and isolate workspace data when upgrading stored workflows and execution state.
- [ ] Build and verify the reusable scheduling trigger and workflow nodes below before creating templates. Nodes must be configurable and connectable in the automation canvas, with their state and execution handled by the existing automation engine.
- [ ] Build and test the Apify connection, local-business scraping node, and lead import/deduplication node as independent building blocks.
- [x] Build and test the Drip node as a general workflow node that can pace items for following actions.
- [ ] Create templates only after their triggers and nodes are complete and tested.

## Scheduled lead gathering and automation

- [x] Add a scheduled automation trigger with daily/weekly controls, a time zone, and optional cron expressions.
- [x] Let scheduled triggers start workflows without requiring an existing lead; keep them off until configured and enabled.
- [x] Add an Apify connection in Settings. Store each workspace's API token encrypted on the server and never expose it in client responses or logs.
- [ ] Add a configurable local-business scraping node using an Apify Google Maps Actor. Configure business type, search area, result limit, destination campaign, and per-run spending limit; show expected provider costs and run status.
- [ ] Import resulting leads directly into the selected campaign and reuse the existing CSV import's phone-based deduplication and do-not-call checks. Consider place IDs, websites and names for candidates without matching phone numbers; avoid automatically merging ambiguous matches.
- [ ] Support CSV output or import in the workflow where useful; report added, skipped, duplicate and failed rows.
- [ ] Make scheduled runs reliable across restarts and multiple server instances; avoid duplicate paid runs and surface uncertain outcomes for review. Provide pause, run history and clear errors.
- [ ] Explore reusable provider/API connections and automation actions in Settings so other services can be integrated later. Define permissions and credential handling per workspace.

## Drip automation

- [x] Add a reusable Drip node to the automation canvas to pace items into subsequent steps.
- [x] Let users set the number of recipients per batch and a fixed or randomized interval.
- [ ] Once the underlying nodes work, add an SMS drip template with configurable recipients, message, batch size and timing. Keep it off until the user configures and enables it.
- [ ] Persist queue and timing across restarts, prevent duplicate sends across workers, and provide progress, pause, resume, and failure feedback. Respect existing suppression and opt-out settings before each send.

## Provider referrals

- [ ] Research current referral or affiliate programs for Apify, Twilio, AI providers, and other services linked from Open Dialer. Verify eligibility, terms, availability and payouts before recommending any program.
- [ ] If a program is adopted, keep provider recommendations useful on their own merits, disclose referral relationships clearly, and let links be updated without exposing account credentials.
