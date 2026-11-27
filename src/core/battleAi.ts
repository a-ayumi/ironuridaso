import { BATTLE_CONFIG, SHOT_PATTERNS, type TeamId } from '../config/constants';
import {
  type ArenaMap,
  getArenaCell,
  type PaintOwner,
  teamToPaint,
} from './arenaMap';
import { canStep, findPath, getCell } from './navGraph';
import type { Prng } from './prng';
import {
  type AgentProfile,
  buildLeagueEnemyProfiles,
  buildTeamProfilesFromCareer,
  createInitialCareer,
  type HexParams,
  type PromptAction,
  type PromptCondition,
  type PromptRule,
} from './progression';

export type {
  AgentProfile,
  HexParams,
  PromptAction,
  PromptCondition,
  PromptRule,
};

export interface UnitCommand {
  moveX: number;
  moveZ: number;
  aimX: number;
  aimZ: number;
  fire: boolean;
  swim: boolean;
}

export interface AiUnitView {
  readonly id: string;
  readonly team: TeamId;
  readonly x: number;
  readonly z: number;
  readonly vx?: number;
  readonly vz?: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly ink: number;
  readonly maxInk: number;
  readonly swimming: boolean;
  readonly alive: boolean;
  readonly onOwnInk: boolean;
  readonly onEnemyInk: boolean;
  readonly profile?: AgentProfile;
}

export interface BattleAiContext {
  readonly whiteRatio: number;
  readonly blackRatio: number;
  readonly centerWhiteCount: number;
  readonly centerBlackCount: number;
}

const FALLBACK_PARAMS: HexParams = {
  paint: 1,
  aim: 1,
  mobility: 1,
  ink: 0,
  tactics: 1,
  teamwork: 0,
};

const STEER_ANGLE_OFFSETS = [
  0,
  Math.PI / 6,
  -Math.PI / 6,
  Math.PI / 3,
  -Math.PI / 3,
  Math.PI / 2,
  -Math.PI / 2,
  (Math.PI * 3) / 4,
  -(Math.PI * 3) / 4,
] as const;

export function createDefaultRoster(): readonly AgentProfile[] {
  const career = createInitialCareer(0);
  const whites = buildTeamProfilesFromCareer(career);
  const blacks = buildLeagueEnemyProfiles(0);
  return [whites[0], whites[1], blacks[0], blacks[1]];
}

function hasLineOfSight(
  arena: ArenaMap,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
): boolean {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const samples = Math.max(2, Math.ceil(dist * 2.2));
  for (let i = 1; i < samples; i++) {
    const t = i / samples;
    const sx = Math.round(x0 + (x1 - x0) * t);
    const sz = Math.round(z0 + (z1 - z0) * t);
    const cell = getArenaCell(arena, sx, sz);
    if (!cell?.walkable) {
      return false;
    }
  }
  return true;
}

function findNearestOwnInk(
  arena: ArenaMap,
  x: number,
  z: number,
  ownPaint: PaintOwner,
): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;
  const step = arena.width >= 24 ? 2 : 1;
  for (let gz = 0; gz < arena.height; gz += step) {
    for (let gx = 0; gx < arena.width; gx += step) {
      const cell = arena.cells[gz * arena.width + gx];
      if (!cell?.walkable || cell.paint !== ownPaint) continue;
      const dx = cell.x - x;
      const dz = cell.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = { x: cell.x, z: cell.z };
      }
    }
  }
  return best;
}

function steerToward(
  arena: ArenaMap,
  self: AiUnitView,
  targetX: number,
  targetZ: number,
  enemyPaint: PaintOwner,
  ownPaint: PaintOwner,
  mobilityNorm: number,
  usePathfinding: boolean,
): { moveX: number; moveZ: number } {
  const curX = Math.round(self.x);
  const curZ = Math.round(self.z);
  const curNav = getCell(arena.navGrid, curX, curZ);

  let desiredX = targetX - self.x;
  let desiredZ = targetZ - self.z;
  const distToTarget = Math.hypot(desiredX, desiredZ);
  if (distToTarget < 1e-4) {
    return { moveX: 0, moveZ: 0 };
  }

  if (usePathfinding) {
    const normDx = desiredX / distToTarget;
    const normDz = desiredZ / distToTarget;
    const directProbe = getArenaCell(
      arena,
      Math.round(self.x + normDx * 1.15),
      Math.round(self.z + normDz * 1.15),
    );
    if (distToTarget > 1.8 && !directProbe?.walkable) {
      const path = findPath(
        arena.navGrid,
        { x: curX, z: curZ },
        { x: Math.round(targetX), z: Math.round(targetZ) },
      );
      const nextNode = path[0];
      if (nextNode) {
        desiredX = nextNode.x - self.x;
        desiredZ = nextNode.z - self.z;
      }
    }
  }

  const desiredLen = Math.hypot(desiredX, desiredZ);
  if (desiredLen < 1e-4) {
    return { moveX: 0, moveZ: 0 };
  }
  const baseAngle = Math.atan2(desiredZ, desiredX);
  const enemyPenalty = 0.1 + mobilityNorm * 1.45;
  const ownBonus = 0.05 + mobilityNorm * 0.6;

  let bestScore = Number.NEGATIVE_INFINITY;
  let bestDx = desiredX / desiredLen;
  let bestDz = desiredZ / desiredLen;

  for (const offset of STEER_ANGLE_OFFSETS) {
    const angle = baseAngle + offset;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const probeX = Math.round(self.x + dx * 0.85);
    const probeZ = Math.round(self.z + dz * 0.85);
    const probeCell = getArenaCell(arena, probeX, probeZ);
    const probeNav = getCell(arena.navGrid, probeX, probeZ);
    if (!probeCell?.walkable || !probeNav) continue;
    if (
      curNav &&
      (probeX !== curX || probeZ !== curZ) &&
      !canStep(curNav, probeNav, BATTLE_CONFIG.maxClimb, BATTLE_CONFIG.maxDrop)
    ) {
      continue;
    }

    let score = Math.cos(offset) * 3.0;
    if (probeCell.paint === enemyPaint) {
      score -= enemyPenalty;
    } else if (probeCell.paint === ownPaint) {
      score += ownBonus;
    }
    if (score > bestScore) {
      bestScore = score;
      bestDx = dx;
      bestDz = dz;
    }
  }

  return { moveX: bestDx, moveZ: bestDz };
}

/**
 * aim が低いと大きくブレ（最大 ±0.95 rad）、高 aim で移動先へ正確にリード射撃する。
 */
function computeAimPoint(
  self: AiUnitView,
  rawTargetX: number,
  rawTargetZ: number,
  targetVx: number,
  targetVz: number,
  aimNorm: number,
  shotSpeed: number,
  rng: Prng,
): { aimX: number; aimZ: number } {
  const dist = Math.hypot(rawTargetX - self.x, rawTargetZ - self.z);
  const flightTime = dist / Math.max(1, shotSpeed);
  const leadFactor = Math.max(0, (aimNorm - 0.1) * 0.95);
  const leadX = rawTargetX + targetVx * flightTime * leadFactor;
  const leadZ = rawTargetZ + targetVz * flightTime * leadFactor;

  const dx = leadX - self.x;
  const dz = leadZ - self.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-4) {
    return { aimX: leadX, aimZ: leadZ };
  }

  const maxErrRad = Math.max(0.03, 0.95 - aimNorm * 0.92);
  const angleErr = (rng.next() * 2 - 1) * maxErrRad;
  const baseAngle = Math.atan2(dz, dx) + angleErr;
  return {
    aimX: self.x + Math.cos(baseAngle) * d,
    aimZ: self.z + Math.sin(baseAngle) * d,
  };
}

function scoreClusterDensity(
  arena: ArenaMap,
  cx: number,
  cz: number,
  enemyPaint: PaintOwner,
  ownPaint: PaintOwner,
  enemyWeight: number,
  neutralWeight: number,
): number {
  let sum = 0;
  const offsets: readonly [number, number][] = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [ox, oz] of offsets) {
    const c = getArenaCell(arena, cx + ox, cz + oz);
    if (!c?.paintable || !c.walkable) continue;
    if (c.paint === enemyPaint) {
      sum += enemyWeight;
    } else if (c.paint !== ownPaint) {
      sum += neutralWeight;
    }
  }
  return sum / 5;
}

function evaluatePromptCondition(
  cond: PromptCondition,
  self: AiUnitView,
  ally: AiUnitView | null,
  allyNearEnemy: boolean,
  nearestEnemyDist: number,
  remainingSec: number,
  ctx: BattleAiContext | undefined,
): boolean {
  switch (cond) {
    case 'endgame_20s':
      return remainingSec <= 20;
    case 'hp_low_40':
      return self.hp / Math.max(1, self.maxHp) < 0.4;
    case 'ink_low_35':
      return self.ink / Math.max(1, self.maxInk) < 0.35;
    case 'enemy_near_4':
      return nearestEnemyDist <= 4.0;
    case 'losing_turf': {
      if (!ctx) return false;
      const own = self.team === 'white' ? ctx.whiteRatio : ctx.blackRatio;
      const enemy = self.team === 'white' ? ctx.blackRatio : ctx.whiteRatio;
      return own + 0.01 < enemy;
    }
    case 'center_enemy': {
      if (!ctx) return false;
      const ownCenter =
        self.team === 'white' ? ctx.centerWhiteCount : ctx.centerBlackCount;
      const enemyCenter =
        self.team === 'white' ? ctx.centerBlackCount : ctx.centerWhiteCount;
      return enemyCenter > ownCenter;
    }
    case 'ally_fighting':
      return Boolean(ally?.alive && allyNearEnemy);
  }
}

function decideMazeRaceCommand(
  arena: ArenaMap,
  self: AiUnitView,
  nearestEnemy: AiUnitView | null,
  nearestEnemyDist: number,
  effectiveRange: number,
  effectiveSpeed: number,
  canLobOverWalls: boolean,
  effectiveInkCost: number,
  mobilityNorm: number,
  inkNorm: number,
  aimNorm: number,
  tacticsNorm: number,
  rng: Prng,
): UnitCommand {
  const goal = arena.goalPoint ?? { x: 9, z: 9 };
  const ownPaint = teamToPaint(self.team);
  const enemyPaint: PaintOwner = ownPaint === 1 ? 2 : 1;

  // tactics が低いと迷路内でよく迷って少し立ち止まる
  if (tacticsNorm < 0.25 && rng.next() < (0.25 - tacticsNorm) * 0.9) {
    return {
      moveX: 0,
      moveZ: 0,
      aimX: goal.x,
      aimZ: goal.z,
      fire: false,
      swim: false,
    };
  }

  const lowInkEnter = 6 + Math.round(inkNorm * 28);
  const lowInkExit = 35 + Math.round(inkNorm * 45);
  if (
    inkNorm >= 0.15 &&
    self.onOwnInk &&
    (self.ink < lowInkEnter || (self.swimming && self.ink < lowInkExit))
  ) {
    const path = findPath(
      arena.navGrid,
      { x: Math.round(self.x), z: Math.round(self.z) },
      goal,
    );
    const wp = path[0] ?? goal;
    const dx = wp.x - self.x;
    const dz = wp.z - self.z;
    const len = Math.max(1e-4, Math.hypot(dx, dz));
    return {
      moveX: dx / len,
      moveZ: dz / len,
      aimX: wp.x,
      aimZ: wp.z,
      fire: false,
      swim: mobilityNorm >= 0.15,
    };
  }

  const curPt = { x: Math.round(self.x), z: Math.round(self.z) };
  const path = findPath(arena.navGrid, curPt, goal);
  const wp = path[1] ?? path[0] ?? goal;
  const lookAhead = path[3] ?? path[2] ?? wp;

  const dx = wp.x - self.x;
  const dz = wp.z - self.z;
  const len = Math.max(1e-4, Math.hypot(dx, dz));
  const moveX = dx / len;
  const moveZ = dz / len;

  const hpRatio = self.hp / Math.max(1, self.maxHp);
  if (
    tacticsNorm >= 0.25 &&
    mobilityNorm >= 0.15 &&
    self.onOwnInk &&
    hpRatio < 0.22 + tacticsNorm * 0.25 &&
    nearestEnemyDist < 5.0
  ) {
    return {
      moveX,
      moveZ,
      aimX: lookAhead.x,
      aimZ: lookAhead.z,
      fire: false,
      swim: true,
    };
  }

  const enemyTargetable =
    nearestEnemy !== null &&
    nearestEnemyDist <= effectiveRange &&
    (canLobOverWalls ||
      hasLineOfSight(arena, self.x, self.z, nearestEnemy.x, nearestEnemy.z));

  if (
    nearestEnemy &&
    enemyTargetable &&
    self.ink >= effectiveInkCost &&
    nearestEnemyDist <= Math.max(4.5, effectiveRange * 0.85)
  ) {
    const aim = computeAimPoint(
      self,
      nearestEnemy.x,
      nearestEnemy.z,
      nearestEnemy.vx ?? 0,
      nearestEnemy.vz ?? 0,
      aimNorm,
      effectiveSpeed,
      rng,
    );
    return {
      moveX,
      moveZ,
      aimX: aim.aimX,
      aimZ: aim.aimZ,
      fire: true,
      swim: false,
    };
  }

  const aheadCell = getArenaCell(arena, wp.x, wp.z);
  const farCell = getArenaCell(arena, lookAhead.x, lookAhead.z);
  const aheadOwn =
    self.onOwnInk &&
    aheadCell?.paint === ownPaint &&
    (farCell?.paint === ownPaint || mobilityNorm >= 0.35);

  if (aheadOwn && mobilityNorm >= 0.18) {
    return {
      moveX,
      moveZ,
      aimX: lookAhead.x,
      aimZ: lookAhead.z,
      fire: false,
      swim: true,
    };
  }

  const shouldPaintPath =
    self.ink >= effectiveInkCost &&
    (aheadCell?.paint !== ownPaint ||
      farCell?.paint === enemyPaint ||
      self.onEnemyInk);

  return {
    moveX,
    moveZ,
    aimX: lookAhead.x,
    aimZ: lookAhead.z,
    fire: shouldPaintPath,
    swim: !shouldPaintPath && self.onOwnInk && mobilityNorm >= 0.18,
  };
}

/**
 * 六角形 6 パラメータ（塗り・狙い・足・節約・判断・連携）・5種ショット・作戦プロンプトに基づく決定論 AI。
 * 初期値（0〜1）では迷い・ガス欠・大ブレなど明確にへぼ動きをし、成長すると劇的に賢くなる。
 */
export function decideAiCommand(
  arena: ArenaMap,
  self: AiUnitView,
  units: readonly AiUnitView[],
  remainingSec: number,
  rng: Prng,
  ctx?: BattleAiContext,
): UnitCommand {
  if (!self.alive) {
    return {
      moveX: 0,
      moveZ: 0,
      aimX: self.x,
      aimZ: self.z,
      fire: false,
      swim: false,
    };
  }

  const params = self.profile?.params ?? FALLBACK_PARAMS;
  const prompts = self.profile?.prompts ?? [];
  const patternCfg = SHOT_PATTERNS[self.profile?.shotPattern ?? 'standard'];
  const effectiveRange =
    BATTLE_CONFIG.shotRange *
    patternCfg.rangeMul *
    (0.86 + (params.paint / 10) * 0.32);
  const effectiveSpeed = BATTLE_CONFIG.shotSpeed * patternCfg.speedMul;
  const inkMul =
    (0.76 + (params.ink / 10) * 0.68) / (self.profile?.inkHeavy ? 1.5 : 1.0);
  const effectiveInkCost =
    (BATTLE_CONFIG.inkCostPerShot * patternCfg.inkCostMul) /
    Math.max(0.35, inkMul);
  const canLobOverWalls = patternCfg.arcHeight > 0;

  const paintNorm = Math.min(1, params.paint / 10);
  const aimNorm = Math.min(1, params.aim / 10);
  const mobilityNorm = Math.min(1, params.mobility / 10);
  const inkNorm = Math.min(1, params.ink / 10);
  const tacticsNorm = Math.min(1, params.tactics / 10);
  const teamworkNorm = Math.min(1, params.teamwork / 10);

  const ownPaint = teamToPaint(self.team);
  const enemyPaint: PaintOwner = ownPaint === 1 ? 2 : 1;
  const isEndgame = remainingSec <= 20;

  let nearestEnemy: AiUnitView | null = null;
  let nearestEnemyDist = Number.POSITIVE_INFINITY;
  let ally: AiUnitView | null = null;
  const enemies: AiUnitView[] = [];

  for (const unit of units) {
    if (unit.id === self.id || !unit.alive) continue;
    if (unit.team === self.team) {
      ally = unit;
      continue;
    }
    enemies.push(unit);
    const dist = Math.hypot(unit.x - self.x, unit.z - self.z);
    if (dist < nearestEnemyDist) {
      nearestEnemyDist = dist;
      nearestEnemy = unit;
    }
  }

  if (arena.battleMode === 'maze' && arena.goalPoint) {
    return decideMazeRaceCommand(
      arena,
      self,
      nearestEnemy,
      nearestEnemyDist,
      effectiveRange,
      effectiveSpeed,
      canLobOverWalls,
      effectiveInkCost,
      mobilityNorm,
      inkNorm,
      aimNorm,
      tacticsNorm,
      rng,
    );
  }

  // へぼ時の迷い・反応遅延（tactics <= 2 のとき時々キョロキョロして棒立ち）
  if (params.tactics <= 2 && rng.next() < (3 - params.tactics) * 0.08) {
    return {
      moveX: 0,
      moveZ: 0,
      aimX: self.x + (rng.next() * 2 - 1) * 3,
      aimZ: self.z + (rng.next() * 2 - 1) * 3,
      fire: false,
      swim: false,
    };
  }

  let allyNearEnemy = false;
  let allyTargetEnemy: AiUnitView | null = null;
  if (ally) {
    let bestAllyEnemyDist = Number.POSITIVE_INFINITY;
    for (const enemy of enemies) {
      const d = Math.hypot(enemy.x - ally.x, enemy.z - ally.z);
      if (d < bestAllyEnemyDist) {
        bestAllyEnemyDist = d;
        allyTargetEnemy = enemy;
      }
    }
    allyNearEnemy =
      bestAllyEnemyDist <= 5.5 || ally.hp / Math.max(1, ally.maxHp) < 0.75;
  }

  let activePromptAction: PromptAction | null = null;
  for (const rule of prompts) {
    if (!rule.enabled) continue;
    if (
      evaluatePromptCondition(
        rule.when,
        self,
        ally,
        allyNearEnemy,
        nearestEnemyDist,
        remainingSec,
        ctx,
      )
    ) {
      activePromptAction = rule.action;
      break;
    }
  }

  // 1. 退避判断（tactics 2 以上で危機回避・1 以下は無謀に突っ込む）
  const hpRatio = self.hp / Math.max(1, self.maxHp);
  const retreatHpThreshold = tacticsNorm >= 0.2 ? 0.14 + tacticsNorm * 0.42 : 0;
  const shouldRetreat =
    activePromptAction === 'retreat_swim' ||
    (tacticsNorm >= 0.2 &&
      ((hpRatio < retreatHpThreshold && nearestEnemyDist < 6.5) ||
        (self.onEnemyInk && hpRatio < 0.6 && nearestEnemyDist < 4.5)));

  if (shouldRetreat) {
    const spawn = arena.spawns[self.team][0] ?? { x: self.x, z: self.z };
    const awayX = nearestEnemy
      ? self.x + (self.x - nearestEnemy.x) * 2.2
      : spawn.x;
    const awayZ = nearestEnemy
      ? self.z + (self.z - nearestEnemy.z) * 2.2
      : spawn.z;
    const destX = self.onOwnInk ? awayX : spawn.x;
    const destZ = self.onOwnInk ? awayZ : spawn.z;
    const steer = steerToward(
      arena,
      self,
      destX,
      destZ,
      enemyPaint,
      ownPaint,
      Math.max(mobilityNorm, 0.5),
      tacticsNorm >= 0.2,
    );
    const canSwimHere = mobilityNorm >= 0.15 && self.onOwnInk;
    const paintEscape = !self.onOwnInk && self.ink >= effectiveInkCost;
    return {
      moveX: steer.moveX,
      moveZ: steer.moveZ,
      aimX: self.x + steer.moveX * 1.4,
      aimZ: self.z + steer.moveZ * 1.4,
      fire: paintEscape,
      swim: canSwimHere && !paintEscape,
    };
  }

  // 2. インク管理（ink <= 1 は枯渇するまで回復に戻らずガス欠棒立ち）
  const lowInkEnter =
    params.ink <= 1
      ? Math.max(2, Math.floor(effectiveInkCost * 0.5))
      : Math.max(Math.ceil(effectiveInkCost), 8 + Math.round(inkNorm * 32));
  const lowInkExit = params.ink <= 1 ? 22 : 30 + Math.round(inkNorm * 55);
  const needInkRecovery =
    self.ink < lowInkEnter || (self.swimming && self.ink < lowInkExit);

  if (needInkRecovery) {
    if (params.ink <= 1 && !self.onOwnInk && self.ink >= effectiveInkCost) {
      // 低節約 AI は自色へ戻る判断をせず続行
    } else if (self.onOwnInk) {
      // 自色インク上の回復では前線を捨ててリスポーンへ戻らず、近敵がいれば少し引きつつその場で潜伏チャージ
      let recMoveX = 0;
      let recMoveZ = 0;
      if (nearestEnemy && nearestEnemyDist < 3.8) {
        const away = steerToward(
          arena,
          self,
          self.x + (self.x - nearestEnemy.x) * 2.0,
          self.z + (self.z - nearestEnemy.z) * 2.0,
          enemyPaint,
          ownPaint,
          mobilityNorm,
          tacticsNorm >= 0.2,
        );
        recMoveX = away.moveX * 0.5;
        recMoveZ = away.moveZ * 0.5;
      }
      return {
        moveX: recMoveX,
        moveZ: recMoveZ,
        aimX: nearestEnemy ? nearestEnemy.x : self.x,
        aimZ: nearestEnemy ? nearestEnemy.z : self.z,
        fire: false,
        swim: mobilityNorm >= 0.15,
      };
    } else if (params.ink >= 2) {
      const nearestOwn = findNearestOwnInk(arena, self.x, self.z, ownPaint);
      const dest = nearestOwn ??
        arena.spawns[self.team][0] ?? { x: self.x, z: self.z };
      const steer = steerToward(
        arena,
        self,
        dest.x,
        dest.z,
        enemyPaint,
        ownPaint,
        mobilityNorm,
        tacticsNorm >= 0.2,
      );
      const canPaintFoot =
        self.ink >= effectiveInkCost &&
        Math.hypot(dest.x - self.x, dest.z - self.z) > 1.8;
      return {
        moveX: steer.moveX,
        moveZ: steer.moveZ,
        aimX: self.x + steer.moveX * 1.4,
        aimZ: self.z + steer.moveZ * 1.4,
        fire: canPaintFoot,
        swim: !canPaintFoot && mobilityNorm >= 0.15,
      };
    }
  }

  // 3. プロンプト「潜伏奇襲」
  if (
    activePromptAction === 'ambush_swim' &&
    nearestEnemy &&
    mobilityNorm >= 0.15
  ) {
    if (nearestEnemyDist > 3.1 && self.onOwnInk) {
      const dx = nearestEnemy.x - self.x;
      const dz = nearestEnemy.z - self.z;
      const d = Math.max(0.1, nearestEnemyDist);
      const side = self.id.endsWith('1') ? 1 : -1;
      const flankX = self.x + (dx / d) * 2.5 - (dz / d) * side * 2.2;
      const flankZ = self.z + (dz / d) * 2.5 + (dx / d) * side * 2.2;
      const steer = steerToward(
        arena,
        self,
        flankX,
        flankZ,
        enemyPaint,
        ownPaint,
        Math.max(mobilityNorm, 0.7),
        true,
      );
      return {
        moveX: steer.moveX,
        moveZ: steer.moveZ,
        aimX: nearestEnemy.x,
        aimZ: nearestEnemy.z,
        fire: false,
        swim: true,
      };
    }
  }

  // 4. プロンプト「味方カバー」（連携が高いほど素早く援護）
  if (activePromptAction === 'cover_ally' && ally && allyTargetEnemy) {
    const enemyDistFromSelf = Math.hypot(
      allyTargetEnemy.x - self.x,
      allyTargetEnemy.z - self.z,
    );
    if (
      enemyDistFromSelf <= effectiveRange * 1.05 &&
      (canLobOverWalls ||
        hasLineOfSight(
          arena,
          self.x,
          self.z,
          allyTargetEnemy.x,
          allyTargetEnemy.z,
        )) &&
      self.ink >= effectiveInkCost
    ) {
      const steer = steerToward(
        arena,
        self,
        ally.x,
        ally.z,
        enemyPaint,
        ownPaint,
        mobilityNorm,
        tacticsNorm >= 0.2,
      );
      const aim = computeAimPoint(
        self,
        allyTargetEnemy.x,
        allyTargetEnemy.z,
        allyTargetEnemy.vx ?? 0,
        allyTargetEnemy.vz ?? 0,
        aimNorm,
        effectiveSpeed,
        rng,
      );
      return {
        moveX: steer.moveX,
        moveZ: steer.moveZ,
        aimX: aim.aimX,
        aimZ: aim.aimZ,
        fire: true,
        swim: false,
      };
    }
    const steer = steerToward(
      arena,
      self,
      ally.x,
      ally.z,
      enemyPaint,
      ownPaint,
      mobilityNorm,
      tacticsNorm >= 0.2,
    );
    return {
      moveX: steer.moveX,
      moveZ: steer.moveZ,
      aimX: allyTargetEnemy.x,
      aimZ: allyTargetEnemy.z,
      fire: !self.onOwnInk && self.ink >= effectiveInkCost,
      swim: self.onOwnInk && mobilityNorm >= 0.2,
    };
  }

  // 5. 交戦判定（aim が低いと気づきが遅く接近戦のみ、引き撃ちもしない）
  const visionMult = 0.68 + aimNorm * 0.42;
  const enemyVisible =
    nearestEnemy !== null &&
    nearestEnemyDist <= effectiveRange * visionMult &&
    (canLobOverWalls ||
      hasLineOfSight(arena, self.x, self.z, nearestEnemy.x, nearestEnemy.z));

  let engageRange = effectiveRange * (0.68 + aimNorm * 0.36);
  if (activePromptAction === 'focus_enemy') {
    engageRange = effectiveRange * 1.12;
  } else if (activePromptAction === 'paint_unpainted') {
    engageRange = effectiveRange * 0.45;
  } else if (isEndgame) {
    engageRange = effectiveRange * (1.0 - teamworkNorm * 0.45);
  }

  if (
    nearestEnemy &&
    enemyVisible &&
    nearestEnemyDist <= engageRange &&
    self.ink >= effectiveInkCost
  ) {
    const dx = nearestEnemy.x - self.x;
    const dz = nearestEnemy.z - self.z;
    const invDist = nearestEnemyDist > 1e-4 ? 1 / nearestEnemyDist : 1;
    const dirX = dx * invDist;
    const dirZ = dz * invDist;

    const strafeSign =
      (Math.floor(remainingSec * 0.6) + self.id.charCodeAt(1)) % 2 === 0
        ? 1
        : -1;
    const idealMin = Math.max(2.0, effectiveRange * 0.4);
    const idealMax = effectiveRange * 0.78;
    const radialFactor =
      nearestEnemyDist < idealMin
        ? -0.55 * tacticsNorm
        : nearestEnemyDist > idealMax
          ? 0.55
          : 0.0;
    const strafeScale = aimNorm * 0.75 + tacticsNorm * 0.25;
    const targetMoveX =
      self.x + (dirX * radialFactor - dirZ * strafeSign * strafeScale) * 2.0;
    const targetMoveZ =
      self.z + (dirZ * radialFactor + dirX * strafeSign * strafeScale) * 2.0;
    const steer = steerToward(
      arena,
      self,
      targetMoveX,
      targetMoveZ,
      enemyPaint,
      ownPaint,
      mobilityNorm,
      tacticsNorm >= 0.2,
    );

    const aim = computeAimPoint(
      self,
      nearestEnemy.x,
      nearestEnemy.z,
      nearestEnemy.vx ?? 0,
      nearestEnemy.vz ?? 0,
      aimNorm,
      effectiveSpeed,
      rng,
    );
    return {
      moveX: steer.moveX,
      moveZ: steer.moveZ,
      aimX: aim.aimX,
      aimZ: aim.aimZ,
      fire: true,
      swim: false,
    };
  }

  // 6. 陣地塗り・高台制圧・レーン展開ターゲット探索
  // へぼ（paint <= 1）は近場（半径 4.8）しか見ないため足元ばかり塗る
  const searchRadiusLimit =
    params.paint <= 1 ? 4.8 + params.paint * 1.4 : Number.POSITIVE_INFINITY;
  const centerX = (arena.width - 1) * 0.5;
  const centerZ = (arena.height - 1) * 0.5;
  const centerFalloff = Math.max(9, arena.width * 0.62);
  const allySpreadRadius =
    (arena.width >= 20 ? 6.0 : 4.5) * (0.25 + teamworkNorm * 1.0);
  const effectiveEndgameBoost = isEndgame ? teamworkNorm : 0;
  const enemyWeight =
    2.2 +
    effectiveEndgameBoost * 1.2 +
    (activePromptAction === 'paint_unpainted' ? 0.8 : 0);
  const neutralWeight =
    1.8 +
    effectiveEndgameBoost * 0.6 +
    (activePromptAction === 'paint_unpainted' ? 0.6 : 0);

  const laneBias = self.id.endsWith('1') ? -1 : 1;
  const forceCenter = activePromptAction === 'take_center';
  const forceSplit = activePromptAction === 'split_flank';
  const stride = arena.width >= 20 ? 2 : 1;

  let bestTargetX = centerX;
  let bestTargetZ = centerZ;
  let bestTargetScore = Number.NEGATIVE_INFINITY;

  let bestPaintAimX = centerX;
  let bestPaintAimZ = centerZ;
  let bestPaintAimScore = Number.NEGATIVE_INFINITY;
  const preferredPaintDist = Math.min(effectiveRange * 0.6, 5.2);

  for (let gz = 0; gz < arena.height; gz += stride) {
    for (let gx = 0; gx < arena.width; gx += stride) {
      const cell = arena.cells[gz * arena.width + gx];
      if (!cell?.paintable || !cell.walkable) continue;
      if (cell.paint === ownPaint && !forceCenter) continue;
      if (forceCenter && cell.height < 2) continue;

      const dist = Math.hypot(cell.x - self.x, cell.z - self.z);
      if (dist > searchRadiusLimit && bestTargetScore > -10) continue;

      const singleVal =
        cell.paint === enemyPaint
          ? enemyWeight
          : cell.paint === ownPaint
            ? 0.2
            : neutralWeight;
      let baseVal: number;
      if (paintNorm > 0.15) {
        const density = scoreClusterDensity(
          arena,
          cell.x,
          cell.z,
          enemyPaint,
          ownPaint,
          enemyWeight,
          neutralWeight,
        );
        const noiseAmp = Math.max(0, 1 - paintNorm * 1.4) * 1.5;
        baseVal =
          singleVal * (1 - paintNorm) +
          density * 1.55 * paintNorm +
          (noiseAmp > 0 ? rng.next() * noiseAmp : 0);
      } else {
        baseVal = (cell.paint === enemyPaint ? 1.3 : 1.1) + rng.next() * 2.2;
      }

      const centerDist = Math.hypot(cell.x - centerX, cell.z - centerZ);
      const centerBonus =
        Math.max(0, 1.0 - centerDist / centerFalloff) *
        (0.1 + tacticsNorm * 1.1);
      const highBonus =
        cell.height >= 2 ? (forceCenter ? 2.4 : tacticsNorm * 1.45) : 0;

      let allyPenalty = 0;
      if (ally && (teamworkNorm > 0.1 || forceSplit)) {
        const allyDist = Math.hypot(cell.x - ally.x, cell.z - ally.z);
        if (allyDist < allySpreadRadius) {
          allyPenalty =
            (allySpreadRadius - allyDist) *
            (0.15 + teamworkNorm * 0.65 + (forceSplit ? 0.5 : 0));
        }
      }

      const diag = (cell.x - cell.z) / arena.width;
      const laneWeight =
        teamworkNorm * 0.75 + mobilityNorm * 0.25 + (forceSplit ? 0.7 : 0);
      const laneBonus = diag * laneBias * laneWeight;

      const moveScore =
        (baseVal + centerBonus + highBonus + laneBonus - allyPenalty) /
        (1.6 + dist * (0.98 - paintNorm * 0.25));
      if (moveScore > bestTargetScore) {
        bestTargetScore = moveScore;
        bestTargetX = cell.x;
        bestTargetZ = cell.z;
      }

      if (
        cell.paint !== ownPaint &&
        dist >= 0.8 &&
        dist <= effectiveRange * 0.94
      ) {
        const aimScore =
          baseVal / (1.0 + Math.abs(dist - preferredPaintDist) * 0.4);
        if (aimScore > bestPaintAimScore) {
          bestPaintAimScore = aimScore;
          bestPaintAimX = cell.x;
          bestPaintAimZ = cell.z;
        }
      }
    }
  }

  const steer = steerToward(
    arena,
    self,
    bestTargetX,
    bestTargetZ,
    enemyPaint,
    ownPaint,
    mobilityNorm,
    tacticsNorm >= 0.2,
  );
  const distToGoal = Math.hypot(bestTargetX - self.x, bestTargetZ - self.z);

  const canSwim = mobilityNorm >= 0.18;
  const transitDistThreshold = 5.6 - mobilityNorm * 3.0;
  const fastTransitSwim =
    canSwim &&
    self.onOwnInk &&
    bestPaintAimScore < 0.8 &&
    distToGoal > transitDistThreshold;

  if (fastTransitSwim) {
    return {
      moveX: steer.moveX,
      moveZ: steer.moveZ,
      aimX: bestTargetX,
      aimZ: bestTargetZ,
      fire: false,
      swim: true,
    };
  }

  const rawAimX =
    bestPaintAimScore > 0 ? bestPaintAimX : self.x + steer.moveX * 3.8;
  const rawAimZ =
    bestPaintAimScore > 0 ? bestPaintAimZ : self.z + steer.moveZ * 3.8;

  const aim = computeAimPoint(
    self,
    rawAimX,
    rawAimZ,
    0,
    0,
    aimNorm,
    effectiveSpeed,
    rng,
  );
  const hasUsefulShot =
    bestPaintAimScore > 0 || self.onEnemyInk || aimNorm < 0.35;

  return {
    moveX: steer.moveX,
    moveZ: steer.moveZ,
    aimX: aim.aimX,
    aimZ: aim.aimZ,
    fire: hasUsefulShot && self.ink >= effectiveInkCost,
    swim: !hasUsefulShot && self.onOwnInk && canSwim,
  };
}
