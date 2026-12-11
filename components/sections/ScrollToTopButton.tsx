"use client";

import { animate, motion, useMotionValue, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ScrollArrowHead } from "@/components/navigation/ScrollArrowHead";
import styles from "@/components/sections/scroll-to-top-button.module.css";

const VISIBILITY_VIEWPORT_RATIO = 0.5;

export function ScrollToTopButton() {
  const [isVisible, setIsVisible] = useState(false);
  const reducedMotion = useReducedMotion();
  const surfaceScaleX = useMotionValue(1);
  const surfaceScaleY = useMotionValue(1);
  const surfaceScaleXAnimationRef = useRef<{ stop: () => void } | null>(null);
  const surfaceScaleYAnimationRef = useRef<{ stop: () => void } | null>(null);
  const isHydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false
  );

  useEffect(() => {
    const updateVisibility = () => {
      const threshold = window.innerHeight * VISIBILITY_VIEWPORT_RATIO;
      setIsVisible(window.scrollY > threshold);
    };

    updateVisibility();
    window.addEventListener("scroll", updateVisibility, { passive: true });
    window.addEventListener("resize", updateVisibility);

    return () => {
      window.removeEventListener("scroll", updateVisibility);
      window.removeEventListener("resize", updateVisibility);
    };
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      surfaceScaleXAnimationRef.current?.stop();
      surfaceScaleYAnimationRef.current?.stop();
      surfaceScaleX.set(1);
      surfaceScaleY.set(1);
    }

    return () => {
      surfaceScaleXAnimationRef.current?.stop();
      surfaceScaleYAnimationRef.current?.stop();
    };
  }, [reducedMotion, surfaceScaleX, surfaceScaleY]);

  const handleClick = () => {
    if (!reducedMotion) {
      surfaceScaleXAnimationRef.current?.stop();
      surfaceScaleYAnimationRef.current?.stop();
      surfaceScaleXAnimationRef.current = animate(
        surfaceScaleX,
        [surfaceScaleX.get(), 0.92, 1.04, 0.99, 1],
        {
          duration: 0.56,
          times: [0, 0.18, 0.46, 0.76, 1],
          ease: ["easeOut", "easeInOut", "easeOut", "easeInOut"]
        }
      );
      surfaceScaleYAnimationRef.current = animate(
        surfaceScaleY,
        [surfaceScaleY.get(), 1.22, 0.97, 1.02, 1],
        {
          duration: 0.56,
          times: [0, 0.18, 0.46, 0.76, 1],
          ease: ["easeOut", "easeInOut", "easeOut", "easeInOut"]
        }
      );
    }

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  };

  if (!isHydrated) {
    return null;
  }

  return createPortal(
    <button
      aria-label="Прокрутить наверх"
      className={styles.button}
      data-visible={isVisible}
      onClick={handleClick}
      tabIndex={isVisible ? 0 : -1}
      type="button"
    >
      <span aria-hidden="true" className={styles.visual}>
        <motion.span
          className={styles.surface}
          style={{ scaleX: surfaceScaleX, scaleY: surfaceScaleY }}
        />
        <span className={styles.iconFrame}>
          <svg
            className={styles.icon}
            fill="none"
            viewBox="0 0 36 36"
            xmlns="http://www.w3.org/2000/svg"
          >
            <ScrollArrowHead backgroundClassName={styles.background} headClassName={styles.head} />
          </svg>
        </span>
      </span>
    </button>,
    document.body
  );
}
