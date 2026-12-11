"use client";

import { animate, easeOut, useMotionValue, useReducedMotion } from "framer-motion";
import { useCallback, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { ProgressiveBlur } from "@/components/design-system/ProgressiveBlur";
import { useNavigationLifecycle } from "./NavigationLifecycleProvider";
import styles from "@/components/shell/site-shell.module.css";

interface ScrollDockTopCardProps {
  children: React.ReactNode;
  mobileChildren: React.ReactNode;
  routeKey: string;
  isWorkPage: boolean;
  isAboutPage: boolean;
  showContacts: boolean;
  aboutFromCase: boolean;
  hasGallery: boolean | undefined;
}

const DOCK_APPROACH_SECONDS = 0.24 * 0.8;
const PREVIOUS_DOCK_OVERSHOOT = 0.025;
const DOCK_OVERSHOOT = PREVIOUS_DOCK_OVERSHOOT * 2;
const DOCK_SETTLE_ARC_PIXELS = 2;
const DOCK_TAIL_RETURN_SPEED = 1.5;
const GALLERY_DELAY_MS = 60;
const MOBILE_CONTROL_SIZE = 44;
const MOBILE_COMPACT_CONTROL_SIZE = 24;
const MOBILE_SCROLL_DIRECT_FRACTION = 0.2;
const MOBILE_SCROLL_COMMIT_DISTANCE = 40;
const MOBILE_SCROLL_IDLE_MS = 180;

function dockApproach(from: number, goal: number) {
  const direction = goal === 1 ? 1 : -1;
  const distance = goal + direction * PREVIOUS_DOCK_OVERSHOOT - from;
  const fraction = (goal - from) / distance;
  // Invert the y component of easeOut's cubic-bezier(0, 0, 0.58, 1)
  // only once, to retain the original approach up to its first goal crossing.
  let low = 0;
  let high = 1;
  for (let i = 0; i < 24; i += 1) {
    const u = (low + high) / 2;
    if (u * u * (3 - 2 * u) < fraction) low = u;
    else high = u;
  }
  const u = (low + high) / 2;
  const timeFraction = u * u * (1.74 - 0.74 * u);
  const slope = (6 * u * (1 - u)) / (u * (3.48 - 2.22 * u));
  return {
    timeFraction,
    duration: DOCK_APPROACH_SECONDS * timeFraction,
    velocity: distance * slope / DOCK_APPROACH_SECONDS
  };
}

function animateDockProgress({
  from, goal, timeScale = 1, tailOvershoot = DOCK_OVERSHOOT, arcLength, onUpdate, onComplete
}: {
  from: number;
  goal: number;
  timeScale?: number;
  tailOvershoot?: number;
  arcLength: () => number;
  onUpdate: (value: number) => void;
  onComplete: () => void;
}) {
  let stopped = false;
  let control: { stop: () => void } | null = null;
  let frame = 0;
  const direction = goal === 1 ? 1 : -1;
  const finish = () => {
    if (stopped) return;
    onUpdate(goal);
    onComplete();
  };
  const startTail = (offset: number, velocity: number) => {
    const overshoot = tailOvershoot / timeScale;
    const referenceVelocity = velocity || dockApproach(goal - direction, goal).velocity / timeScale;
    const decay = Math.abs(referenceVelocity) / (Math.E * overshoot);
    const coefficient = velocity + decay * offset;
    const peakTime = coefficient === 0 ? 0 : Math.max(0, velocity / (decay * coefficient));
    const startedAt = performance.now();
    let settling: { offset: number; startedAt: number; duration: number } | null = null;
    const tick = (now: number) => {
      if (stopped) return;
      const realElapsed = (now - startedAt) / 1000;
      const returning = realElapsed > peakTime;
      const elapsed = returning ? peakTime + (realElapsed - peakTime) * DOCK_TAIL_RETURN_SPEED : realElapsed;
      const attenuation = Math.exp(-decay * elapsed);
      let displacement = (offset + coefficient * elapsed) * attenuation;
      const speed = (velocity - decay * coefficient * elapsed) * attenuation * (returning ? DOCK_TAIL_RETURN_SPEED : 1);
      if (!settling && displacement * speed < 0 && Math.abs(displacement) * arcLength() <= DOCK_SETTLE_ARC_PIXELS) {
        const duration = -2 * displacement / speed;
        if (Number.isFinite(duration) && duration > 0) settling = { offset: displacement, startedAt: now, duration };
      }
      if (settling) {
        const remaining = 1 - (now - settling.startedAt) / (1000 * settling.duration);
        if (remaining <= 0) {
          finish();
          return;
        }
        displacement = settling.offset * remaining * remaining;
      }
      onUpdate(goal + displacement);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
  };
  if (Math.abs(goal - from) < 0.000001) finish();
  else if (direction * (goal - from) <= 0) startTail(from - goal, 0);
  else {
    const approach = dockApproach(from, goal);
    const endEase = easeOut(approach.timeFraction);
    control = animate(from, goal, {
      duration: approach.duration * timeScale,
      ease: (time) => easeOut(time * approach.timeFraction) / endEase,
      onUpdate,
      onComplete: () => { if (!stopped) startTail(0, approach.velocity / timeScale); }
    });
  }
  return {
    stop: () => {
      stopped = true;
      control?.stop();
      window.cancelAnimationFrame(frame);
    }
  };
}

export function ScrollDockTopCard({ children, mobileChildren, routeKey, isWorkPage, isAboutPage, showContacts, aboutFromCase, hasGallery }: ScrollDockTopCardProps) {
  const { isBrowserNavigation, subscribeBrowserNavigation, isNavigationPending, subscribeNavigationPending } = useNavigationLifecycle();
  const slotRef = useRef<HTMLDivElement>(null);
  const moverRef = useRef<HTMLDivElement>(null);
  const mobileBottomRef = useRef<HTMLDivElement | null>(null);
  const mobileBackdropRef = useRef<HTMLDivElement | null>(null);
  const mobileTopGradientRef = useRef<HTMLDivElement | null>(null);
  const mobilePillRef = useRef<HTMLSpanElement | null>(null);
  const mobileExpandRef = useRef<(() => boolean) | null>(null);
  const mobileReadyRef = useRef<(() => void) | null>(null);
  const attachMobileBottom = useCallback((node: HTMLDivElement | null) => {
    mobileBottomRef.current = node;
    if (node) { node.inert = true; mobileReadyRef.current?.(); }
  }, []);
  const [mobilePortalHost, setMobilePortalHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const sync = () => setMobilePortalHost(query.matches ? document.body : null);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  const progress = useMotionValue(0);
  const reducedMotion = useReducedMotion();
  const captureRef = useRef<((event: MouseEvent<HTMLDivElement>) => void) | null>(null);
  const routeChangedRef = useRef<((pathname: string) => void) | null>(null);
  const routeKeyRef = useRef(routeKey);
  const toolbarConfig = useRef({ isWorkPage, isAboutPage, showContacts, aboutFromCase, hasGallery });
  toolbarConfig.current = { isWorkPage, isAboutPage, showContacts, aboutFromCase, hasGallery };

  useLayoutEffect(() => {
    routeKeyRef.current = routeKey;
  }, [routeKey]);

  useLayoutEffect(() => {
    const slot = slotRef.current;
    const mover = moverRef.current;
    if (!slot || !mover) return;

    const desktop = window.matchMedia("(min-width: 768px)");
    let browserRestoring = isBrowserNavigation();
    let fade: Animation | null = null;
    let fadeFrame = 0;
    let fadeGateFrame = 0;
    const stopBrowserFade = () => {
      window.cancelAnimationFrame(fadeFrame);
      window.cancelAnimationFrame(fadeGateFrame);
      fadeFrame = 0;
      fadeGateFrame = 0;
      const previousFade = fade;
      fade = null;
      previousFade?.cancel();
      delete mover.dataset.avatarBrowserFadeBusy;
      mover.style.removeProperty("opacity");
      mover.style.removeProperty("filter");
    };
    const fadeBrowserToolbar = () => {
      stopBrowserFade();
      if (reducedMotion) return;
      mover.dataset.avatarBrowserFadeBusy = "true";
      mover.style.opacity = "0";
      mover.style.filter = "blur(18px)";
      fadeFrame = window.requestAnimationFrame(() => {
        fadeFrame = 0;
        mover.style.removeProperty("opacity");
        mover.style.removeProperty("filter");
        const currentFade = mover.animate(
          [{ opacity: 0, filter: "blur(18px)" }, { opacity: 1, filter: "blur(0px)" }],
          { duration: 1240, delay: 80, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" }
        );
        fade = currentFade;
        const releaseGate = () => {
          if (fade !== currentFade) return;
          window.cancelAnimationFrame(fadeGateFrame);
          fadeGateFrame = 0;
          delete mover.dataset.avatarBrowserFadeBusy;
        };
        currentFade.oncancel = releaseGate;
        currentFade.onfinish = releaseGate;
        const updateFadeGate = () => {
          if (fade !== currentFade) return;
          const timing = currentFade.effect?.getComputedTiming();
          const threshold = timing ? Number(timing.delay) + Number(timing.activeDuration) * 0.98 : 0;
          if (currentFade.playState === "idle" || currentFade.playState === "finished" ||
            Number(currentFade.currentTime ?? 0) >= threshold) {
            releaseGate();
            return;
          }
          fadeGateFrame = window.requestAnimationFrame(updateFadeGate);
        };
        updateFadeGate();
      });
    };
    let docked = false;
    let fixed = false;
    let frame = 0;
    let animation: { stop: () => void } | null = null;
    let departing = false;
    let activeRoute = routeKeyRef.current.replace(/\/+$/, "") || "/";
    let departureRoute: string | null = null;
    let returnFinished = false;
    let homeReady = false;
    let returnFrame = 0;
    let recoveryTimer = 0;

    let runId = 0;
    let source = { x: 0, y: 0 };
    let dock = { x: 0, y: 0 };
    let galleryAnimation: { stop: () => void } | null = null;
    let galleryTimer = 0;
    let galleryPhase = 0;
    let stackPhase = toolbarConfig.current.isWorkPage && isBrowserNavigation() ? 1 : 0;
    let stackHasGallery = toolbarConfig.current.hasGallery !== false;
    let stackAnimation: { stop: () => void } | null = null;
    let avatarStackPhase = stackPhase;
    let avatarStackAnimation: { stop: () => void } | null = null;
    let avatarStackTimer = 0;
    let stackTimer = 0;
    let stackLeaving = false;
    let stackMoving = false;
    let stackCovered = false;
    let contactPhase = toolbarConfig.current.showContacts && isBrowserNavigation() ? 1 : 0;
    let contactAnimation: { stop: () => void } | null = null;
    let contactMoving = false;
    let contactLeaving = false;
    let contactRun = 0;
    let journey: { target: string; reverse: boolean; started: boolean; collapsed: boolean; scroll: { x: number; y: number }; historyBack: boolean; backOnTop: boolean; reopen: boolean } | null = null;
    type MobileControl = { top: HTMLElement; phase: number; goal: number; travel: number; animation: { stop: () => void } | null; timer: number };
    const mobileControls = new Map<HTMLElement, MobileControl>();
    let mobileFloating = false;
    let mobileGoal = false;
    let mobileNavigationLeaving = false;
    let mobileTopToTop = false;
    let mobileRun = 0;
    let mobileCompactPhase = 0;
    let mobileCompactGoal = 0;
    let mobileCompactAnimation: { stop: () => void } | null = null;
    let mobileBlendPhase = 0;
    let mobileBlendGoal = 0;
    let mobileBlendAnimation: { stop: () => void } | null = null;
    let mobilePillPhase = 0;
    let mobilePillGoal = 0;
    let mobilePillAnimation: { stop: () => void } | null = null;
    let mobilePillRun = 0;
    let mobilePillReady = false;
    let mobileHybridReady = false;
    type MobileScrollGesture = { direction: number; originPhase: number; rollbackGoal: number; goal: number; distance: number; committed: boolean };
    let mobileScrollGesture: MobileScrollGesture | null = null;
    let mobileScrollIdleTimer = 0;
    let mobileScrollEndFrame = 0;
    let mobileTouchActive = false;
    let mobileScrollInputBlocked = false;
    let mobileCompactSpringRun = 0;
    let mobileCompactSpringActive = false;
    let mobileLastScrollY = window.scrollY;
    let mobileLayoutWidth = document.documentElement.clientWidth;
    let previousDesktopMatch = desktop.matches;
    const controlSelector = "[data-dock-anchor], [data-gallery-orbit], [data-avatar-orbit], [data-contact-orbit]";
    const mobileSpace = (name: string, fallback: number) => {
      const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const number = Number.parseFloat(value);
      if (!Number.isFinite(number)) return fallback;
      return number * (value.endsWith("rem") ? Number.parseFloat(getComputedStyle(document.documentElement).fontSize) : 1);
    };
    const mobileButtonsMoving = () => [...mobileControls.values()].some((state) => state.animation || state.timer || state.phase !== state.goal);
    const renderMobileBlend = () => {
      if (mobileTopGradientRef.current) mobileTopGradientRef.current.style.opacity = String(1 - mobileBlendPhase);
      const blend = mobileBackdropRef.current;
      if (!blend) return;
      blend.style.setProperty("--mobile-toolbar-blend-alpha", String(mobileBlendPhase));
      blend.style.translate = "0px " + (reducedMotion ? 0 : (1 - mobileBlendPhase) * mobileSpace("--space-lg", 16)) + "px";
    };
    const setMobileBlend = (visible: boolean, immediate = false) => {
      const goal = visible ? 1 : 0;
      if (mobileBlendGoal === goal && (mobileBlendAnimation || mobileBlendPhase === goal) && !immediate) return;
      mobileBlendGoal = goal;
      mobileBlendAnimation?.stop();
      mobileBlendAnimation = null;
      const blend = mobileBackdropRef.current;
      if (!blend) return;
      if (visible) blend.dataset.mobileActive = "";
      const complete = () => {
        mobileBlendAnimation = null;
        mobileBlendPhase = goal;
        renderMobileBlend();
        if (!goal) delete blend.dataset.mobileActive;
      };
      if (immediate || reducedMotion) { complete(); return; }
      mobileBlendAnimation = animate(mobileBlendPhase, goal, {
        duration: 0.28, ease: [0.22, 1, 0.36, 1],
        onUpdate: (value) => { mobileBlendPhase = value; renderMobileBlend(); }, onComplete: complete
      });
    };
    const renderMobilePill = () => {
      const pill = mobilePillRef.current;
      if (!pill) return;
      pill.style.opacity = String(mobilePillPhase);
      pill.style.filter = "blur(" + (reducedMotion ? 0 : (1 - mobilePillPhase) * 18) + "px)";
    };
    const setMobilePill = (visible: boolean, immediate = false) => {
      const goal = visible ? 1 : 0;
      if (!visible) mobilePillReady = false;
      if (mobilePillGoal === goal && (mobilePillAnimation || mobilePillPhase === goal) && !immediate) return;
      const currentPillRun = ++mobilePillRun;
      mobilePillGoal = goal;
      mobilePillAnimation?.stop();
      mobilePillAnimation = null;
      const complete = () => {
        if (currentPillRun !== mobilePillRun) return;
        mobilePillAnimation = null;
        mobilePillPhase = goal;
        renderMobilePill();
        if (goal) {
          mobilePillReady = true;
          if (mobileGoal && !mobileNavigationLeaving && !mobileButtonsMoving() && Math.abs(mobileCompactGoal - mobileCompactPhase) >= 0.000001) {
            setMobileCompact(mobileCompactGoal === 1);
          } else if (!mobileCompactAnimation) {
            mobileHybridReady = true;
          }
        } else { finishMobileExit(); maybeRevealMobilePill(); }
      };
      if (immediate || reducedMotion) { complete(); return; }
      mobilePillAnimation = animate(mobilePillPhase, goal, {
        duration: 0.36, ease: [0.22, 1, 0.36, 1],
        onUpdate: (value) => { mobilePillPhase = value; renderMobilePill(); }, onComplete: complete
      });
    };
    const setMobileCompact = (compact: boolean, immediate = false) => {
      resetMobileScrollGesture();
      const previousGoal = mobileCompactGoal;
      mobileCompactGoal = compact ? 1 : 0;
      if (!mobileGoal || mobileNavigationLeaving || mobileButtonsMoving()) return;
      // Down-scroll intent is queued until the container has fully appeared.
      if (compact && !mobilePillReady) return;
      if (previousGoal === mobileCompactGoal && mobileCompactAnimation && !immediate) return;
      mobileCompactAnimation?.stop();
      mobileCompactAnimation = null;
      const goal = mobileCompactGoal;
      const complete = () => {
        mobileCompactAnimation = null;
        mobileCompactPhase = goal;
        if (mobilePillReady && mobileGoal && !mobileButtonsMoving()) mobileHybridReady = true;
        paintMobile();
        maybeRevealMobilePill();
      };
      if (immediate || reducedMotion || Math.abs(mobileCompactPhase - goal) < 0.000001) { complete(); return; }
      mobileCompactAnimation = animate(mobileCompactPhase, goal, {
        duration: 0.28, ease: [0.22, 1, 0.36, 1],
        onUpdate: (value) => { mobileCompactPhase = value; paintMobile(); }, onComplete: complete
      });
    };
    const maybeRevealMobilePill = () => {
      if (!mobileGoal || mobileNavigationLeaving || mobileButtonsMoving()) return;
      if (!mobilePillReady) {
        setMobilePill(true);
        return;
      }
      if (mobileScrollGesture || mobileCompactSpringActive) return;
      if (Math.abs(mobileCompactGoal - mobileCompactPhase) >= 0.000001 && !mobileCompactAnimation) {
        setMobileCompact(mobileCompactGoal === 1);
      }
    };
    const resetMobileScrollGesture = (resolve = false) => {
      window.clearTimeout(mobileScrollIdleTimer);
      mobileScrollIdleTimer = 0;
      window.cancelAnimationFrame(mobileScrollEndFrame);
      mobileScrollEndFrame = 0;
      const gesture = mobileScrollGesture;
      const ownedMotion = Boolean(gesture || mobileCompactSpringActive);
      mobileScrollGesture = null;
      mobileCompactSpringRun += 1;
      if (ownedMotion) {
        mobileCompactAnimation?.stop();
        mobileCompactAnimation = null;
        if (resolve) {
          const rest = gesture && !gesture.committed ? gesture.rollbackGoal : mobileCompactGoal;
          mobileCompactGoal = rest;
          mobileCompactPhase = rest;
        }
      }
      mobileCompactSpringActive = false;
      mobileLastScrollY = window.scrollY;
    };
    const springMobileCompact = (goal: number) => {
      mobileCompactAnimation?.stop();
      mobileCompactAnimation = null;
      const currentRun = ++mobileCompactSpringRun;
      mobileCompactGoal = goal;
      mobileCompactSpringActive = true;
      const complete = () => {
        if (currentRun !== mobileCompactSpringRun) return;
        mobileCompactAnimation = null;
        mobileCompactSpringActive = false;
        mobileCompactPhase = goal;
        paintMobile();
      };
      if (reducedMotion || Math.abs(mobileCompactPhase - goal) < 0.000001) { complete(); return; }
      mobileCompactAnimation = animateDockProgress({
        from: mobileCompactPhase, goal,
        arcLength: () => MOBILE_CONTROL_SIZE - MOBILE_COMPACT_CONTROL_SIZE,
        onUpdate: (value) => {
          if (currentRun !== mobileCompactSpringRun) return;
          mobileCompactPhase = value;
          paintMobile();
        },
        onComplete: complete
      });
    };
    const finishMobileScrollGesture = () => {
      if (desktop.matches || mobileTouchActive) return;
      // scrollend can arrive before the last coalesced scroll frame.
      if (frame) {
        window.cancelAnimationFrame(mobileScrollEndFrame);
        mobileScrollEndFrame = window.requestAnimationFrame(() => {
          mobileScrollEndFrame = 0;
          finishMobileScrollGesture();
        });
        return;
      }
      window.clearTimeout(mobileScrollIdleTimer);
      mobileScrollIdleTimer = 0;
      const remainder = window.scrollY - mobileLastScrollY;
      if (!mobileScrollInputBlocked && mobileScrollGesture && remainder * mobileScrollGesture.direction > 0) {
        // Include the final subpixel remainder before deciding commit/rollback.
        followMobileScroll(remainder);
      }
      mobileScrollInputBlocked = false;
      mobileLastScrollY = window.scrollY;
      const gesture = mobileScrollGesture;
      mobileScrollGesture = null;
      if (gesture && !gesture.committed) springMobileCompact(gesture.rollbackGoal);
    };
    const scheduleMobileScrollEnd = () => {
      window.clearTimeout(mobileScrollIdleTimer);
      mobileScrollIdleTimer = window.setTimeout(finishMobileScrollGesture, MOBILE_SCROLL_IDLE_MS);
    };
    const followMobileScroll = (delta: number) => {
      const direction = delta > 0 ? 1 : -1;
      const goal = direction > 0 ? 1 : 0;
      let gesture = mobileScrollGesture;
      if (!gesture && mobileCompactSpringActive && mobileCompactGoal === goal) return;
      if (!gesture || gesture.direction !== direction) {
        const rollbackGoal = gesture && !gesture.committed ? gesture.rollbackGoal : mobileCompactGoal;
        mobileCompactAnimation?.stop();
        mobileCompactAnimation = null;
        mobileCompactSpringRun += 1;
        mobileCompactSpringActive = false;
        gesture = { direction, originPhase: mobileCompactPhase, rollbackGoal, goal, distance: 0, committed: false };
        mobileScrollGesture = gesture;
        mobileCompactGoal = goal;
      }
      // The spring owns the rest of this direction once its threshold is met.
      if (gesture.committed) return;
      if (reducedMotion) {
        gesture.committed = true;
        springMobileCompact(goal);
        return;
      }
      gesture.distance += Math.abs(delta);
      const directProgress = Math.min(1, gesture.distance / MOBILE_SCROLL_COMMIT_DISTANCE);
      mobileCompactPhase = gesture.originPhase + (goal - gesture.originPhase) * MOBILE_SCROLL_DIRECT_FRACTION * directProgress;
      paintMobile();
      if (directProgress === 1) {
        gesture.committed = true;
        springMobileCompact(goal);
      }
    };
    mobileExpandRef.current = () => {
      if (desktop.matches || !mobileGoal || (mobileCompactPhase <= 0.001 && mobileCompactGoal === 0)) return false;
      setMobileCompact(false);
      return true;
    };
    const clearMobileControls = () => {
      mobileControls.forEach((state, control) => {
        state.animation?.stop();
        window.clearTimeout(state.timer);
        [control, state.top].forEach((element) => {
          element.style.removeProperty("translate");
          element.style.removeProperty("scale");
          element.style.removeProperty("filter");
          element.style.removeProperty("opacity");
        });
      });
      mobileControls.clear();
    };
    const clearMobileFloating = (immediate = false) => {
      resetMobileScrollGesture();
      mobileHybridReady = false;
      mobileRun += 1;
      mobileGoal = false;
      mobileFloating = false;
      clearMobileControls();
      mobileCompactAnimation?.stop();
      mobileCompactAnimation = null;
      mobileCompactPhase = 0;
      mobileCompactGoal = 0;
      setMobileBlend(false, immediate);
      setMobilePill(false, true);
      const bottom = mobileBottomRef.current;
      if (bottom) { delete bottom.dataset.mobileActive; bottom.inert = true; }
      mover.inert = !desktop.matches && mobileNavigationLeaving;
    };
    // Pack the final visible slots independently of entry scales. A single
    // uniform compact scale changes circles and their icon contents together.
    const layoutMobileBottom = () => {
      const bottom = mobileBottomRef.current;
      if (!bottom) return [];
      const config = toolbarConfig.current;
      const stage = bottom.querySelector<HTMLElement>("[data-dock-anchor]");
      const gallery = bottom.querySelector<HTMLElement>("[data-gallery-orbit]");
      const avatar = bottom.querySelector<HTMLElement>("[data-avatar-orbit]");
      const contacts = bottom.querySelector<HTMLElement>("[data-contact-navigation]");
      if (!stage || !gallery || !avatar) return [];
      stage.style.visibility = config.isWorkPage || config.aboutFromCase ? "visible" : "hidden";
      stage.inert = !config.isWorkPage && !config.aboutFromCase;
      gallery.style.visibility = config.isWorkPage && config.hasGallery !== false ? "visible" : "hidden";
      gallery.inert = !config.isWorkPage || config.hasGallery === false;
      avatar.style.visibility = config.aboutFromCase ? "hidden" : "visible";
      avatar.inert = config.aboutFromCase;
      if (contacts) {
        contacts.style.visibility = config.showContacts ? "visible" : "hidden";
        contacts.inert = !config.showContacts;
      }
      const controls = Array.from(bottom.querySelectorAll<HTMLElement>(controlSelector)).filter((control) => getComputedStyle(control).visibility !== "hidden");
      const size = MOBILE_CONTROL_SIZE - (MOBILE_CONTROL_SIZE - MOBILE_COMPACT_CONTROL_SIZE) * mobileCompactPhase;
      const paddingY = mobileSpace("--space-sm", 8);
      const expandedPaddingX = mobileSpace("--layout-mobile-page-gutter", 20);
      const paddingX = expandedPaddingX + (paddingY - expandedPaddingX) * mobileCompactPhase;
      const expandedGap = mobileSpace("--space-lg", 16);
      const gap = expandedGap + (mobileSpace("--space-2xs", 4) - expandedGap) * mobileCompactPhase;
      const width = controls.length * size + Math.max(0, controls.length - 1) * gap + paddingX * 2;
      bottom.style.width = width + "px";
      bottom.style.height = (size + paddingY * 2) + "px";
      controls.forEach((control, index) => {
        const parent = control.hasAttribute("data-contact-orbit") ? control.parentElement : null;
        const sourceX = control.offsetLeft + (parent?.offsetLeft ?? 0) + control.offsetWidth / 2;
        const sourceY = control.offsetTop + (parent?.offsetTop ?? 0) + control.offsetHeight / 2;
        control.style.transform = "none";
        control.style.setProperty("--mobile-toolbar-slot-x", (paddingX + size / 2 + index * (size + gap) - sourceX) + "px");
        control.style.setProperty("--mobile-toolbar-slot-y", (paddingY + size / 2 - sourceY) + "px");
        const state = mobileControls.get(control);
        const entryScale = state ? 1 / 1.5 + (1 - 1 / 1.5) * state.phase : 1;
        control.style.translate = "var(--mobile-toolbar-slot-x) calc(var(--mobile-toolbar-slot-y) + " + (state ? (1 - state.phase) * state.travel : 0) + "px)";
        control.style.scale = String(entryScale * size / MOBILE_CONTROL_SIZE);
      });
      return controls;
    };
    const positionMobile = (controls: HTMLElement[]) => {
      const bottom = mobileBottomRef.current;
      if (!bottom || !controls.length) return;
      const viewport = window.visualViewport;
      bottom.style.left = ((viewport?.offsetLeft ?? 0) + ((viewport?.width ?? window.innerWidth) - bottom.offsetWidth) / 2) + "px";
      const focused = document.activeElement;
      const editableFocused = focused instanceof HTMLElement && (focused.isContentEditable || focused.matches("input, textarea, select"));
      if (viewport && (Math.abs(viewport.scale - 1) > 0.001 || editableFocused)) {
        const inset = Number.parseFloat(getComputedStyle(bottom).bottom) || mobileSpace("--space-sm", 8);
        bottom.style.top = (viewport.offsetTop + viewport.height - inset - bottom.offsetHeight) + "px";
      } else {
        // Let the browser compositor anchor normal browsing to CSS bottom;
        // toolbar-chrome viewport updates must not become discrete JS jumps.
        bottom.style.removeProperty("top");
      }
    };
    const finishMobileExit = () => {
      if (!mobileFloating || mobileGoal) return;
      if ([...mobileControls.values()].some((state) => state.animation || state.timer || state.phase !== 0) || mobilePillAnimation) return;
      clearMobileFloating();
    };
    const renderMobileControl = (control: HTMLElement, state: MobileControl) => {
      const bottomHidden = Math.max(0, Math.min(1, 1 - state.phase));
      const topHidden = Math.max(0, Math.min(1, state.phase));
      control.style.translate = "var(--mobile-toolbar-slot-x) calc(var(--mobile-toolbar-slot-y) + " + ((1 - state.phase) * state.travel) + "px)";
      const size = MOBILE_CONTROL_SIZE - (MOBILE_CONTROL_SIZE - MOBILE_COMPACT_CONTROL_SIZE) * mobileCompactPhase;
      control.style.scale = String((1 / 1.5 + (1 - 1 / 1.5) * state.phase) * size / MOBILE_CONTROL_SIZE);
      control.style.filter = "blur(" + (bottomHidden * 18) + "px)";
      control.style.opacity = String(1 - bottomHidden);
      const topScale = 1 - (1 - 1 / 1.5) * state.phase;
      const topStage = mover.querySelector<HTMLElement>("[data-dock-anchor]");
      const topGallery = mover.querySelector<HTMLElement>("[data-gallery-orbit]");
      const topOrbitX = state.top.hasAttribute("data-avatar-orbit") && toolbarConfig.current.isWorkPage
        ? ((topGallery?.offsetLeft ?? 0) - (topStage?.offsetLeft ?? 0)) * (stackHasGallery ? 2 : 1) : 0;
      // Independent scale precedes the retained orbit transform. Compensate
      // that translation so the vertical reveal keeps its horizontal slot.
      state.top.style.translate = ((1 - topScale) * topOrbitX) + "px " + (-state.phase * state.travel) + "px";
      state.top.style.scale = String(topScale);
      state.top.style.filter = "blur(" + (topHidden * 18) + "px)";
      state.top.style.opacity = String(1 - topHidden);
    };
    const animateMobileControl = (control: HTMLElement, state: MobileControl, index: number, immediate: boolean) => {
      state.animation?.stop();
      window.clearTimeout(state.timer);
      state.timer = 0;
      state.goal = mobileGoal ? 1 : 0;
      const currentRun = mobileRun;
      const complete = () => {
        if (currentRun !== mobileRun) return;
        state.phase = state.goal;
        state.animation = null;
        renderMobileControl(control, state);
        finishMobileExit();
        paintGallery();
        maybeRevealMobilePill();
      };
      renderMobileControl(control, state);
      if (immediate || reducedMotion || Math.abs(state.phase - state.goal) < 0.000001) { complete(); return; }
      const begin = () => {
        state.timer = 0;
        if (currentRun !== mobileRun) return;
        state.animation = animateDockProgress({
          from: state.phase, goal: state.goal, arcLength: () => state.travel,
          onUpdate: (value) => { state.phase = value; renderMobileControl(control, state); },
          onComplete: complete
        });
      };
      if (index === 0) begin();
      else state.timer = window.setTimeout(begin, index * GALLERY_DELAY_MS);
    };
    const paintMobile = () => {
      if (desktop.matches) return;
      const bottom = mobileBottomRef.current;
      if (!bottom) return;
      const controls = layoutMobileBottom();
      positionMobile(controls);
      if (!mobileFloating) return;
      const topControls = Array.from(mover.querySelectorAll<HTMLElement>(controlSelector));
      const bottomControls = Array.from(bottom.querySelectorAll<HTMLElement>(controlSelector));
      const inset = Number.parseFloat(getComputedStyle(bottom).bottom) || 16;
      controls.forEach((control) => {
        if (!mobileControls.has(control)) {
          const top = topControls[bottomControls.indexOf(control)];
          if (top) mobileControls.set(control, { top, phase: mobileGoal ? 1 : 0, goal: mobileGoal ? 1 : 0, travel: control.offsetHeight + inset, animation: null, timer: 0 });
        }
      });
      mobileControls.forEach((state, control) => {
        if (!controls.includes(control)) {
          state.animation?.stop(); window.clearTimeout(state.timer);
          [control, state.top].forEach((element) => { element.style.removeProperty("translate"); element.style.removeProperty("scale"); element.style.removeProperty("filter"); element.style.removeProperty("opacity"); });
          mobileControls.delete(control);
        }
      });
    };
    const moveMobile = (visible: boolean, immediate = false) => {
      const bottom = mobileBottomRef.current;
      if (!bottom) return;
      if (!visible && !mobileFloating) {
        mover.inert = mobileNavigationLeaving;
        bottom.inert = true;
        paintMobile();
        return;
      }
      if (mobileFloating && mobileGoal === visible) {
        mover.inert = visible || mobileNavigationLeaving;
        bottom.inert = !visible || mobileNavigationLeaving;
        paintMobile();
        return;
      }
      const entering = visible && !mobileGoal;
      resetMobileScrollGesture();
      mobileRun += 1;
      mobileGoal = visible;
      if (entering) {
        mobileHybridReady = false;
        mobileCompactAnimation?.stop();
        mobileCompactAnimation = null;
        mobileCompactPhase = 0;
        mobilePillRun += 1;
        mobilePillAnimation?.stop();
        mobilePillAnimation = null;
        mobilePillGoal = 0;
        mobilePillPhase = 0;
        mobilePillReady = false;
        renderMobilePill();
      }
      if (stackMoving || stackAnimation || stackTimer || avatarStackAnimation || avatarStackTimer || contactMoving) {
        startStack(toolbarConfig.current.isWorkPage, true);
        startContacts(toolbarConfig.current.showContacts, true);
      }
      if (!visible) {
        mobileCompactAnimation?.stop();
        mobileCompactAnimation = null;
      }
      const controls = layoutMobileBottom();
      const topControls = Array.from(mover.querySelectorAll<HTMLElement>(controlSelector));
      const bottomControls = Array.from(bottom.querySelectorAll<HTMLElement>(controlSelector));
      const inset = Number.parseFloat(getComputedStyle(bottom).bottom) || 16;
      mobileControls.forEach((state) => { state.animation?.stop(); state.animation = null; window.clearTimeout(state.timer); state.timer = 0; });
      controls.forEach((control) => {
        const top = topControls[bottomControls.indexOf(control)];
        if (top && !mobileControls.has(control)) mobileControls.set(control, { top, phase: 0, goal: visible ? 1 : 0, travel: control.offsetHeight + inset, animation: null, timer: 0 });
      });
      mobileFloating = true;
      bottom.dataset.mobileActive = "";
      setMobileBlend(visible, immediate);
      setMobilePill(false, immediate);
      positionMobile(controls);
      mobileControls.forEach((state, control) => renderMobileControl(control, state));
      mover.inert = visible || mobileNavigationLeaving;
      bottom.inert = !visible || mobileNavigationLeaving;
      const entries = [...mobileControls.entries()];
      entries.forEach(([control, state], index) => animateMobileControl(control, state, index, immediate));
      if (!entries.length) { finishMobileExit(); maybeRevealMobilePill(); }
    };
    const resetGallery = () => {
      window.clearTimeout(galleryTimer);
      galleryTimer = 0;
      galleryAnimation?.stop();
      galleryAnimation = null;
      galleryPhase = 0;
    };
    const writePosition = (point: { x: number; y: number }) => {
      mover.style.left = point.x + "px";
      mover.style.top = point.y + "px";
    };
    const contactRadius = () => {
      const nav = mover.querySelector<HTMLElement>("[data-contact-navigation]");
      const last = nav?.lastElementChild as HTMLElement | null;
      const stage = mover.querySelector<HTMLElement>("[data-dock-anchor]");
      if (!nav || !last || !stage) return 1;
      return Math.hypot(nav.offsetLeft + last.offsetLeft + last.offsetWidth / 2 - stage.offsetLeft - stage.offsetWidth / 2,
        nav.offsetTop + last.offsetTop + last.offsetHeight / 2 - stage.offsetTop - stage.offsetHeight / 2);
    };
    const paintGallery = () => {
      const gallery = mover.querySelector<HTMLElement>("[data-gallery-orbit]");
      const avatar = mover.querySelector<HTMLElement>("[data-avatar-orbit]");
      const stage = mover.querySelector<HTMLElement>("[data-dock-anchor]");
      if (!stage || !avatar || !gallery) return;
      const dx = gallery.offsetLeft + gallery.offsetHeight / 2 - stage.offsetLeft - stage.offsetWidth / 2;
      const angle = Math.PI * galleryPhase / 2;
      const x = dx * Math.cos(angle) * stackPhase;
      const y = dx * Math.sin(angle) * stackPhase;
      gallery.style.transform = "translate(" + (x - dx) + "px, " + y + "px)";
      avatar.style.transform = "translate(" + (dx * Math.cos(angle) * avatarStackPhase * (stackHasGallery ? 2 : 1)) + "px, " + (dx * Math.sin(angle) * avatarStackPhase * (stackHasGallery ? 2 : 1)) + "px)";
      const contacts = mover.querySelector<HTMLElement>("[data-contact-navigation]");
      const contactVisible = contactMoving || contactPhase !== 0;
      if (contacts) {
        contacts.style.visibility = contactVisible ? "visible" : "hidden";
        contacts.inert = !toolbarConfig.current.showContacts || contactLeaving || !contactVisible;
        contacts.querySelectorAll<HTMLElement>("[data-contact-orbit]").forEach((contact) => {
          const restX = contacts.offsetLeft + contact.offsetLeft + contact.offsetWidth / 2 - stage.offsetLeft - stage.offsetWidth / 2;
          const restY = contacts.offsetTop + contact.offsetTop + contact.offsetHeight / 2 - stage.offsetTop - stage.offsetHeight / 2;
          const radius = Math.hypot(restX, restY);
          const contactAngle = Math.atan2(restY, restX) + angle;
          contact.style.transform = `translate(${radius * Math.cos(contactAngle) * contactPhase - restX}px, ${radius * Math.sin(contactAngle) * contactPhase - restY}px)`;
        });
      }
      mover.dataset.avatarDockBusy = String(Boolean(animation || galleryAnimation || galleryTimer || stackMoving || stackTimer || avatarStackAnimation || avatarStackTimer || contactMoving || contactAnimation || [...mobileControls.values()].some((state) => state.animation || state.timer)));
      const expanded = stackMoving || stackPhase !== 0 || avatarStackPhase !== 0 || Boolean(avatarStackAnimation || avatarStackTimer);
      const backOnTop = toolbarConfig.current.aboutFromCase || Boolean(journey?.backOnTop);
      const tail = backOnTop && stackCovered ? dx * (stackHasGallery ? 2 : 1) * stackPhase : 0;
      stage.style.transform = "translate(" + tail + "px, 0px)";
      stage.style.visibility = expanded || backOnTop ? "visible" : "hidden";
      stage.style.zIndex = backOnTop ? "4" : "1";
      stage.inert = stackLeaving || (!toolbarConfig.current.isWorkPage && !toolbarConfig.current.aboutFromCase);
      avatar.style.visibility = (!expanded || stackCovered) && backOnTop ? "hidden" : "visible";
      avatar.inert = !expanded && backOnTop;
      gallery.style.visibility = expanded && stackHasGallery && !(backOnTop && stackCovered) ? "visible" : "hidden";
      gallery.inert = !toolbarConfig.current.isWorkPage || stackLeaving || !stackHasGallery;
      // Gallery is persistent stack content, never a page-exit target.
      paintMobile();
    };
    const startContacts = (expanded: boolean, immediate = false, onComplete?: () => void) => {
      const currentContactRun = ++contactRun;
      contactAnimation?.stop();
      contactAnimation = null;
      contactLeaving = !expanded;
      const goal = expanded ? 1 : 0;
      const finish = () => {
        if (currentContactRun !== contactRun) return;
        contactPhase = goal;
        contactAnimation = null;
        contactMoving = false;
        paintGallery();
        onComplete?.();
        releaseHomeReturn();
      };
      contactMoving = !immediate && !reducedMotion && Math.abs(contactPhase - goal) >= 0.000001;
      paintGallery();
      if (!contactMoving) { finish(); return; }
      contactAnimation = animateDockProgress({
        from: contactPhase, goal,
        arcLength: contactRadius,
        onUpdate: (value) => { contactPhase = value; paintGallery(); },
        onComplete: finish
      });
    };
    const startStack = (expanded: boolean, immediate = false) => {
      window.clearTimeout(stackTimer);
      window.clearTimeout(avatarStackTimer);
      avatarStackTimer = 0;
      avatarStackAnimation?.stop();
      avatarStackAnimation = null;
      stackAnimation?.stop();
      stackAnimation = null;
      const goal = expanded ? 1 : 0;
      const beginAvatar = () => {
        avatarStackTimer = 0;
        if (immediate || reducedMotion || Math.abs(avatarStackPhase - goal) < 0.000001) {
          avatarStackPhase = goal;
          paintGallery();
          return;
        }
        avatarStackAnimation = animateDockProgress({
          from: avatarStackPhase, goal,
          tailOvershoot: expanded ? DOCK_OVERSHOOT * 2 : DOCK_OVERSHOOT,
          arcLength: () => {
            const stage = mover.querySelector<HTMLElement>("[data-dock-anchor]");
            const gallery = mover.querySelector<HTMLElement>("[data-gallery-orbit]");
            return Math.max(1, Math.abs((gallery?.offsetLeft ?? 0) - (stage?.offsetLeft ?? 0)) * (stackHasGallery ? 2 : 1));
          },
          onUpdate: (value) => {
            avatarStackPhase = value;
            if (!expanded && value <= 0 && stackPhase <= 0) stackCovered = true;
            paintGallery();
          },
          onComplete: () => {
            avatarStackAnimation = null;
            paintGallery();
            releaseHomeReturn();
          }
        });
      };
      // Each control owns its expansion tail; both approaches start together.
      beginAvatar();
      if (expanded) stackCovered = false;
      stackMoving = !immediate && !reducedMotion && Math.abs(stackPhase - goal) >= 0.000001;
      paintGallery();
      const begin = () => {
        stackTimer = 0;
        if (immediate || reducedMotion || Math.abs(stackPhase - goal) < 0.000001) {
          stackPhase = goal;
          stackMoving = false;
          paintGallery();
          return;
        }
        stackAnimation = animateDockProgress({
          from: stackPhase, goal,
          tailOvershoot: expanded ? DOCK_OVERSHOOT * 1.5 : DOCK_OVERSHOOT,
          arcLength: () => {
            const stage = mover.querySelector<HTMLElement>("[data-dock-anchor]");
            const gallery = mover.querySelector<HTMLElement>("[data-gallery-orbit]");
            return Math.max(1, Math.abs((gallery?.offsetLeft ?? 0) - (stage?.offsetLeft ?? 0)) * (stackHasGallery ? 2 : 1));
          },
          onUpdate: (value) => {
            stackPhase = value;
            if (!expanded && value <= 0 && avatarStackPhase <= 0) stackCovered = true;
            paintGallery();
            if (journey?.reverse && !journey.started && value >= 0.98 && activeRoute === journey.target) startReverseMove();
          },
          onComplete: () => {
            stackAnimation = null;
            stackMoving = false;
            paintGallery();
            if (journey) {
              if (journey.reverse && !journey.started && activeRoute === journey.target) startReverseMove();
              else releaseHomeReturn();
            } else if (stackLeaving && !toolbarConfig.current.isWorkPage) {
              stackLeaving = false;
              paintGallery();
              evaluate(true, true);
            }
          }
        });
      };
      begin();
    };

    const restoreFlow = (immediate = true) => {
      writePosition({ x: 0, y: 0 });
      delete mover.dataset.scrollDockFixed;
      fixed = false;
      progress.set(0);
      if (immediate) resetGallery();
      paintGallery();
    };
    const returnScroll = () => ({
      x: Math.min(Math.max(0, journey?.scroll.x ?? 0), Math.max(0, document.documentElement.scrollWidth - window.innerWidth)),
      y: Math.min(Math.max(0, journey?.scroll.y ?? 0), Math.max(0, document.documentElement.scrollHeight - window.innerHeight))
    });
    const releaseHomeReturn = () => {
      if (!departing || !returnFinished || !homeReady || stackMoving || stackTimer || avatarStackAnimation || avatarStackTimer || contactMoving || contactAnimation) return;
      if (journey?.reverse || journey?.historyBack) {
        const expected = returnScroll();
        // Route commit precedes native Back scroll restoration. Keep the
        // predicted viewport endpoint fixed until the real slot catches up.
        if (Math.abs(window.scrollX - expected.x) > 1 || Math.abs(window.scrollY - expected.y) > 1 || galleryAnimation || galleryTimer) return;
      }
      window.clearTimeout(recoveryTimer);
      const reverse = journey?.reverse;
      const historyBack = journey?.historyBack;
      const reopen = journey?.reopen;
      journey = null;
      stackLeaving = false;
      departing = false;
      departureRoute = null;
      if ((reverse || historyBack) && slot.getBoundingClientRect().top <= 0 && desktop.matches && destination().fits) {
        // The incoming page may finish laying out after the journey captured
        // its endpoint. Commit the same measured dock used by ordinary scroll.
        dock = destination();
        const anchor = slot.getBoundingClientRect();
        source = { x: anchor.left, y: anchor.top };
        writePosition(dock);
        docked = true;
        progress.set(1);
        galleryPhase = 1;
        paintGallery();
      } else restoreFlow();
      if (reopen) {
        if (toolbarConfig.current.hasGallery !== undefined) stackHasGallery = toolbarConfig.current.hasGallery;
        startStack(true, false);
      }
      if (toolbarConfig.current.showContacts) startContacts(true);
    };
    const destination = () => {
      const anchor = slot.getBoundingClientRect();
      const stage = mover.querySelector<HTMLElement>("[data-dock-anchor]");
      const main = slot.closest("main");
      const heading = main?.querySelector<HTMLElement>(`.${styles.headerText}`);
      const computed = getComputedStyle(slot);
      const horizontalGap = Number.parseFloat(computed.getPropertyValue("--home-section-gap"));
      const top = Number.parseFloat(computed.getPropertyValue("--home-section-title-gap"));
      const textLeft = heading?.getBoundingClientRect().left ??
        anchor.left + Number.parseFloat(computed.getPropertyValue("--home-rounding-compensation"));
      const stageOffset = stage ? stage.offsetLeft + (stage.offsetParent instanceof HTMLElement ? stage.offsetParent.offsetLeft : 0) : 0;
      const stageWidth = stage?.offsetWidth ?? 44;
      const buttonLeft = textLeft - horizontalGap - stageWidth;
      return { x: buttonLeft - stageOffset, y: top, fits: buttonLeft >= 0 };
    };
    const startGallery = (toDock: boolean, immediate: boolean, timeScale: number) => {
      const gallery = mover.querySelector<HTMLElement>("[data-gallery-orbit], [data-avatar-orbit]");
      const stage = mover.querySelector<HTMLElement>("[data-dock-anchor]");
      if (!gallery || !stage) {
        resetGallery();
        return;
      }
      window.clearTimeout(galleryTimer);
      galleryTimer = 0;
      galleryAnimation?.stop();
      galleryAnimation = null;
      const begin = () => {
        galleryTimer = 0;
        const goal = toDock ? 1 : 0;
        const from = galleryPhase;
        if (immediate || Math.abs(goal - from) < 0.000001) {
          galleryPhase = goal;
          paintGallery();
          return;
        }
        galleryAnimation = animateDockProgress({
          from, goal, timeScale,
          arcLength: () => {
            const dx = gallery.offsetLeft + gallery.offsetHeight / 2 - stage.offsetLeft - stage.offsetWidth / 2;
            const dy = gallery.offsetTop + gallery.offsetHeight / 2 - stage.offsetTop - stage.offsetHeight / 2;
            return Math.max(Math.hypot(dx, dy), contactPhase !== 0 ? contactRadius() : 0) * Math.PI / 2;
          },
          onUpdate: (value) => { galleryPhase = value; paintGallery(); },
          onComplete: () => {
            galleryAnimation = null;
            paintGallery();
            releaseHomeReturn();
          }
        });
      };
      if (immediate) begin();
      else galleryTimer = window.setTimeout(begin, journey ? 0 : GALLERY_DELAY_MS);
    };
    const move = (toDock: boolean, instant = false, homeReturn = false) => {
      const currentRun = ++runId;
      animation?.stop();
      animation = null;
      if (!fixed) {
        const rect = mover.getBoundingClientRect();
        source = { x: rect.left, y: rect.top };
        dock = destination();
        writePosition(source);
        mover.dataset.scrollDockFixed = "";
        fixed = true;
        progress.set(0);
      }
      // Route travel has its own normalized positional phase. A toolbar frozen
      // before its dock threshold still travels the complete measured path.
      const from = homeReturn ? 1 : progress.get();
      const goal = toDock ? 1 : 0;
      if ((instant || reducedMotion) && toDock) dock = destination();
      const sourceAtStart = { ...source };
      const returnStart = mover.getBoundingClientRect();
      const anchor = slot.getBoundingClientRect();
      // History travel starts only after the incoming document is ready, so
      // its bounds and the eventual handoff use the same clamped saved scroll.
      const expectedScroll = journey?.historyBack ? returnScroll() : journey?.scroll ?? { x: 0, y: 0 };
      const returnSlot = { left: anchor.left + window.scrollX - expectedScroll.x, top: anchor.top + window.scrollY - expectedScroll.y };
      const reverseDock = Boolean((journey?.reverse || journey?.historyBack) && returnSlot.top <= 0 && desktop.matches && destination().fits);
      // The slot is the first child of the same persistent shell on every
      // route. Its document coordinates are its home position at scroll=0.
      const returnTarget = homeReturn
        ? reverseDock
          ? { left: destination().x, top: destination().y }
          : returnSlot
        : anchor;
      // Short vertical handles add a shallow U and make the final approach
      // rise straight into the slot without the former deep shared baseline.
      const returnDx = returnTarget.left - returnStart.left;
      const returnDy = returnTarget.top - returnStart.top;
      const chord = Math.hypot(returnDx, returnDy);
      const handle = chord / 2;
      const returnPoint = (t: number) => {
        const u = 1 - t;
        return {
          x: returnStart.left * u * u * (1 + 2 * t) + returnTarget.left * t * t * (3 - 2 * t),
          y: returnStart.top * u * u * u + 3 * (returnStart.top + handle) * u * u * t +
            3 * (returnTarget.top + handle) * u * t * t + returnTarget.top * t * t * t
        };
      };
      const arcSteps = 128;
      const returnArc = [0];
      let returnLength = 0;
      if (homeReturn) {
        let previous = returnPoint(0);
        for (let index = 1; index <= arcSteps; index += 1) {
          const point = returnPoint(index / arcSteps);
          returnLength += Math.hypot(point.x - previous.x, point.y - previous.y);
          returnArc.push(returnLength);
          previous = point;
        }
      }
      // Compare with the ordinary quarter-circle return at its shared
      // slot.top=0 boundary, independently of how far the case was scrolled.
      const homeDock = homeReturn ? destination() : dock;
      const scrollLength = Math.hypot(anchor.left + window.scrollX - homeDock.x, homeDock.y) * Math.PI / (2 * Math.SQRT2);
      const timeScale = homeReturn && returnLength > 0 && scrollLength > 0
        ? returnLength / scrollLength
        : 1;
      startGallery(journey ? reverseDock : toDock, instant || Boolean(reducedMotion), timeScale);
      const returnPointAtDistance = (fraction: number) => {
        // Continue the tail along the endpoint tangent with the same distance
        // scale, preserving arrival velocity and the scroll reference's throw.
        if (fraction <= 0 || fraction >= 1) {
          const atEnd = fraction >= 1;
          const endpoint = atEnd ? returnTarget : returnStart;
          const distance = (fraction - (atEnd ? 1 : 0)) * returnLength;
          return { x: endpoint.left, y: endpoint.top + (atEnd ? -distance : distance) };
        }
        const distance = fraction * returnLength;
        let low = 0;
        let high = arcSteps;
        while (high - low > 1) {
          const middle = (low + high) >> 1;
          if (returnArc[middle] < distance) low = middle;
          else high = middle;
        }
        const segmentLength = returnArc[high] - returnArc[low];
        const segmentProgress = segmentLength > 0 ? (distance - returnArc[low]) / segmentLength : 0;
        return returnPoint((low + segmentProgress) / arcSteps);
      };
      const render = (value: number) => {
        if (currentRun !== runId) return;
        if (homeReturn) {
          writePosition(returnPointAtDistance(1 - value));
          if (journey && !journey.reverse && !journey.collapsed && value <= 0.02) {
            journey.collapsed = true;
            // Finish the angular return before contracting the horizontal row.
            resetGallery();
            startStack(false, false);
            startContacts(false, false);
          }
          paintGallery();
          return;
        }
        const blend = Math.min(1, Math.abs(value - from) / Math.max(Math.abs(goal - from), 0.000001));
        if (!toDock) {
          const anchor = slot.getBoundingClientRect();
          source = {
            x: sourceAtStart.x + (anchor.left - sourceAtStart.x) * blend,
            y: sourceAtStart.y + (anchor.top - sourceAtStart.y) * blend
          };
        }
        const dx = dock.x - source.x;
        const dy = dock.y - source.y;
        const centerX = (dx - dy) / 2;
        const centerY = (dy + dx) / 2;
        const angle = Math.PI * value / 2;
        writePosition({
          x: source.x + centerX * (1 - Math.cos(angle)) + centerY * Math.sin(angle),
          y: source.y + centerY * (1 - Math.cos(angle)) - centerX * Math.sin(angle)
        });
        paintGallery();
      };
      const complete = () => {
        if (currentRun !== runId) return;
        animation = null;
        render(goal);
        if (homeReturn && journey?.reverse) {
          returnFinished = true;
          releaseHomeReturn();
          return;
        }
        if (!toDock) {
          if (homeReturn) {
            returnFinished = true;
            releaseHomeReturn();
          } else restoreFlow(instant || Boolean(reducedMotion));
        }
      };
      if (instant || reducedMotion) {
        progress.set(goal);
        complete();
        return;
      }
      animation = animateDockProgress({
        from, goal, timeScale,
        arcLength: () => homeReturn ? returnLength : Math.hypot(dock.x - source.x, dock.y - source.y) * Math.PI / (2 * Math.SQRT2),
        onUpdate: (value) => { progress.set(value); render(value); },
        onComplete: complete
      });
    };
    const startReverseMove = () => {
      if (!journey?.reverse || journey.started || !homeReady || stackPhase < 0.98 || contactMoving || contactPhase !== 0 || activeRoute !== journey.target) return;
      journey.started = true;
      const target = destination();
      progress.set(1);
      move(false, !desktop.matches || !target.fits, true);
    };
    const startForwardHistoryMove = () => {
      if (!journey?.historyBack || journey.reverse || journey.started || !homeReady ||
        activeRoute !== journey.target) return;
      journey.started = true;
      move(false, false, true);
    };
    const evaluate = (reposition = false, instant = false) => {
      if (!desktop.matches) {
        // Mobile never follows the desktop arc or flies back to the upper row.
        runId += 1;
        animation?.stop();
        animation = null;
        docked = false;
        if (fixed) restoreFlow();
        if (mobileNavigationLeaving) return;
        moveMobile(slot.getBoundingClientRect().bottom <= 0, instant);
        paintGallery();
        return;
      }
      if (mobileFloating) {
        clearMobileFloating();
        restoreFlow();
      }
      if (departing || stackLeaving) return;
      if (instant) resetGallery();
      const enabled = activeRoute.replace(/\/+$/, "") !== "" && desktop.matches && destination().fits;
      const anchor = slot.getBoundingClientRect();
      const nextDocked = anchor.top <= 0;
      if (!enabled) {
        runId += 1;
        animation?.stop();
        animation = null;
        docked = false;
        restoreFlow();
      } else if (nextDocked !== docked || (reposition && fixed)) {
        docked = nextDocked;
        move(docked, instant);
      }
      paintGallery();
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const scrollY = window.scrollY;
        const scrollDelta = scrollY - mobileLastScrollY;
        if (desktop.matches) {
          mobileLastScrollY = scrollY;
        } else if (mobileScrollInputBlocked || (window.visualViewport && Math.abs(window.visualViewport.scale - 1) > 0.001)) {
          mobileLastScrollY = scrollY;
          scheduleMobileScrollEnd();
        } else if (Math.abs(scrollDelta) > 1) {
          // Keep subpixel movement until the accumulated distance is accepted.
          mobileLastScrollY = scrollY;
          if (mobileGoal && mobileHybridReady && mobilePillReady && !mobileButtonsMoving() && !mobileNavigationLeaving) followMobileScroll(scrollDelta);
          else if (mobileGoal) setMobileCompact(scrollDelta > 0);
          else mobileCompactGoal = scrollDelta > 0 ? 1 : 0;
        }
        if (!desktop.matches) scheduleMobileScrollEnd();
        if (browserRestoring && desktop.matches) fadeBrowserToolbar();
        if ((journey?.reverse || journey?.historyBack) && returnFinished) releaseHomeReturn();
        evaluate(browserRestoring, browserRestoring);
      });
    };
    const onResize = () => {
      const layoutWidth = document.documentElement.clientWidth;
      const desktopMatch = desktop.matches;
      const mobileHeightOnly = !desktopMatch && !previousDesktopMatch && layoutWidth === mobileLayoutWidth;
      mobileLayoutWidth = layoutWidth;
      previousDesktopMatch = desktopMatch;
      if (mobileHeightOnly) {
        paintMobile();
        return;
      }
      resetMobileScrollGesture(true);
      if (departing) recover();
      stackLeaving = false;
      startStack(toolbarConfig.current.isWorkPage, true);
      startContacts(toolbarConfig.current.showContacts, true);
      evaluate(true, true);
    };
    const onVisualViewportChange = () => {
      if (!desktop.matches) paintMobile();
    };
    const onMobileFocusChange = () => {
      if (!desktop.matches) {
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && (focused.isContentEditable || focused.matches("input, textarea, select"))) {
          mobileScrollInputBlocked = true;
          resetMobileScrollGesture(true);
        } else if (!mobileTouchActive) {
          mobileScrollInputBlocked = false;
          mobileLastScrollY = window.scrollY;
        }
        paintMobile();
      }
    };
    const onMobileTouchStart = (event: TouchEvent) => {
      if (desktop.matches) return;
      mobileTouchActive = event.touches.length > 0;
      const target = event.target instanceof Element ? event.target : null;
      // Ordinary image/link touches can still scroll the page. Only controls
      // with their own interaction and multi-touch suspend page tracking.
      mobileScrollInputBlocked = event.touches.length !== 1 || Boolean(target?.closest(
        '[data-mobile-toolbar-bottom], [role="dialog"], input, textarea, select, [contenteditable="true"]'
      ));
      if (mobileScrollInputBlocked) {
        resetMobileScrollGesture(true);
        paintMobile();
      }
    };
    const onMobileTouchEnd = (event: TouchEvent) => {
      mobileTouchActive = event.touches.length > 0;
      if (!desktop.matches && !mobileTouchActive) scheduleMobileScrollEnd();
    };
    const onMobileTouchCancel = (event: TouchEvent) => {
      mobileTouchActive = event.touches.length > 0;
      if (!desktop.matches && !mobileTouchActive) finishMobileScrollGesture();
    };
    const prepareHomeSlot = () => {
      if (!departing || activeRoute !== journey?.target) return;
      homeReady = true;
      startForwardHistoryMove();
      releaseHomeReturn();
    };
    const prepareReverseSlot = () => {
      if (!journey?.reverse || activeRoute !== journey.target) return;
      homeReady = true;
      startReverseMove();
    };
    const onRestored = () => {
      if (!desktop.matches) {
        resetMobileScrollGesture(true);
        mobileNavigationLeaving = false;
        evaluate(true, isBrowserNavigation());
        return;
      }
      if (journey?.reverse) prepareReverseSlot();
      else if (departing) prepareHomeSlot();
      else {
        if (browserRestoring) fadeBrowserToolbar();
        evaluate(true, true);
      }
    };
    const recover = () => {
      window.cancelAnimationFrame(returnFrame);
      returnFrame = 0;
      window.clearTimeout(recoveryTimer);
      runId += 1;
      animation?.stop();
      animation = null;
      departing = false;
      journey = null;
      startStack(toolbarConfig.current.isWorkPage, true);
      startContacts(toolbarConfig.current.showContacts, true);
      stackLeaving = false;
      departureRoute = null;
      returnFinished = false;
      homeReady = false;
      evaluate(true, true);
    };
    routeChangedRef.current = (pathname) => {
      pathname = pathname.replace(/\/+$/, "") || "/";
      const routeChanged = activeRoute !== pathname;
      if (routeChanged) resetMobileScrollGesture(true);
      activeRoute = pathname;
      if (!desktop.matches) {
        departing = false;
        journey = null;
        stackLeaving = false;
        mobileNavigationLeaving = false;
        if (toolbarConfig.current.hasGallery !== undefined) stackHasGallery = toolbarConfig.current.hasGallery;
        const animateStack = routeChanged && mobileTopToTop && !isBrowserNavigation();
        if (routeChanged) {
          startStack(toolbarConfig.current.isWorkPage, !animateStack);
          startContacts(toolbarConfig.current.showContacts, !animateStack);
        } else if (toolbarConfig.current.isWorkPage && !stackMoving && !stackAnimation && !stackTimer && !avatarStackAnimation && !avatarStackTimer) {
          // Availability may register after the route commit. Keep a running
          // upper-to-upper reveal instead of resolving it ahead of its tail.
          startStack(true, true);
        }
        mobileTopToTop = false;
        evaluate(true, isBrowserNavigation());
        return;
      }
      if (journey && !isBrowserNavigation()) {
        if (pathname === journey.target) {
          if (journey.reverse) {
            if (toolbarConfig.current.hasGallery !== undefined) stackHasGallery = toolbarConfig.current.hasGallery;
            prepareReverseSlot();
          } else prepareHomeSlot();
          paintGallery();
        } else if (pathname !== departureRoute) recover();
        return;
      }
      if (routeChanged && !toolbarConfig.current.isWorkPage) {
        window.clearTimeout(recoveryTimer);
        if (stackLeaving && !stackMoving && stackPhase === 0) stackLeaving = false;
      }
      if (toolbarConfig.current.isWorkPage) {
        stackLeaving = false;
        if (toolbarConfig.current.hasGallery !== undefined) {
          stackHasGallery = toolbarConfig.current.hasGallery;
          startStack(true, isBrowserNavigation());
        }
      } else if (routeChanged && !stackLeaving) startStack(false, isBrowserNavigation());
      if (routeChanged) startContacts(toolbarConfig.current.showContacts, isBrowserNavigation());
      if (isBrowserNavigation()) {
        stackLeaving = false;
        startStack(toolbarConfig.current.isWorkPage, true);
        browserRestoring = true;
        fadeBrowserToolbar();
        recover();
        return;
      }
      if (departing && pathname !== departureRoute) {
        if (pathname.replace(/\/+$/, "") === "") prepareHomeSlot();
        else recover();
      } else if (!departing) evaluate(true, true);
    };

    captureRef.current = (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
      const anchor = event.target.closest<HTMLAnchorElement>("[data-avatar-orbit] a[href]");
      if (anchor && !toolbarConfig.current.isWorkPage && !toolbarConfig.current.aboutFromCase && window.scrollY > 0 && new URL(anchor.href).pathname.replace(/\/+$/, "") === "") {
        const stage = anchor.closest<HTMLElement>("[data-top-card-stage]");
        if (stage) stage.dataset.topCardSwitchDelayed = "";
      }
    };
    const onNavigationStart = (event: Event) => {
      stopRestoration();
      if (!desktop.matches) {
        resetMobileScrollGesture(true);
        const request = (event as CustomEvent<{ scroll?: { y: number } }>).detail;
        mobileTopToTop = !mobileGoal && slot.getBoundingClientRect().bottom > 0 && (request.scroll?.y ?? 0) <= 0;
        mobileNavigationLeaving = true;
        if (!mobileTopToTop) moveMobile(false);
        mover.inert = true;
        if (mobileBottomRef.current) mobileBottomRef.current.inert = true;
        return;
      }
      const request = (event as CustomEvent<{ href: string; scroll: { x: number; y: number }; historyBack: boolean }>).detail;
      const targetPath = request.href;
      if (journey?.target === targetPath) return;
      const reverse = (toolbarConfig.current.aboutFromCase || toolbarConfig.current.isWorkPage) && request.historyBack && targetPath.startsWith("/work/");
      const caseReturn = toolbarConfig.current.isWorkPage && targetPath !== activeRoute;
      const legacyHomeReturn = !toolbarConfig.current.isWorkPage && !reverse && targetPath === "/" && window.scrollY > 0;
      const aboutTransition = targetPath === "/about" || toolbarConfig.current.isAboutPage;
      const contactTransition = toolbarConfig.current.showContacts;
      if (!caseReturn && !reverse && !legacyHomeReturn && !aboutTransition && !contactTransition) return;
      const point = mover.getBoundingClientRect();
      if (departing) {
        contactRun += 1;
        contactAnimation?.stop();
        contactAnimation = null;
        contactMoving = false;
        stackAnimation?.stop();
        stackAnimation = null;
        avatarStackAnimation?.stop();
        avatarStackAnimation = null;
        window.clearTimeout(stackTimer);
        window.clearTimeout(avatarStackTimer);
        stackTimer = 0;
        avatarStackTimer = 0;
        stackMoving = false;
      }
      const scroll = request.scroll;
      const waitForTarget = !reverse && request.historyBack;
      journey = { target: targetPath, reverse, started: !reverse && !waitForTarget, collapsed: false, scroll, historyBack: request.historyBack, backOnTop: (toolbarConfig.current.isWorkPage && targetPath === "/about") || reverse, reopen: toolbarConfig.current.isWorkPage && targetPath.startsWith("/work/") };
      departing = true;
      stackLeaving = true;
      contactLeaving = toolbarConfig.current.showContacts;
      returnFinished = false;
      homeReady = false;
      departureRoute = activeRoute;
      runId += 1;
      animation?.stop();
      animation = null;
      writePosition({ x: point.left, y: point.top });
      mover.dataset.scrollDockFixed = "";
      fixed = true;
      docked = false;
      const galleryExit = mover.querySelector<HTMLElement>("[data-gallery-exit-wrapper]");
      galleryExit?.getAnimations().forEach((exit) => exit.cancel());
      paintGallery();
      const beginJourney = () => {
        if (!journey) return;
        if (reverse) {
          resetGallery();
          startStack(true);
        } else if (waitForTarget) {
          // Keep the captured viewport point fixed until the target layout
          // is ready; contacts contract only at the positional final approach.
          startForwardHistoryMove();
        } else if (aboutTransition || contactTransition || (window.scrollY > 0 && desktop.matches && destination().fits)) {
          // Position and angle return together; contraction overlaps their final approach.
          move(false, false, true);
        } else {
          journey.collapsed = true;
          returnFinished = true;
          resetGallery();
          startStack(false);
        }
      };
      if (toolbarConfig.current.showContacts && reverse) startContacts(false, false, beginJourney);
      else beginJourney();
      window.clearTimeout(recoveryTimer);
      recoveryTimer = window.setTimeout(recover, 5000);
    };

    const onBrowserNavigation = () => {
      if (!desktop.matches) {
        resetMobileScrollGesture(true);
        mobileNavigationLeaving = false;
        if (mobileFloating) moveMobile(false, true);
        startStack(toolbarConfig.current.isWorkPage, true);
        startContacts(toolbarConfig.current.showContacts, true);
        evaluate(true, true);
        return;
      }
      browserRestoring = true;
      stackLeaving = false;
      startStack(toolbarConfig.current.isWorkPage, true);
      startContacts(toolbarConfig.current.showContacts, true);
      fadeBrowserToolbar();
      recover();
    };
    const stopRestoration = () => {
      browserRestoring = false;
      stopBrowserFade();
    };
    const onScrollKey = (event: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key) &&
        !(event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]"))) stopRestoration();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.clientX >= document.documentElement.clientWidth) stopRestoration();
    };
    const onLinkClick = (event: globalThis.MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (anchor && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey &&
        new URL(anchor.href, window.location.href).origin === window.location.origin) stopRestoration();
    };
    const unsubscribe = subscribeBrowserNavigation(onBrowserNavigation);
    const unsubscribePending = subscribeNavigationPending(() => {
      mover.dataset.toolbarNavigationPending = String(isNavigationPending());
      if (!desktop.matches && mobileNavigationLeaving && !isNavigationPending()) {
        mobileNavigationLeaving = false;
        evaluate();
      }
    });
    startStack(toolbarConfig.current.isWorkPage, true);
    startContacts(toolbarConfig.current.showContacts, !desktop.matches || Boolean(reducedMotion) || isBrowserNavigation());
    evaluate(true, true);
    mobileReadyRef.current = () => {
      renderMobileBlend();
      evaluate(true, true);
    };
    window.addEventListener("wheel", stopRestoration, { passive: true });
    window.addEventListener("touchmove", stopRestoration, { passive: true });
    window.addEventListener("keydown", onScrollKey);
    window.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("click", onLinkClick, true);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("scrollend", finishMobileScrollGesture);
    document.addEventListener("touchstart", onMobileTouchStart, { passive: true, capture: true });
    document.addEventListener("touchend", onMobileTouchEnd, { passive: true, capture: true });
    document.addEventListener("touchcancel", onMobileTouchCancel, { passive: true, capture: true });
    window.addEventListener("resize", onResize);
    desktop.addEventListener("change", onResize);
    window.visualViewport?.addEventListener("resize", onVisualViewportChange);
    window.visualViewport?.addEventListener("scroll", onVisualViewportChange);
    document.addEventListener("focusin", onMobileFocusChange);
    document.addEventListener("focusout", onMobileFocusChange);
    window.addEventListener("app:scroll-restored", onRestored);
    window.addEventListener("app:navigation-start", onNavigationStart);

    return () => {
      runId += 1;
      animation?.stop();
      clearMobileFloating(true);
      stackAnimation?.stop();
      contactRun += 1;
      contactAnimation?.stop();
      delete mover.dataset.toolbarNavigationPending;
      contactAnimation = null;
      contactMoving = false;
      avatarStackAnimation?.stop();
      window.clearTimeout(avatarStackTimer);
      window.clearTimeout(stackTimer);
      window.clearTimeout(recoveryTimer);
      mobileReadyRef.current = null;
      mobileExpandRef.current = null;
      captureRef.current = null;
      routeChangedRef.current = null;
      window.cancelAnimationFrame(returnFrame);
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("scrollend", finishMobileScrollGesture);
      document.removeEventListener("touchstart", onMobileTouchStart, true);
      document.removeEventListener("touchend", onMobileTouchEnd, true);
      document.removeEventListener("touchcancel", onMobileTouchCancel, true);
      window.removeEventListener("resize", onResize);
      desktop.removeEventListener("change", onResize);
      window.visualViewport?.removeEventListener("resize", onVisualViewportChange);
      window.visualViewport?.removeEventListener("scroll", onVisualViewportChange);
      document.removeEventListener("focusin", onMobileFocusChange);
      document.removeEventListener("focusout", onMobileFocusChange);
      window.removeEventListener("app:scroll-restored", onRestored);
      window.removeEventListener("app:navigation-start", onNavigationStart);
      unsubscribe();
      unsubscribePending();
      stopBrowserFade();
      window.removeEventListener("wheel", stopRestoration);
      window.removeEventListener("touchmove", stopRestoration);
      window.removeEventListener("keydown", onScrollKey);
      window.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("click", onLinkClick, true);
      restoreFlow();
    };
  }, [reducedMotion, progress, isBrowserNavigation, subscribeBrowserNavigation, isNavigationPending, subscribeNavigationPending]);

  useLayoutEffect(() => {
    routeChangedRef.current?.(routeKey);
  }, [routeKey, isWorkPage, isAboutPage, showContacts, aboutFromCase, hasGallery]);

  return <>
    <div ref={slotRef} className={styles.scrollDockSlot}>
      <div ref={moverRef} className={styles.scrollDockMover} onClickCapture={(event) => captureRef.current?.(event)}>
        {children}
      </div>
    </div>
    {mobilePortalHost ? createPortal(<>
      <div ref={mobileTopGradientRef} className={styles.mobileToolbarTopGradient}
        data-home-route={routeKey.replace(/\/+$/, "") === ""} aria-hidden="true" />
      <div ref={mobileBackdropRef} className={styles.mobileToolbarBlend} aria-hidden="true">
        <ProgressiveBlur direction="top-to-bottom" layers={[
          { blur: 0, maskStart: 0, maskEnd: 25, maskImage: "linear-gradient(to bottom, transparent 0%, rgb(0 0 0 / var(--mobile-toolbar-blend-alpha, 0)) 25%)" },
          { blur: 4, maskStart: 0, maskEnd: 50, maskImage: "linear-gradient(to bottom, transparent 0%, rgb(0 0 0 / var(--mobile-toolbar-blend-alpha, 0)) 50%)" },
          { blur: 8, maskStart: 25, maskEnd: 75, maskImage: "linear-gradient(to bottom, transparent 25%, rgb(0 0 0 / var(--mobile-toolbar-blend-alpha, 0)) 75%)" },
          { blur: 16, maskStart: 50, maskEnd: 100, maskImage: "linear-gradient(to bottom, transparent 50%, rgb(0 0 0 / var(--mobile-toolbar-blend-alpha, 0)) 100%)" }
        ]} />
        <span className={styles.mobileToolbarGradient} />
      </div>
      <div ref={attachMobileBottom} className={styles.mobileToolbarBottom} data-mobile-toolbar-bottom=""
        onClickCapture={(event) => {
          if (mobileExpandRef.current?.()) { event.preventDefault(); event.stopPropagation(); return; }
          captureRef.current?.(event);
        }}
        onKeyDownCapture={(event) => {
          if ((event.key === "Enter" || event.key === " ") && mobileExpandRef.current?.()) {
            event.preventDefault(); event.stopPropagation();
          }
        }}>
        <span ref={mobilePillRef} className={styles.mobileToolbarPill} aria-hidden="true" />
        {mobileChildren}
      </div>
    </>, mobilePortalHost) : null}
  </>;
}
