import type { Metadata } from "next";
import { WorkCaseAnalyticsTracker } from "@/components/analytics/WorkCaseAnalyticsTracker";
import { notFound } from "next/navigation";
import { WorkArticle } from "@/components/sections/WorkArticle";
import { WorkNextCase } from "@/components/sections/WorkNextCase";
import { WorkCaseMetrics } from "@/components/sections/WorkCaseMetrics";
import { PortfolioMotionDemo } from "@/components/sections/PortfolioMotionDemo";
import { WorkShortSummaryProvider } from "@/components/sections/WorkShortSummaryToggle";
// import { WorkShortSummaryButton } from "@/components/sections/WorkShortSummaryToggle";
import { SiteShell } from "@/components/shell/SiteShell";
import { getWorkCase, getWorkSlugs } from "@/lib/content/work.server";
import styles from "@/app/page-content.module.css";

interface WorkPageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export async function generateStaticParams() {
  const slugs = await getWorkSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: WorkPageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = await getWorkCase(slug);

  if (!entry) {
    return {};
  }

  return {
    description: entry.meta.description,
    alternates: { canonical: entry.canonical }
  };
}

export default async function WorkPage({ params }: WorkPageProps) {
  const { slug } = await params;
  const entry = await getWorkCase(slug);

  if (!entry) {
    notFound();
  }

  return (
    <WorkShortSummaryProvider caseSlug={slug} shortSummary={entry.shortSummary}>
      <WorkCaseAnalyticsTracker slug={slug} title={entry.summary.title} />
      {/* Temporarily hidden in combined reading layout: <WorkShortSummaryButton /> */}
      <SiteShell
        title={entry.summary.title}
        subtitle={entry.summary.subtitle}
        headerAction={<WorkCaseMetrics slug={slug} />}
        subtitleMuted={false}
        subtitleVariant="workMeta"
      >
        <div className={styles.stack}>
          <div>
            <WorkArticle
              content={entry.content}
              shortAfterContent={slug === "portfoliocase" ? <PortfolioMotionDemo /> : undefined}
            />
            <WorkNextCase slug={slug} />
          </div>
        </div>
      </SiteShell>
    </WorkShortSummaryProvider>
  );
}
