import { getWorkMetricDescription, HOME_METRIC_LABELS } from "@/lib/content/work-metric-labels";
import styles from "@/components/sections/work-case-metrics.module.css";
import roundButtonStyles from "@/components/navigation/round-button.module.css";

export function WorkCaseMetrics({ slug }: { slug: string }) {
  const metrics = HOME_METRIC_LABELS[slug] ?? [];

  if (metrics.length === 0) {
    return null;
  }

  return (
    <ul className={styles.metrics} aria-label="Метрики кейса" data-page-reveal="">
      {metrics.map((metric, index) => {
        const descriptionId = `work-metric-${slug}-${index}`;

        return (
          <li key={metric}>
            <span className={styles.metric} tabIndex={0} aria-describedby={descriptionId} data-round-button="">
              <span className={styles.metricVisual}>
                <span className={roundButtonStyles.surface} aria-hidden="true" />
                <span className={styles.metricContent}>
                  <span className={styles.metricIcon} aria-hidden="true" />
                  {metric}
                </span>
                <span id={descriptionId} className={styles.description} role="tooltip">
                  {getWorkMetricDescription(metric)}
                </span>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
