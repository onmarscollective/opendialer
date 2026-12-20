import type { Automation, AutomationStep } from "./automation-export";

type Template = { id: string; name: string; detail: string; trigger: "manual" | "schedule"; steps: AutomationStep[] };

export const automationTemplates: Template[] = [
  {
    id: "apify-leads", name: "Find local business leads",
    detail: "On a schedule, run an Apify Actor and import its results into a campaign.", trigger: "schedule",
    steps: [
      { type: "set", json: "{}" },
      { type: "apify", actor: "", maxItems: 100, maxTotalChargeUsd: 1 },
      { type: "map_fields", json: '{"name":"title","company":"title","phone":"phoneNumber"}' },
      { type: "import_leads", campaign: "" },
    ],
  },
  {
    id: "drip-sms", name: "Send texts gradually",
    detail: "Choose campaign leads and send texts in paced batches when you run it.", trigger: "manual",
    steps: [
      { type: "set", json: '{"campaigns":[]}' },
      { type: "get_leads", campaignsField: "campaigns" },
      { type: "drip", batchSize: 1, minMinutes: 5, maxMinutes: 10 },
      { type: "send_text", text: "" },
    ],
  },
  {
    id: "campaign-report", name: "Email a campaign report",
    detail: "Email a current pipeline summary for selected campaigns on a schedule.", trigger: "schedule",
    steps: [
      { type: "set", json: '{"campaigns":[]}' },
      { type: "campaign_report", campaignsField: "campaigns" },
      { type: "collect" },
      { type: "send_email", to: "", subject: "Campaign report", body: "{{json}}" },
    ],
  },
];

export function createAutomationFromTemplate(template: Template, id: string, timezone: string): Automation {
  const nodes = [
    { id: "trigger", step: null, x: 0, y: 0 },
    ...template.steps.map((step, index) => ({ id: `step_${index + 1}`, step: { ...step }, x: (index + 1) * 300, y: 0 })),
  ];
  return {
    id, name: template.name, on: false, trigger: template.trigger, campaigns: [], nodes,
    edges: nodes.slice(1).map((node, index) => ({ from: nodes[index].id, port: "out", to: node.id })),
    ...(template.trigger === "schedule" ? { schedule: { cron: "0 8 * * *", timezone } } : {}),
  };
}
