"use client";

import Image from "next/image";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { useCallback, useLayoutEffect, useRef, type MouseEventHandler } from "react";
import styles from "./round-button.module.css";

export function useRoundButtonShape() {
  const scaleX = useMotionValue(1);
  const scaleY = useMotionValue(1);
  const inverseScaleX = useTransform(scaleX, (value) => 1 / value);
  const inverseScaleY = useTransform(scaleY, (value) => 1 / value);
  const animations = useRef<{ stop: () => void }[]>([]);
  const reducedMotion = useReducedMotion();
  const resetShape = useCallback(() => {
    animations.current.forEach((animation) => animation.stop());
    animations.current = [];
    scaleX.set(1);
    scaleY.set(1);
  }, [scaleX, scaleY]);
  useLayoutEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) resetShape(); };
    window.addEventListener("popstate", resetShape, true);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      animations.current.forEach((animation) => animation.stop());
      window.removeEventListener("popstate", resetShape, true);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [resetShape]);

  function animateShape() {
    animations.current.forEach((animation) => animation.stop());
    if (reducedMotion) return;
    animations.current = [
      animate(scaleX, [scaleX.get(), 0.92, 1.04, 0.99, 1], {
        duration: 0.56, times: [0, 0.18, 0.46, 0.76, 1],
        ease: ["easeOut", "easeInOut", "easeOut", "easeInOut"]
      }),
      animate(scaleY, [scaleY.get(), 1.22, 0.97, 1.02, 1], {
        duration: 0.56, times: [0, 0.18, 0.46, 0.76, 1],
        ease: ["easeOut", "easeInOut", "easeOut", "easeInOut"]
      })
    ];
  }
  return { scaleX, scaleY, inverseScaleX, inverseScaleY, animateShape, resetShape };
}

export function RoundButton({ label, subtitle, icon, showLabel = false, className, onClick }: { label: string; subtitle?: string; icon: string; showLabel?: boolean; className?: string; onClick?: MouseEventHandler<HTMLButtonElement> }) {
  const { scaleX, scaleY, inverseScaleX, inverseScaleY, animateShape } = useRoundButtonShape();
  const reducedMotion = useReducedMotion();
  return (
    <motion.button
      type="button"
      aria-label={showLabel && subtitle ? `${label} ${subtitle}` : label}
      className={[styles.button, showLabel && styles.withLabel, className].filter(Boolean).join(" ")}
      data-round-button=""
      onClick={(event) => {
        animateShape();
        onClick?.(event);
      }}
      initial={reducedMotion ? false : { opacity: 0.22, filter: "blur(18px)" }}
      animate={{ opacity: 1, filter: "blur(0px)" }}
      transition={{ duration: reducedMotion ? 0 : 1.24, delay: reducedMotion ? 0 : 0.08, ease: [0.22, 1, 0.36, 1] }}
    >
      <motion.span className={styles.surface} style={{ scaleX, scaleY }} aria-hidden="true" />
      <motion.span className={styles.content} style={{ scaleX, scaleY }} aria-hidden="true">
        <motion.span className={styles.contentInner} style={{ scaleX: inverseScaleX, scaleY: inverseScaleY }}>
          <span className={styles.icon}>
            <Image src={icon} width={24} height={24} alt="" draggable={false} />
          </span>
          {showLabel ? (
            <span className={styles.label} data-round-button-label="">
              <span className={styles.title}>{label}</span>
              {subtitle ? <span className={styles.subtitle}>{subtitle}</span> : null}
            </span>
          ) : null}
        </motion.span>
      </motion.span>
    </motion.button>
  );
}

export function RoundLink({ label, href, icon, className }: { label: string; href: string; icon: string; className?: string }) {
  const { scaleX, scaleY, inverseScaleX, inverseScaleY, animateShape } = useRoundButtonShape();
  return (
    <motion.a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={[styles.button, className].filter(Boolean).join(" ")} data-round-button="" data-contact-button="" onClick={animateShape}>
      <motion.span className={styles.surface} style={{ scaleX, scaleY }} aria-hidden="true" />
      <motion.span className={styles.content} style={{ scaleX, scaleY }} aria-hidden="true">
        <motion.span className={styles.contentInner} style={{ scaleX: inverseScaleX, scaleY: inverseScaleY }}>
          <span className={styles.icon}><Image src={icon} width={24} height={24} alt="" draggable={false} /></span>
        </motion.span>
      </motion.span>
    </motion.a>
  );
}
