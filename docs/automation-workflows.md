# Data workflows

In **Automations**, choose **New automation**, then select **Manual trigger** or **Schedule**. These workflows start without a lead or campaign. Add nodes using the plus on a node and connect their outputs on the canvas. A scheduled workflow starts off; set its time zone and turn it on when it is ready.

You can also start from a template: **Find local business leads**, **Send texts gradually**, or **Email a campaign report**. Selecting one creates an independent, editable workflow. Open each node and supply the Actor inputs, campaigns, message, or recipient it needs before running or enabling it. The scheduled templates start turned off. The lead template's field mapping is an example; adjust it for your chosen Actor's output. SMS, email, and Apify use connected providers and can incur charges.

## Gather leads with Apify

1. In **Settings → Apify**, save the workspace's API token. The token is encrypted and is not returned to the browser. Saving it does not verify it with Apify.
2. Add **Set values** and enter the input fields required by your chosen Actor. Text, numbers, and booleans can be added in the editor; use JSON for lists and nested objects. Refer to that Actor's input documentation for its field names.
3. Add **Run Apify Actor** with its ID (`owner~actor-name`), item limit, and maximum run charge. Apify's pricing and account terms still apply.
4. Add **Map fields** to map the Actor's output fields to Open Dialer fields such as `name`, `company`, and `phone`, followed by **Import leads** and a destination campaign. Import checks normalized phone numbers, tags existing matches, and respects the workspace's Do Not Call list. Items without a usable phone number are skipped.

## Pace work and create reports

**Drip** releases items in batches. Set equal minimum and maximum delays for a fixed interval, or different values for a random interval. The next batch waits for the previous batch's downstream work to finish, then waits for its delay. Runs can be paused, resumed, or stopped from the automation editor. Pausing preserves the remaining delay.

For a report, use **Set values** to provide a `campaigns` list, then **Campaign report**. It returns current lead, pipeline-stage, and Do Not Call counts for each selected campaign. **Collect items** groups a batch so **Send email** can include it in one message using `{{json}}`. The report is a current-state snapshot; it does not calculate historical revenue or calls.

Text actions require existing lead IDs and a configured Twilio connection. They check suppression immediately before sending. A received STOP adds the number to the workspace's Do Not Call list. Confirmed text submissions appear in Unibox.

## Run status and recovery

The editor shows recent runs and their status. If an Apify start, email, or text cannot be confirmed, the run is marked **uncertain** and is not automatically sent again. Check the provider and ensure the previous server request has stopped before reviewing it. Stopping an Open Dialer run does not cancel a provider request or an Apify Actor that has already started.

When a server returns after downtime, one overdue scheduled run starts; earlier missed occurrences are not replayed. Turning a schedule off prevents future starts but does not stop runs already in progress.
