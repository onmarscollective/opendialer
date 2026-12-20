// What's planned for Open Dialer, shown in Settings → Roadmap. Edit this list as plans change; finished items come off.
// Sources: the owner's requests and the open to-dos in the workspace's CONTEXT.md (2026-11-28).
export type RoadmapItem = { title: string; detail: string; undecided?: boolean };
export const roadmap: { stage: string; note: string; items: RoadmapItem[] }[] = [
  {
    stage: "Up next",
    note: "Improvements being considered for upcoming work.",
    items: [
      { title: "Keep a note history", detail: "Each call's note is added to the lead's history instead of replacing the lead's note." },
      { title: "Choose the stage when logging a call", detail: "Today the outcome moves the lead to a stage on its own. Let the outcome dialog override it." },
      { title: "Set a follow-up date from the call card", detail: "Pick a date on the lead without having to log a call first." },
      { title: "Remove numbers from Do not call", detail: "A list of blocked numbers in Settings, with a way to take one off." },
    ],
  },
  {
    stage: "Planned",
    note: "Other improvements on the roadmap.",
    items: [
      { title: "Scheduled lead gathering", detail: "Run automations on a schedule, gather local businesses through Apify, check for duplicates, and add leads to a campaign." },
      { title: "Drip node", detail: "Pace contacts through workflow steps with fixed or randomized intervals, and offer a configurable SMS drip template." },
      { title: "Provider referral programs", detail: "Explore referral programs for services used with Open Dialer, including Apify, Twilio and AI providers." },
      { title: "Text attachments and opt-outs", detail: "Improve support for message attachments and opt-out handling in Unibox." },
      { title: "More email options", detail: "Explore additional email providers and broader inbox support.", undecided: true },
      { title: "Reply summaries and sorting", detail: "Explore summaries and ways to sort replies by interest or opt-out intent." },
      { title: "WhatsApp, then Facebook and Instagram", detail: "WhatsApp goes through Twilio like texts. Meta's messages need a Meta business app and approval." },
      { title: "Custom accent colors", detail: "Choose an accent with a live preview and reset to the theme default. Generate readable shades for light and dark themes while keeping status colors distinct." },
      { title: "Several phone numbers per lead", detail: "A switchboard and a direct line on one lead; duplicates matched by more than the phone number." },
      { title: "Calling hours you set", detail: "Today a lead's hours are fixed at 8 AM to 9 PM their time." },
      { title: "Your own outcomes and stages", detail: "The outcome and pipeline stage lists are fixed today." },
      { title: "Won and Lost leads back in the queue", detail: "A way to call a closed lead again." },
      { title: "Short versions of long script facts", detail: "A short line per lead for a long {{fact}}, the way you'd say it on a call." },
    ],
  },
  {
    stage: "Ideas for later",
    note: "Ideas to revisit as Open Dialer grows.",
    items: [
      { title: "Improve Smart variables (Alpha)", detail: "Rethink where and how rules are edited; support changing whole script lines as well as values, and make sources easy to distinguish, such as color-coding CSV and built-in variables." },
      { title: "Customizable call widgets", detail: "Add widget settings so callers can choose, size and arrange widgets in the call workspace." },
      { title: "Android mobile app", detail: "Explore a mobile-friendly Open Dialer for Android, including an installable APK and a calling experience designed for phones." },
      { title: "Phone providers besides Twilio", detail: "SIP and other number providers." },
      { title: "Call volume leveler", detail: "Taken out because it silenced calls; rebuild it another way or drop it.", undecided: true },
    ],
  },
];
