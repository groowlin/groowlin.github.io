"use client";

import { createContext, type MutableRefObject, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { MediaPlaceholder } from "@/lib/content/types";

export interface ScopedGalleryItem extends MediaPlaceholder {
  openable?: boolean;
}

export interface GalleryRegistration {
  id: string;
  items: ScopedGalleryItem[];
  group: string;
  triggerRefs: MutableRefObject<Map<number, HTMLButtonElement | null>>;
  mediaRefs: MutableRefObject<Map<number, HTMLDivElement | null>>;
}

interface GalleryScopeValue {
  registrations: Array<Pick<GalleryRegistration, "id" | "items" | "group">>;
  getRegistration: (id: string) => GalleryRegistration | null;
  register: (registration: GalleryRegistration) => () => void;
  visualState: GalleryVisualState;
  setVisualState: (state: GalleryVisualState) => void;
}

export interface GalleryVisualState {
  activeIndex: number | null;
  closingSourceIndex: number | null;
  forceDissolve: boolean;
  isVideoClosing: boolean;
}

const GalleryScopeContext = createContext<GalleryScopeValue | null>(null);
const GalleryGroupContext = createContext("default");

export function GalleryLightboxGroup({ group, children }: { group: "short" | "full"; children: ReactNode }) {
  return <GalleryGroupContext.Provider value={group}>{children}</GalleryGroupContext.Provider>;
}

export function useGalleryLightboxGroup() {
  return useContext(GalleryGroupContext);
}

export function GalleryLightboxScope({ children }: { children: ReactNode }) {
  const [visualState, setVisualState] = useState<GalleryVisualState>({ activeIndex: null, closingSourceIndex: null, forceDissolve: false, isVideoClosing: false });
  const [registrations, setRegistrations] = useState<Array<Pick<GalleryRegistration, "id" | "items" | "group">>>([]);
  const registrationRefs = useRef(new Map<string, GalleryRegistration>());
  const register = useCallback((registration: GalleryRegistration) => {
    registrationRefs.current.set(registration.id, registration);
    setRegistrations((current) => [...current.filter((entry) => entry.id !== registration.id), {
      id: registration.id,
      items: registration.items,
      group: registration.group
    }]);
    return () => {
      registrationRefs.current.delete(registration.id);
      setRegistrations((current) => current.filter((entry) => entry.id !== registration.id));
    };
  }, []);
  const getRegistration = useCallback((id: string) => registrationRefs.current.get(id) ?? null, []);
  const orderedRegistrations = useMemo(() => [...registrations].sort((first, second) =>
    Number(second.group === "short") - Number(first.group === "short")
  ), [registrations]);

  const value = useMemo<GalleryScopeValue>(() => ({
    getRegistration,
    registrations: orderedRegistrations,
    register,
    visualState,
    setVisualState
  }), [getRegistration, orderedRegistrations, register, visualState]);

  return <GalleryScopeContext.Provider value={value}>{children}</GalleryScopeContext.Provider>;
}

export function useGalleryLightboxScope() {
  return useContext(GalleryScopeContext);
}
