import { type CharacterBounds, type CharacterPoint, type CharacterWorkArea } from "../character-controller";
import { FINAL_PHASE_CONFIG, FINAL_WORKER_CONFIG, GAME_CONFIG, HINT_CONFIG, type MetricModifier } from "./config";
import { createCeoRuntimeTuning, type CeoRuntimeTuning } from "./runtime-tuning";
import { createDirectives, evaluateRequirements, type DirectiveId, type RequirementProgress } from "./directives";
import { createHumans, createRobots, emptyPushCycle, isEntityActive, type GameEntity, type HumanEntity, type RobotEntity } from "./entities";
import { calculateMetrics, type GameMetrics } from "./metrics";
import { areaCenter, createPlane, createZones, isInsideArea, rebuildZoneMembership, workAreaFor, worldToScreen, zoneAtPoint, type DepartmentZone, type FieldLayout, type WorldPlane } from "./zones";

export type GamePhase = "NORMAL_TASK" | "FINAL_INTRO" | "FINAL_PHASE" | "FINISHED";
export type PresentationState = "PLAYING" | "TASK_SUCCESS" | "FINISHED";
export type TransformationReport = {
  averageSpeed: number; averageQuality: number; averageBudget: number;
  finalActiveHumans: number; finalActiveAI: number;
  objectivePercent: number; pushes: number; returns: number; aiHelped: boolean;
  verdict: "Все остались без работы" | "ИИ не помог" | "ИИ ускорил работу";
};
type FinalStatistics = {
  speedIntegral: number; qualityIntegral: number; budgetIntegral: number;
  objectiveTime: number; pushes: number; returns: number; aiHelped: boolean;
};

export class CeoGame {
  entities: GameEntity[];
  zones: DepartmentZone[];
  plane: WorldPlane;
  freeArea: CharacterWorkArea = { ...GAME_CONFIG.world.freeArea };
  directives = createDirectives();
  metrics: GameMetrics;
  activeDirectiveIndex = 0;
  completedDirectiveIds: DirectiveId[] = [];
  requirements: RequirementProgress[] = [];
  phase: GamePhase = "NORMAL_TASK";
  private finalPhase = { elapsed: 0, phaseIndex: 0 };
  presentationState: PresentationState = "PLAYING";
  presentationRemaining = 0;
  holdProgress = 0;
  private statistics: FinalStatistics = { speedIntegral: 0, qualityIntegral: 0, budgetIntegral: 0, objectiveTime: 0, pushes: 0, returns: 0, aiHelped: false };
  report: TransformationReport | null = null;
  hint: string | null = null;
  elapsed = 0;
  modifier: MetricModifier = { ...GAME_CONFIG.directives[0].modifier };
  private modifierFrom: MetricModifier = { ...GAME_CONFIG.directives[0].modifier };
  private modifierTarget: MetricModifier = { ...GAME_CONFIG.directives[0].modifier };
  private modifierElapsed = 0;
  private modifierTransitioning = false;
  private scenarioVisibleUntil = 0;
  private activatedDirectiveIds = new Set<DirectiveId>();
  private randomState: number = GAME_CONFIG.seed;
  private lastInteractionAt = 0;
  private tutorialReturn = false;
  private pushOpening: { pending: Set<string>; readyAt: number } | null = null;
  private finalDisplacements = new Set<string>();

  private readonly getTuning: () => CeoRuntimeTuning;

  constructor(private bounds: CharacterBounds, private layout: FieldLayout, getTuning?: () => CeoRuntimeTuning) {
    const defaults = getTuning ? null : createCeoRuntimeTuning();
    this.getTuning = getTuning ?? (() => defaults!);
    this.plane = createPlane(bounds, layout);
    this.zones = createZones();
    this.entities = createHumans(bounds, this.getTuning);
    for (const entity of this.entities) this.configureEntity(entity, true);
    this.metrics = calculateMetrics(this.entities, this.getTuning().balance, this.modifier);
    this.activateDirective(true);
  }
  get finished() { return this.phase === "FINISHED"; }
  get interactive() { return !this.finished && this.phase !== "FINAL_INTRO" && this.presentationState === "PLAYING"; }
  get modifierSettled() { return !this.modifierTransitioning; }
  get finalTimeRemaining() { return this.phase === "FINAL_PHASE" ? FINAL_PHASE_CONFIG.duration - this.finalPhase.elapsed : null; }
  private get balance() { return this.phase === "FINAL_PHASE" ? FINAL_WORKER_CONFIG : this.getTuning().balance; }
  private get pushInterval() { return this.phase === "FINAL_PHASE" ? FINAL_PHASE_CONFIG.pushInterval : this.getTuning().ai.pushInterval; }
  get contextualPopup() {
    if (this.presentationState === "TASK_SUCCESS") return { text: "✓ Выполнено", bubble: "normal" as const, warning: "!" as const };
    if (this.hint) return { text: this.hint, bubble: "whisper" as const, warning: "!" as const };
    const directive = this.currentDirective;
    return this.elapsed <= this.scenarioVisibleUntil ? { text: directive.popup, bubble: directive.bubble, warning: directive.warning } : null;
  }
  get currentDirective() {
    if (this.phase === "FINAL_PHASE" || this.finished) return { ...FINAL_PHASE_CONFIG.phases[this.finalPhase.phaseIndex], completed: false };
    return this.directives[this.activeDirectiveIndex];
  }
  entityAt(slot: number) { return this.entities.find((entity) => entity.slot === slot); }
  private random() {
    this.randomState = (Math.imul(this.randomState, 1664525) + 1013904223) >>> 0;
    return this.randomState / 4294967296;
  }
  private spawnPosition(slot: number): CharacterPoint {
    const { spawnColumns, spawnRows, spawnJitter } = GAME_CONFIG.world;
    const column = slot % spawnColumns, row = Math.floor(slot / spawnColumns) % spawnRows;
    return {
      x: this.freeArea.left + (this.freeArea.right - this.freeArea.left) * (column + 1) / (spawnColumns + 1) + (this.random() - 0.5) * spawnJitter,
      y: this.freeArea.top + (this.freeArea.bottom - this.freeArea.top) * (row + 1) / (spawnRows + 1) + (this.random() - 0.5) * spawnJitter,
    };
  }
  private configureEntity(entity: GameEntity, initial = false) {
    entity.controller.configurePlane(this.plane, this.freeArea, initial ? this.spawnPosition(entity.slot) : undefined);
    const zone = this.zones.find((candidate) => candidate.id === entity.assignedZoneId);
    entity.controller.setWorkArea(zone ? workAreaFor(zone) : null);
  }
  private updateComposition() {
    rebuildZoneMembership(this.zones, this.entities);
    this.metrics = calculateMetrics(this.entities, this.balance, this.modifier);
    const directive = this.currentDirective;
    for (const entity of this.entities) {
      if (entity.type !== "human" || entity.displacedAt === null || !isEntityActive(entity)) continue;
      if (directive.id === "AI_REPLACEMENT") this.tutorialReturn = true;
      if (this.finalDisplacements.delete(entity.id)) this.statistics.returns += 1;
      entity.displacedAt = null;
    }
    this.requirements = directive.id === "AI_REPLACEMENT"
      ? [{ id: "return-employee", direction: "increase", current: Number(this.tutorialReturn), target: 1, met: this.tutorialReturn, label: directive.popup }]
      : evaluateRequirements(directive, this.metrics, this.getTuning().thresholds);
    this.updateHint();
  }
  private activateDirective(immediate = false) {
    const directive = this.directives[this.activeDirectiveIndex];
    if (!this.activatedDirectiveIds.has(directive.id)) {
      this.activatedDirectiveIds.add(directive.id);
      if (directive.spawnRobots > 0) {
        const existing = this.entities.filter((entity) => entity.type === "ai").length;
        const robots = createRobots(this.bounds, existing, directive.spawnRobots, this.getTuning);
        for (const robot of robots) this.configureEntity(robot, true);
        this.entities.push(...robots);
      }
    }
    const startsPushes = directive.id === "AI_REPLACEMENT";
    this.beginModifierTransition(directive.modifier, immediate || startsPushes);
    if (startsPushes) this.startPushOpening(0);
    this.scenarioVisibleUntil = this.elapsed + 3;
    this.updateComposition();
  }
  private beginModifierTransition(target: MetricModifier, immediate: boolean) {
    this.modifierFrom = { ...this.modifier };
    this.modifierTarget = { ...target };
    this.modifierElapsed = 0;
    this.modifierTransitioning = !immediate && this.getTuning().transition.modifierDuration > 0;
    if (!this.modifierTransitioning) this.modifier = { ...target };
  }
  private finishModifierTransition() {
    this.modifier = { ...this.modifierTarget };
    this.modifierElapsed = this.getTuning().transition.modifierDuration;
    this.modifierTransitioning = false;
  }
  private updateModifier(seconds: number) {
    if (!this.modifierTransitioning) return;
    const duration = this.getTuning().transition.modifierDuration;
    this.modifierElapsed = Math.min(duration, this.modifierElapsed + seconds);
    const progress = duration > 0 ? this.modifierElapsed / duration : 1;
    for (const metric of ["speed", "quality", "budget"] as const) this.modifier[metric] = this.modifierFrom[metric] + (this.modifierTarget[metric] - this.modifierFrom[metric]) * progress;
    if (progress >= 1) this.finishModifierTransition();
  }
  resize(bounds: CharacterBounds, layout: FieldLayout) {
    this.bounds = bounds; this.layout = layout;
    this.plane = createPlane(bounds, layout);
    for (const entity of this.entities) { entity.controller.resize(bounds); this.configureEntity(entity); }
    if (!this.finished) this.updateComposition();
  }
  grab(slot: number, pointerId: number, point: CharacterPoint, time: number) {
    const entity = this.entityAt(slot);
    if (!this.interactive || !entity || !entity.controller.grab(pointerId, point, time)) return false;
    this.lastInteractionAt = this.elapsed;
    this.scenarioVisibleUntil = -1;
    entity.assignedZoneId = null;
    entity.controller.setWorkArea(null);
    if (entity.type === "ai") this.clearPushCycle(entity);
    for (const robot of this.entities) {
      if (robot.type === "ai" && robot.pushCycle.targetId === entity.id) this.cancelTarget(robot);
    }
    this.updateComposition();
    return true;
  }
  release(slot: number, pointerId: number, time: number, cancelled = false) {
    const entity = this.entityAt(slot);
    if (this.finished || (this.phase === "FINAL_INTRO" && !cancelled) || !entity || entity.controller.grabbedPointerId !== pointerId) return;
    this.lastInteractionAt = this.elapsed;
    entity.controller.release(pointerId, time, cancelled);
    if (entity.controller.state === "IDLE" || entity.controller.state === "WALKING") this.settleEntity(entity);
    this.updateComposition();
  }
  private settleEntity(entity: GameEntity) {
    const ground = entity.controller.getGroundPosition();
    const zone = zoneAtPoint(this.zones, ground);
    if (zone) {
      entity.assignedZoneId = zone.id;
      entity.returningToMarket = false;
      if (entity.type === "human") entity.role = zone.id;
      entity.controller.setWorkArea(workAreaFor(zone));
      return;
    }
    entity.assignedZoneId = null;
    entity.returningToMarket = !isInsideArea(ground, this.freeArea);
    entity.controller.setWorkArea(null);
    // Every accessible point outside a department belongs to the labor market.
    // FREE_AREA only limits autonomous wandering, never assignment or role changes.
    if (entity.type === "human") entity.role = null;
  }
  updatePhysics(dt: number, time: number, reducedMotion: boolean) {
    if (this.finished || this.phase === "FINAL_INTRO") return false;
    let impacted = false;
    for (const entity of this.entities) {
      const before = entity.controller.impactCount;
      entity.controller.update(dt, time, reducedMotion);
      const landed = entity.controller.impactCount > before;
      if (landed) {
        impacted = true;
        this.settleEntity(entity);
      }
      const state = entity.controller.state;
      if (state === "GRABBED" || state === "CARRYING" || state === "THROWN") continue;
      if (state === "IDLE" || state === "WALKING") this.settleEntity(entity);
    }
    this.updateComposition();
    return impacted;
  }
  advance(seconds: number, reducedMotion = false) {
    if (this.finished || this.phase === "FINAL_INTRO" || !Number.isFinite(seconds) || seconds <= 0) return;
    if (reducedMotion && this.modifierTransitioning) { this.finishModifierTransition(); this.updateComposition(); }
    let remaining = seconds;
    while (remaining > 1e-9 && !this.finished) {
      const modifierRemaining = this.modifierTransitioning ? Math.max(1e-9, this.getTuning().transition.modifierDuration - this.modifierElapsed) : Number.POSITIVE_INFINITY;
      const inFinal = this.phase === "FINAL_PHASE";
      const segmentEnd = (this.finalPhase.phaseIndex + 1) * FINAL_PHASE_CONFIG.segmentDuration;
      const segmentRemaining = inFinal ? segmentEnd - this.finalPhase.elapsed : Number.POSITIVE_INFINITY;
      const slice = Math.min(remaining, 0.05, segmentRemaining, this.interactive ? modifierRemaining : Math.max(this.presentationRemaining, 1e-9));
      this.elapsed += slice;
      const wasModifierTransitioning = this.modifierTransitioning;
      if (this.interactive) {
        this.updateModifier(slice);
        this.updateAI(slice);
      }
      this.updateComposition();
      remaining -= slice;
      if (!this.interactive) {
        this.presentationRemaining -= slice;
        if (this.presentationRemaining <= 1e-9 && this.advancePresentation(reducedMotion)) return;
        continue;
      }
      const met = this.requirements.every((requirement) => requirement.met);
      if (inFinal) {
        this.sampleFinal(slice, met);
        this.finalPhase.elapsed += slice;
        if (this.finalPhase.elapsed + 1e-9 >= segmentEnd) {
          this.finalPhase.elapsed = segmentEnd;
          if (segmentEnd === FINAL_PHASE_CONFIG.duration) this.finish();
          else {
            this.finalPhase.phaseIndex += 1;
            this.activateFinalDirective();
          }
        }
        continue;
      }
      if (wasModifierTransitioning) { this.holdProgress = 0; continue; }
      this.holdProgress = met ? this.holdProgress + slice : 0;
      if (met && (this.currentDirective.id === "AI_REPLACEMENT" || this.holdProgress + 1e-9 >= this.getTuning().transition.normalHold)) {
        this.completeTask();
        return;
      }
    }
    if (!this.finished) this.updateComposition();
  }
  private advancePresentation(reducedMotion: boolean) {
    this.presentationState = "PLAYING";
    this.presentationRemaining = 0;
    this.holdProgress = 0;
    if (this.activeDirectiveIndex < this.directives.length - 1) {
      this.activeDirectiveIndex += 1;
      this.activateDirective(reducedMotion);
      return false;
    }
    this.phase = "FINAL_INTRO";
    return true;
  }
  startFinal() {
    if (this.phase !== "FINAL_INTRO") return;
    this.phase = "FINAL_PHASE";
    const recruits = createHumans(this.bounds, this.getTuning, GAME_CONFIG.humanCount, GAME_CONFIG.finalHumanCount);
    for (const human of recruits) this.configureEntity(human, true);
    this.entities.push(...recruits);
    this.startPushOpening(this.firstPushDelay());
    this.activateFinalDirective();
  }
  private activateFinalDirective() {
    this.scenarioVisibleUntil = this.elapsed + 3;
    this.beginModifierTransition(this.currentDirective.modifier, true);
    this.updateComposition();
  }
  private completeTask() { const task = this.directives[this.activeDirectiveIndex]; task.completed = true; this.completedDirectiveIds.push(task.id); this.holdProgress = 0; this.presentationState = "TASK_SUCCESS"; this.presentationRemaining = this.getTuning().transition.success; }
  private sampleFinal(seconds: number, objectiveMet: boolean) {
    const statistics = this.statistics;
    statistics.speedIntegral += this.metrics.speed * seconds;
    statistics.qualityIntegral += this.metrics.quality * seconds;
    statistics.budgetIntegral += this.metrics.budget * seconds;
    if (objectiveMet) statistics.objectiveTime += seconds;
    if (!statistics.aiHelped && this.metrics.effectiveAI > 0) {
      const humans = this.entities.filter((entity) => entity.type === "human");
      const speedWithoutAI = calculateMetrics(humans, this.balance, this.modifier).speed;
      statistics.aiHelped = this.metrics.speed > speedWithoutAI;
    }
  }
  private finish() {
    const { duration } = FINAL_PHASE_CONFIG;
    const { speedIntegral, qualityIntegral, budgetIntegral, objectiveTime, pushes, returns, aiHelped } = this.statistics;
    const allUnemployed = this.entities.every((entity) => entity.type !== "human" || entity.role === null);
    this.report = {
      averageSpeed: speedIntegral / duration,
      averageQuality: qualityIntegral / duration,
      averageBudget: budgetIntegral / duration,
      finalActiveHumans: this.metrics.activeHumans,
      finalActiveAI: this.metrics.activeAI,
      objectivePercent: Math.round(objectiveTime / duration * 100),
      pushes, returns, aiHelped,
      verdict: allUnemployed ? "Все остались без работы" : aiHelped ? "ИИ ускорил работу" : "ИИ не помог",
    };
    this.phase = "FINISHED"; this.presentationState = "FINISHED"; this.hint = null;
    for (const entity of this.entities) if (entity.type === "ai") this.clearPushCycle(entity);
  }
  private updateHint() {
    if (this.finished) { this.hint = null; return; }
    const idle = this.elapsed - this.lastInteractionAt >= HINT_CONFIG.delay;
    const blocked = this.metrics.blockedBy;
    const capped = this.metrics.baseSpeed > this.metrics.speed || this.metrics.baseQuality > this.metrics.quality;
    const conditions: Record<typeof HINT_CONFIG.rules[number]["trigger"], boolean> = {
      "all-free": idle && this.metrics.activeHumans === 0,
      "no-development": idle && blocked.includes("DEVELOPMENT"),
      "low-budget": idle && this.metrics.budget <= HINT_CONFIG.lowBudgetThreshold,
      "ineffective-ai": idle && this.metrics.activeAI > this.metrics.effectiveAI,
      "low-quality": idle && this.metrics.quality < this.getTuning().thresholds.qualityNormal,
      "no-analytics": idle && capped && blocked.includes("ANALYTICS"),
      "no-design": idle && capped && blocked.includes("DESIGN"),
      "no-qa": idle && capped && blocked.includes("QA"),
      "displaced": this.entities.some((entity) => entity.type === "human" && !isEntityActive(entity) && entity.displacedAt !== null && this.elapsed - entity.displacedAt >= HINT_CONFIG.unreturnedPushDelay),
    };
    let selected: typeof HINT_CONFIG.rules[number] | null = null;
    for (const rule of HINT_CONFIG.rules) if (conditions[rule.trigger] && (!selected || rule.priority > selected.priority)) selected = rule;
    this.hint = selected?.text ?? null;
  }
  private clearPushCycle(robot: RobotEntity) {
    robot.pushCycle = emptyPushCycle();
    robot.controller.setKick("idle", 0, 1);
  }
  private firstPushDelay() {
    const { firstPushMin, firstPushMax } = this.getTuning().ai;
    return firstPushMin + this.random() * (firstPushMax - firstPushMin);
  }
  private startPushOpening(delay: number) {
    const pending = new Set<string>();
    for (const entity of this.entities) {
      if (entity.type !== "ai") continue;
      this.clearPushCycle(entity);
      pending.add(entity.id);
    }
    this.pushOpening = { pending, readyAt: this.elapsed + delay };
    this.updateAI(0);
  }
  private cancelTarget(robot: RobotEntity) {
    robot.pushCycle.targetId = null;
    robot.pushCycle.phase = "idle"; robot.pushCycle.phaseRemaining = 0;
    robot.pushCycle.remaining = this.pushInterval;
    robot.controller.setKick("idle", 0, robot.pushCycle.direction);
  }
  private pushHuman(human: HumanEntity) {
    const ground = human.controller.getGroundPosition(), market = areaCenter(this.freeArea);
    const ai = this.getTuning().ai;
    const landing = { x: ground.x + (market.x - ground.x) * ai.pushStrengthToMarket, y: ground.y + (market.y - ground.y) * ai.pushStrengthToMarket };
    const source = worldToScreen(ground, this.plane), destination = worldToScreen(landing, this.plane);
    human.controller.setWorkArea(null);
    if (human.controller.launch({ x: destination.x - source.x, y: -ai.verticalImpulse }, true, landing)) {
      human.assignedZoneId = null; human.returningToMarket = true;
      human.displacedAt = this.elapsed;
      if (this.phase === "FINAL_PHASE") {
        this.statistics.pushes += 1;
        this.finalDisplacements.add(human.id);
      }
    }
  }
  private updateAI(seconds: number) {
    if (this.phase === "NORMAL_TASK" && this.currentDirective.id !== "AI_REPLACEMENT") return;
    const ai = this.getTuning().ai;
    const reserved = new Set(this.entities.flatMap((entity) => entity.type === "ai" && entity.pushCycle.targetId ? [entity.pushCycle.targetId] : []));
    for (const robot of this.entities) {
      if (robot.type !== "ai") continue;
      const cycle = robot.pushCycle;
      if (!isEntityActive(robot)) {
        if (cycle.targetId) reserved.delete(cycle.targetId);
        this.clearPushCycle(robot);
        continue;
      }
      const opening = this.pushOpening;
      const awaitingOpening = opening !== null && opening.pending.has(robot.id);
      if (cycle.zoneId !== robot.assignedZoneId) {
        if (cycle.targetId) reserved.delete(cycle.targetId);
        cycle.zoneId = robot.assignedZoneId;
        cycle.targetId = null; cycle.phase = "idle"; cycle.phaseRemaining = 0;
        cycle.remaining = awaitingOpening ? 0 : this.firstPushDelay();
      }
      if (cycle.phase === "windup") {
        const human = this.entities.find((candidate) => candidate.id === cycle.targetId);
        if (!human || human.type !== "human" || !isEntityActive(human) || human.assignedZoneId !== robot.assignedZoneId) {
          if (cycle.targetId) reserved.delete(cycle.targetId);
          this.cancelTarget(robot); continue;
        }
        cycle.phaseRemaining -= seconds;
        robot.controller.setKick("windup", 1 - Math.max(0, cycle.phaseRemaining) / ai.kickWindupDuration, cycle.direction);
        if (cycle.phaseRemaining <= 1e-9) {
          cycle.phase = "strike"; cycle.phaseRemaining = ai.kickStrikeDuration;
          robot.controller.setKick("strike", 0, cycle.direction);
          this.pushHuman(human);
        }
        continue;
      }
      if (cycle.phase === "strike" || cycle.phase === "recovery") {
        const duration = cycle.phase === "strike" ? ai.kickStrikeDuration : ai.kickRecoveryDuration;
        cycle.phaseRemaining -= seconds;
        robot.controller.setKick(cycle.phase, 1 - Math.max(0, cycle.phaseRemaining) / duration, cycle.direction);
        if (cycle.phaseRemaining <= 1e-9) {
          if (cycle.phase === "strike") { cycle.phase = "recovery"; cycle.phaseRemaining = ai.kickRecoveryDuration; }
          else {
            if (cycle.targetId) reserved.delete(cycle.targetId);
            this.cancelTarget(robot);
            cycle.remaining = Math.max(0, this.pushInterval - ai.kickWindupDuration - ai.kickStrikeDuration - ai.kickRecoveryDuration);
          }
        }
        continue;
      }
      cycle.remaining = Math.max(0, cycle.remaining - seconds);
      if (cycle.remaining > 1e-9 || (awaitingOpening && this.elapsed + 1e-9 < opening.readyAt)) continue;
      const candidates = this.entities.filter((entity): entity is HumanEntity => entity.type === "human" && isEntityActive(entity) && entity.assignedZoneId === robot.assignedZoneId && !reserved.has(entity.id));
      if (candidates.length === 0) { cycle.remaining = awaitingOpening ? 0 : this.pushInterval; continue; }
      // Assignment changes can bring independent timers together. Let the active kick finish first.
      if (this.entities.some((entity) => entity.type === "ai" && entity !== robot && isEntityActive(entity) && entity.pushCycle.phase !== "idle")) continue;
      const human = candidates[Math.floor(this.random() * candidates.length)];
      if (awaitingOpening) {
        opening.pending.delete(robot.id);
        opening.readyAt = this.elapsed + ai.pushInterval / 2;
      }
      const source = worldToScreen(human.controller.getGroundPosition(), this.plane);
      const destination = worldToScreen(areaCenter(this.freeArea), this.plane);
      cycle.direction = destination.x >= source.x ? 1 : -1;
      cycle.targetId = human.id; cycle.phase = "windup"; cycle.phaseRemaining = ai.kickWindupDuration;
      reserved.add(human.id);
      robot.controller.setKick("windup", 0, cycle.direction);
    }
  }
}
