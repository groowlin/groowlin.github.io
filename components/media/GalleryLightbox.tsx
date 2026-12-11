"use client";

import { type ComponentType, type CSSProperties, type HTMLAttributes, type MutableRefObject, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MdxMediaBlock } from "@/components/motion/MdxMotionComponents";
import { MediaPlaceholderView } from "./MediaPlaceholder";
import { useGalleryLightboxGroup, useGalleryLightboxScope } from "./GalleryLightboxScope";
import type { LightboxContext } from "./lightbox-context";
import { preloadImageSource } from "./lightbox-image-preload";
import type { MediaPlaceholder } from "@/lib/content/types";
import styles from "./gallery-lightbox.module.css";

interface GalleryMediaItem extends MediaPlaceholder { openable?: boolean; }
interface ContextNavigationProps {
  getContext?: (index: number) => LightboxContext | null;
  onContextNavigate?: (destination: LightboxContext["destination"]) => void;
}
interface GalleryLightboxProps extends HTMLAttributes<HTMLDivElement>, ContextNavigationProps { items: GalleryMediaItem[]; variant?: "default" | "work"; galleryOrigin?: "mdx-gallery"; overview?: boolean; onSessionChange?: (open: boolean) => void; }
interface OpenRequest { items: GalleryMediaItem[]; revision: number; localIndex: number; restoreFocus: boolean; clientX: number; clientY: number; }
interface InlineVisualState { activeIndex: number | null; closingSourceIndex: number | null; forceDissolve: boolean; isVideoClosing: boolean; }
export interface GalleryRuntimeProps extends ContextNavigationProps {
  items: GalleryMediaItem[];
  variant: "default" | "work";
  registrationId: string;
  triggerRefs: MutableRefObject<Map<number, HTMLButtonElement | null>>;
  triggerMediaRefs: MutableRefObject<Map<number, HTMLDivElement | null>>;
  request: OpenRequest;
  latestRequestRevision: { current: number };
  onVisualStateChange: (state: InlineVisualState) => void;
  onSessionChange?: (open: boolean) => void;
  fadeOverviewReturn?: boolean;
}
const latestRequestRevision = { current: 0 };
let runtimePromise: Promise<ComponentType<GalleryRuntimeProps>> | null = null;
function loadRuntime() {
  runtimePromise ??= import("./GalleryLightboxRuntime").then((module) => module.GalleryLightboxRuntime).catch((error: unknown) => { runtimePromise = null; throw error; });
  return runtimePromise;
}

function getGalleryRowSizes(itemCount: number) {
  if (itemCount <= 0) {
    return [];
  }

  if (itemCount <= 3) {
    return [itemCount];
  }

  const rows = Math.ceil(itemCount / 3);
  const sizes = Array.from({ length: rows }, () => 2);
  let remaining = itemCount - rows * 2;

  for (let index = sizes.length - 1; index >= 0 && remaining > 0; index -= 1) {
    sizes[index] += 1;
    remaining -= 1;
  }

  return sizes;
}

function getMediaOpenLabel(item: MediaPlaceholder, index: number) {
  const mediaType = item.kind === "video" ? "video" : "image";
  return `Open ${mediaType} ${index + 1} fullscreen`;
}

export function GalleryLightbox({ items, variant = "default", galleryOrigin: _galleryOrigin, overview = false, onSessionChange, getContext, onContextNavigate, className, style, ...props }: GalleryLightboxProps) {
  const group = useGalleryLightboxGroup();
  const registrationId = useId();
  const galleryScope = useGalleryLightboxScope();
  const triggerRefs = useRef(new Map<number, HTMLButtonElement | null>());
  const triggerMediaRefs = useRef(new Map<number, HTMLDivElement | null>());
  const mountedRef = useRef(false);
  const [Runtime, setRuntime] = useState<ComponentType<GalleryRuntimeProps> | null>(null);
  const [request, setRequest] = useState<OpenRequest | null>(null);
  const carouselRef = useRef<HTMLDivElement>(null);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const carouselIndexRef = useRef(0);
  const selectCarouselSlide = (index: number) => {
    const track = carouselRef.current;
    if (!track || !window.matchMedia("(max-width: 767px)").matches) return;
    const selected = Math.max(0, Math.min(items.length - 1, index));
    track.scrollTo({ left: selected * track.clientWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };
  useEffect(() => {
    const onResize = () => {
      const track = carouselRef.current;
      if (!track || !window.matchMedia("(max-width: 767px)").matches) return;
      const index = Math.max(0, Math.min(items.length - 1, carouselIndexRef.current));
      track.scrollLeft = index * track.clientWidth;
      carouselIndexRef.current = index;
      setCarouselIndex(index);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [items.length]);
  const [localVisualState, setVisualState] = useState<InlineVisualState>({ activeIndex: null, closingSourceIndex: null, forceDissolve: false, isVideoClosing: false });
  const visualState = galleryScope?.visualState ?? localVisualState;
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const rows = useMemo(() => {
    const rowSizes = getGalleryRowSizes(items.length);

    return rowSizes.reduce<{ offset: number; rows: GalleryMediaItem[][] }>(
      (accumulator, size) => {
        const nextOffset = accumulator.offset + size;
        return {
          offset: nextOffset,
          rows: [...accumulator.rows, items.slice(accumulator.offset, nextOffset)]
        };
      },
      { offset: 0, rows: [] }
    ).rows;
  }, [items]);

  const registerWithScope = galleryScope?.register;

  useLayoutEffect(() => {
    if (!registerWithScope) {
      return undefined;
    }

    return registerWithScope({
      id: registrationId,
      items,
      group,
      triggerRefs,
      mediaRefs: triggerMediaRefs
    });
  }, [group, items, registerWithScope, registrationId]);

  const scopedItems = useMemo(() => {
    const registrations = galleryScope?.registrations ?? [{ id: registrationId, items }];

    return registrations.flatMap((registration) => registration.items.flatMap((item, localIndex) =>
      item.openable === false ? [] : [{ item, localIndex, registrationId: registration.id }]
    ));
  }, [galleryScope?.registrations, items, registrationId]);

  const getGlobalIndex = (localIndex: number) => scopedItems.findIndex((entry) =>
    entry.registrationId === registrationId && entry.localIndex === localIndex
  );

  if (overview) return (
    <>
      <div className={styles.overviewGrid} data-lightbox-gallery="">
        {items.map((item, index) => (
          <button key={`${item.src}-${index}`} type="button" className={styles.overviewTrigger}
            ref={(node) => { triggerRefs.current.set(index, node); }}
            onClick={(event) => {
              onSessionChange?.(true);
              setRequest({ items, revision: ++latestRequestRevision.current, localIndex: index, restoreFocus: true, clientX: event.clientX, clientY: event.clientY });
              void loadRuntime().then((Component) => {
                if (mountedRef.current) setRuntime(() => Component);
              }).catch(() => onSessionChange?.(false));
            }}
            onPointerEnter={() => { void loadRuntime().catch(() => undefined); }}
            aria-haspopup="dialog" aria-label={`${item.kind === "video" ? "Открыть видео" : "Открыть изображение"} ${index + 1}`}>
            <div className={styles.overviewAsset} ref={(node) => { triggerMediaRefs.current.set(index, node); }}>
              {item.kind === "video" ? (
                <><video src={item.videoSources?.[0]?.src ?? item.src} muted playsInline preload="metadata" aria-hidden="true" />
                  <span className={styles.overviewVideoLabel}>Видео</span></>
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={item.src} alt="" loading="lazy" decoding="async" width={200} height={200} />
              )}
            </div>
          </button>
        ))}
      </div>
      {Runtime && request ? <Runtime getContext={getContext} onContextNavigate={onContextNavigate} fadeOverviewReturn items={items} variant={variant} registrationId={registrationId} triggerRefs={triggerRefs} triggerMediaRefs={triggerMediaRefs} request={request} latestRequestRevision={latestRequestRevision} onVisualStateChange={galleryScope?.setVisualState ?? setVisualState} onSessionChange={onSessionChange} /> : null}
    </>
  );

  if (items.length === 0) return null;
  return (
    <>
      <div
        {...props}
        data-lightbox-gallery=""
        data-lightbox-origin={_galleryOrigin}
        data-gallery-variant={variant}
        data-carousel={items.length > 3 ? "true" : undefined}
        ref={carouselRef}
        onScroll={(event) => {
          props.onScroll?.(event);
          const track = event.currentTarget;
          if (items.length > 3 && track.clientWidth > 0) {
            const index = Math.max(0, Math.min(items.length - 1, Math.round(track.scrollLeft / track.clientWidth)));
            carouselIndexRef.current = index;
            setCarouselIndex(index);
          }
        }}
        className={[styles.gallery, className].filter(Boolean).join(" ")}
        style={
          {
            ...style,
            ["--media-bleed-offset" as string]: "0px"
          } satisfies CSSProperties
        }
      >
        {rows.map((rowItems, rowIndex) => (
          <div key={`gallery-row-${rowIndex}`} className={styles.row} data-columns={rowItems.length}>
            {rowItems.map((item, itemIndex) => {
              const absoluteIndex = rows
                .slice(0, rowIndex)
                .reduce((count, currentRow) => count + currentRow.length, 0) + itemIndex;
              const globalIndex = getGlobalIndex(absoluteIndex);
              const isActiveTrigger = globalIndex >= 0 && visualState.activeIndex === globalIndex;
              const isClosingSourceTrigger = globalIndex >= 0 && visualState.closingSourceIndex === globalIndex;
              const isClosingHandoffTrigger = isClosingSourceTrigger && visualState.forceDissolve;

              return (
                <MdxMediaBlock key={`gallery-item-${rowIndex}-${itemIndex}`} className={styles.item}>
                  {item.openable === false ? (
                    <MediaPlaceholderView media={item} variant={variant} mediaRef={(node) => {
                      if (node) node.dataset.lightboxItemIndex = String(absoluteIndex);
                    }} />
                  ) : (
                    <button
                      ref={(node) => {
                        triggerRefs.current.set(absoluteIndex, node);
                      }}
                      type="button"
                      data-lightbox-kind={item.kind}
                      data-lightbox-item-index={absoluteIndex}
                      className={[
                        styles.trigger,
                        isActiveTrigger && !visualState.isVideoClosing && styles.triggerHidden
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onPointerEnter={() => {
                        void preloadImageSource(item.fullSrc);
                        void loadRuntime().catch(() => undefined);
                      }}
                      onFocus={() => {
                        void preloadImageSource(item.fullSrc);
                        void loadRuntime().catch(() => undefined);
                      }}
                      onClick={(event) => {
                        setRequest({ items, revision: ++latestRequestRevision.current, localIndex: absoluteIndex, restoreFocus: event.detail === 0, clientX: event.clientX, clientY: event.clientY });
                        void loadRuntime().then((Component) => {
                          if (mountedRef.current) setRuntime(() => Component);
                        }).catch(() => undefined);
                      }}
                      aria-haspopup="dialog"
                      aria-label={getMediaOpenLabel(item, globalIndex)}
                    >
                      <MediaPlaceholderView
                        media={item}
                        variant={variant}
                        mediaRef={(node) => {
                          triggerMediaRefs.current.set(absoluteIndex, node);
                        }}
                        assetClassName={styles.triggerAsset}
                        appearance={isClosingSourceTrigger ? (isClosingHandoffTrigger ? "handoff" : "skeleton") : "default"}
                      />
                    </button>
                  )}
                </MdxMediaBlock>
              );
            })}
          </div>
        ))}
      </div>
      {items.length > 3 ? (
        <div className={styles.carouselIndicators} aria-label="Изображения галереи">
          {items.map((item, index) => (
            <button key={`${item.src}-${index}`} type="button" className={styles.carouselIndicator}
              aria-label={`Изображение ${index + 1}`} aria-current={index === carouselIndex ? "true" : undefined}
              onClick={() => selectCarouselSlide(index)} />
          ))}
        </div>
      ) : null}
      {Runtime && request ? <Runtime items={items} variant={variant} registrationId={registrationId} triggerRefs={triggerRefs} triggerMediaRefs={triggerMediaRefs} request={request} latestRequestRevision={latestRequestRevision} onVisualStateChange={galleryScope?.setVisualState ?? setVisualState} /> : null}
    </>
  );
}
