import type { GamesSession } from "./session";
import { useEffect, useRef } from "react";
// import { useCallback, useState } from "react";
// import { motion } from "framer-motion";
import type { GameProgress } from "./game-logic";
import { GameFrame } from "./GameFrame";
import { PixelPerfect, type PixelPerfectHandle } from "./PixelPerfect";
// import { CharacterPlayground } from "./CharacterPlayground";
// import styles from "./games-entry.module.css";
import { PIXEL_PERFECT_COPY } from "./pixel-perfect-copy";
// import { createCeoRuntimeTuning } from "./ceo-simulator/runtime-tuning";

// const GAME_SEQUENCE = ["pixel-perfect", "characters"] as const;

export function GameModeShell({ session, active, resetWhenHidden, onProgress, onResult, onGameChange }: {
  session: GamesSession;
  active: boolean;
  resetWhenHidden: boolean;
  onProgress: (progress: GameProgress) => void;
  onResult: (outcome: "failure" | "win" | "out-of-bounds" | "overlap", gap?: number) => void;
  onGameChange?: (id: GamesSession["currentGameId"]) => void;
  onSequenceComplete?: () => void;
}) {
  const gameRef = useRef<PixelPerfectHandle>(null);
  useEffect(() => {
    if (session.currentGameId === "characters") onGameChange?.("pixel-perfect");
  }, [session.currentGameId, onGameChange]);
  /* CEO Simulator is disabled; retain its setup and transition for later restoration.
  const [transitioning, setTransitioning] = useState(false);
  const [tuning] = useState(createCeoRuntimeTuning);
  const getTuning = useCallback(() => tuning, [tuning]);
  if (resetWhenHidden && transitioning) setTransitioning(false);
  const currentIndex = GAME_SEQUENCE.indexOf(session.currentGameId);
  const nextGameId = GAME_SEQUENCE[currentIndex + 1] ?? null;
  const isPlayground = session.currentGameId === "characters";
  const showPlayground = isPlayground || (transitioning && active);
  const onNext = () => {
    if (!active || transitioning) return;
    if (nextGameId) setTransitioning(true);
    else onSequenceComplete?.();
  };
  */
  return (
    <GameFrame label="Pixel Perfect">
      {/* Debug: <button className={styles.testWinButton} type="button" disabled={!active || transitioning} onClick={() => gameRef.current?.testWin()}>{PIXEL_PERFECT_COPY.testWin}</button> */}
      <PixelPerfect
        ref={gameRef}
        active={active}
        resetWhenHidden={resetWhenHidden}
        progress={session.games["pixel-perfect"]}
        title={PIXEL_PERFECT_COPY.title}
        description={PIXEL_PERFECT_COPY.description}
        onProgress={onProgress}
        onResult={onResult}
        // onComplete={onNext}
      />
      {/* CEO Simulator: {showPlayground && <motion.div
        key="characters"
        style={{ position: "absolute", inset: 0, zIndex: 10, borderRadius: "inherit" }}
        initial={isPlayground ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
        onAnimationComplete={() => {
          if (!active || !transitioning || !nextGameId) return;
          onGameChange?.(nextGameId);
          setTransitioning(false);
        }}
      >
        <CharacterPlayground active={active && isPlayground} resetWhenHidden={resetWhenHidden} getTuning={getTuning} restartCommand={0} />
      </motion.div>} */}
    </GameFrame>
  );
}
