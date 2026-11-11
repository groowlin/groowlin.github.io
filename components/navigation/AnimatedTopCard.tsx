"use client";

import Link from "next/link";
import {
  animate,
  motion,
  useMotionValue,
  useMotionTemplate,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
  type Variants
} from "framer-motion";
import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { useNavigationLifecycle } from "@/components/navigation/NavigationLifecycleProvider";
import { getExternalLinkProps, TopCard, TopCardArrow, TopCardVisual } from "@/components/navigation/TopCard";
import { getTopCardForPathname, normalizePathname } from "@/components/navigation/top-card-routing";
import type { TopCardContent, TopCardVariant } from "@/lib/content/types";
import styles from "@/components/shell/site-shell.module.css";
import cardStyles from "@/components/navigation/top-card.module.css";

interface AnimatedTopCardProps {
  className?: string;
  topCards: Record<TopCardVariant, TopCardContent>;
  workSlugs: string[];
}

function TopCardSizing({ topCards, className }: Pick<AnimatedTopCardProps, "topCards" | "className">) {
  return (
    <div className={styles.topCardSizing} aria-hidden="true">
      {Object.entries(topCards).map(([variant, card]) => (
        <TopCardVisual
          key={variant}
          card={card}
          className={[className, styles.topCardSizingVisual].filter(Boolean).join(" ")}
          showArrow={false}
        />
      ))}
    </div>
  );
}

interface TopCardTarget {
  card: TopCardContent;
  identity: string;
}

interface TopCardSnapshot extends TopCardTarget {
  instance: number;
  slot: number;
}

interface AnimatedTopCardWheelProps extends AnimatedTopCardProps {
  committedCard: TopCardContent;
  committedIdentity: string;
  homeBackgroundHeld: boolean;
  shouldRevealInitially: boolean;
}

interface TopCardWheelLayerProps {
  className?: string;
  snapshot: TopCardSnapshot;
  trackOffset: MotionValue<number>;
}

interface StoppableAnimation {
  stop: () => void;
}

const EXPRESSIVE_EASING = [0.22, 1, 0.36, 1] as const;
const STANDARD_EASING = [0.4, 0, 0.2, 1] as const;
const TRACK_DURATION_SECONDS = 0.42;
const OPACITY_TRAVEL_PERCENT = 64;
const CONTENT_EDGE_SCALE = 1 / 1.5;
const SURFACE_SHAPE_DURATION_SECONDS = 0.56;
const CONTENT_REVEAL_VARIANTS: Variants = {
  hidden: {
    opacity: 0.22,
    filter: "blur(18px)",
    scale: 0.985
  },
  revealed: {
    opacity: 1,
    filter: "blur(0px)",
    scale: 1,
    transition: {
      duration: 1.24,
      delay: 0.08,
      ease: EXPRESSIVE_EASING
    }
  },
  route: {
    opacity: 1,
    filter: "blur(0px)",
    scale: 1,
    transition: {
      duration: 0,
      delay: 0
    }
  }
};

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), maximum);
}

function getCardKey(card: TopCardContent) {
  return [card.variant, card.photo, card.title, card.subtitle, card.link, card.icons.join("|")].join("::");
}

function getCardIdentity(pathname: string, card: TopCardContent) {
  return `${normalizePathname(pathname)}::${getCardKey(card)}`;
}

function getLayerOpacity(visualPosition: number) {
  if (visualPosition >= 0) {
    return clamp((100 - visualPosition) / OPACITY_TRAVEL_PERCENT, 0, 1);
  }

  return clamp((visualPosition + OPACITY_TRAVEL_PERCENT) / OPACITY_TRAVEL_PERCENT, 0, 1);
}

function getLayerScale(visualPosition: number) {
  const distanceFromCenter = clamp(Math.abs(visualPosition) / 100, 0, 1);
  return 1 - (1 - CONTENT_EDGE_SCALE) * distanceFromCenter;
}

function TopCardWheelLayer({ className, snapshot, trackOffset }: TopCardWheelLayerProps) {
  const visualPosition = useTransform(trackOffset, (latestOffset) => latestOffset + snapshot.slot * 100);
  const opacity = useTransform(visualPosition, getLayerOpacity);
  const scale = useTransform(visualPosition, getLayerScale);

  return (
    <motion.div
      className={styles.topCardLayer}
      style={{
        top: `${snapshot.slot * 100}%`,
        opacity,
        scale,
        willChange: "opacity, transform"
      }}
    >
      <TopCardVisual card={snapshot.card} className={className} showArrow={false} />
    </motion.div>
  );
}

function AnimatedTopCardWheel({
  className,
  committedCard,
  committedIdentity,
  homeBackgroundHeld,
  shouldRevealInitially,
  topCards,
  workSlugs
}: AnimatedTopCardWheelProps) {
  const { navigateWithContentExit } = useNavigationLifecycle();
  const initialSnapshot: TopCardSnapshot = {
    card: committedCard,
    identity: committedIdentity,
    instance: 0,
    slot: 0
  };
  const [snapshots, setSnapshots] = useState<TopCardSnapshot[]>(() => [initialSnapshot]);
  const [hasWheelStarted, setHasWheelStarted] = useState(!shouldRevealInitially);
  const snapshotsRef = useRef(snapshots);
  const nextInstanceRef = useRef(1);
  const nextSlotRef = useRef(1);
  const observedCommittedIdentityRef = useRef(committedIdentity);
  const trackRunIdRef = useRef(0);
  const trackAnimationRef = useRef<StoppableAnimation | null>(null);
  const surfaceScaleXAnimationRef = useRef<StoppableAnimation | null>(null);
  const surfaceScaleYAnimationRef = useRef<StoppableAnimation | null>(null);
  const trackOffset = useMotionValue(0);
  const surfaceScaleX = useMotionValue(1);
  const surfaceScaleY = useMotionValue(1);
  const trackY = useTransform(trackOffset, (latestOffset) => `${latestOffset}%`);
  const surfaceInverseScaleX = useTransform(surfaceScaleX, (latestScale) => 1 / latestScale);
  const surfaceInverseScaleY = useTransform(surfaceScaleY, (latestScale) => 1 / latestScale);
  const shiftXRaw = useMotionValue(0);
  const shiftYRaw = useMotionValue(0);
  const tiltXRaw = useMotionValue(0);
  const tiltYRaw = useMotionValue(0);
  const originXRaw = useMotionValue(50);
  const originYRaw = useMotionValue(50);
  const shiftX = useSpring(shiftXRaw, { stiffness: 300, damping: 24, mass: 0.75 });
  const shiftY = useSpring(shiftYRaw, { stiffness: 300, damping: 24, mass: 0.75 });
  const tiltX = useSpring(tiltXRaw, { stiffness: 360, damping: 30, mass: 0.65 });
  const tiltY = useSpring(tiltYRaw, { stiffness: 360, damping: 30, mass: 0.65 });
  const originX = useSpring(originXRaw, { stiffness: 460, damping: 42, mass: 0.74 });
  const originY = useSpring(originYRaw, { stiffness: 460, damping: 42, mass: 0.74 });
  const hoverOrigin = useMotionTemplate`${originX}% ${originY}%`;
  const highlightY = useMotionTemplate`${originY}%`;
  const contentShiftX = useMotionTemplate`${shiftX}px`;
  const contentShiftY = useMotionTemplate`${shiftY}px`;
  const hoverContentRef = useRef<HTMLDivElement | null>(null);
  const contentReturnRef = useRef<Animation | null>(null);
  const contentHandoffFramesRef = useRef<number[]>([]);
  const isHome = committedCard.variant === "to-profile";

  const clearContentHandoff = useCallback(() => {
    contentHandoffFramesRef.current.forEach((frame) => window.cancelAnimationFrame(frame));
    contentHandoffFramesRef.current = [];
  }, []);

  useLayoutEffect(() => () => {
    clearContentHandoff();
    contentReturnRef.current?.cancel();
  }, [clearContentHandoff]);

  function handlePointerEnter(event: MouseEvent<HTMLAnchorElement>) {
    const content = hoverContentRef.current;
    if (content && contentReturnRef.current) {
      const currentTransform = getComputedStyle(content).transform;
      content.style.transition = "none";
      content.style.transform = currentTransform;
      contentReturnRef.current.cancel();
      contentReturnRef.current = null;
      clearContentHandoff();
      contentHandoffFramesRef.current.push(window.requestAnimationFrame(() => {
        contentHandoffFramesRef.current.push(window.requestAnimationFrame(() => {
          content.style.removeProperty("transition");
          content.style.removeProperty("transform");
          contentHandoffFramesRef.current = [];
        }));
      }));
    }
    updatePointerMotion(event);
  }

  function handlePointerLeave() {
    const content = hoverContentRef.current;
    if (isHome && content) {
      const currentTransform = getComputedStyle(content).transform;
      clearContentHandoff();
      contentReturnRef.current?.cancel();
      content.style.removeProperty("transition");
      content.style.removeProperty("transform");
      const animation = content.animate(
        [{ transform: currentTransform }, { transform: "translate3d(0, 0, 0)" }],
        { duration: 600, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }
      );
      contentReturnRef.current = animation;
      animation.onfinish = () => {
        if (contentReturnRef.current === animation) contentReturnRef.current = null;
      };
    }
    resetPointerMotion();
  }

  const resetPointerMotion = useCallback(() => {
    shiftXRaw.set(0);
    shiftYRaw.set(0);
    tiltXRaw.set(0);
    tiltYRaw.set(0);
    originXRaw.set(50);
    originYRaw.set(50);
  }, [originXRaw, originYRaw, shiftXRaw, shiftYRaw, tiltXRaw, tiltYRaw]);

  useLayoutEffect(() => {
    if (!isHome) {
      resetPointerMotion();
      clearContentHandoff();
      contentReturnRef.current?.cancel();
      contentReturnRef.current = null;
      hoverContentRef.current?.style.removeProperty("transition");
      hoverContentRef.current?.style.removeProperty("transform");
    }
  }, [clearContentHandoff, isHome, resetPointerMotion]);

  function updatePointerMotion(event: MouseEvent<HTMLAnchorElement>) {
    if (!isHome || !window.matchMedia("(any-hover: hover)").matches) return;

    const rect = event.currentTarget.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const nx = clamp((event.clientX - rect.left - width / 2) / (width / 2), -1, 1);
    const ny = clamp((event.clientY - rect.top - height / 2) / (height / 2), -1, 1);
    const softShift = (value: number) => Math.sign(value) * (1 - (1 - Math.abs(value)) ** (1 / 1.4));
    shiftXRaw.set(16 * softShift(nx));
    shiftYRaw.set(10 * softShift(ny));
    tiltXRaw.set(-ny * 1.25);
    tiltYRaw.set(nx * 0.85);
    originXRaw.set(30 + 40 * clamp((event.clientX - rect.left) / width, 0, 1));
    originYRaw.set(30 + 40 * clamp((event.clientY - rect.top) / height, 0, 1));
  }

  const appendSnapshot = useCallback(
    (target: TopCardTarget) => {
      const snapshot: TopCardSnapshot = {
        ...target,
        instance: nextInstanceRef.current,
        slot: nextSlotRef.current
      };
      nextInstanceRef.current += 1;
      nextSlotRef.current += 1;

      const nextSnapshots = [...snapshotsRef.current, snapshot];
      snapshotsRef.current = nextSnapshots;
      setSnapshots(nextSnapshots);
      setHasWheelStarted(true);

      const runId = trackRunIdRef.current + 1;
      trackRunIdRef.current = runId;
      trackAnimationRef.current?.stop();

      const nextAnimation = animate(trackOffset, -snapshot.slot * 100, {
        duration: TRACK_DURATION_SECONDS,
        ease: STANDARD_EASING
      });
      trackAnimationRef.current = nextAnimation;

      void nextAnimation.then(() => {
        if (trackRunIdRef.current !== runId) {
          return;
        }

        trackAnimationRef.current = null;
        const latestSnapshot = snapshotsRef.current.at(-1);

        if (!latestSnapshot) {
          return;
        }

        const settledSnapshots = [latestSnapshot];
        snapshotsRef.current = settledSnapshots;
        setSnapshots(settledSnapshots);
      });
    },
    [trackOffset]
  );

  useLayoutEffect(() => {
    if (observedCommittedIdentityRef.current === committedIdentity) {
      return;
    }

    observedCommittedIdentityRef.current = committedIdentity;

    if (snapshotsRef.current.some((snapshot) => snapshot.identity === committedIdentity)) {
      return;
    }

    appendSnapshot({
      card: committedCard,
      identity: committedIdentity
    });
  }, [appendSnapshot, committedCard, committedIdentity]);

  useLayoutEffect(
    () => () => {
      trackRunIdRef.current += 1;
      trackAnimationRef.current?.stop();
      surfaceScaleXAnimationRef.current?.stop();
      surfaceScaleYAnimationRef.current?.stop();
    },
    []
  );

  const latestSnapshot = snapshots.at(-1) ?? initialSnapshot;

  function animateSurfaceShape() {
    surfaceScaleXAnimationRef.current?.stop();
    surfaceScaleYAnimationRef.current?.stop();
    surfaceScaleXAnimationRef.current = animate(
      surfaceScaleX,
      [surfaceScaleX.get(), 0.96, 1.02, 0.995, 1],
      {
        duration: SURFACE_SHAPE_DURATION_SECONDS,
        times: [0, 0.18, 0.46, 0.76, 1],
        ease: ["easeOut", "easeInOut", "easeOut", "easeInOut"]
      }
    );
    surfaceScaleYAnimationRef.current = animate(
      surfaceScaleY,
      [surfaceScaleY.get(), 1.11, 0.985, 1.01, 1],
      {
        duration: SURFACE_SHAPE_DURATION_SECONDS,
        times: [0, 0.18, 0.46, 0.76, 1],
        ease: ["easeOut", "easeInOut", "easeOut", "easeInOut"]
      }
    );
  }

  function handleInteractionClick(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    animateSurfaceShape();

    const targetPathname = latestSnapshot.card.link;

    if (!targetPathname.startsWith("/") || targetPathname.startsWith("//")) {
      return;
    }

    event.preventDefault();
    navigateWithContentExit(targetPathname);
    const targetCard = getTopCardForPathname(targetPathname, topCards, workSlugs);
    appendSnapshot({
      card: targetCard,
      identity: getCardIdentity(targetPathname, targetCard)
    });
  }

  return (
    <motion.div
      className={styles.topCardStage}
      data-top-card-stage=""
      data-top-card-variant={committedCard.variant}
      data-home-background-held={homeBackgroundHeld || undefined}
    >
      <TopCardSizing topCards={topCards} className={className} />
      <motion.div
        className={styles.topCardHoverVisual}
        style={{
          x: isHome ? shiftX : 0,
          y: isHome ? shiftY : 0,
          rotateX: isHome ? tiltX : 0,
          rotateY: isHome ? tiltY : 0,
          transformOrigin: hoverOrigin,
          ["--lgy" as string]: highlightY
        }}
      >
        <motion.div
          className={[styles.topCardSurface, isHome ? cardStyles.homeGlass : ""].filter(Boolean).join(" ")}
          initial={
            shouldRevealInitially
              ? {
                  opacity: 0.22,
                  filter: "blur(18px)",
                  scale: 0.985
                }
              : false
          }
          animate={{
            opacity: 1,
            filter: "blur(0px)",
            scale: 1
          }}
          transition={{
            duration: 1.24,
            delay: 0.08,
            ease: EXPRESSIVE_EASING
          }}
          style={{ scaleX: surfaceScaleX, scaleY: surfaceScaleY }}
          aria-hidden="true"
        />
      </motion.div>
      <motion.div
        ref={hoverContentRef}
        className={styles.topCardHoverContent}
        style={{
          ["--item-shift-x" as string]: contentShiftX,
          ["--item-shift-y" as string]: contentShiftY
        }}
      >
        <motion.div
          className={[
            styles.topCardContentViewport,
            hasWheelStarted ? styles.topCardContentViewportRoute : ""
          ]
            .filter(Boolean)
            .join(" ")}
          initial={shouldRevealInitially ? "hidden" : false}
          animate={hasWheelStarted ? "route" : "revealed"}
          variants={CONTENT_REVEAL_VARIANTS}
          style={{ scaleX: surfaceScaleX, scaleY: surfaceScaleY, willChange: "filter, opacity, transform" }}
        >
          <motion.div
            className={styles.topCardViewportCounterScale}
            style={{ scaleX: surfaceInverseScaleX, scaleY: surfaceInverseScaleY }}
          >
            <motion.div className={styles.topCardTape} style={{ y: trackY, willChange: "transform" }}>
              {snapshots.map((snapshot) => (
                <TopCardWheelLayer
                  key={snapshot.instance}
                  snapshot={snapshot}
                  trackOffset={trackOffset}
                  className={className}
                />
              ))}
            </motion.div>
          </motion.div>
        </motion.div>

        <motion.div
          className={styles.topCardArrowReveal}
          initial={shouldRevealInitially ? "hidden" : false}
          animate={hasWheelStarted ? "route" : "revealed"}
          variants={CONTENT_REVEAL_VARIANTS}
        >
          <motion.div
            className={styles.topCardArrowSurfaceFollower}
            style={{ scaleX: surfaceScaleX, scaleY: surfaceScaleY }}
          >
            <motion.div
              className={styles.topCardArrowCounterScale}
              style={{ scaleX: surfaceInverseScaleX, scaleY: surfaceInverseScaleY }}
            >
              <div className={styles.topCardArrowAnchor}>
                <TopCardArrow className={styles.topCardStaticArrow} positioned={false} />
              </div>
            </motion.div>
          </motion.div>
        </motion.div>
      </motion.div>
      <Link
        href={latestSnapshot.card.link}
        scroll={false}
        className={styles.topCardInteractionOverlay}
        aria-label={`${latestSnapshot.card.title}. ${latestSnapshot.card.subtitle}`}
        onClick={handleInteractionClick}
        onMouseEnter={handlePointerEnter}
        onMouseMove={updatePointerMotion}
        onMouseLeave={handlePointerLeave}
        {...getExternalLinkProps(latestSnapshot.card.link)}
      />
    </motion.div>
  );
}

export function AnimatedTopCard({ className, topCards, workSlugs }: AnimatedTopCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const { classifyPathname, routeKey } = useNavigationLifecycle();
  const committedCard = getTopCardForPathname(routeKey, topCards, workSlugs);
  const committedIdentity = getCardIdentity(routeKey, committedCard);
  const pathname = normalizePathname(routeKey);
  const previousPathnameRef = useRef(pathname);
  const [homeBackgroundHeld, setHomeBackgroundHeld] = useState(false);

  useLayoutEffect(() => {
    const previousPathname = previousPathnameRef.current;
    previousPathnameRef.current = pathname;

    if (pathname !== "/" || previousPathname === "/") {
      setHomeBackgroundHeld(false);
      return;
    }

    setHomeBackgroundHeld(true);
    const timeout = window.setTimeout(() => setHomeBackgroundHeld(false), 2000);
    return () => window.clearTimeout(timeout);
  }, [pathname]);

  if (prefersReducedMotion) {
    return (
      <div
        className={styles.topCardStage}
        data-top-card-stage=""
        data-top-card-variant={committedCard.variant}
        data-home-background-held={homeBackgroundHeld || undefined}
      >
        <TopCardSizing topCards={topCards} className={className} />
        <TopCard
          card={committedCard}
          className={[className, styles.topCardReduced].filter(Boolean).join(" ")}
        />
      </div>
    );
  }

  return (
    <AnimatedTopCardWheel
      className={className}
      committedCard={committedCard}
      committedIdentity={committedIdentity}
      homeBackgroundHeld={homeBackgroundHeld}
      shouldRevealInitially={classifyPathname(routeKey) === "initial"}
      topCards={topCards}
      workSlugs={workSlugs}
    />
  );
}
