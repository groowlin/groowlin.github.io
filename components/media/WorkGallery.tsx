"use client";

import { Children, isValidElement, type CSSProperties, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from "framer-motion";
import { useWorkShortSummaryState } from "@/components/sections/WorkShortSummaryToggle";
import { ProgressiveBlur } from "@/components/design-system/ProgressiveBlur";
import { useWorkGalleryAvailability } from "./WorkGalleryAvailability";
import { DEFAULT_LIGHTBOX_CONTEXT_MOTION } from "./lightbox-motion-settings";
import { createPortal } from "react-dom";
import { GalleryLightbox } from "./GalleryLightbox";
import { GalleryLightboxScope, type ScopedGalleryItem } from "./GalleryLightboxScope";
import { getLightboxContext, navigateToLightboxContext, type LightboxContext } from "./lightbox-context";
import styles from "./gallery-lightbox.module.css";

// Read the resolved server-rendered slots, not the currently mounted reading mode.
// No second MDX parser or hidden full article is needed.
interface OverviewItem extends ScopedGalleryItem { sourceGallery: number; sourceIndex: number; }
function collectFullMedia(content: ReactNode): OverviewItem[] {
  const result: OverviewItem[] = [];
  let galleryIndex = 0;
  function visit(nodes: ReactNode) {
    Children.forEach(nodes, (node) => {
      if (!isValidElement<{ children?: ReactNode; items?: ScopedGalleryItem[]; galleryOrigin?: string }>(node)) return;
      const { items, children } = node.props;
      if (node.props.galleryOrigin === "mdx-gallery" && Array.isArray(items)) {
        const sourceGallery = galleryIndex++;
        result.push(...items.map((item, sourceIndex) => ({ ...item, openable: true, sourceGallery, sourceIndex })));
      } else if (children) {
        visit(children);
      }
    });
  }
  visit(content);
  return result;
}

export function WorkGallery({ fullContent, children }: { fullContent: ReactNode; children: ReactNode }) {
  const items = useMemo(() => collectFullMedia(fullContent), [fullContent]);
  const columns = Math.min(3, items.length);
  const caseSlug = useWorkShortSummaryState()?.caseSlug;
  const { register } = useWorkGalleryAvailability();
  useEffect(() => caseSlug ? register(caseSlug, items.length > 0) : undefined, [caseSlug, items.length, register]);
  const reducedMotion = useReducedMotion();
  const sheetControls = useAnimationControls();
  const entryInitialized = useRef(false);
  const mobileHiddenY = useRef(0);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [viewingMedia, setViewingMedia] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [backdropBounds, setBackdropBounds] = useState({ top: 0, bottom: 0, viewportHeight: 0 });
  const backdropLayers = useMemo(() => [
    { blur: 0, start: 0, end: 0.25 },
    { blur: 1, start: 0, end: 0.35 },
    { blur: 2, start: 0.16, end: 0.55 },
    { blur: 4, start: 0.32, end: 0.75 },
    { blur: 8, start: 0.5, end: 1 },
  ].map(({ blur, start, end }) => ({
    blur,
    maskStart: 0,
    maskEnd: 100,
    maskImage: (() => {
      const { top, bottom, viewportHeight } = backdropBounds;
      if (mobile) return top > 120
        ? `linear-gradient(to bottom, transparent ${top * (0.45 + 0.55 * start)}px, #000 ${top * (0.45 + 0.55 * end)}px)`
        : `linear-gradient(${blur === 8 ? "#000, #000" : "transparent, transparent"})`;
      const tail = Math.min(240, Math.max(0, viewportHeight - bottom));
      const clearEdge = viewportHeight - bottom - tail;
      return tail > 0
        ? `linear-gradient(to top, transparent ${clearEdge + tail * start}px, #000 ${clearEdge + tail * end}px)`
        : `linear-gradient(${blur === 8 ? "#000, #000" : "transparent, transparent"})`;
    })(),
  })), [backdropBounds, mobile]);
  const hostRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const focusBeforeOpen = useRef<HTMLElement | null>(null);
  const lastThumbnail = useRef<HTMLElement | null>(null);
  const pendingDestination = useRef<LightboxContext["destination"] | null>(null);
  const sheetGesture = useRef<{ x: number; y: number; atTop: boolean } | null>(null);
  const suppressSheetClick = useRef(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const sync = () => setMobile(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  useLayoutEffect(() => {
    if (!mounted) { entryInitialized.current = false; return; }
    const dialog = dialogRef.current;
    const sheet = dialog?.querySelector<HTMLElement>(`.${styles.overviewSheet}`);
    const panel = dialog?.querySelector<HTMLElement>(`.${styles.overviewPanel}`);
    const grid = panel?.querySelector<HTMLElement>(`.${styles.overviewGrid}`);
    if (!dialog || !sheet || !panel || !grid) return;
    const measure = () => {
      // Three square rows have the same total length as three columns,
      // including their two 2px gaps, plus panel and media-container padding.
      if (mobile) panel.style.setProperty("--overview-min-height", `${grid.clientWidth + 76}px`);
      // Read the resting geometry, independent of the sheet's animated translate.
      const bounds = dialog.getBoundingClientRect();
      const top = mobile ? Math.max(0, bounds.bottom - sheet.offsetHeight) : bounds.top;
      const bottom = top + sheet.offsetHeight;
      const viewportHeight = window.innerHeight;
      mobileHiddenY.current = sheet.offsetHeight + 8;
      setBackdropBounds((previous) => previous.top === top && previous.bottom === bottom && previous.viewportHeight === viewportHeight
        ? previous : { top, bottom, viewportHeight });
    };
    measure();
    if (open) {
      if (!entryInitialized.current) {
        sheetControls.set({ opacity: mobile ? 1 : 0, x: 0, y: reducedMotion ? 0 : mobile ? mobileHiddenY.current : -240, scale: reducedMotion || mobile ? 1 : 0.75, filter: reducedMotion ? "none" : "blur(8px)" });
        entryInitialized.current = true;
      }
      const spring = mobile
        ? { type: "spring" as const, stiffness: 420, damping: 32, mass: 1 }
        : { type: "spring" as const, stiffness: 320, damping: 32, mass: 1.25 };
      void sheetControls.start({ opacity: 1, x: 0, y: 0, scale: 1, filter: reducedMotion ? "none" : "blur(0px)", transition: reducedMotion ? { duration: 0 } : {
        x: { ...spring, restDelta: 0.5, restSpeed: 10 },
        y: { ...spring, restDelta: 0.5, restSpeed: 10 },
        scale: { ...spring, restDelta: 0.001, restSpeed: 0.01 },
        opacity: { duration: mobile ? 0 : 0.08, ease: [0.22, 1, 0.36, 1] },
        filter: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
      } });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    observer.observe(panel);
    observer.observe(dialog);
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, [mounted, mobile, open, reducedMotion, sheetControls]);
  const closeOverview = useCallback(() => {
    setOpen(false);
  }, []);
  const getOverviewContext = useCallback((index: number) => {
    const item = items[index];
    if (!item) return null;
    const galleries = hostRef.current?.querySelectorAll<HTMLElement>('[data-work-article-root] [data-lightbox-origin="mdx-gallery"]');
    const source = galleries?.[item.sourceGallery]?.querySelector<HTMLElement>(`[data-lightbox-item-index="${item.sourceIndex}"]`);
    return source ? getLightboxContext(source, { caption: item.caption }) : null;
  }, [items]);
  const navigateFromOverview = useCallback((destination: LightboxContext["destination"]) => {
    pendingDestination.current = destination;
    closeOverview();
  }, [closeOverview]);

  useEffect(() => {
    if (mounted || !pendingDestination.current) return;
    const destination = pendingDestination.current;
    pendingDestination.current = null;
    const frame = requestAnimationFrame(() => navigateToLightboxContext(destination, Boolean(reducedMotion)));
    return () => cancelAnimationFrame(frame);
  }, [mounted, reducedMotion]);

  useEffect(() => {
    const article = hostRef.current?.closest("article");
    const show = (event: Event) => {
      if (!items.length) return;
      const detail = (event as CustomEvent<{ source?: HTMLElement }>).detail;
      const source = detail?.source;
      focusBeforeOpen.current = source instanceof HTMLElement ? source : document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setMounted(true);
      setOpen(true);
    };
    article?.addEventListener("work-gallery-open", show);
    return () => article?.removeEventListener("work-gallery-open", show);
  }, [items.length]);
  useLayoutEffect(() => {
    if (!mounted) return;
    const root = document.documentElement;
    const body = document.body;
    const width = body.getBoundingClientRect().width;
    const previous = { rootOverflow: root.style.overflow, gutter: root.style.scrollbarGutter, bodyOverflow: body.style.overflow, padding: body.style.paddingRight };
    const padding = Number.parseFloat(getComputedStyle(body).paddingRight) || 0;
    root.style.scrollbarGutter = "auto";
    root.style.overflow = "hidden";
    body.style.overflow = "hidden";
    const expansion = Math.max(0, body.getBoundingClientRect().width - width);
    if (expansion > 0) body.style.paddingRight = `${padding + expansion}px`;
    const initialFocus = closeRef.current ?? dialogRef.current?.querySelector<HTMLButtonElement>(`.${styles.overviewTrigger}`);
    initialFocus?.focus({ preventScroll: true });
    return () => {
      root.style.overflow = previous.rootOverflow;
      root.style.scrollbarGutter = previous.gutter;
      body.style.overflow = previous.bodyOverflow;
      body.style.paddingRight = previous.padding;
      const target = focusBeforeOpen.current;
      if (target?.isConnected) {
        target.setAttribute("data-gallery-focus-restored", "");
        const clearRestoration = (event: Event) => {
          if (event instanceof KeyboardEvent && event.key === "Escape") return;
          target.removeAttribute("data-gallery-focus-restored");
          target.removeEventListener("blur", clearRestoration);
          document.removeEventListener("keydown", clearRestoration, true);
          document.removeEventListener("pointerdown", clearRestoration, true);
        };
        target.addEventListener("blur", clearRestoration, { once: true });
        document.addEventListener("keydown", clearRestoration, true);
        document.addEventListener("pointerdown", clearRestoration, true);
        target.focus({ preventScroll: true });
      }
    };
  }, [mounted]);

  useEffect(() => {
    if (!mounted || viewingMedia) return;
    const frame = requestAnimationFrame(() => {
      if (lastThumbnail.current?.isConnected) lastThumbnail.current.focus({ preventScroll: true });
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeOverview();
      } else if (event.key === "Tab") {
        const targets = Array.from(dialogRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
        const first = targets[0];
        const last = targets.at(-1);
        if (event.shiftKey && (document.activeElement === first || !dialogRef.current?.contains(document.activeElement))) {
          event.preventDefault(); last?.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current?.contains(document.activeElement))) {
          event.preventDefault(); first?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { cancelAnimationFrame(frame); document.removeEventListener("keydown", onKeyDown); };
  }, [mounted, viewingMedia, closeOverview]);

  return <>
    <div ref={hostRef} className={styles.overviewHost}>{children}</div>
    {mounted && items.length > 0 ? createPortal(
      <AnimatePresence onExitComplete={() => setMounted(false)}>{open ? <motion.div key="overview"
        initial="hidden" animate="visible" exit="hidden"
        className={[styles.backdrop, styles.overviewBackdrop].join(" ")}
        onTouchStart={(event) => {
          suppressSheetClick.current = false;
          if (!mobile || viewingMedia || event.touches.length !== 1 || (event.target instanceof Element && event.target.closest(`.${styles.overviewMovingClose}`))) {
            sheetGesture.current = null;
            return;
          }
          const touch = event.touches[0];
          const panel = dialogRef.current?.querySelector<HTMLElement>(`.${styles.overviewPanel}`);
          const insidePanel = event.target instanceof Node && Boolean(panel?.contains(event.target));
          sheetGesture.current = { x: touch.clientX, y: touch.clientY, atTop: !insidePanel || (panel?.scrollTop ?? 0) <= 0 };
        }}
        onTouchEnd={(event) => {
          const start = sheetGesture.current;
          sheetGesture.current = null;
          const touch = event.changedTouches[0];
          if (!start?.atTop || !touch || viewingMedia || event.touches.length) return;
          const dy = touch.clientY - start.y;
          if (dy >= 48 && dy > Math.abs(touch.clientX - start.x)) {
            suppressSheetClick.current = true;
            closeOverview();
          }
        }}
        onTouchCancel={() => { sheetGesture.current = null; }}
        onClickCapture={(event) => {
          if (!suppressSheetClick.current) return;
          suppressSheetClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
        onClick={() => { if (!viewingMedia) closeOverview(); }}>
        <motion.div className={styles.overviewBackdropVisual} aria-hidden="true"
          variants={{ hidden: { "--overview-blur-opacity": 0 }, visible: { "--overview-blur-opacity": 1 } }}
          transition={{ duration: reducedMotion ? 0 : 0.36, ease: [0.22, 1, 0.36, 1] }}>
          <ProgressiveBlur direction={mobile ? "top-to-bottom" : "bottom-to-top"} layers={backdropLayers} />
        </motion.div>
        <div ref={dialogRef} className={styles.overviewDialog} role="dialog" aria-modal={!viewingMedia}
          aria-label="Картинки" inert={viewingMedia}>
          <motion.div initial={false} animate={sheetControls} exit="hidden"
            variants={{ hidden: () => ({ opacity: mobile ? 1 : 0, x: 0, y: reducedMotion ? 0 : mobile ? mobileHiddenY.current : -240, scale: reducedMotion || mobile ? 1 : 0.75, filter: reducedMotion ? "none" : "blur(8px)" }) }}
            transition={{ duration: reducedMotion ? 0 : 0.36, ease: [0.22, 1, 0.36, 1], opacity: { duration: reducedMotion || mobile ? 0 : 0.08 }, filter: { duration: reducedMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] } }} className={styles.overviewSheet}
            style={{ "--overview-columns": columns, "--overview-width": `${columns * 200 + Math.max(0, columns - 1) * 2 + 56}px` } as CSSProperties}>
            <span className={styles.overviewGrab} aria-hidden="true" />
            {!mobile ? <motion.button ref={closeRef} type="button" className={styles.overviewMovingClose}
            data-docked="true"
            initial={false}
            animate={{ opacity: viewingMedia ? 0 : 1, scale: 1 }}
            transition={reducedMotion ? { duration: 0 } : { opacity: { duration: 0.44, delay: 0.08, ease: [0.22, 1, 0.36, 1] }, scale: { type: "spring", stiffness: DEFAULT_LIGHTBOX_CONTEXT_MOTION.resizeStiffness, damping: DEFAULT_LIGHTBOX_CONTEXT_MOTION.resizeDamping, mass: DEFAULT_LIGHTBOX_CONTEXT_MOTION.resizeMass } }}
            onClick={(event) => { event.stopPropagation(); if (!viewingMedia) closeOverview(); }} aria-label="Закрыть галерею">
            <span className={styles.overviewCloseSurface} aria-hidden="true" />
            <svg className={styles.overviewCloseGlyph} viewBox="0 0 36 36" fill="currentColor" aria-hidden="true"><path d="M18 19.4L13.1 24.3C12.9167 24.4834 12.6834 24.575 12.4 24.575C12.1167 24.575 11.8834 24.4834 11.7 24.3C11.5167 24.1167 11.425 23.8834 11.425 23.6C11.425 23.3167 11.5167 23.0834 11.7 22.9L16.6 18L11.7 13.1C11.5167 12.9167 11.425 12.6834 11.425 12.4C11.425 12.1167 11.5167 11.8834 11.7 11.7C11.8834 11.5167 12.1167 11.425 12.4 11.425C12.6834 11.425 12.9167 11.5167 13.1 11.7L18 16.6L22.9 11.7C23.0834 11.5167 23.3167 11.425 23.6 11.425C23.8834 11.425 24.1167 11.5167 24.3 11.7C24.4834 11.8834 24.575 12.1167 24.575 12.4C24.575 12.6834 24.4834 12.9167 24.3 13.1L19.4 18L24.3 22.9C24.4834 23.0834 24.575 23.3167 24.575 23.6C24.575 23.8834 24.4834 24.1167 24.3 24.3C24.1167 24.4834 23.8834 24.575 23.6 24.575C23.3167 24.575 23.0834 24.4834 22.9 24.3L18 19.4Z" /></svg>
          </motion.button> : null}
            <div className={styles.overviewPanel}
            onClick={(event) => event.stopPropagation()}
            onWheel={(event) => {
              if (mobile && !viewingMedia && event.currentTarget.scrollTop <= 0 && event.deltaY <= -48) closeOverview();
            }}
            onClickCapture={(event) => {
              if (suppressSheetClick.current) {
                event.preventDefault();
                event.stopPropagation();
                suppressSheetClick.current = false;
                return;
              }
              const target = event.target instanceof Element ? event.target.closest("button") : null;
              if (target instanceof HTMLElement) lastThumbnail.current = target;
            }}>

            <div className={styles.overviewMediaContainer}>
              <GalleryLightboxScope><GalleryLightbox items={items} variant="work" overview getContext={getOverviewContext} onContextNavigate={navigateFromOverview} onSessionChange={setViewingMedia} /></GalleryLightboxScope>
            </div>
            </div>
          </motion.div>
        </div>
      </motion.div> : null}</AnimatePresence>, document.body) : null}
  </>;
}
