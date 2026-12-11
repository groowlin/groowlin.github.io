"use client";

import Link from "next/link";
import { useRoundButtonShape } from "./RoundButton";
import roundStyles from "./round-button.module.css";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
  type Variants
} from "framer-motion";
import { useCallback, useLayoutEffect, useRef, useState, type HTMLAttributes, type MouseEvent } from "react";
import { useNavigationLifecycle } from "@/components/navigation/NavigationLifecycleProvider";
import { getExternalLinkProps, TopCard, TopCardAvatarHover, TopCardVisual } from "@/components/navigation/TopCard";
import { getTopCardForPathname, normalizePathname } from "@/components/navigation/top-card-routing";
import type { TopCardContent, TopCardVariant } from "@/lib/content/types";
import styles from "@/components/shell/site-shell.module.css";

interface AnimatedTopCardProps {
  className?: string;
  topCards: Record<TopCardVariant, TopCardContent>;
  workSlugs: string[];
  forceInitialReveal?: boolean;
  fixedCard?: TopCardContent;
  keepWorkAvatar?: boolean;
  aboutBackHref?: string;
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
  shouldRevealInitially: boolean;
  hoverStageProps: Pick<HTMLAttributes<HTMLDivElement>, "onClickCapture" | "onPointerEnter" | "onPointerLeave" | "onFocusCapture"> & {
    "data-avatar-hover-dismissed": boolean;
    "data-avatar-session-preview": boolean;
    "data-avatar-session-owner": boolean;
  };
}

let avatarSessionPreviewConsumed = false;
const AVATAR_SESSION_PREVIEW_KEY = "portfolio-mobile-avatar-preview";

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
const INITIAL_REVEAL_DURATION_SECONDS = 1.24;
const INITIAL_REVEAL_DELAY_SECONDS = 0.08;
const DOCKED_SWITCH_DELAY_MS = 240;
const OPACITY_TRAVEL_PERCENT = 64;
const CONTENT_EDGE_SCALE = 1 - (1 - 1 / 1.5) * 2;
const CONTENT_REVEAL_VARIANTS: Variants = {
  hidden: {
    opacity: 0.22,
    filter: "blur(18px)"
  },
  revealed: {
    opacity: 1,
    filter: "blur(0px)",
    scale: 1,
    transition: {
      duration: INITIAL_REVEAL_DURATION_SECONDS,
      delay: INITIAL_REVEAL_DELAY_SECONDS,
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
      <TopCardVisual card={snapshot.card} className={[className, styles.topCardSnapshotVisual].filter(Boolean).join(" ")} showArrow={false} hideText />
    </motion.div>
  );
}

function AnimatedTopCardWheel({
  className,
  committedCard,
  committedIdentity,
  fixedCard,
  aboutBackHref,
  keepWorkAvatar,
  shouldRevealInitially,
  hoverStageProps,
  topCards,
  workSlugs
}: AnimatedTopCardWheelProps) {
  const { navigateWithContentExit, isBrowserNavigation, subscribeBrowserNavigation } = useNavigationLifecycle();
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
  const stageRef = useRef<HTMLDivElement>(null);
  const initialRevealRequestedRef = useRef(shouldRevealInitially);
  const initialRevealUntilRef = useRef(0);
  const wheelUntilRef = useRef(0);
  const shapeUntilRef = useRef(0);
  const pendingSwitchRef = useRef<{ target: TopCardTarget; timer: number } | null>(null);
  const trackRunIdRef = useRef(0);
  const trackAnimationRef = useRef<StoppableAnimation | null>(null);
  const trackOffset = useMotionValue(0);
  const {
    scaleX: surfaceScaleX, scaleY: surfaceScaleY,
    inverseScaleX: surfaceInverseScaleX, inverseScaleY: surfaceInverseScaleY,
    animateShape: animateSurfaceShape, resetShape: resetSurfaceShape
  } = useRoundButtonShape();
  const trackY = useTransform(trackOffset, (latestOffset) => `${latestOffset}%`);
  const updateHoverGate = useCallback(() => {
    const now = performance.now();
    if (stageRef.current) {
      stageRef.current.dataset.avatarMotionBusy = String(
        now < initialRevealUntilRef.current || now < wheelUntilRef.current ||
        now < shapeUntilRef.current || Boolean(pendingSwitchRef.current)
      );
    }
  }, []);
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
      wheelUntilRef.current = performance.now() + TRACK_DURATION_SECONDS * 1000 * 0.98;
      updateHoverGate();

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
        wheelUntilRef.current = 0;
        updateHoverGate();
        const latestSnapshot = snapshotsRef.current.at(-1);

        if (!latestSnapshot) {
          return;
        }

        const settledSnapshots = [latestSnapshot];
        snapshotsRef.current = settledSnapshots;
        setSnapshots(settledSnapshots);
      });
    },
    [trackOffset, updateHoverGate]
  );

  const cancelPendingSwitch = useCallback(() => {
    if (pendingSwitchRef.current) window.clearTimeout(pendingSwitchRef.current.timer);
    pendingSwitchRef.current = null;
    updateHoverGate();
  }, [updateHoverGate]);

  const replaceSnapshot = useCallback((target: TopCardTarget) => {
    trackRunIdRef.current += 1;
    trackAnimationRef.current?.stop();
    trackAnimationRef.current = null;
    resetSurfaceShape();
    wheelUntilRef.current = 0;
    shapeUntilRef.current = 0;
    updateHoverGate();
    trackOffset.set(0);
    nextSlotRef.current = 1;
    const snapshot = { ...target, instance: nextInstanceRef.current++, slot: 0 };
    snapshotsRef.current = [snapshot];
    setSnapshots([snapshot]);
    setHasWheelStarted(true);
  }, [resetSurfaceShape, trackOffset, updateHoverGate]);

  useLayoutEffect(() => {
    if (isBrowserNavigation() || fixedCard) {
      cancelPendingSwitch();
      observedCommittedIdentityRef.current = committedIdentity;
      replaceSnapshot({ card: committedCard, identity: committedIdentity });
      return;
    }
    if (observedCommittedIdentityRef.current === committedIdentity) {
      return;
    }

    observedCommittedIdentityRef.current = committedIdentity;

    const pendingSwitch = pendingSwitchRef.current;
    if (pendingSwitch?.target.identity === committedIdentity) return;
    cancelPendingSwitch();

    if (snapshotsRef.current.some((snapshot) => snapshot.identity === committedIdentity)) {
      return;
    }

    appendSnapshot({
      card: committedCard,
      identity: committedIdentity
    });
  }, [appendSnapshot, cancelPendingSwitch, committedCard, committedIdentity, fixedCard, isBrowserNavigation, replaceSnapshot]);

  useLayoutEffect(() => {
    const unsubscribe = subscribeBrowserNavigation(() => {
      cancelPendingSwitch();
      // Stop an optimistic tape even when history resolves to the same route.
      replaceSnapshot({ card: committedCard, identity: committedIdentity });
    });
    return () => {
      cancelPendingSwitch();
      unsubscribe();
    };
  }, [cancelPendingSwitch, committedCard, committedIdentity, replaceSnapshot, subscribeBrowserNavigation]);

  useLayoutEffect(
    () => () => {
      trackRunIdRef.current += 1;
      trackAnimationRef.current?.stop();
      initialRevealUntilRef.current = 0;
      wheelUntilRef.current = 0;
      shapeUntilRef.current = 0;
    },
    []
  );

  const latestSnapshot = snapshots.at(-1) ?? initialSnapshot;

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    initialRevealUntilRef.current = initialRevealRequestedRef.current
      ? performance.now() + (INITIAL_REVEAL_DELAY_SECONDS + INITIAL_REVEAL_DURATION_SECONDS * 0.98) * 1000
      : 0;
    let frame = 0;
    const tick = () => {
      updateHoverGate();
      frame = window.requestAnimationFrame(tick);
    };
    tick();
    return () => {
      window.cancelAnimationFrame(frame);
      initialRevealUntilRef.current = 0;
      delete stage.dataset.avatarMotionBusy;
    };
    // Initial reveal belongs to this mounted wheel, not subsequent route commits.
  }, [updateHoverGate]);

  const animateShapeWithHoverGate = () => {
    shapeUntilRef.current = performance.now() + 560 * 0.98;
    updateHoverGate();
    animateSurfaceShape();
  };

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

    const clickedAt = performance.now();
    const targetPathname = latestSnapshot.card.link;

    if (!targetPathname.startsWith("/") || targetPathname.startsWith("//")) {
      cancelPendingSwitch();
      animateShapeWithHoverGate();
      return;
    }

    event.preventDefault();
    if (fixedCard) {
      animateShapeWithHoverGate();
      navigateWithContentExit(targetPathname, { scroll: "restore" });
      return;
    }
    if (keepWorkAvatar && aboutBackHref) {
      // Case/About exchanges move existing layers; they never turn the tape.
      animateShapeWithHoverGate();
      navigateWithContentExit(targetPathname, { scroll: latestSnapshot.card.variant === "to-home" ? "restore" : "top" });
      return;
    }
    const targetIsWork = keepWorkAvatar && workSlugs.some((slug) => normalizePathname(targetPathname) === `/work/${slug}`);
    const targetCard = targetIsWork ? topCards["to-profile"] : normalizePathname(targetPathname) === "/about" && aboutBackHref
      ? { ...topCards["to-home"], link: aboutBackHref, title: "Назад к кейсу", subtitle: "" }
      : getTopCardForPathname(targetPathname, topCards, workSlugs);
    const target = {
      card: targetCard,
      identity: getCardIdentity(targetIsWork ? "/" : targetPathname, targetCard)
    };
    const stage = stageRef.current;
    const delaySwitch = (stage?.dataset.topCardSwitchDelayed !== undefined && normalizePathname(targetPathname) === "/") ||
      pendingSwitchRef.current?.target.identity === target.identity;
    if (stage) delete stage.dataset.topCardSwitchDelayed;
    cancelPendingSwitch();
    const startSwitch = () => {
      animateShapeWithHoverGate();
      appendSnapshot(target);
    };
    if (delaySwitch) {
      const pendingSwitch = {
        target,
        timer: window.setTimeout(() => {
          if (pendingSwitchRef.current !== pendingSwitch) return;
          pendingSwitchRef.current = null;
          startSwitch();
        }, Math.max(0, DOCKED_SWITCH_DELAY_MS - (performance.now() - clickedAt)))
      };
      pendingSwitchRef.current = pendingSwitch;
      updateHoverGate();
    } else {
      startSwitch();
    }
    navigateWithContentExit(targetPathname, { scroll: latestSnapshot.card.variant === "to-home" ? "restore" : "top" });
  }

  return (
    <motion.div
      ref={stageRef}
      className={styles.topCardStage}
      data-top-card-stage=""
      data-round-button=""
      data-top-card-variant={committedCard.variant}
      {...hoverStageProps}
    >
      <TopCardAvatarHover card={topCards["to-profile"]} />
      <motion.div
        className={[styles.topCardSurface, roundStyles.surface].join(" ")}
        initial={
          shouldRevealInitially
            ? {
                opacity: 0.22,
                filter: "blur(18px)"
              }
            : false
        }
        animate={{
          opacity: 1,
          filter: "blur(0px)",
          scale: 1
        }}
        transition={{
          duration: INITIAL_REVEAL_DURATION_SECONDS,
          delay: INITIAL_REVEAL_DELAY_SECONDS,
          ease: EXPRESSIVE_EASING
        }}
        onAnimationComplete={() => {
          initialRevealUntilRef.current = 0;
          updateHoverGate();
        }}
        style={{ scaleX: surfaceScaleX, scaleY: surfaceScaleY }}
        aria-hidden="true"
      />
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

      <Link
        href={latestSnapshot.card.link}
        scroll={false}
        className={styles.topCardInteractionOverlay}
        aria-label={`${latestSnapshot.card.title}. ${latestSnapshot.card.subtitle}`}
        data-navigation-scroll={latestSnapshot.card.variant === "to-home" ? "restore" : "top"}
        onClick={handleInteractionClick}
        {...getExternalLinkProps(latestSnapshot.card.link)}
      />
    </motion.div>
  );
}

export function AnimatedTopCard({ className, topCards, workSlugs, forceInitialReveal = false, fixedCard, keepWorkAvatar = false, aboutBackHref }: AnimatedTopCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const { classifyPathname, routeKey, navigateWithContentExit } = useNavigationLifecycle();
  const isWork = workSlugs.some((slug) => normalizePathname(routeKey) === `/work/${slug}`);
  const aboutCard = normalizePathname(routeKey) === "/about" && aboutBackHref
    ? { ...topCards["to-home"], link: aboutBackHref, title: "Назад к кейсу", subtitle: "" }
    : getTopCardForPathname(routeKey, topCards, workSlugs);
  const persistentCaseAvatar = keepWorkAvatar && (isWork || (normalizePathname(routeKey) === "/about" && Boolean(aboutBackHref)));
  const committedCard = fixedCard ?? (persistentCaseAvatar ? topCards["to-profile"] : aboutCard);
  const committedIdentity = getCardIdentity(fixedCard || persistentCaseAvatar ? "/" : routeKey, committedCard);
  const [hoverDismissed, setHoverDismissed] = useState(false);
  const [sessionPreview, setSessionPreview] = useState(false);
  const previousVariantRef = useRef(committedCard.variant);

  useLayoutEffect(() => {
    setSessionPreview(false);
    if (!keepWorkAvatar || fixedCard || normalizePathname(routeKey) !== "/") return;
    const mobile = window.matchMedia("(max-width: 767px)");
    let frame = 0;
    let timer = 0;
    const consumed = () => {
      try { return avatarSessionPreviewConsumed || sessionStorage.getItem(AVATAR_SESSION_PREVIEW_KEY) === "true"; }
      catch { return avatarSessionPreviewConsumed; }
    };
    const check = () => {
      frame = 0;
      if (!mobile.matches || consumed() || document.hidden) return;
      if (document.documentElement.dataset.scrollRestoration === "pending") return;
      const stage = document.querySelector<HTMLElement>('[data-avatar-session-owner="true"]');
      if (!stage) return;
      const bounds = stage.getBoundingClientRect();
      const style = getComputedStyle(stage);
      if (bounds.bottom <= 0 || bounds.top >= window.innerHeight || style.visibility !== "visible" || style.display === "none") return;
      const mover = stage.closest<HTMLElement>("[data-avatar-dock-busy]");
      if (stage.dataset.avatarMotionBusy === "true" || mover?.dataset.avatarDockBusy === "true" || mover?.dataset.avatarBrowserFadeBusy === "true") {
        frame = requestAnimationFrame(check);
        return;
      }
      avatarSessionPreviewConsumed = true;
      try { sessionStorage.setItem(AVATAR_SESSION_PREVIEW_KEY, "true"); } catch { /* The in-memory session flag remains available. */ }
      setSessionPreview(true);
      timer = window.setTimeout(() => setSessionPreview(false), 1000);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
    schedule();
    mobile.addEventListener("change", schedule);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("app:scroll-restored", schedule);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      mobile.removeEventListener("change", schedule);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("app:scroll-restored", schedule);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [routeKey, keepWorkAvatar, fixedCard]);

  useLayoutEffect(() => {
    const previousVariant = previousVariantRef.current;
    previousVariantRef.current = committedCard.variant;
    if (previousVariant === "to-profile" || committedCard.variant !== "to-profile") return;

    setHoverDismissed(false);
  }, [committedIdentity, committedCard.variant]);

  const hoverStageProps: AnimatedTopCardWheelProps["hoverStageProps"] = {
    "data-avatar-hover-dismissed": hoverDismissed,
    "data-avatar-session-preview": sessionPreview,
    "data-avatar-session-owner": Boolean(keepWorkAvatar && !fixedCard),
    onClickCapture: (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      setHoverDismissed(true);
    },
    onPointerEnter: () => {
      setHoverDismissed(false);
    },
    onPointerLeave: () => {
      setHoverDismissed(true);
    },
    onFocusCapture: (event) => {
      if (
        event.target.matches(":focus-visible") &&
        !event.currentTarget.contains(event.relatedTarget)
      ) setHoverDismissed(false);
    }
  };

  if (prefersReducedMotion) {
    return (
      <div
        className={styles.topCardStage}
        data-top-card-stage=""
        data-round-button=""
        data-top-card-variant={committedCard.variant}
        {...hoverStageProps}
        onClick={(event) => {
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          navigateWithContentExit(committedCard.link, { scroll: committedCard.variant === "to-home" ? "restore" : "top" });
        }}
      >
        <TopCardAvatarHover card={topCards["to-profile"]} />
        <TopCard
          card={committedCard}
          hideText
          showArrow={false}
          className={[className, styles.topCardReduced].filter(Boolean).join(" ")}
        />
      </div>
    );
  }

  return (
    <AnimatedTopCardWheel
      className={className}
      committedCard={committedCard}
      fixedCard={fixedCard}
      keepWorkAvatar={keepWorkAvatar}
      aboutBackHref={keepWorkAvatar && isWork ? routeKey : aboutBackHref}
      committedIdentity={committedIdentity}
      shouldRevealInitially={forceInitialReveal || classifyPathname(routeKey) === "initial"}
      hoverStageProps={hoverStageProps}
      topCards={topCards}
      workSlugs={workSlugs}
    />
  );
}
