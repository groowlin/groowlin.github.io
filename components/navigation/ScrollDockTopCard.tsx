"use client";

import { animate, easeOut, useMotionValue, useReducedMotion } from "framer-motion";
import { useLayoutEffect, useRef, type MouseEvent } from "react";
import { useNavigationLifecycle } from "./NavigationLifecycleProvider";
import styles from "@/components/shell/site-shell.module.css";

interface ScrollDockTopCardProps {
  children: React.ReactNode;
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

export function ScrollDockTopCard({ children, routeKey, isWorkPage, isAboutPage, showContacts, aboutFromCase, hasGallery }: ScrollDockTopCardProps) {
  const { isBrowserNavigation, subscribeBrowserNavigation, isNavigationPending, subscribeNavigationPending } = useNavigationLifecycle();
  const slotRef = useRef<HTMLDivElement>(null);
  const moverRef = useRef<HTMLDivElement>(null);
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
      mover.dataset.avatarDockBusy = String(Boolean(animation || galleryAnimation || galleryTimer || stackMoving || stackTimer || avatarStackAnimation || avatarStackTimer || contactMoving || contactAnimation));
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
        if (browserRestoring) fadeBrowserToolbar();
        if ((journey?.reverse || journey?.historyBack) && returnFinished) releaseHomeReturn();
        evaluate(browserRestoring, browserRestoring);
      });
    };
    const onResize = () => {
      if (departing) recover();
      stackLeaving = false;
      startStack(toolbarConfig.current.isWorkPage, true);
      startContacts(toolbarConfig.current.showContacts, true);
      evaluate(true, true);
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
      activeRoute = pathname;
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
    });
    startStack(toolbarConfig.current.isWorkPage, true);
    startContacts(toolbarConfig.current.showContacts, Boolean(reducedMotion) || isBrowserNavigation());
    evaluate(true, true);
    window.addEventListener("wheel", stopRestoration, { passive: true });
    window.addEventListener("touchmove", stopRestoration, { passive: true });
    window.addEventListener("keydown", onScrollKey);
    window.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("click", onLinkClick, true);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("app:scroll-restored", onRestored);
    window.addEventListener("app:navigation-start", onNavigationStart);

    return () => {
      runId += 1;
      animation?.stop();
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
      captureRef.current = null;
      routeChangedRef.current = null;
      window.cancelAnimationFrame(returnFrame);
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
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

  return (
    <div ref={slotRef} className={styles.scrollDockSlot}>
      <div ref={moverRef} className={styles.scrollDockMover} onClickCapture={(event) => captureRef.current?.(event)}>
        {children}
      </div>
    </div>
  );
}
