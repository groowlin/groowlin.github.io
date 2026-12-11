import Link from "next/link";
import { MediaPlaceholderView } from "@/components/media/MediaPlaceholder";
import { getHomeShowcaseConfigContent } from "@/lib/content/site.server";
import { getHomeWorkEntries, getWorkFirstImage } from "@/lib/content/work.server";
import { HOME_METRIC_LABELS } from "@/lib/content/work-metric-labels";
import previewStyles from "@/components/home/home-showcase.module.css";
import readingStyles from "@/components/sections/work-short-summary-toggle.module.css";
import styles from "@/components/sections/work-next-case.module.css";

export async function WorkNextCase({ slug }: { slug: string }) {
  const [config, entries] = await Promise.all([getHomeShowcaseConfigContent(), getHomeWorkEntries()]);
  const entryByHref = new Map(entries.map((entry) => [entry.href, entry]));
  const orderedHrefs = [...new Set(config.tabs.flatMap((tab) =>
    tab.sections.flatMap((section) => section.slugs.map((item) => `/work/${item}`))
  ))].filter((href) => entryByHref.has(href));

  if (orderedHrefs.length < 2) return null;

  const currentIndex = orderedHrefs.indexOf(`/work/${slug}`);
  const nextHref = orderedHrefs[(currentIndex + 1) % orderedHrefs.length];
  if (!nextHref) return null;
  const next = entryByHref.get(nextHref);
  if (!next || next.href === `/work/${slug}`) return null;

  const nextSlug = next.href.slice("/work/".length);
  const mobilePreview = await getWorkFirstImage(nextSlug) ?? next.preview;
  const mobileRatio = mobilePreview.intrinsicWidth && mobilePreview.intrinsicHeight
    ? `${mobilePreview.intrinsicWidth} / ${mobilePreview.intrinsicHeight}`
    : mobilePreview.aspectRatio ?? next.preview.aspectRatio;
  const metrics = HOME_METRIC_LABELS[nextSlug] ?? [];
  const [width, height] = next.preview.aspectRatio.split("/").map(Number);
  const portrait = (next.preview.intrinsicWidth && next.preview.intrinsicHeight)
    ? next.preview.intrinsicHeight > next.preview.intrinsicWidth
    : height > width;

  return (
    <section className={styles.section} aria-label="Читать ещё">
      <div data-page-reveal="" className={readingStyles.detailedDivider}>Читать ещё</div>
      <Link data-page-reveal="" href={next.href} className={[styles.card, portrait && styles.portraitCard].filter(Boolean).join(" ")} aria-label={`Читать следующий кейс: ${next.previewTitle ?? next.label}`}>
      <div className={[styles.preview, portrait && styles.portrait].filter(Boolean).join(" ")}>
        {next.preview.src ? (
          <div className={[styles.mediaFrame, styles.desktopMedia].join(" ")}>
            <MediaPlaceholderView media={next.preview} variant="homePreview" frame="square" fit="contain" className={previewStyles.previewCard} />
          </div>
        ) : null}
        {mobilePreview.src ? (
          <div className={[styles.mediaFrame, styles.mobileMedia].join(" ")} style={{ aspectRatio: mobileRatio }}>
            <MediaPlaceholderView media={mobilePreview} variant="work" frame="intrinsic" fit="fill" showCaption={false} className={previewStyles.previewCard} />
          </div>
        ) : null}
        <div className={styles.caption}>
          <h3 className={previewStyles.previewTitle}>{next.previewTitle ?? next.label}</h3>
          {next.previewCaption ? <p className={previewStyles.previewDescription}>{next.previewCaption}</p> : null}
          {metrics.length ? (
            <ul className={previewStyles.previewMetrics} aria-label="Метрики кейса">
              {metrics.map((metric) => (
                <li className={previewStyles.previewMetric} key={metric}>
                  <span className={previewStyles.metricGrowthIcon} aria-hidden="true" />
                  {metric}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      </Link>
    </section>
  );
}
