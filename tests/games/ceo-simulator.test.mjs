import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const temporaryRoot = resolve(tmpdir()), compiled = mkdtempSync(join(temporaryRoot, "ceo-simulator-tests-"));
test.after(() => { const target = resolve(compiled); if (!target.startsWith(temporaryRoot + sep) || !target.includes("ceo-simulator-tests-")) throw new Error("Unsafe cleanup"); rmSync(target, { recursive: true, force: true }); });
execFileSync(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), join(root, "components/games/ceo-simulator/game-state.ts"), "--outDir", compiled, "--target", "ES2022", "--module", "commonjs", "--moduleResolution", "node", "--skipLibCheck", "--strict", "--esModuleInterop", "--noEmitOnError"], { cwd: root, stdio: "pipe" });
const require = createRequire(import.meta.url);
const { CeoGame } = require(join(compiled, "ceo-simulator/game-state.js"));
const { GAME_CONFIG, TASK_CONFIG, CRISIS_CONFIG, FINAL_PHASE_CONFIG, FINAL_WORKER_CONFIG, TRANSITION_CONFIG, WORKER_CONFIG, ZONE_CONFIG } = require(join(compiled, "ceo-simulator/config.js"));
const { createCeoRuntimeTuning, normalizeCeoRuntimeTuning } = require(join(compiled, "ceo-simulator/runtime-tuning.js"));
const { calculateMetrics } = require(join(compiled, "ceo-simulator/metrics.js"));
const { evaluateRequirements } = require(join(compiled, "ceo-simulator/directives.js"));
const { emptyPushCycle } = require(join(compiled, "ceo-simulator/entities.js"));
const { areaCenter, workAreaFor } = require(join(compiled, "ceo-simulator/zones.js"));

const bounds = { width: 672, height: 480, radius: 40 }, layout = { inset: 16, gap: 8, headerBottom: 100, labelHeight: 14 };
function makeGame({ firstPushDelay = 999, pushInterval = 999 } = {}) {
  const tuning = createCeoRuntimeTuning();
  tuning.ai.firstPushMin = firstPushDelay;
  tuning.ai.firstPushMax = firstPushDelay;
  tuning.ai.pushInterval = pushInterval;
  return new CeoGame(bounds, layout, () => tuning);
}
function metricEntity(zoneId, type = "human", index = 0, state = "IDLE") { return { id: `${type}-${index}`, type, role: type === "human" ? zoneId : undefined, assignedZoneId: zoneId, returningToMarket: false, controller: { state } }; }
function roster(humans = [], ai = []) { return [...humans.map((zone, i) => metricEntity(zone, "human", i)), ...ai.map((zone, i) => metricEntity(zone, "ai", i))]; }
function put(game, entity, zoneId) { const zone = game.zones.find((candidate) => candidate.id === zoneId); entity.controller.state = "IDLE"; entity.controller.height = 0; entity.controller.grabbedPointerId = null; entity.controller.configurePlane(game.plane, game.freeArea, zone ? areaCenter(workAreaFor(zone)) : areaCenter(game.freeArea)); entity.assignedZoneId = zone?.id ?? null; entity.returningToMarket = false; entity.controller.setWorkArea(zone ? workAreaFor(zone) : null); if (entity.type === "human") entity.role = zone?.id ?? null; else entity.pushCycle = emptyPushCycle(); }
const taskHumans = [["ANALYTICS", "DESIGN", "DEVELOPMENT"], ["ANALYTICS", "DESIGN", "DEVELOPMENT", "QA"], ["ANALYTICS", "DESIGN", "DEVELOPMENT", "QA"]];
const taskAI = [[], [], ["DEVELOPMENT", "QA"]];
function setupCurrent(game) { game.entities.filter((e) => e.type === "human").forEach((e, i) => put(game, e, taskHumans[game.activeDirectiveIndex][i] ?? null)); game.entities.filter((e) => e.type === "ai").forEach((e, i) => put(game, e, taskAI[game.activeDirectiveIndex][i] ?? null)); game.updatePhysics(0.0001, 0, true); }
function reachTask(game, index) { while (game.activeDirectiveIndex < index) { setupCurrent(game); game.advance(TRANSITION_CONFIG.normalHold + 0.01, true); assert.equal(game.presentationState, "TASK_SUCCESS", `task ${game.activeDirectiveIndex + 1}`); game.advance(TRANSITION_CONFIG.success + 0.01, true); assert.equal(game.presentationState, "PLAYING"); } }
function reachReplacement(game) {
  reachTask(game, 2);
  setupCurrent(game);
  game.advance(TRANSITION_CONFIG.normalHold, true);
  game.advance(TRANSITION_CONFIG.success, true);
  assert.equal(game.currentDirective.id, "AI_REPLACEMENT");
}

function reachFinalIntro(game) {
  reachReplacement(game);
  game.advance(1, true);
  const displaced = game.entities.find((entity) => entity.type === "human" && entity.returningToMarket);
  assert.ok(displaced);
  put(game, displaced, "DEVELOPMENT");
  game.advance(0.01, true);
  assert.equal(game.presentationState, "TASK_SUCCESS");
  game.advance(TRANSITION_CONFIG.success, true);
  assert.equal(game.phase, "FINAL_INTRO");
}

function reachFinal(game) {
  reachFinalIntro(game);
  game.startFinal();
  assert.equal(game.phase, "FINAL_PHASE");
}

test("1. six humans start on the labor market", () => { const game = makeGame(); assert.equal(game.entities.length, 6); assert.ok(game.entities.every((e) => e.type === "human" && e.assignedZoneId === null && e.role === null)); });
test("2. AI is absent before the introduction", () => { const game = makeGame(); reachTask(game, 1); assert.equal(game.entities.filter((e) => e.type === "ai").length, 0); });
test("3. the third tutorial spawns exactly two AI together", () => { const game = makeGame(); reachTask(game, 2); assert.equal(game.entities.filter((e) => e.type === "ai").length, 2); });
test("4. robot factory and repeated activation cannot exceed two", () => { const game = makeGame(); reachTask(game, 2); game.advance(10); assert.equal(game.entities.filter((e) => e.type === "ai").length, 2); assert.equal(GAME_CONFIG.robotCount, 2); });
test("5. AI without a coworker adds zero speed", () => { const base = calculateMetrics(roster(["DEVELOPMENT"])); assert.equal(calculateMetrics(roster(["DEVELOPMENT"], ["QA"])).speed, base.speed); });
test("6. AI with one coworker adds twenty speed", () => { const base = calculateMetrics(roster(["DEVELOPMENT", "QA"])); const boosted = calculateMetrics(roster(["DEVELOPMENT", "QA"], ["QA"])); assert.equal(boosted.baseSpeed - base.baseSpeed, 20); });
test("7. AI with two coworkers adds forty speed", () => { const base = calculateMetrics(roster(["DEVELOPMENT", "QA", "QA"])); const boosted = calculateMetrics(roster(["DEVELOPMENT", "QA", "QA"], ["QA"])); assert.equal(boosted.baseSpeed - base.baseSpeed, 40); });
test("8. AI never adds quality", () => { const people = ["ANALYTICS", "DESIGN", "DEVELOPMENT", "QA"]; assert.equal(calculateMetrics(roster(people, ["DESIGN"])).quality, calculateMetrics(roster(people)).quality); });
test("9. a second AI in one department adds no gameplay bonus", () => { const people = ["ANALYTICS", "DESIGN", "DEVELOPMENT", "QA"]; assert.equal(calculateMetrics(roster(people, ["QA", "QA"])).speed, calculateMetrics(roster(people, ["QA"])).speed); });
test("10. AI boost is identical in all departments", () => { for (const zone of ZONE_CONFIG) { const people = ["ANALYTICS", "DESIGN", "DEVELOPMENT", "QA"]; const base = calculateMetrics(roster(people)); assert.equal(calculateMetrics(roster(people, [zone.id])).baseSpeed - base.baseSpeed, 20); } });
test("11. no human developer forces speed to zero", () => { assert.equal(calculateMetrics(roster(["ANALYTICS", "DESIGN", "QA"], ["DEVELOPMENT"])).speed, 0); });
test("12. missing department penalties replace hard caps", () => { const all = calculateMetrics(roster(["ANALYTICS", "DESIGN", "DEVELOPMENT", "QA"])); const noA = calculateMetrics(roster(["DESIGN", "DEVELOPMENT", "QA"])); assert.equal(noA.speed, 33); assert.equal(noA.quality, 45); assert.equal(calculateMetrics(roster(["ANALYTICS", "DEVELOPMENT", "QA"])).quality, 20); assert.equal(calculateMetrics(roster(["ANALYTICS", "DESIGN", "DEVELOPMENT"])).quality, 20); assert.equal(all.speed, 53); assert.equal(all.quality, 65); });
test("13. budget uses thirteen per human and two per effective AI", () => { assert.equal(calculateMetrics(roster(["ANALYTICS", "DEVELOPMENT"], ["ANALYTICS", "DEVELOPMENT"])).budget, 100 - 2 * WORKER_CONFIG.humanCost - 2 * WORKER_CONFIG.aiCost); });
test("14. a normal task requires a continuous one-second hold", () => { const game = makeGame(); setupCurrent(game); game.advance(0.99, true); assert.equal(game.presentationState, "PLAYING"); game.advance(0.02, true); assert.equal(game.presentationState, "TASK_SUCCESS"); });
test("15. losing a condition resets normal hold", () => { const game = makeGame(); setupCurrent(game); game.advance(0.6, true); put(game, game.entities[2], null); game.advance(0.1, true); put(game, game.entities[2], "DEVELOPMENT"); game.advance(0.5, true); assert.equal(game.presentationState, "PLAYING"); });
test("16. task transitions have no card states and cannot multi-advance in one tick", () => { const game = makeGame(); setupCurrent(game); game.advance(10, true); assert.equal(game.presentationState, "TASK_SUCCESS"); assert.equal(game.activeDirectiveIndex, 0); assert.equal(game.completedDirectiveIds.length, 1); });
test("stage modifier transition blocks hold for two seconds", () => { const game = makeGame(); setupCurrent(game); game.advance(TRANSITION_CONFIG.normalHold + 0.01, true); game.advance(TRANSITION_CONFIG.success + 0.01); assert.equal(game.activeDirectiveIndex, 1); assert.equal(game.modifierSettled, false); setupCurrent(game); game.advance(1); assert.equal(game.holdProgress, 0); assert.equal(game.modifierSettled, false); game.advance(1.1); assert.equal(game.modifierSettled, true); assert.ok(game.holdProgress < 0.2); });
test("reduced motion applies the next modifier before hold evaluation", () => { const game = makeGame(); setupCurrent(game); game.advance(TRANSITION_CONFIG.normalHold + 0.01, true); game.advance(TRANSITION_CONFIG.success + 0.01, true); assert.equal(game.activeDirectiveIndex, 1); assert.equal(game.modifierSettled, true); assert.deepEqual(game.modifier, TASK_CONFIG[1].modifier); });
test("AI introduction needs two effective AI in the shown roster", () => { const directive = TASK_CONFIG[2]; const humans = ["ANALYTICS", "DESIGN", "DEVELOPMENT", "QA"]; const noAi = calculateMetrics(roster(humans), WORKER_CONFIG, directive.modifier); const oneAi = calculateMetrics(roster(humans, ["DESIGN"]), WORKER_CONFIG, directive.modifier); const twoAi = calculateMetrics(roster(humans, ["DESIGN", "DEVELOPMENT"]), WORKER_CONFIG, directive.modifier); assert.equal(evaluateRequirements(directive, noAi).every((item) => item.met), false); assert.equal(evaluateRequirements(directive, oneAi).every((item) => item.met), false); assert.equal(evaluateRequirements(directive, twoAi).every((item) => item.met), true); });
test("one robot starts its first kick immediately in the replacement tutorial", () => {
  const game = makeGame({ pushInterval: 6 });
  reachReplacement(game);
  const robots = game.entities.filter((entity) => entity.type === "ai");
  assert.deepEqual(robots.map((robot) => robot.pushCycle.phase), ["windup", "idle"]);
  game.advance(1, true);
  assert.equal(game.presentationState, "PLAYING");
  assert.ok(game.entities.some((entity) => entity.returningToMarket));
});

test("final intro freezes the tutorial team until start adds three market humans", () => {
  const game = makeGame();
  reachFinalIntro(game);
  const elapsed = game.elapsed;
  const human = game.entityAt(0);
  const ground = human.controller.getGroundPosition();
  assert.equal(game.interactive, false);
  assert.equal(game.finalTimeRemaining, null);
  assert.equal(game.grab(human.slot, 7, human.controller.head, 0), false);
  assert.equal(game.updatePhysics(5, 5000, true), false);
  game.advance(40, true);
  assert.equal(game.elapsed, elapsed);
  assert.deepEqual(human.controller.getGroundPosition(), ground);
  assert.equal(game.entities.length, 8);

  game.startFinal();
  game.startFinal();
  assert.equal(game.finalTimeRemaining, 30);
  assert.deepEqual(game.entities.map((entity) => entity.slot), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.ok(game.entities.slice(8).every((entity) => entity.type === "human" && entity.assignedZoneId === null));
  assert.deepEqual(game.modifier, { speed: 0, quality: 0, budget: 0 });
  assert.equal(game.metrics.speed, 77);
  assert.equal(game.metrics.budget, 76);
});

test("final kicks start three seconds apart then repeat every four seconds", () => {
  const game = makeGame({ firstPushDelay: 2, pushInterval: 6 });
  reachFinal(game);
  const [developmentRobot, qaRobot] = game.entities.filter((entity) => entity.type === "ai");
  const developer = game.entities.find((entity) => entity.type === "human" && entity.role === "DEVELOPMENT");
  assert.ok(developer);
  put(game, developer, null);

  game.advance(1.99, true);
  assert.equal(qaRobot.pushCycle.phase, "idle");
  game.advance(0.02, true);
  assert.equal(qaRobot.pushCycle.phase, "windup");
  assert.equal(developmentRobot.pushCycle.phase, "idle");

  put(game, developer, "DEVELOPMENT");
  game.advance(2.97, true);
  assert.equal(developmentRobot.pushCycle.phase, "idle");
  game.advance(0.05, true);
  assert.equal(developmentRobot.pushCycle.phase, "windup");
  assert.equal(qaRobot.pushCycle.phase, "idle");

  const displaced = game.entities.find((entity) => entity.type === "human" && entity.returningToMarket);
  assert.ok(displaced);
  put(game, displaced, "QA");
  game.advance(0.8, true);
  assert.equal(qaRobot.pushCycle.phase, "idle");
  game.advance(0.35, true);
  assert.equal(qaRobot.pushCycle.phase, "windup");
});

test("the final criteria switch every ten seconds and finish at thirty seconds", () => {
  const game = makeGame();
  reachFinal(game);
  const firstRoster = ["DESIGN", "DEVELOPMENT", "QA"];
  game.entities.forEach((entity, index) => put(game, entity, firstRoster[index] ?? null));
  assert.deepEqual(game.requirements.map(({ metric, target }) => [metric, target]), [["quality", 35], ["budget", 80]]);
  for (const directive of CRISIS_CONFIG) {
    assert.equal(game.currentDirective.id, directive.id);
    assert.equal(game.presentationState, "PLAYING");
    game.advance(FINAL_PHASE_CONFIG.segmentDuration, true);
    game.entities.forEach((entity) => put(game, entity, null));
  }
  assert.equal(game.finished, true);
  assert.equal(game.report.objectivePercent, 33);
  assert.equal(game.report.pushes, 0);
  assert.equal(game.report.returns, 0);
  assert.equal(game.report.verdict, "Все остались без работы");
});
test("ineffective and duplicate AI are free", () => { const people = ["ANALYTICS", "DEVELOPMENT"]; const none = calculateMetrics(roster(people)); assert.equal(calculateMetrics(roster(people, ["QA"])).budget, none.budget); assert.equal(calculateMetrics(roster(people, ["ANALYTICS", "ANALYTICS"])).budget, none.budget - WORKER_CONFIG.aiCost); });
test("runtime thresholds are normalized and all three high thresholds gate the MVP tutorial", () => { const tuning = normalizeCeoRuntimeTuning({ ...createCeoRuntimeTuning(), thresholds: { speedNormal: 60, speedHigh: 50, qualityNormal: 40, qualityHigh: 80, budgetNormal: 55, budgetHigh: 75 } }); assert.equal(tuning.thresholds.speedHigh, 61); const metrics = calculateMetrics(roster(["ANALYTICS", "DESIGN", "DEVELOPMENT", "QA"]), tuning.balance, TASK_CONFIG[1].modifier); const requirements = evaluateRequirements(TASK_CONFIG[1], metrics, tuning.thresholds); assert.deepEqual(requirements.map((item) => item.zone), ["high", "high", "high"]); assert.equal(requirements.find((item) => item.metric === "quality").met, false); });
test("context popup provides concise scenario and result feedback", () => { const game = makeGame(); assert.equal(game.contextualPopup.text, "Сделайте три индикатора зелёными"); const human = game.entities[0]; assert.equal(game.grab(human.slot, 7, human.controller.head, 0), true); game.release(human.slot, 7, 0, true); setupCurrent(game); game.advance(TRANSITION_CONFIG.normalHold + 0.01, true); assert.equal(game.contextualPopup.text, "✓ Выполнено"); assert.equal(game.contextualPopup.bubble, "normal"); });

test("all metric-based tutorial and final criteria are reachable", () => {
  const zones = [null, ...ZONE_CONFIG.map((z) => z.id)];
  const all = [...TASK_CONFIG.slice(0, 3), ...CRISIS_CONFIG];
  for (const directive of all) {
    const balance = "targets" in directive ? FINAL_WORKER_CONFIG : WORKER_CONFIG;
    let reachable = false;
    for (let code = 0; code < 15625 && !reachable; code++) {
      let cursor = code; const humans = [];
      for (let i = 0; i < 6; i++) { const zone = zones[cursor % 5]; cursor = Math.floor(cursor / 5); if (zone) humans.push(zone); }
      for (let aiCode = 0; aiCode < 25 && !reachable; aiCode++) { let aiCursor = aiCode; const ai = []; for (let i = 0; i < 2; i++) { const zone = zones[aiCursor % 5]; aiCursor = Math.floor(aiCursor / 5); if (zone) ai.push(zone); } const metrics = calculateMetrics(roster(humans, ai), balance, directive.modifier); reachable = evaluateRequirements(directive, metrics).every((r) => r.met); }
    }
    assert.equal(reachable, true, `${directive.id} is unreachable`);
  }
});
