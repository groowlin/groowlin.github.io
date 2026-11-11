import { METRIC_ZONE_CONFIG, TASK_CONFIG, type CrisisConfiguration, type MetricId, type MetricZone, type TaskConfiguration, type TaskId } from "./config";
import type { GameMetrics } from "./metrics";
export type DirectiveId = TaskId;
export type RequirementDirection = "increase" | "decrease";
export type RequirementProgress = { id: string; metric?: MetricId; zone?: MetricZone; acceptableZones?: MetricZone[]; direction: RequirementDirection; current: number; target: number; met: boolean; label: string };
export type CorporateDirective = TaskConfiguration & { completed: boolean };
export function createDirectives(): CorporateDirective[] { return TASK_CONFIG.map((directive) => ({ ...directive, modifier: { ...directive.modifier }, completed: false })); }
export type MetricThresholds = { speedNormal: number; speedHigh: number; qualityNormal: number; qualityHigh: number; budgetNormal: number; budgetHigh: number };
export const DEFAULT_METRIC_THRESHOLDS: MetricThresholds = { speedNormal: METRIC_ZONE_CONFIG.speed[1].min, speedHigh: METRIC_ZONE_CONFIG.speed[2].min, qualityNormal: METRIC_ZONE_CONFIG.quality[1].min, qualityHigh: METRIC_ZONE_CONFIG.quality[2].min, budgetNormal: METRIC_ZONE_CONFIG.budget[1].min, budgetHigh: METRIC_ZONE_CONFIG.budget[2].min };
export function zoneThreshold(metric: MetricId, zone: MetricZone, thresholds: MetricThresholds = DEFAULT_METRIC_THRESHOLDS) { if (zone === "low") return 0; return thresholds[`${metric}${zone === "normal" ? "Normal" : "High"}` as keyof MetricThresholds]; }
export function evaluateRequirements(directive: TaskConfiguration | CrisisConfiguration, metrics: GameMetrics, thresholds: MetricThresholds = DEFAULT_METRIC_THRESHOLDS): RequirementProgress[] {
  const result: RequirementProgress[] = [];
  void directive;
  for (const metric of ["speed", "quality", "budget"] as const) { const zone = "high" as const; const target = zoneThreshold(metric, zone, thresholds), current = metrics[metric]; result.push({ id: metric, metric, zone, acceptableZones: [zone], direction: "increase", target, current, met: current >= target, label: `${metric === "speed" ? "Скорость" : metric === "quality" ? "Качество" : "Бюджет"} → ${METRIC_ZONE_CONFIG[metric][2].label}` }); }
  return result;
}
