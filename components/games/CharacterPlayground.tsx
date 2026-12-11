"use client";

import { useEffect, useId, useRef, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from "react";
import { CHARACTER_CONFIG, type CharacterController, type CharacterBounds, type CharacterPoint } from "./character-controller";
import { GAME_CONFIG, HINT_CONFIG } from "./ceo-simulator/config";
import type { CeoRuntimeTuning } from "./ceo-simulator/runtime-tuning";
import { CeoGame } from "./ceo-simulator/game-state";
import { entityActivity, type GameEntity } from "./ceo-simulator/entities";
import { worldToScreen, zoneRoundedPath, type FieldLayout, type WorldPlane } from "./ceo-simulator/zones";
import styles from "./character-playground.module.css";

type Props = { active: boolean; resetWhenHidden: boolean; getTuning: () => CeoRuntimeTuning; restartCommand: number };
type CharacterNodes = {
  root: SVGGElement | null;
  head: SVGGElement | null;
  body: SVGPathElement | null;
  leftLeg: SVGPathElement | null;
  rightLeg: SVGPathElement | null;
  hitArea: SVGRectElement | null;
  shadow: SVGEllipseElement | null;
};
type ZoneNodes = { path: SVGPathElement | null; label: SVGTextElement | null; staff: SVGTSpanElement | null; robots: SVGTSpanElement | null };
type MetricNodes = { track: HTMLDivElement | null; fill: HTMLSpanElement | null; check: HTMLSpanElement | null; value: HTMLElement | null };
type TextLayer = HTMLElement | SVGTSpanElement;
type TextCrossfade = { outgoing: Element | null; animations: Animation[] };
type OwnedPointer = { index: number; clientX: number; clientY: number };
type Runtime = {
  setActivity: (active: boolean, resetWhenHidden: boolean) => void;
  down: (index: number, event: ReactPointerEvent<SVGRectElement>) => void;
  move: (event: ReactPointerEvent<SVGSVGElement>) => void;
  up: (event: ReactPointerEvent<SVGSVGElement>, cancelled: boolean) => void;
  restart: () => void;
  playFinal: () => void;
};

const C = CHARACTER_CONFIG;
const INTERFACE_FADE = { duration: 220, easing: "ease", fill: "both" } as const;
const TIMER_REST_TRANSFORM = "translateY(calc(-1 * var(--space-2xs))) scale(0.96)";
const ENTITY_SLOTS = Array.from({ length: GAME_CONFIG.finalHumanCount + GAME_CONFIG.robotCount }, (_, index) => index);
const isRobotSlot = (index: number) => index >= GAME_CONFIG.humanCount && index < GAME_CONFIG.humanCount + GAME_CONFIG.robotCount;
const METRICS = [{ id: "speed", label: "Скорость" }, { id: "quality", label: "Качество" }, { id: "budget", label: "Бюджет" }] as const;
const METRIC_ZONE_COLORS = ["#d58b8c", "#e2c66f", "#8cc34f"] as const;
const REPORT_ITEMS = [
  { id: "objectivePercent", label: "Время выполнения условий", icon: "quality" },
  { id: "pushes", label: "Выталкиваний роботами", icon: "team" },
  { id: "returns", label: "Возвратов в отделы", icon: "restart" },
] as const;
const OFFICE_ICONS = {
  task: "M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 12h2m3 0h3m-8 4h2m3 0h3",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z M12 7v5l3 2",
  speed: "M3 18v-2a9 9 0 0 1 18 0v2 M5.6 10l1.3 1.4 M12 7v2 M17.1 11.4l1.3-1.4 M10 16a2 2 0 1 0 4 0 2 2 0 0 0-4 0z",
  quality: "M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z M9 12l2 2 4-4",
  budget: "M4 7h15v13H4z M4 7l12-4 1 4 M19 11h2v5h-5v-5z",
  team: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3 19v-2a6 6 0 0 1 12 0v2z M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5h-3",
  report: "M4 4h16v16H4z M8 16v-4m4 4V8m4 8v-6",
  play: "M8 4v16l12-8z",
  restart: "M4 4v6h6 M4.7 10a8 8 0 1 1 1 7",
} as const;
type OfficeIconName = keyof typeof OFFICE_ICONS;
const HEAD_SCALE = C.headRadius / 15;
const HEAD_PATH = "M -3 -15 C -8 -16 -13 -9 -15 -3 C -18 4 -10 15 -2 15 C 7 17 14 10 15 2 C 15 -5 10 -13 5 -14 Z";
const ROBOT_PATH = "M -10 -14 H 10 Q 15 -14 15 -9 V 10 Q 15 15 10 15 H -10 Q -15 15 -15 10 V -9 Q -15 -14 -10 -14 Z";

function OfficeIcon({ name }: { name: OfficeIconName }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
      <path d={OFFICE_ICONS[name]} fill={name === "play" ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {name === "speed" && <path d="m13.5 14.5 4-4" fill="none" stroke="var(--ceo-orange)" strokeWidth={2} strokeLinecap="round" />}
    </svg>
  );
}

function SimulatorPanel({ variant, title, titleId, bodyRef, children, action }: {
  variant: "briefing" | "report";
  title: string;
  titleId?: string;
  bodyRef?: Ref<HTMLDivElement>;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={styles.panel} data-panel={variant}>
      <header className={styles.panelHeading}>
        <span className={styles.panelBadge}><OfficeIcon name={variant === "briefing" ? "task" : "report"} /></span>
        <h2 id={titleId} className={styles.panelTitle}>{title}</h2>
      </header>
      <div ref={bodyRef} className={styles.panelBody} tabIndex={0}>{children}</div>
      {action && <footer className={styles.panelActions}>{action}</footer>}
    </div>
  );
}

function setText(node: Element | null, text: string) {
  if (node && node.textContent !== text) node.textContent = text;
}
function setAttribute(node: Element | null, name: string, value: string) {
  if (node && node.getAttribute(name) !== value) node.setAttribute(name, value);
}
function drawCharacter(nodes: CharacterNodes, entity: GameEntity, plane: WorldPlane, tuning: CeoRuntimeTuning) {
  const character = entity.controller;
  const { head, body, leftLeg, rightLeg } = character;
  const length = Math.hypot(body.x - head.x, body.y - head.y) || 1;
  const down = { x: (body.x - head.x) / length, y: (body.y - head.y) / length };
  const across = { x: down.y, y: -down.x };
  const neck = { x: head.x + down.x * C.neckOffset, y: head.y + down.y * C.neckOffset };
  const width = C.bodyHalfWidth;
  nodes.body?.setAttribute("d", "M " + (neck.x - across.x * width) + " " + (neck.y - across.y * width) + " L " + (body.x - across.x * width) + " " + (body.y - across.y * width) + " L " + (body.x + across.x * width) + " " + (body.y + across.y * width) + " L " + (neck.x + across.x * width) + " " + (neck.y + across.y * width) + " Z");
  for (const [node, foot, side] of [[nodes.leftLeg, leftLeg, -1], [nodes.rightLeg, rightLeg, 1]] as const) {
    const origin = { x: body.x + across.x * width * side, y: body.y + across.y * width * side };
    const path = "M " + origin.x + " " + origin.y + " Q " + ((origin.x + foot.x) / 2) + " " + ((origin.y + foot.y) / 2) + " " + foot.x + " " + foot.y;
    node?.setAttribute("d", path);
  }
  nodes.head?.setAttribute("transform", "translate(" + head.x + " " + head.y + ") rotate(" + (character.rotation * 180 / Math.PI) + ")");
  nodes.hitArea?.setAttribute("x", String(head.x - C.size / 2));
  nodes.hitArea?.setAttribute("y", String(head.y - C.size / 2));
  const role = entity.type === "human" ? entity.role : null;
  setAttribute(nodes.root, "data-role", role ?? "");
  setAttribute(nodes.root, "data-state", character.state);
  setAttribute(nodes.root, "data-activity", entityActivity(entity));
  setAttribute(nodes.root, "data-zone", entity.assignedZoneId ?? "");
  const ground = worldToScreen(character.getGroundPosition(), plane);
  const lift = Math.min(tuning.shadow.maxHeightRatio, character.height / tuning.game.grabLiftThreshold);
  const shadowScale = 1 + lift * tuning.shadow.growth;
  setAttribute(nodes.shadow, "cx", String(ground.x));
  setAttribute(nodes.shadow, "cy", String(ground.y));
  setAttribute(nodes.shadow, "rx", String(C.headRadius * shadowScale));
  setAttribute(nodes.shadow, "ry", String(C.legLength * shadowScale * plane.scaleY / plane.scaleX));
  setAttribute(nodes.shadow, "opacity", String(character.height > 0 ? tuning.shadow.opacity / shadowScale : 0));
  nodes.root?.removeAttribute("visibility");
}

function drawTrail(context: CanvasRenderingContext2D, character: CharacterController, tuning: CeoRuntimeTuning) {
  const trail = character.flightTrail;
  context.lineWidth = tuning.trail.strokeWidth;
  for (let index = 1; index < trail.length; index += 1) {
    const from = trail[index - 1], to = trail[index];
    context.globalAlpha = character.trailOpacity((from.age + to.age) / 2);
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.stroke();
  }
}

function drawLandingEffect(context: CanvasRenderingContext2D, character: CharacterController, tuning: CeoRuntimeTuning) {
  const landing = character.landingEffect;
  if (!landing) return;
  context.lineWidth = tuning.landing.strokeWidth;
  const diagonalLength = tuning.landing.lineLength / Math.SQRT2;
  const halfCenterGap = tuning.landing.centerGap / 2;
  const progress = Math.min(1, landing.elapsed / tuning.landing.duration);
  for (const direction of [-1, 1]) {
    const offsetX = direction * diagonalLength;
    const offsetY = -diagonalLength;
    const startX = landing.point.x + direction * halfCenterGap + offsetX * progress;
    const startY = landing.point.y + offsetY * progress;
    context.globalAlpha = tuning.landing.opacity * (1 - progress);
    context.beginPath();
    context.moveTo(startX, startY);
    context.lineTo(startX + offsetX, startY + offsetY);
    context.stroke();
  }
}

export function CharacterPlayground({ active, resetWhenHidden, getTuning, restartCommand }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<SVGSVGElement>(null);
  const trailEffectsRef = useRef<HTMLCanvasElement>(null);
  const landingEffectsRef = useRef<HTMLCanvasElement>(null);
  const characterLayerRef = useRef<SVGGElement>(null);
  const heldOverlayRef = useRef<SVGSVGElement>(null);
  const taskHeaderRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const bubbleTitleRef = useRef<HTMLHeadingElement>(null);
  const bubbleTextRef = useRef<HTMLParagraphElement>(null);
  const finalCriteriaRef = useRef<HTMLParagraphElement>(null);
  const taskDetailsRef = useRef<HTMLDetailsElement>(null);
  const clockModuleRef = useRef<HTMLDivElement>(null);
  const countdownRef = useRef<HTMLSpanElement>(null);
  const introRef = useRef<HTMLDivElement>(null);
  const briefingBodyRef = useRef<HTMLDivElement>(null);
  const playFinalRef = useRef<HTMLButtonElement>(null);
  const introTitleId = useId();
  const introDescriptionId = useId();
  const verdictRef = useRef<HTMLParagraphElement>(null);
  const metricsRef = useRef<MetricNodes[]>(METRICS.map(() => ({ track: null, fill: null, check: null, value: null })));
  const reportRef = useRef<HTMLDivElement>(null);
  const reportValuesRef = useRef<(HTMLElement | null)[]>(REPORT_ITEMS.map(() => null));
  const restartRef = useRef<HTMLButtonElement>(null);
  const runtimeRef = useRef<Runtime | null>(null);
  const nodesRef = useRef<CharacterNodes[]>(ENTITY_SLOTS.map(() => ({ root: null, head: null, body: null, leftLeg: null, rightLeg: null, hitArea: null, shadow: null })));
  const heldNodesRef = useRef<CharacterNodes[]>(ENTITY_SLOTS.map(() => ({ root: null, head: null, body: null, leftLeg: null, rightLeg: null, hitArea: null, shadow: null })));
  const zonesRef = useRef<ZoneNodes[]>(GAME_CONFIG.departments.map(() => ({ path: null, label: null, staff: null, robots: null })));

  useEffect(() => {
    const field = fieldRef.current;
    const root = rootRef.current;
    const header = headerRef.current;
    const bubble = bubbleRef.current;
    const taskHeader = taskHeaderRef.current;
    if (!field || !root || !header || !bubble || !taskHeader) return;
    const trailEffects = trailEffectsRef.current;
    const landingEffects = landingEffectsRef.current;
    const trailEffectsContext = trailEffects?.getContext("2d") ?? null;
    const landingEffectsContext = landingEffects?.getContext("2d") ?? null;
    const frame = root.closest<HTMLElement>("[data-game-frame]");
    let game: CeoGame | null = null;
    let bounds: CharacterBounds = { width: 0, height: 0 };
    let layout: FieldLayout | null = null;
    let enabled = false;
    let pendingReset = false;
    let animationFrame = 0;
    let previousTime = 0;
    let accumulator = 0;
    let disposed = false;
    let impactAnimation: Animation | null = null;
    const previousRequirementState = new Map<string, boolean>();
    const successTimers = new Map<string, number>();
    const textCrossfades = new Map<TextLayer, TextCrossfade>();
    let countdownFade: Animation | null = null;
    const pointers = new Map<number, OwnedPointer>();
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = motionPreference.matches;
    root.style.setProperty("--ceo-interface-fade-duration", INTERFACE_FADE.duration + "ms");
    root.style.setProperty("--hint-pulse-duration", HINT_CONFIG.pulseDurationMs + "ms");
    root.style.setProperty("--hint-opacity-min", String(HINT_CONFIG.opacityMin));
    root.style.setProperty("--hint-opacity-max", String(HINT_CONFIG.opacityMax));

    function clearTextCrossfade(node: TextLayer) {
      const crossfade = textCrossfades.get(node);
      if (!crossfade) return;
      for (const animation of crossfade.animations) animation.cancel();
      crossfade.outgoing?.remove();
      textCrossfades.delete(node);
    }

    function outgoingTextLayer(node: TextLayer): Element | null {
      const parent = node.parentElement;
      if (!parent) return null;
      // Keep the previous SVG text-anchor and baseline, including the advances of hidden siblings.
      const outgoing = parent.cloneNode(true) as SVGTextElement;
      outgoing.setAttribute("aria-hidden", "true");
      for (const [index, span] of Array.from(outgoing.children).entries()) {
        if (parent.children[index] !== node) span.setAttribute("opacity", "0");
      }
      parent.after(outgoing);
      return outgoing;
    }

    function crossfadeText(node: TextLayer | null, text: string) {
      if (!node || node.textContent === text) return;
      const priorOpacity = textCrossfades.has(node) ? Number(getComputedStyle(node).opacity) : 1;
      clearTextCrossfade(node);
      const isTaskCopy = node instanceof HTMLElement;
      const outgoing = !reducedMotion && !isTaskCopy && node.textContent ? outgoingTextLayer(node) : null;
      setText(node, text);
      if (reducedMotion) return;

      const animations: Animation[] = [];
      if (outgoing) animations.push(outgoing.animate([{ opacity: priorOpacity }, { opacity: 0 }], INTERFACE_FADE));
      if (text) animations.push(node.animate(isTaskCopy
        ? [{ opacity: 0, transform: "translateY(var(--space-2xs))" }, { opacity: 1, transform: "none" }]
        : [{ opacity: 0 }, { opacity: 1 }], INTERFACE_FADE));
      if (!animations.length) return;
      const crossfade = { outgoing, animations };
      textCrossfades.set(node, crossfade);
      animations[0].onfinish = () => {
        if (textCrossfades.get(node) === crossfade) clearTextCrossfade(node);
      };
    }

    function updateOverlay(node: HTMLDivElement | null, visible: boolean) {
      if (!node) return;
      setAttribute(node, "data-visible", String(visible));
      if (node.inert === visible) node.inert = !visible;
      setAttribute(node, "aria-hidden", String(!visible));
    }

    function updateCountdown(remaining: number | null) {
      const node = clockModuleRef.current;
      if (!node) return;
      const visible = remaining !== null;
      if (remaining !== null) setText(countdownRef.current, remaining.toFixed(1) + " с");
      const wasVisible = node.getAttribute("data-visible") === "true";
      if (visible === wasVisible) return;
      setAttribute(node, "data-visible", String(visible));
      setAttribute(node, "aria-hidden", String(!visible));
      const priorStyle = countdownFade ? getComputedStyle(node) : null;
      const priorOpacity = priorStyle ? Number(priorStyle.opacity) : Number(wasVisible);
      const priorTransform = priorStyle?.transform ?? (wasVisible ? "none" : TIMER_REST_TRANSFORM);
      countdownFade?.cancel();
      countdownFade = null;
      if (reducedMotion) {
        node.hidden = !visible;
        return;
      }
      node.hidden = false;
      const animation = node.animate([
        { opacity: priorOpacity, transform: priorTransform },
        { opacity: Number(visible), transform: visible ? "none" : TIMER_REST_TRANSFORM },
      ], INTERFACE_FADE);
      countdownFade = animation;
      animation.onfinish = () => {
        if (countdownFade !== animation) return;
        node.hidden = !visible;
        countdownFade = null;
        animation.cancel();
      };
    }

    function clearInterfaceFades() {
      for (const node of textCrossfades.keys()) clearTextCrossfade(node);
      countdownFade?.cancel();
      countdownFade = null;
      const countdown = clockModuleRef.current;
      if (countdown) countdown.hidden = countdown.getAttribute("data-visible") !== "true";
    }

    function updateBubble() {
      if (!game) return;
      const showTask = !game.finished && game.phase !== "FINAL_INTRO";
      updateOverlay(bubbleRef.current, showTask);
      if (!showTask) {
        if (taskDetailsRef.current?.open) taskDetailsRef.current.open = false;
        return;
      }
      const directive = game.currentDirective;
      const taskDetails = taskDetailsRef.current;
      const isFinal = game.phase === "FINAL_PHASE";
      if (taskDetails?.open && root?.getAttribute("data-directive") !== directive.id) taskDetails.open = false;
      crossfadeText(bubbleTitleRef.current, directive.title);
      crossfadeText(isFinal ? finalCriteriaRef.current : bubbleTextRef.current, directive.popup);
    }

    function triggerMetricSuccess(key: string, track: HTMLDivElement | null) {
      if (!track) return;
      const existing = successTimers.get(key);
      if (existing) window.clearTimeout(existing);
      setAttribute(track, "data-success", "false");
      requestAnimationFrame(() => {
        if (disposed) return;
        setAttribute(track, "data-success", "true");
        successTimers.set(key, window.setTimeout(() => {
          setAttribute(track, "data-success", "false");
          successTimers.delete(key);
        }, 350));
      });
    }

    function drawInterface() {
      if (!game) return;
      updateBubble();
      const showingIntro = game.phase === "FINAL_INTRO";
      updateOverlay(introRef.current, showingIntro);
      setAttribute(field, "aria-hidden", String(showingIntro));
      setAttribute(header, "aria-hidden", String(showingIntro));
      updateCountdown(game.finalTimeRemaining);
      METRICS.forEach((metric, index) => {
        const nodes = metricsRef.current[index];
        const requirement = game!.requirements.find((candidate) => candidate.metric === metric.id);
        const value = game!.metrics[metric.id];
        setText(nodes.value, String(Math.round(value)));
        setAttribute(nodes.track, "aria-valuenow", String(value));
        if (requirement) setAttribute(nodes.track, "aria-valuetext", `${value} из 100. Цель — ${requirement.target}. ${requirement.met ? "Условие выполнено" : "Условие не выполнено"}`);
        else nodes.track?.removeAttribute("aria-valuetext");
        if (nodes.check) nodes.check.hidden = game!.phase !== "NORMAL_TASK" || !requirement?.met;
        if (nodes.fill) {
          nodes.fill.style.width = value / GAME_CONFIG.metrics.max * 100 + "%";
        }
        const thresholds = getTuning().thresholds;
        const normal = thresholds[`${metric.id}Normal` as keyof typeof thresholds];
        const high = game!.phase === "FINAL_PHASE" && requirement
          ? requirement.target
          : thresholds[`${metric.id}High` as keyof typeof thresholds];
        const currentZoneIndex = value >= high ? 2 : value < normal ? 0 : 1;
        nodes.track?.style.setProperty("--metric-fill-color", METRIC_ZONE_COLORS[currentZoneIndex]);
        const requirementKey = `${game!.currentDirective.id}:${metric.id}`;
        const previousMet = previousRequirementState.get(requirementKey);
        if (previousMet === false && requirement?.met) triggerMetricSuccess(requirementKey, nodes.track);
        if (requirement) previousRequirementState.set(requirementKey, requirement.met);
      });
      const directive = game.currentDirective;
      const composition = "composition" in directive ? directive.composition : null;
      game.zones.forEach((zone, index) => {
        const target = composition?.[zone.id];
        const { staff, robots } = zonesRef.current[index];
        crossfadeText(staff, target ? `\u00a0${zone.humans.length}/${target.humans}` : "");
        crossfadeText(robots, target?.robots ? (zone.robots.length >= target.robots ? "AI ✓" : "AI") : "");
      });
      for (const entity of game.entities) {
        if (entity.type !== "ai") continue;
        const hasCoworker = Boolean(entity.assignedZoneId && game.entities.some((human) => human.type === "human" && human.assignedZoneId === entity.assignedZoneId && entityActivity(human) === "ASSIGNED"));
        setAttribute(nodesRef.current[entity.slot].root, "data-coworker", hasCoworker ? "true" : "false");
        setAttribute(heldNodesRef.current[entity.slot].root, "data-coworker", hasCoworker ? "true" : "false");
      }
      setAttribute(root, "data-phase", game.phase);
      setAttribute(root, "data-presentation", game.presentationState);
      setAttribute(root, "data-directive", game.currentDirective.id);
      updateOverlay(reportRef.current, game.finished);
      if (game.report) {
        const report = game.report;
        REPORT_ITEMS.forEach((item, index) => {
          const value = Math.round(report[item.id]);
          setText(reportValuesRef.current[index], item.id === "objectivePercent" ? value + "%" : String(value));
        });
        setText(verdictRef.current, report.verdict);
      }
    }

    function draw() {
      if (!game) return;
      trailEffectsContext?.clearRect(0, 0, bounds.width, bounds.height);
      landingEffectsContext?.clearRect(0, 0, bounds.width, bounds.height);
      for (const index of ENTITY_SLOTS) {
        const entity = game.entityAt(index);
        if (entity) {
          const hasCoworker = entity.type === "ai" && Boolean(entity.assignedZoneId && game.entities.some((human) => human.type === "human" && human.assignedZoneId === entity.assignedZoneId && entityActivity(human) === "ASSIGNED"));
          setAttribute(nodesRef.current[index].root, "data-coworker", hasCoworker ? "true" : "false");
          setAttribute(heldNodesRef.current[index].root, "data-coworker", hasCoworker ? "true" : "false");
          drawCharacter(nodesRef.current[index], entity, game.plane, getTuning());
          drawCharacter(heldNodesRef.current[index], entity, game.plane, getTuning());
          const held = entity.controller.grabbedPointerId !== null;
          setAttribute(nodesRef.current[index].root, "visibility", held ? "hidden" : "visible");
          setAttribute(heldNodesRef.current[index].root, "visibility", held ? "visible" : "hidden");
          const tuning = getTuning();
          if (trailEffectsContext) drawTrail(trailEffectsContext, entity.controller, tuning);
          if (landingEffectsContext) drawLandingEffect(landingEffectsContext, entity.controller, tuning);
        }
        else {
          setAttribute(nodesRef.current[index].root, "visibility", "hidden");
          setAttribute(heldNodesRef.current[index].root, "visibility", "hidden");
          setAttribute(nodesRef.current[index].shadow, "opacity", "0");
        }
      }
      const layer = characterLayerRef.current;
      if (layer) {
        const ordered = [...game.entities].sort((a, b) => {
          const heldA = a.controller.height > 0 || a.controller.grabbedPointerId !== null ? 1 : 0;
          const heldB = b.controller.height > 0 || b.controller.grabbedPointerId !== null ? 1 : 0;
          return heldA - heldB || worldToScreen(a.controller.worldPosition, game!.plane).y - worldToScreen(b.controller.worldPosition, game!.plane).y || a.slot - b.slot;
        });
        let previous: Element | null = null;
        for (const entity of ordered) {
          const node = nodesRef.current[entity.slot].root;
          if (!node) continue;
          const next: Element | null = previous ? previous.nextElementSibling : layer.firstElementChild;
          if (next !== node) layer.insertBefore(node, next);
          previous = node;
        }
      }
      drawInterface();
    }

    function drawZones() {
      if (!game || !layout) return;
      const stackStaff = bounds.width < 420;
      game.zones.forEach((zone, index) => {
        const { path, label, staff, robots } = zonesRef.current[index];
        setAttribute(path, "d", zoneRoundedPath(zone, game!.plane, 6));
        const center = worldToScreen({ x: zone.bounds.x + zone.bounds.width / 2, y: zone.bounds.y }, game!.plane);
        const x = String(center.x), y = String(center.y + layout!.gap + layout!.labelHeight / 2);
        const positionLabel = (text: Element, staffSpan: Element | null, robotSpan: Element | null) => {
          text.setAttribute("x", x);
          text.setAttribute("y", y);
          if (stackStaff) {
            staffSpan?.setAttribute("x", x);
            staffSpan?.setAttribute("dy", "1.15em");
          } else {
            staffSpan?.removeAttribute("x");
            staffSpan?.removeAttribute("dy");
          }
          robotSpan?.setAttribute("x", x);
        };
        if (label) positionLabel(label, staff, robots);
        for (const span of [staff, robots]) {
          const outgoing = span && textCrossfades.get(span)?.outgoing;
          if (outgoing) positionLabel(outgoing, outgoing.children.item(1), outgoing.children.item(2));
        }
      });
    }

    // Measurements occur on input or layout changes, never in the animation loop.
    function localPoint(clientX: number, clientY: number): CharacterPoint | null {
      const matrix = field!.getScreenCTM();
      if (!matrix) return null;
      const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
      return Number.isFinite(point.x) && Number.isFinite(point.y) ? { x: point.x, y: point.y } : null;
    }

    function releaseCapture(pointerId: number) {
      if (field!.hasPointerCapture(pointerId)) field!.releasePointerCapture(pointerId);
    }

    function releasePointers() {
      const now = performance.now();
      for (const [pointerId, owned] of pointers) {
        pointers.delete(pointerId);
        if (!game?.finished) game?.release(owned.index, pointerId, now, true);
        releaseCapture(pointerId);
      }
      for (const entity of game?.entities ?? []) {
        const pointerId = entity.controller.grabbedPointerId;
        if (pointerId === null) continue;
        if (game?.finished) entity.controller.cancelGrab();
        else game?.release(entity.slot, pointerId, now, true);
      }
    }

    function stop() {
      if (animationFrame) cancelAnimationFrame(animationFrame);
      animationFrame = 0;
      previousTime = 0;
      accumulator = 0;
      impactAnimation?.cancel();
      impactAnimation = null;
    }

    function shakeCard() {
      if (reducedMotion || !frame) return;
      impactAnimation?.cancel();
      impactAnimation = frame.animate([
        { transform: "translate(0, 0)" },
        { transform: "translate(-2px, 1px)" },
        { transform: "translate(2px, -1px)" },
        { transform: "translate(-1px, 0)" },
        { transform: "translate(0, 0)" },
      ], { duration: 180, easing: "ease-out" });
    }

    function tick(time: number) {
      animationFrame = 0;
      if (disposed || !enabled || document.hidden || !game) return;
      const elapsed = previousTime ? Math.max(0, (time - previousTime) / 1000) : 0;
      previousTime = time;
      const wasFinished = game.finished;
      game.advance(elapsed, reducedMotion);
      if ((!wasFinished && game.finished) || game.phase === "FINAL_INTRO") {
        releasePointers();
        stop();
        draw();
        const action = game.finished ? restartRef.current : playFinalRef.current;
        action?.focus({ preventScroll: true });
        return;
      }
      accumulator = Math.min(accumulator + Math.min(C.maxFrameDelta, elapsed), C.fixedStep * C.maxSubsteps);
      let substeps = 0;
      let impacted = false;
      while (accumulator >= C.fixedStep && substeps < C.maxSubsteps) {
        impacted = game.updatePhysics(C.fixedStep, time, reducedMotion) || impacted;
        accumulator -= C.fixedStep;
        substeps += 1;
      }
      if (impacted) shakeCard();
      draw();
      animationFrame = requestAnimationFrame(tick);
    }

    function start() {
      if (disposed || !enabled || document.hidden || animationFrame || !game || game.finished || game.phase === "FINAL_INTRO") return;
      previousTime = 0;
      accumulator = 0;
      animationFrame = requestAnimationFrame(tick);
    }

    function createGame() {
      if (taskDetailsRef.current) taskDetailsRef.current.open = false;
      if (!bounds.width || !bounds.height || !layout) return;
      for (const timer of successTimers.values()) window.clearTimeout(timer);
      successTimers.clear();
      for (const metric of metricsRef.current) setAttribute(metric.track, "data-success", "false");
      previousRequirementState.clear();
      setAttribute(bubbleRef.current, "data-visible", "false");
      game = new CeoGame(bounds, layout, getTuning);
      drawZones();
      draw();
    }

    function measure() {
      const width = field!.clientWidth;
      const height = field!.clientHeight;
      if (!width || !height) return;
      const style = getComputedStyle(root!);
      const label = zonesRef.current[0].label;

      const radius = parseFloat(style.borderTopLeftRadius) || 0;
      const nextLayout: FieldLayout = {
        inset: parseFloat(style.paddingLeft),
        gap: parseFloat(style.columnGap),
        // Keep a stable top reserve for short/hidden hints; longer copy can grow it.
        headerBottom: Math.max(parseFloat(style.paddingTop) + header!.offsetHeight, taskHeader!.offsetTop + taskHeader!.offsetHeight),
        hudTop: header!.offsetTop,
        labelHeight: label ? parseFloat(getComputedStyle(label).lineHeight) : parseFloat(style.lineHeight),

      };
      if (width === bounds.width && height === bounds.height && radius === bounds.radius && layout && Object.keys(nextLayout).every((key) => nextLayout[key as keyof FieldLayout] === layout![key as keyof FieldLayout])) return;
      bounds = { width, height, radius };
      for (const [effects, effectsContext] of [[trailEffects, trailEffectsContext], [landingEffects, landingEffectsContext]] as const) {
        if (!effects || !effectsContext) continue;
        const pixelRatio = window.devicePixelRatio || 1;
        effects.width = Math.round(width * pixelRatio);
        effects.height = Math.round(height * pixelRatio);
        effectsContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        effectsContext.strokeStyle = getComputedStyle(effects).color;
        effectsContext.lineCap = "round";
      }
      layout = nextLayout;
      field!.setAttribute("viewBox", `0 0 ${width} ${height}`);
      heldOverlayRef.current?.setAttribute("viewBox", `0 0 ${width} ${height}`);
      if (!game) createGame();
      else {
        game.resize(bounds, layout);
        for (const owned of pointers.values()) {
          const point = localPoint(owned.clientX, owned.clientY);
          if (point) game.entityAt(owned.index)?.controller.rebaseGrab(point, performance.now());
        }
        drawZones();
        draw();
      }
      start();
    }

    const runtime: Runtime = {
      setActivity(nextActive, reset) {
        enabled = nextActive;
        if (!enabled) {
          stop();
          releasePointers();
          if (reset) pendingReset = true;
          return;
        }
        if (pendingReset) {
          createGame();
          pendingReset = false;
        }
        start();
      },
      down(index, event) {
        if (!enabled || document.hidden || event.button !== 0 || pointers.has(event.pointerId) || !game) return;
        const point = localPoint(event.clientX, event.clientY);
        if (!point || !game.grab(index, event.pointerId, point, event.timeStamp)) return;
        event.preventDefault();
        pointers.set(event.pointerId, { index, clientX: event.clientX, clientY: event.clientY });
        // Sorting character groups cannot invalidate capture on the stable field.
        try { field!.setPointerCapture(event.pointerId); }
        catch {
          pointers.delete(event.pointerId);
          game.release(index, event.pointerId, event.timeStamp, true);
          return;
        }
        draw();
      },
      move(event) {
        const owned = pointers.get(event.pointerId);
        if (!enabled || !owned) return;
        const character = game?.entityAt(owned.index)?.controller;
        const coalesced = event.nativeEvent.getCoalescedEvents?.() ?? [];
        const samples = coalesced.length ? coalesced : [event.nativeEvent];
        for (const sample of samples) {
          const point = localPoint(sample.clientX, sample.clientY);
          if (point) character?.moveGrab(event.pointerId, point, sample.timeStamp);
        }
        owned.clientX = event.clientX;
        owned.clientY = event.clientY;
      },
      up(event, cancelled) {
        if (event.type === "lostpointercapture" && event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const owned = pointers.get(event.pointerId);
        if (!owned) return;
        if (!cancelled) {
          const point = localPoint(event.clientX, event.clientY);
          if (point) game?.entityAt(owned.index)?.controller.moveGrab(event.pointerId, point, event.timeStamp);
        }
        pointers.delete(event.pointerId);
        game?.release(owned.index, event.pointerId, event.timeStamp, cancelled);
        releaseCapture(event.pointerId);
        draw();
      },
      restart() {
        if (!enabled) return;
        stop();
        releasePointers();
        pendingReset = false;
        createGame();
        start();
      },
      playFinal() {
        if (!enabled || game?.phase !== "FINAL_INTRO") return;
        game.startFinal();
        draw();
        bubbleTitleRef.current?.focus({ preventScroll: true });
        start();
      },
    };
    runtimeRef.current = runtime;
    const observer = new ResizeObserver(measure);
    observer.observe(field);
    observer.observe(header);
    observer.observe(taskHeader);
    const onVisibilityChange = () => {
      if (document.hidden) { stop(); releasePointers(); }
      else start();
    };
    const onMotionChange = () => {
      reducedMotion = motionPreference.matches;
      if (reducedMotion) {
        impactAnimation?.cancel();
        impactAnimation = null;
        clearInterfaceFades();
      }
    };
    const onWindowBlur = () => { releasePointers(); draw(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);
    motionPreference.addEventListener("change", onMotionChange);
    measure();

    return () => {
      disposed = true;
      enabled = false;
      stop();
      clearInterfaceFades();
      for (const timer of successTimers.values()) window.clearTimeout(timer);
      successTimers.clear();
      releasePointers();
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      motionPreference.removeEventListener("change", onMotionChange);
      if (runtimeRef.current === runtime) runtimeRef.current = null;
    };
  }, [getTuning]);

  useEffect(() => {
    runtimeRef.current?.setActivity(active, resetWhenHidden);
  }, [active, resetWhenHidden]);

  const initialRestartCommand = useRef(restartCommand);
  useEffect(() => {
    if (restartCommand !== initialRestartCommand.current) runtimeRef.current?.restart();
  }, [restartCommand]);

  return (
    <div ref={rootRef} className={styles.game} data-ceo-simulator="" data-phase="NORMAL_TASK">
      <div className={styles.officeFloor} aria-hidden="true" />
      <div ref={headerRef} className={styles.header}>
        <div className={styles.metrics} aria-label="Показатели команды">
          {METRICS.map((metric, index) => (
            <div key={metric.id} className={styles.metric} data-metric={metric.id}>
              <div className={styles.metricLabel}>
                <div className={styles.metricPlaque}>
                  <span className={styles.metricIcon}><OfficeIcon name={metric.id} /></span>
                  <span className={styles.metricName}>{metric.label}</span>
                </div>
                <span ref={(node) => { metricsRef.current[index].check = node; }} className={styles.metricCheck} aria-hidden="true" hidden>✓</span>
                <strong ref={(node) => { metricsRef.current[index].value = node; }} className={styles.metricValue} aria-hidden="true">0</strong>
              </div>
              <div ref={(node) => { metricsRef.current[index].track = node; }} className={styles.metricTrack} role="meter" aria-label={metric.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}>
                <span ref={(node) => { metricsRef.current[index].fill = node; }} className={styles.metricFill} />
              </div>
            </div>
          ))}
        </div>
      </div>
      <canvas ref={trailEffectsRef} className={styles.trailEffects} aria-hidden="true" />
      <svg ref={fieldRef} className={styles.field} role="group" aria-label="Симулятор руководителя: аналитика, дизайн, разработка, тестирование и рынок труда" data-character-playground=""
        onPointerMove={(event) => runtimeRef.current?.move(event)}
        onPointerUp={(event) => runtimeRef.current?.up(event, false)}
        onPointerCancel={(event) => runtimeRef.current?.up(event, true)}
        onLostPointerCapture={(event) => runtimeRef.current?.up(event, true)}>
        {GAME_CONFIG.departments.map((department, index) => (
          <g key={department.id} className={styles.zone}>
            <path ref={(node) => {
              zonesRef.current[index].path = node;
              node?.style.setProperty("--zone-color", department.roleColor);
            }} />
            <text ref={(node) => { zonesRef.current[index].label = node; }} className={styles.zoneLabel}>
              <tspan>{department.label}</tspan><tspan ref={(node) => { zonesRef.current[index].staff = node; }} />
              <tspan ref={(node) => { zonesRef.current[index].robots = node; }} className={styles.zoneAI} dy="1.4em" />
            </text>
          </g>
        ))}
        <g className={styles.shadows} aria-hidden="true">
          {ENTITY_SLOTS.map((index) => <ellipse key={index} ref={(node) => { nodesRef.current[index].shadow = node; }} className={styles.shadow} opacity={0} />)}
        </g>
        <g ref={characterLayerRef}>
          {ENTITY_SLOTS.map((index) => {
            const robot = isRobotSlot(index);
            const headPath = robot ? ROBOT_PATH : HEAD_PATH;
            return (
              <g key={index} ref={(node) => { nodesRef.current[index].root = node; }} className={styles.character + (robot ? " " + styles.robot : "")} visibility="hidden" data-character={index} data-type={robot ? "ai" : "human"}>
                <path ref={(node) => { nodesRef.current[index].leftLeg = node; }} className={styles.leg} strokeWidth={C.legStroke} />
                <path ref={(node) => { nodesRef.current[index].rightLeg = node; }} className={styles.leg} strokeWidth={C.legStroke} />
                <path ref={(node) => { nodesRef.current[index].body = node; }} className={styles.body} strokeWidth={C.headStroke} />
                <g ref={(node) => { nodesRef.current[index].head = node; }}>
                  <g transform={"scale(" + HEAD_SCALE + ")"}>
                    <path className={styles.head} d={headPath} strokeWidth={C.headStroke / HEAD_SCALE} />
                    {robot ? <text className={styles.robotLabel} x={0} y={1}>AI</text> : <><circle className={styles.eye} cx={-5} cy={1} r={2.3} /><circle className={styles.eye} cx={5} cy={1} r={2.3} /></>}
                  </g>
                  {robot && <rect className={styles.aiStateIconSlot} data-role="ai-state-icon-placeholder" aria-hidden="true" x={10} y={-22} width={10} height={10} rx={3} />}
                </g>
                <rect
                  ref={(node) => { nodesRef.current[index].hitArea = node; }}
                  className={styles.headHitArea}
                  width={C.size}
                  height={C.size}
                  onPointerDown={(event) => runtimeRef.current?.down(index, event)}
                />
              </g>
            );
          })}
        </g>
      </svg>
      <canvas ref={landingEffectsRef} className={styles.landingEffects} aria-hidden="true" />
      <svg ref={heldOverlayRef} className={styles.heldOverlay} aria-hidden="true">
        {ENTITY_SLOTS.map((index) => {
          const robot = isRobotSlot(index);
          const headPath = robot ? ROBOT_PATH : HEAD_PATH;
          return (
            <g key={index} ref={(node) => { heldNodesRef.current[index].root = node; }} className={styles.character + (robot ? " " + styles.robot : "")} visibility="hidden">
              <path ref={(node) => { heldNodesRef.current[index].leftLeg = node; }} className={styles.leg} strokeWidth={C.legStroke} />
              <path ref={(node) => { heldNodesRef.current[index].rightLeg = node; }} className={styles.leg} strokeWidth={C.legStroke} />
              <path ref={(node) => { heldNodesRef.current[index].body = node; }} className={styles.body} strokeWidth={C.headStroke} />
              <g ref={(node) => { heldNodesRef.current[index].head = node; }}>
                <g transform={"scale(" + HEAD_SCALE + ")"}>
                  <path className={styles.head} d={headPath} strokeWidth={C.headStroke / HEAD_SCALE} />
                  {robot ? <text className={styles.robotLabel} x={0} y={1}>AI</text> : <><circle className={styles.eye} cx={-5} cy={1} r={2.3} /><circle className={styles.eye} cx={5} cy={1} r={2.3} /></>}
                </g>
                {robot && <rect className={styles.aiStateIconSlot} data-role="ai-state-icon-placeholder" aria-hidden="true" x={10} y={-22} width={10} height={10} rx={3} />}
              </g>
            </g>
          );
        })}
      </svg>
      <div ref={taskHeaderRef} className={styles.taskHeader}>
        <div ref={bubbleRef} className={styles.contextBubble} data-visible="false" inert aria-hidden="true">
          <div className={styles.taskChrome}>
            <div className={styles.taskPlaque}>
              <span className={styles.taskIcon}><OfficeIcon name="task" /></span>
              <span>Задание</span>
            </div>
            <div ref={clockModuleRef} className={styles.clockModule} aria-hidden="true" hidden>
              <span className={styles.clockIcon}><OfficeIcon name="clock" /></span>
              <span ref={countdownRef} className={styles.countdown} role="timer" aria-label="До конца раунда" />
            </div>
          </div>
          <div className={styles.taskFace}>
            <div className={styles.taskCopy} role="status" aria-live="polite">
              <h2 ref={bubbleTitleRef} className={styles.taskTitle} tabIndex={-1}>Соберите команду</h2>
              <p ref={finalCriteriaRef} className={styles.finalCriteria} />
            </div>
            <div className={styles.taskActions}>
              <details ref={taskDetailsRef} className={styles.taskDetails} onKeyDown={(event) => {
                if (event.key !== "Escape" || !event.currentTarget.open) return;
                event.currentTarget.open = false;
                event.currentTarget.querySelector("summary")?.focus();
              }}>
                <summary className={styles.detailsButton}>Подробнее</summary>
                <div className={styles.taskDescription}>
                  <p ref={bubbleTextRef} className={styles.taskHelper} aria-live="polite" />
                </div>
              </details>
            </div>
          </div>
        </div>
      </div>
      <div ref={introRef} className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby={introTitleId} aria-describedby={introDescriptionId} data-visible="false" inert aria-hidden="true"
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          event.preventDefault();
          const body = briefingBodyRef.current;
          if (body && body.scrollHeight > body.clientHeight && event.target !== body) body.focus();
          else playFinalRef.current?.focus();
        }}>
        <div className={styles.briefingStack}>
          <SimulatorPanel variant="briefing" title="Финальный раунд" titleId={introTitleId} bodyRef={briefingBodyRef}>
            <ul className={styles.rulesList} id={introDescriptionId}>
              <li><span className={styles.ruleIcon}><OfficeIcon name="clock" /></span><div><strong>30 секунд на раунд</strong></div></li>
              <li><span className={styles.ruleIcon}><OfficeIcon name="task" /></span><div><strong>Каждые 10 секунд</strong><span>Меняются условия задания</span></div></li>
              <li><span className={styles.ruleIcon}><OfficeIcon name="team" /></span><div><strong>Возвращайте сотрудников</strong><span>Роботы выталкивают их из отделов</span></div></li>
            </ul>
          </SimulatorPanel>
          <button ref={playFinalRef} className={styles.primaryButton + " " + styles.playButton} type="button" disabled={!active} onClick={() => runtimeRef.current?.playFinal()}>
            <span className={styles.buttonIcon}><OfficeIcon name="play" /></span><span>Играть</span>
          </button>
        </div>
      </div>
      <div ref={reportRef} className={styles.overlay} data-visible="false" inert aria-hidden="true" role="status" aria-live="polite">
        <SimulatorPanel variant="report" title="Итоги раунда" action={
          <button ref={restartRef} className={styles.primaryButton} type="button" disabled={!active} onClick={() => runtimeRef.current?.restart()}>
            <span className={styles.buttonIcon}><OfficeIcon name="restart" /></span><span>Начать заново</span>
          </button>
        }>
          <p ref={verdictRef} className={styles.panelCopy} />
          <dl className={styles.reportMetrics}>
            {REPORT_ITEMS.map((item, index) => (
              <div key={item.id}>
                <dt><span className={styles.resultIcon}><OfficeIcon name={item.icon} /></span>{item.label}</dt>
                <dd><strong ref={(node) => { reportValuesRef.current[index] = node; }}>0</strong></dd>
              </div>
            ))}
          </dl>
        </SimulatorPanel>
      </div>
    </div>
  );
}
