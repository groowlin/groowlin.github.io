"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

const GamesExperience = dynamic(
  () => import("./GamesEntry").then((module) => module.GamesExperience),
  { ssr: true }
);

export function GamesExperienceEntry() {
  const pathname = usePathname();
  const desktop = useSyncExternalStore(subscribeDesktop, getDesktopSnapshot, getServerDesktopSnapshot);
  const active = pathname === "/" && desktop;
  const activeRef = useRef(active);
  activeRef.current = active;
  const [retained, setRetained] = useState(pathname === "/");
  useEffect(() => {
    if (active) setRetained(true);
  }, [active]);
  const onExitComplete = useCallback(() => {
    if (!activeRef.current) setRetained(false);
  }, []);
  return retained || active ? <GamesExperience routeActive={active} onExitComplete={onExitComplete} /> : null;
}

function subscribeDesktop(callback: () => void) {
  const media = window.matchMedia("(min-width: 768px)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
function getDesktopSnapshot() { return window.matchMedia("(min-width: 768px)").matches; }
function getServerDesktopSnapshot() { return true; }
