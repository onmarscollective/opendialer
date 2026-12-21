# Changelog

## 2.9.2

- Show provider logos in automation templates, the node picker, and the workflow canvas.
- Add Apify token setup instructions and improve spacing around the save button.

## 2.9.1

- Add editable templates for finding leads with Apify, pacing text messages, and emailing campaign reports.
- Expand the automation editor to fill the screen.

## 2.9.0

- Add manual and scheduled data workflows, with configurable nodes for Apify Actors, field mapping, lead imports, pipeline updates and cross-campaign reports.
- Add Drip batching with fixed or randomized delays, pause and resume, and recovery across restarts.
- Add workflow email and text actions, record confirmed messages in Unibox, and suppress numbers that send STOP.
- Store Apify tokens encrypted per workspace and surface uncertain provider requests for review instead of automatically retrying them.

## 2.8.5

- Temporarily hide Calendar while its layout is being improved. Existing connections are preserved.

## 2.8.4

- Fix the dependency lockfile used for clean builds.

## 2.8.3

- Label Calendar as alpha and improve event sizing, overlap and page width.

## 2.8.2

- Make the Wave theme more visible with broader flowing ribbons.

## 2.8.1

- Add an initial weekly Calendar view.

## 2.8.0

- Fix Google Calendar connection on PostgreSQL and preserve pending sign-ins across restarts.
- Add clearer Calendar connection feedback and updated Google Cloud setup instructions.

## 2.7.2

- Animate the Wave theme logo and rename the Hacker theme to Binary.
- Restore the Wave appearance before the app starts to avoid a light-theme flash.

## 2.7.1

- Soften and unify the Liquid Glass sidebar edge across themes.

## 2.7.0

- Add the Wave appearance theme, with slow-moving background ribbons, a navy sidebar, Liquid Glass support and reduced-motion support.

## 2.6.7

- Clarify the workspace loading improvements in Settings → What's new.

## 2.6.6

- Record the sidebar direction for the planned PS3-inspired theme.

## 2.6.5

- Add a PS3-inspired animated theme to the in-app roadmap.

## 2.6.4

- Update the Windows installer release and show recent reliability updates in Settings.
- Keep the README release badge in sync with the latest GitHub release.

## 2.6.3

- Add optional PostHog reporting for sanitized workspace transfer failures.

## 2.6.2

- Compress large workspace responses and retry interrupted downloads during startup and refresh.

## 2.6.1

- Add privacy-conscious diagnostics for interrupted workspace responses.

## 2.6.0

- Add an in-app What's new page and server upgrade guidance.

## 2.5.0

- Coordinate workspace writes and waiting automation runs across server processes, while preserving uncertain deliveries for review.

## 2.4.0

- Preserve waiting automation progress across restarts and let managers review uncertain message sends without resending them automatically.

## 2.3.0

- Reduce workspace refresh transfers by sending changes after the initial load.
- Protect unreadable local workspace files from being replaced with empty data.
- Keep Twilio routing checks from blocking unrelated workspace saves.

## 1.1.0

- Roles: the company role "Owner" is now **Manager**. The install has one **Owner** (the person who set it up), plus optional **Sudo admins** and **Admins**. Existing admins and owners are moved over automatically; nobody loses access.
- Protections: nobody can remove or demote the Owner, a company keeps at least one Manager, Managers can't remove someone who runs the server, and a company that holds an admin can't be deleted.
- Settings has three tabs: General, Account and Admin. Admin (for server admins) lists every company with its Twilio, email, Gmail and AI status, and lets admins add, rename, delete and **open** companies, manage admins and hand over ownership.
- Opening a company lets an admin work inside it as its Manager, with a line at the top and a way back. Incoming calls never ring a visiting admin.
- Admin → Server: set the public address and the Google (Gmail) app in the app instead of `.env`. No restart needed; `.env` values still work as fallbacks.
- Setup wizard: after creating an account (and for every new company), a one-question-at-a-time guide connects Twilio, email, Gmail and AI. It asks whether Open Dialer runs on this computer or a server first. Every step can be skipped; **Run setup again** is in Settings → Setup. Companies that existed before never see it on their own.
- Real page addresses: `/leads`, `/dashboard/<campaign>`, `/settings/general/email` and so on instead of `#leads`. Old `#` links still work.

## 1.0.2

- Email and text composer rebuilt like Gmail: docked window with minimize and full screen, From (Gmail send-as aliases; shown locked with a note when Gmail isn't connected), To with Cc and Bcc, and a formatting bar (font, size, bold, italic, underline, colour, alignment, lists, indent, links). Formatted emails are sent as HTML, cleaned on the server.
- Texts and emails are tagged with the campaign they were sent from; Unibox shows the campaign and the lead's stage on each conversation, and replies keep the tag.
- Unibox shows each lead's face instead of initials.
- Settings → Email has tabs for Gmail, Resend and Outlook (coming soon), with step-by-step setup guides for Google Cloud and Resend.
- New PlayStation theme (blue on white cubes, cube-lit logo). Light is now the default theme; a theme button sits at the bottom of the sidebar, and Settings → Appearance shows a preview of each theme.
- Dark mode has the same background grid as Light.
- Setup page redesigned: progress ring, required and optional steps, finished steps collapse.
- Hover colours fixed so they match every theme.

- Connect Gmail for lead emails, choose a configured send-as address, and view replies to Open Dialer email threads in Unibox. Waiting follow-ups stop after a reply is detected.
- Start automations when a matched lead sends a text, branch on its contents, and see automation-sent texts in Unibox.
- Start and reply to SMS conversations from Unibox.
- Compose texts or emails to the current lead from the in-call bar. Sent texts appear in Unibox.
- Connect incoming call and text webhooks through Twilio and refresh them when the public address changes. Existing application or SIP trunk routing is left untouched, and automatic updates stop if routing is changed elsewhere.
- Group incoming texts into conversations in Unibox, with a sender list and reading pane.

## 0.2.3 (beta)

- Add campaign qualifiers before booking and use their Yes/No answers in automation branches.
- Expand automations with multiple triggers, AI steps, examples and JSON export.
- Receive Twilio SMS in Unibox and match messages to leads where possible.
- Enable incoming calls by default for new settings and attempt to start listening when an owner opens the app.
- Update the call outcome dialog and the campaign and dialer experience.

Incoming calls and SMS require a reachable public HTTPS address and Twilio voice and messaging webhooks configured for the selected number. Existing webhook routing is not changed automatically. Incoming calls require the owner's browser to be open and registered; browser audio may require a user interaction. A temporary tunnel address changes on restart and requires the webhooks to be updated.

Unibox currently shows incoming SMS as individual messages. SMS replies, media attachments and incoming email are not available yet. Incoming calls, messages and scheduled work cannot be received while the server or its public connection is unavailable.
