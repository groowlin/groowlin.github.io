// Renderer-owned sets shared by Home hover previews and case header metrics.
export const HOME_METRIC_LABELS: Record<string, readonly string[]> = {
  portfoliocase: ["ER", "FA", "CD"],
  globus: ["CR", "RR D30", "NPS"],
  medicine: ["CR", "CSAT", "AOV"],
  familia: ["CR", "RR D30"],
  goldenapple: ["CR", "RR D30"],
  zvuk: ["RR D7", "CR", "NU"],
  vk: ["TCT"]
};

export const WORK_METRIC_DESCRIPTIONS: Record<string, string> = {
  LTV: "Lifetime Value",
  CR: "Conversion Rate",
  "RR D7": "Retention Rate — Day 7",
  "RR D30": "Retention Rate — Day 30",
  NU: "New Users",
  CSAT: "Customer Satisfaction Score",
  AOV: "Average Order Value",
  NPS: "Net Promoter Score",
  TCT: "Task Completion Time",
  ER: "Engagement Rate",
  FA: "Feature Adoption",
  CD: "Content Depth"
};

export function getWorkMetricDescription(metric: string): string {
  return WORK_METRIC_DESCRIPTIONS[metric] ?? metric;
}
