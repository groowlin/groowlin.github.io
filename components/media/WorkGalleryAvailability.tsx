"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

interface GalleryAvailability {
  routes: ReadonlyMap<string, boolean>;
  register: (slug: string, available: boolean) => () => void;
}
const Context = createContext<GalleryAvailability>({ routes: new Map(), register: () => () => {} });

export function WorkGalleryAvailabilityProvider({ children }: { children: ReactNode }) {
  const [routes, setRoutes] = useState<ReadonlyMap<string, boolean>>(new Map());
  const owners = useRef(new Map<string, symbol>());
  const register = useCallback((slug: string, available: boolean) => {
    const owner = Symbol(slug);
    owners.current.set(slug, owner);
    setRoutes((previous) => new Map(previous).set(`/work/${slug}`, available));
    return () => {
      if (owners.current.get(slug) !== owner) return;
      owners.current.delete(slug);
      setRoutes((previous) => {
        const next = new Map(previous);
        next.delete(`/work/${slug}`);
        return next;
      });
    };
  }, []);
  return <Context.Provider value={{ routes, register }}>{children}</Context.Provider>;
}

export function useWorkGalleryAvailability() { return useContext(Context); }
