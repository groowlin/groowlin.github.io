import { z } from "zod";

export const mediaKindSchema = z.enum(["image", "video", "gif"]);
const internalPathSchema = z
  .string()
  .min(1)
  .refine((value) => value.startsWith("/") && !value.startsWith("//"), {
    message: "Expected an internal path that starts with '/'"
  });
const internalSvgPathSchema = internalPathSchema.refine(
  (value) => value.toLowerCase().endsWith(".svg"),
  { message: "Expected an internal SVG path that ends with '.svg'" }
);
const workSlugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
  message: "Expected a lowercase work slug"
});

export const homePreviewSchema = z.object({
  kind: mediaKindSchema,
  src: z.string().optional(),
  placeholderToken: z.string().optional(),
  aspectRatio: z.string().min(1),
  centered: z.boolean().optional()
});

const mediaPlaceholderSchema = z.object({
  kind: mediaKindSchema,
  src: z.string().optional(),
  aspectRatio: z.string().min(1).optional(),
  caption: z.string().optional(),
  placeholderToken: z.string().optional()
});

export const homeFrontmatterSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().min(1).optional(),
  itemStickers: z.record(workSlugSchema, z.array(internalSvgPathSchema).min(1)).optional(),
  gameItems: z.record(workSlugSchema, z.object({ label: z.string().min(1), subtitle: z.string().min(1) })).optional(),
  plannedItems: z.record(workSlugSchema, z.object({
    label: z.string().min(1),
    subtitle: z.string().min(1),
    statusLabel: z.string().min(1)
  })).optional(),
  seo: z.object({
    siteUrl: z.string().url(),
    siteName: z.string().min(1),
    defaultTitle: z.string().min(1),
    defaultDescription: z.string().min(1),
    defaultOgImage: z.string().optional(),
    faviconUrl: z.string().optional(),
    robotsIndexByDefault: z.boolean().default(true)
  })
});

export const linkPreviewFrontmatterSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  url: z.string().min(1),
  type: z.enum(["website", "article"]).default("website"),
  image: z.string().optional()
});

export const topCardFrontmatterSchema = z.object({
  photo: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().min(1),
  link: internalPathSchema,
  icon1: z.string().optional(),
  icon2: z.string().optional(),
  icon3: z.string().optional(),
  icon4: z.string().optional()
});

export const staticPageFrontmatterSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  canonical: z.string().min(1)
});

export const notFoundPageFrontmatterSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().min(1),
  description: z.string().min(1),
  canonical: z.string().min(1),
  ogImage: z.string().optional(),
  ogType: z.enum(["article", "website"]).optional()
});

export const workFrontmatterSchema = z.object({
  slug: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().min(1),
  status: z.enum(["published", "hidden"]),
  preview: homePreviewSchema,
  homeDisplay: z.object({
    title: z.string().trim().min(1),
    product: z.string().trim().min(1),
    primaryMetric: z.string().trim().min(1)
  }).optional(),
  previewTitle: z.string().trim().min(1).optional(),
  previewCaption: z.string().trim().min(1).optional(),
  shortSummary: z
    .object({
      paragraphs: z.array(z.string().min(1)).min(1).max(4),
      media: z.array(mediaPlaceholderSchema).optional()
    })
    .optional(),
  description: z.string().min(1),
  canonical: z.string().min(1),
  ogImage: z.string().optional(),
  ogType: z.enum(["article", "website"]).optional()
});
