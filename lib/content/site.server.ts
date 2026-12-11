import "server-only";

import path from "node:path";
import { cache } from "react";
import {
  homeFrontmatterSchema,
  linkPreviewFrontmatterSchema,
  notFoundPageFrontmatterSchema,
  staticPageFrontmatterSchema,
  topCardFrontmatterSchema
} from "@/lib/content/schemas";
import { getContentDir, parseMdxFrontmatter, renderMdx } from "@/lib/content/mdx.server";
import type {
  HomeSectionConfig,
  HomeShowcaseConfig,
  HomeTabConfig,
  LinkPreviewMetadata,
  NotFoundPageContent,
  SiteMetadataSettings,
  StaticPageContent,
  StaticPageKey,
  TopCardContent,
  TopCardVariant
} from "@/lib/content/types";

const SITE_HOME_FILE = getContentDir("site", "home.mdx");
const SITE_LINK_PREVIEW_FILE = getContentDir("site", "link-preview.mdx");
const PAGES_DIR = getContentDir("pages");
const NOT_FOUND_PAGE_FILE = getContentDir("pages", "not-found.mdx");
const TOP_CARD_FILE_BY_VARIANT: Record<TopCardVariant, string> = {
  "to-profile": "top-card-to-profile.mdx",
  "to-home": "top-card-to-home.mdx",
  default: "top-card-default.mdx"
};
const HOME_SECTION_SPLIT_RE = /\n\s*---\s*\n/g;
const HOME_TAB_TITLE_RE = /^##\s+(.+)$/;
const HOME_SECTION_TITLE_RE = /^###\s+(.+)$/;
const HOME_SECTION_ITEM_RE = /^-\s+(.+)$/;
const HOME_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const loadHomeSource = cache(async () => {
  return parseMdxFrontmatter(SITE_HOME_FILE, homeFrontmatterSchema);
});

const loadLinkPreviewSource = cache(async () => {
  return parseMdxFrontmatter(SITE_LINK_PREVIEW_FILE, linkPreviewFrontmatterSchema);
});

export async function getSiteMetadataSettingsContent(): Promise<SiteMetadataSettings> {
  const { frontmatter: home } = await loadHomeSource();
  return home.seo;
}

export async function getLinkPreviewMetadataContent(): Promise<LinkPreviewMetadata> {
  const { frontmatter } = await loadLinkPreviewSource();
  return {
    title: frontmatter.title,
    description: frontmatter.description,
    url: frontmatter.url,
    type: frontmatter.type,
    image: frontmatter.image
  };
}

function normalizeHomeSlug(value: string): string | null {
  let candidate = value.trim();

  if (!candidate) {
    return null;
  }

  const markdownLinkMatch = candidate.match(/^\[[^\]]+\]\(([^)]+)\)$/);
  if (markdownLinkMatch?.[1]) {
    candidate = markdownLinkMatch[1].trim();
  }

  if (candidate.startsWith("`") && candidate.endsWith("`") && candidate.length > 2) {
    candidate = candidate.slice(1, -1).trim();
  }

  if (candidate.startsWith("/work/")) {
    candidate = candidate.slice("/work/".length);
  }

  if (candidate.startsWith("/")) {
    return null;
  }

  const normalized = candidate.split(/[?#]/, 1)[0]?.trim() ?? "";
  return HOME_SLUG_RE.test(normalized) ? normalized : null;
}

function parseHomeTabSections(lines: string[]): HomeSectionConfig[] {
  const sections: HomeSectionConfig[] = [];
  let currentSection: HomeSectionConfig = { slugs: [] };

  const commitSection = () => {
    if (currentSection.slugs.length > 0) {
      sections.push(currentSection);
    }
  };

  for (const line of lines) {
    const maybeTitle = line.match(HOME_SECTION_TITLE_RE);
    if (maybeTitle?.[1]) {
      commitSection();
      currentSection = { title: maybeTitle[1].trim(), slugs: [] };
      continue;
    }

    const itemMatch = line.match(HOME_SECTION_ITEM_RE);
    if (!itemMatch?.[1]) {
      continue;
    }

    const slug = normalizeHomeSlug(itemMatch[1]);
    if (slug) {
      currentSection.slugs.push(slug);
    }
  }

  commitSection();
  return sections;
}

function parseHomeBodyTabs(body: string): HomeTabConfig[] {
  const normalizedBody = body.replace(/\r\n/g, "\n").trim();

  if (!normalizedBody) {
    return [];
  }

  return normalizedBody
    .split(HOME_SECTION_SPLIT_RE)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk): HomeTabConfig | null => {
      const lines = chunk
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      if (lines.length === 0) {
        return null;
      }

      const maybeTitle = lines[0]?.match(HOME_TAB_TITLE_RE);
      const title = maybeTitle?.[1]?.trim();
      if (!title) {
        return null;
      }

      const sections = parseHomeTabSections(lines.slice(1));
      return sections.length > 0 ? { title, sections } : null;
    })
    .filter((tab): tab is HomeTabConfig => tab !== null);
}

export async function getHomeShowcaseConfigContent(): Promise<HomeShowcaseConfig> {
  const { frontmatter, body } = await loadHomeSource();
  const tabs = parseHomeBodyTabs(body);
  const bodySlugs = new Set(
    tabs.flatMap((tab) => tab.sections.flatMap((section) => section.slugs))
  );

  for (const slug of Object.keys(frontmatter.itemStickers ?? {})) {
    if (!bodySlugs.has(slug)) {
      throw new Error(
        `Home itemStickers references slug "${slug}" that is not listed in content/site/home.mdx body`
      );
    }
  }

  for (const slug of Object.keys(frontmatter.gameItems ?? {})) {
    if (!bodySlugs.has(slug)) {
      throw new Error(`Home gameItems references slug "${slug}" that is not listed in content/site/home.mdx body`);
    }
  }

  for (const slug of Object.keys(frontmatter.plannedItems ?? {})) {
    if (!bodySlugs.has(slug)) {
      throw new Error(`Home plannedItems references slug "${slug}" that is not listed in content/site/home.mdx body`);
    }
    if (frontmatter.gameItems?.[slug]) {
      throw new Error(`Home slug "${slug}" cannot be both a game and a planned item`);
    }
  }

  return {
    title: frontmatter.title,
    subtitle: frontmatter.subtitle,
    itemStickers: frontmatter.itemStickers,
    gameItems: frontmatter.gameItems,
    plannedItems: frontmatter.plannedItems,
    tabs
  };
}

const loadTopCardContent = cache(async (variant: TopCardVariant): Promise<TopCardContent> => {
  const fileName = TOP_CARD_FILE_BY_VARIANT[variant];
  const filePath = getContentDir("site", fileName);

  try {
    const { frontmatter } = await parseMdxFrontmatter(filePath, topCardFrontmatterSchema);

    return {
      variant,
      photo: frontmatter.photo,
      title: frontmatter.title,
      subtitle: frontmatter.subtitle,
      link: frontmatter.link,
      icons: [frontmatter.icon1, frontmatter.icon2, frontmatter.icon3, frontmatter.icon4].filter(
        (value): value is string => Boolean(value)
      )
    };
  } catch (error) {
    if (variant === "default") {
      throw error;
    }
    return loadTopCardContent("default");
  }
});

export async function getTopCardContent(variant: TopCardVariant): Promise<TopCardContent> {
  return loadTopCardContent(variant);
}

const loadStaticPage = cache(async (key: StaticPageKey): Promise<StaticPageContent> => {
  const filePath = path.join(PAGES_DIR, `${key}.mdx`);
  const { frontmatter, body } = await parseMdxFrontmatter(filePath, staticPageFrontmatterSchema);

  return {
    key,
    meta: {
      title: frontmatter.title,
      description: frontmatter.description,
      canonical: frontmatter.canonical
    },
    content: renderMdx(body)
  };
});

export async function getStaticPageContent(key: StaticPageKey) {
  return loadStaticPage(key);
}

const loadNotFoundPage = cache(async (): Promise<NotFoundPageContent> => {
  const { frontmatter, body } = await parseMdxFrontmatter(NOT_FOUND_PAGE_FILE, notFoundPageFrontmatterSchema);

  return {
    meta: {
      title: frontmatter.title,
      description: frontmatter.description,
      canonical: frontmatter.canonical,
      ogImage: frontmatter.ogImage,
      ogType: frontmatter.ogType ?? "website"
    },
    summary: {
      title: frontmatter.title,
      subtitle: frontmatter.subtitle
    },
    content: renderMdx(body, "work")
  };
});

export async function getNotFoundPageContent(): Promise<NotFoundPageContent> {
  return loadNotFoundPage();
}
