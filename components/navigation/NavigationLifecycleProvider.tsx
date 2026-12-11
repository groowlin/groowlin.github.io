"use client";

import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

export type NavigationAnimationKind = "initial" | "route";
export interface NavigationOptions { scroll?: "top" | "restore" }

interface NavigationLifecycleContextValue {
  isNavigationPending: () => boolean;
  subscribeNavigationPending: (listener: () => void) => () => void;
  isBrowserNavigation: () => boolean;
  subscribeBrowserNavigation: (listener: () => void) => () => void;
  classifyPathname: (pathname: string) => NavigationAnimationKind;
  routeKey: string;
  previousHref: string | null;
  registerContentRoot: (root: HTMLDivElement | null) => void;
  navigateWithContentExit: (href: string, options?: NavigationOptions) => void;
  getSavedScroll: (href: string) => { x: number; y: number };
}

const NavigationLifecycleContext = createContext<NavigationLifecycleContextValue | null>(null);

interface NavigationLifecycleProviderProps {
  children: React.ReactNode;
}

export function NavigationLifecycleProvider({ children }: NavigationLifecycleProviderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const browserNavigationRef = useRef(false);
  const browserListenersRef = useRef(new Set<() => void>());
  const navigationPendingRef = useRef(false);
  const navigationPendingListenersRef = useRef(new Set<() => void>());
  const isNavigationPending = useCallback(() => navigationPendingRef.current, []);
  const subscribeNavigationPending = useCallback((listener: () => void) => {
    navigationPendingListenersRef.current.add(listener);
    return () => { navigationPendingListenersRef.current.delete(listener); };
  }, []);
  const publishNavigationPending = useCallback((pending: boolean) => {
    if (navigationPendingRef.current === pending) return;
    navigationPendingRef.current = pending;
    navigationPendingListenersRef.current.forEach((listener) => listener());
  }, []);
  // Only known adjacent entries; these values predict motion, never restore scroll.
  const entriesRef = useRef([{ path: pathname.replace(/\/+$/, "") || "/", scroll: { x: 0, y: 0 } }]);
  const entryIndexRef = useRef(0);
  const [previousHref, setPreviousHref] = useState<string | null>(null);
  const publishPreviousHref = useCallback(() => {
    setPreviousHref(entriesRef.current[entryIndexRef.current - 1]?.path ?? null);
  }, []);
  const pendingEntryRef = useRef<{ path: string; kind: "push" | "back" } | null>(null);
  const animatedBackRef = useRef<string | null>(null);
  const saveCurrentScroll = useCallback(() => {
    const entry = entriesRef.current[entryIndexRef.current];
    if (entry?.path === (window.location.pathname.replace(/\/+$/, "") || "/")) entry.scroll = { x: window.scrollX, y: window.scrollY };
  }, []);
  const getSavedScroll = useCallback((href: string) => {
    const previous = entriesRef.current[entryIndexRef.current - 1];
    return previous?.path === (href.replace(/\/+$/, "") || "/") ? previous.scroll : { x: 0, y: 0 };
  }, []);
  const navigateRef = useRef<(href: string) => void>(() => {});
  const isBrowserNavigation = useCallback(() => browserNavigationRef.current, []);
  const subscribeBrowserNavigation = useCallback((listener: () => void) => {
    browserListenersRef.current.add(listener);
    return () => { browserListenersRef.current.delete(listener); };
  }, []);
  const contentRootRef = useRef<HTMLDivElement | null>(null);
  const exitAnimationsRef = useRef<Animation[]>([]);
  const navigationRunRef = useRef(0);
  const recoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestedHrefRef = useRef<string | null>(null);
  const hasDispatchedNavigationRef = useRef(false);
  const cancelContentExit = useCallback(() => {
    navigationRunRef.current += 1;
    exitAnimationsRef.current.forEach((animation) => animation.cancel());
    exitAnimationsRef.current = [];
    if (recoveryTimerRef.current !== null) {
      clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }
  }, []);
  const registerContentRoot = useCallback((root: HTMLDivElement | null) => {
    contentRootRef.current = root;
  }, []);
  const recoverNavigation = useCallback(() => {
    requestedHrefRef.current = null;
    hasDispatchedNavigationRef.current = false;
    pendingEntryRef.current = null;
    animatedBackRef.current = null;
    cancelContentExit();
    publishNavigationPending(false);
  }, [cancelContentExit, publishNavigationPending]);
  const navigateWithContentExit = useCallback((href: string, options?: NavigationOptions) => {
    if (requestedHrefRef.current && pendingEntryRef.current &&
      new URL(requestedHrefRef.current, window.location.href).href === new URL(href, window.location.href).href) return;
    saveCurrentScroll();
    browserNavigationRef.current = false;
    const exitSelector = "[data-page-reveal-root], [data-page-gallery-exit]";
    const targets = Array.from(contentRootRef.current?.querySelectorAll<HTMLElement>(exitSelector) ?? [])
      .filter((element) => !element.parentElement?.closest(exitSelector));
    const startingOpacity = targets.map((element) => getComputedStyle(element).opacity);
    const startingFilter = targets.map((element) => getComputedStyle(element).filter);
    cancelContentExit();
    const target = new URL(href, window.location.href);
    const normalize = (value: string) => value.replace(/\/+$/, "") || "/";
    if (target.origin !== window.location.origin) {
      return;
    }
    const previous = entriesRef.current[entryIndexRef.current - 1];
    const useHistory = options?.scroll === "restore" && previous?.path === normalize(target.pathname) && !target.search && !target.hash;
    pendingEntryRef.current = { path: normalize(target.pathname), kind: useHistory ? "back" : "push" };
    publishNavigationPending(true);
    window.dispatchEvent(new CustomEvent("app:navigation-start", { detail: {
      href: normalize(target.pathname), historyBack: useHistory,
      scroll: useHistory ? previous.scroll : { x: 0, y: 0 }
    } }));
    requestedHrefRef.current = href;
    if (normalize(target.pathname) === normalize(pathname)) {
      if (!hasDispatchedNavigationRef.current) recoverNavigation();
      else recoveryTimerRef.current = setTimeout(recoverNavigation, 5000);
      return;
    }

    const run = navigationRunRef.current;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animations = reducedMotion ? [] : targets.map((element, index) => element.animate(
      element.hasAttribute("data-page-gallery-exit")
        ? [{ opacity: startingOpacity[index], filter: startingFilter[index] }, { opacity: 0, filter: "blur(18px)" }]
        : [{ opacity: startingOpacity[index] }, { opacity: 0 }],
      { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
    ));
    exitAnimationsRef.current = animations;
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (navigationRunRef.current !== run) return;
      try {
        hasDispatchedNavigationRef.current = true;
        if (useHistory) {
          animatedBackRef.current = normalize(target.pathname);
          window.history.back();
        } else router.push(href, { scroll: false });
        // Recover visible content if a route fails to commit.
        recoveryTimerRef.current = setTimeout(recoverNavigation, 5000);
      } catch {
        recoverNavigation();
      }
    });
  }, [cancelContentExit, pathname, recoverNavigation, router, saveCurrentScroll, getSavedScroll, publishNavigationPending]);
  navigateRef.current = navigateWithContentExit;
  const previousPathname = useRef<string | null>(null);
  const hasNavigated = useRef(false);
  const classifyPathname = useCallback(
    (currentPathname: string): NavigationAnimationKind =>
      hasNavigated.current ||
      (previousPathname.current !== null && previousPathname.current !== currentPathname)
        ? "route"
        : "initial",
    []
  );
  const contextValue = useMemo<NavigationLifecycleContextValue>(
    () => ({
      isNavigationPending,
      subscribeNavigationPending,
      isBrowserNavigation,
      subscribeBrowserNavigation,
      classifyPathname,
      routeKey: pathname,
      previousHref,
      registerContentRoot,
      navigateWithContentExit,
      getSavedScroll
    }),
    [isNavigationPending, subscribeNavigationPending, isBrowserNavigation, subscribeBrowserNavigation, classifyPathname, pathname, previousHref, registerContentRoot, navigateWithContentExit, getSavedScroll]
  );

  useLayoutEffect(() => {
    const key = pathname.replace(/\/+$/, "") || "/";
    const pending = pendingEntryRef.current;
    if (pending?.path !== key) return;
    if (pending.kind === "push") {
      entriesRef.current.splice(entryIndexRef.current + 1);
      entriesRef.current.push({ path: key, scroll: { x: 0, y: 0 } });
      entryIndexRef.current = entriesRef.current.length - 1;
      if (!window.location.hash) window.scrollTo({ left: 0, top: 0, behavior: "instant" });
    }
    pendingEntryRef.current = null;
    publishPreviousHref();
    // Back uses browser/Next entry restoration, without a second scroll writer.
    window.dispatchEvent(new Event("app:scroll-restored"));
  }, [pathname, publishPreviousHref]);

  useLayoutEffect(() => {
    cancelContentExit();
    const requestedHref = requestedHrefRef.current;
    const normalize = (value: string) => value.replace(/\/+$/, "") || "/";
    if (hasDispatchedNavigationRef.current && requestedHref !== null &&
      normalize(new URL(requestedHref, window.location.href).pathname) !== normalize(pathname)) {
      // A superseded push committed: honour the most recent card click.
      try {
        router.push(requestedHref, { scroll: false });
        recoveryTimerRef.current = setTimeout(recoverNavigation, 5000);
      } catch {
        recoverNavigation();
      }
    } else {
      requestedHrefRef.current = null;
      hasDispatchedNavigationRef.current = false;
      publishNavigationPending(false);
    }
    if (previousPathname.current !== null && previousPathname.current !== pathname) {
      hasNavigated.current = true;
    }

    previousPathname.current = pathname;
  }, [pathname, router, cancelContentExit, recoverNavigation, publishNavigationPending]);

  useLayoutEffect(() => {
    const cancelNavigation = () => {
      recoverNavigation();
    };
    const browserNavigation = () => {
      const key = window.location.pathname.replace(/\/+$/, "") || "/";
      if (animatedBackRef.current === key) {
        animatedBackRef.current = null;
        entryIndexRef.current = Math.max(0, entryIndexRef.current - 1);
        publishPreviousHref();
        browserNavigationRef.current = false;
        return;
      }
      animatedBackRef.current = null;
      pendingEntryRef.current = null;
      if (entriesRef.current[entryIndexRef.current - 1]?.path === key) entryIndexRef.current -= 1;
      else if (entriesRef.current[entryIndexRef.current + 1]?.path === key) entryIndexRef.current += 1;
      else {
        entriesRef.current = [{ path: key, scroll: { x: window.scrollX, y: window.scrollY } }];
        entryIndexRef.current = 0;
      }
      publishPreviousHref();
        browserNavigationRef.current = true;
      cancelNavigation();
      browserListenersRef.current.forEach((listener) => listener());
    };
    const invalidateTrail = () => {
      entriesRef.current = [{ path: window.location.pathname.replace(/\/+$/, "") || "/", scroll: { x: window.scrollX, y: window.scrollY } }];
      entryIndexRef.current = 0;
      publishPreviousHref();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) browserNavigation();
    };
    const onLinkClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!anchor || anchor.hasAttribute("download") || (anchor.target && anchor.target !== "_self")) return;
      const target = new URL(anchor.href, window.location.href);
      if (target.origin !== window.location.origin) return;
      saveCurrentScroll();
        browserNavigationRef.current = false;
      if (anchor.closest("[data-top-card-stage]")) return;
      if (target.hash || target.pathname === window.location.pathname) return;
      event.preventDefault();
      navigateRef.current(anchor.href);
    };
    // Every new document enters through the browser; subsequent site clicks
    // explicitly restore the ordinary internal navigation choreography.
    browserNavigation();
    // Capture before the router commits history so child layout effects see its source.
    window.addEventListener("popstate", browserNavigation, true);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("hashchange", invalidateTrail);
    document.addEventListener("click", onLinkClick, true);
    window.addEventListener("scroll", saveCurrentScroll, { passive: true });
    return () => {
      window.removeEventListener("popstate", browserNavigation, true);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("hashchange", invalidateTrail);
      document.removeEventListener("click", onLinkClick, true);
      window.removeEventListener("scroll", saveCurrentScroll);
        cancelNavigation();
    };
  }, [recoverNavigation, saveCurrentScroll, publishPreviousHref]);

  return <NavigationLifecycleContext.Provider value={contextValue}>{children}</NavigationLifecycleContext.Provider>;
}

export function useNavigationLifecycle() {
  const lifecycle = useContext(NavigationLifecycleContext);

  if (lifecycle === null) {
    throw new Error("useNavigationLifecycle must be used within NavigationLifecycleProvider");
  }

  return lifecycle;
}
