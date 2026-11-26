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
  type AgentStats,
  buildLeagueEnemyProfiles,
  buildTeamProfilesFromCareer,
  createInitialCareer,
  type GearLevels,
  type IntelParams,
  type PromptAction,
  type PromptCondition,
  type PromptRule,
} from './progression';

export type {
  AgentProfile,
  AgentStats,
  GearLevels,
  IntelParams,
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

/**
 * AI 意思決定に必要なユニット参照スナップショット。
 */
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

/**
 * 1 ステップ共通の盤面サマリー（プロンプト条件評価の高速化用）。
 */
export interface BattleAiContext {
  readonly whiteRatio: number;
  readonly blackRatio: number;
  readonly centerWhiteCount: number;
  readonly centerBlackCount: number;
}

const FALLBACK_INTEL: IntelParams = {
  clusterScan: 3,
  highGroundFocus: 2,
  flankStealth: 2,
  inkDiscipline: 3,
  aimLead: 3,
  retreatSense: 2,
  teamSpread: 2,
  endgameRush: 3,
};

const FALLBACK_GEAR: GearLevels = {
  mouse: 1,
  keyboard: 1,
  headset: 1,
  monitor: 1,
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

/**
 * 初期キャリアおよび D リーグ敵から既定ロスター（W-1, W-2, B-1, B-2）を生成する。
 */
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

/**
 * 遮蔽壁や敵インクを避けながら目標地点へ向かう移動ベクトルを算出する。
 * flankStealth が高いほど敵インク回避と自色インク選好が強まる。
 */
function steerToward(
  arena: ArenaMap,
  self: AiUnitView,
  targetX: number,
  targetZ: number,
  enemyPaint: PaintOwner,
  ownPaint: PaintOwner,
  stealthNorm: number,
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

  // 直前プローブが壁に当たる場合のみ A* で迂回ウェイポイントを取得（高速化）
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

  const desiredLen = Math.hypot(desiredX, desiredZ);
  if (desiredLen < 1e-4) {
    return { moveX: 0, moveZ: 0 };
  }
  const baseAngle = Math.atan2(desiredZ, desiredX);
  const enemyPenalty = 0.2 + stealthNorm * 1.35;
  const ownBonus = 0.08 + stealthNorm * 0.55;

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
 * 狙い精度（aimLead）に応じた照準座標を計算する。
 * 低 aimLead では最大 ±0.55 rad の決定論的ブレが乗り、高 aimLead では敵移動先へリード射撃する。
 */
function computeAimPoint(
  self: AiUnitView,
  rawTargetX: number,
  rawTargetZ: number,
  targetVx: number,
  targetVz: number,
  aimLeadNorm: number,
  shotSpeed: number,
  rng: Prng,
): { aimX: number; aimZ: number } {
  const dist = Math.hypot(rawTargetX - self.x, rawTargetZ - self.z);
  const flightTime = dist / Math.max(1, shotSpeed);
  const leadFactor = aimLeadNorm * 0.85;
  const leadX = rawTargetX + targetVx * flightTime * leadFactor;
  const leadZ = rawTargetZ + targetVz * flightTime * leadFactor;

  const dx = leadX - self.x;
  const dz = leadZ - self.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-4) {
    return { aimX: leadX, aimZ: leadZ };
  }

  const maxErrRad = 0.55 - aimLeadNorm * 0.52;
  const angleErr = (rng.next() * 2 - 1) * maxErrRad;
  const baseAngle = Math.atan2(dz, dx) + angleErr;
  return {
    aimX: self.x + Math.cos(baseAngle) * d,
    aimZ: self.z + Math.sin(baseAngle) * d,
  };
}

/**
 * 3x3 帯（十字5点サンプリング）の未塗装・敵色密度スコアを算出する。
 */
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

/**
 * 迷路レース専用 AI:
 * A* 最短経路で中央ゴールを目指しつつ、通路を自色塗り→潜伏高速滑走し、
 * 射程内の敵を撃破妨害する。
 */
function decideMazeRaceCommand(
  arena: ArenaMap,
  self: AiUnitView,
  nearestEnemy: AiUnitView | null,
  nearestEnemyDist: number,
  effectiveRange: number,
  effectiveSpeed: number,
  canLobOverWalls: boolean,
  effectiveInkCost: number,
  stealthNorm: number,
  inkNorm: number,
  aimNorm: number,
  retreatNorm: number,
  rng: Prng,
): UnitCommand {
  const goal = arena.goalPoint ?? { x: 9, z: 9 };
  const ownPaint = teamToPaint(self.team);
  const enemyPaint: PaintOwner = ownPaint === 1 ? 2 : 1;

  // 1. 低インク時は自色上で素早く潜伏回復（inkDiscipline 反映）
  const lowInkEnter = 12 + Math.round(inkNorm * 24);
  const lowInkExit = 45 + Math.round(inkNorm * 35);
  if (
    self.onOwnInk &&
    (self.ink < lowInkEnter || (self.swimming && self.ink < lowInkExit))
  ) {
    // 回復しつつゴール方向へ潜伏滑走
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
      swim: true,
    };
  }

  // 2. A* 最短経路から次の進路ウェイポイントを取得
  const curPt = { x: Math.round(self.x), z: Math.round(self.z) };
  const path = findPath(arena.navGrid, curPt, goal);
  const wp = path[1] ?? path[0] ?? goal;
  const lookAhead = path[3] ?? path[2] ?? wp;

  const dx = wp.x - self.x;
  const dz = wp.z - self.z;
  const len = Math.max(1e-4, Math.hypot(dx, dz));
  const moveX = dx / len;
  const moveZ = dz / len;

  // 瀕死かつ自色上なら潜伏回避でデス3秒ロスを防ぐ
  const hpRatio = self.hp / Math.max(1, self.maxHp);
  if (
    self.onOwnInk &&
    hpRatio < 0.25 + retreatNorm * 0.25 &&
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

  // 3. 射程内の敵を撃破妨害（ゴール移動は止めない）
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

  // 4. 進行先のマスが自色なら潜伏高速ダッシュ、未塗装・敵色なら前方へ射撃して道を作る
  const aheadCell = getArenaCell(arena, wp.x, wp.z);
  const farCell = getArenaCell(arena, lookAhead.x, lookAhead.z);
  const aheadOwn =
    self.onOwnInk &&
    aheadCell?.paint === ownPaint &&
    (farCell?.paint === ownPaint || stealthNorm >= 0.35);

  if (aheadOwn && stealthNorm >= 0.15) {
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
    swim: !shouldPaintPath && self.onOwnInk,
  };
}

/**
 * 細分化 8 知性パラメータ・5種ショットパターン・IF-THEN 作戦プロンプトに基づく決定論的 2 vs 2 バトル AI。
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

  const intel = self.profile?.intel ?? FALLBACK_INTEL;
  const gear = self.profile?.gear ?? FALLBACK_GEAR;
  const prompts = self.profile?.prompts ?? [];
  const patternCfg = SHOT_PATTERNS[self.profile?.shotPattern ?? 'standard'];
  const effectiveRange = BATTLE_CONFIG.shotRange * patternCfg.rangeMul;
  const effectiveSpeed = BATTLE_CONFIG.shotSpeed * patternCfg.speedMul;
  const effectiveInkCost = BATTLE_CONFIG.inkCostPerShot * patternCfg.inkCostMul;
  const canLobOverWalls = patternCfg.arcHeight > 0;

  // ギア補助をわずかに加味した正規化知性（0..1）
  const clusterNorm = Math.min(
    1,
    (intel.clusterScan + (gear.monitor - 1) * 0.2) / 10,
  );
  const highGroundNorm = Math.min(1, intel.highGroundFocus / 10);
  const stealthNorm = Math.min(
    1,
    (intel.flankStealth + (gear.headset - 1) * 0.2) / 10,
  );
  const inkNorm = Math.min(1, intel.inkDiscipline / 10);
  const aimNorm = Math.min(1, (intel.aimLead + (gear.mouse - 1) * 0.2) / 10);
  const retreatNorm = Math.min(
    1,
    (intel.retreatSense + (gear.headset - 1) * 0.2) / 10,
  );
  const spreadNorm = Math.min(1, intel.teamSpread / 10);
  const endgameNorm = Math.min(1, intel.endgameRush / 10);

  const ownPaint = teamToPaint(self.team);
  const enemyPaint: PaintOwner = ownPaint === 1 ? 2 : 1;
  const isEndgame = remainingSec <= 20;

  // 敵・味方ユニットの把握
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

  // 迷路レースモードはゴール到達最優先 AI へ分岐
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
      stealthNorm,
      inkNorm,
      aimNorm,
      retreatNorm,
      rng,
    );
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

  // 有効な IF-THEN プロンプトを上から順に評価し、最初に一致した作戦行動を採用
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

  // 1. プロンプト「退避潜伏」または高 retreatSense による緊急離脱
  const hpRatio = self.hp / Math.max(1, self.maxHp);
  const retreatHpThreshold = retreatNorm > 0.05 ? 0.15 + retreatNorm * 0.42 : 0;
  const shouldRetreat =
    activePromptAction === 'retreat_swim' ||
    (retreatNorm >= 0.2 &&
      ((hpRatio < retreatHpThreshold && nearestEnemyDist < 6.5) ||
        (self.onEnemyInk && hpRatio < 0.65 && nearestEnemyDist < 4.5)));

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
      Math.max(stealthNorm, 0.7),
    );
    const paintEscape = !self.onOwnInk && self.ink >= effectiveInkCost;
    return {
      moveX: steer.moveX,
      moveZ: steer.moveZ,
      aimX: self.x + steer.moveX * 1.4,
      aimZ: self.z + steer.moveZ * 1.4,
      fire: paintEscape,
      swim: !paintEscape,
    };
  }

  // 2. インク管理（inkDiscipline が低いと枯渇寸前まで棒立ち・回復も浅い）
  const lowInkEnter = Math.max(
    Math.ceil(effectiveInkCost),
    6 + Math.round(inkNorm * 32),
  );
  const lowInkExit = 26 + Math.round(inkNorm * 58);
  const needInkRecovery =
    self.ink < lowInkEnter || (self.swimming && self.ink < lowInkExit);

  if (needInkRecovery) {
    if (inkNorm < 0.08 && !self.onOwnInk && self.ink >= effectiveInkCost) {
      // 低知性はインク回復へ切り替えずそのまま前進続行
    } else if (self.onOwnInk) {
      let retreatX = self.x;
      let retreatZ = self.z;
      if (nearestEnemy && nearestEnemyDist < 4.8) {
        retreatX = self.x + (self.x - nearestEnemy.x);
        retreatZ = self.z + (self.z - nearestEnemy.z);
      } else {
        const spawn = arena.spawns[self.team][0];
        if (spawn) {
          retreatX = spawn.x;
          retreatZ = spawn.z;
        }
      }
      const steer = steerToward(
        arena,
        self,
        retreatX,
        retreatZ,
        enemyPaint,
        ownPaint,
        Math.max(stealthNorm, 0.6),
      );
      return {
        moveX: steer.moveX * 0.55,
        moveZ: steer.moveZ * 0.55,
        aimX: nearestEnemy ? nearestEnemy.x : retreatX,
        aimZ: nearestEnemy ? nearestEnemy.z : retreatZ,
        fire: false,
        swim: true,
      };
    } else {
      const nearestOwn = findNearestOwnInk(arena, self.x, self.z, ownPaint);
      const fallbackSpawn = arena.spawns[self.team][0] ?? {
        x: self.x,
        z: self.z,
      };
      const dest = nearestOwn ?? fallbackSpawn;
      const steer = steerToward(
        arena,
        self,
        dest.x,
        dest.z,
        enemyPaint,
        ownPaint,
        Math.max(stealthNorm, 0.5),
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
        swim: !canPaintFoot,
      };
    }
  }

  // 3. プロンプト「潜伏奇襲」
  if (activePromptAction === 'ambush_swim' && nearestEnemy) {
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
        1.0,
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

  // 4. プロンプト「味方カバー」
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
        stealthNorm,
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
      Math.max(stealthNorm, 0.7),
    );
    return {
      moveX: steer.moveX,
      moveZ: steer.moveZ,
      aimX: allyTargetEnemy.x,
      aimZ: allyTargetEnemy.z,
      fire: !self.onOwnInk && self.ink >= effectiveInkCost,
      swim: self.onOwnInk,
    };
  }

  // 5. 交戦判定（ショットパターン別射程・lob 壁越し・プロンプト反映）
  const enemyVisible =
    nearestEnemy !== null &&
    nearestEnemyDist <= effectiveRange * 1.1 &&
    (canLobOverWalls ||
      hasLineOfSight(arena, self.x, self.z, nearestEnemy.x, nearestEnemy.z));

  let engageRange = effectiveRange * (0.9 + aimNorm * 0.16);
  if (activePromptAction === 'focus_enemy') {
    engageRange = effectiveRange * 1.15;
  } else if (activePromptAction === 'paint_unpainted') {
    engageRange = effectiveRange * 0.45;
  } else if (isEndgame) {
    engageRange = effectiveRange * (1.0 - endgameNorm * 0.52);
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
    const idealMin = Math.max(2.2, effectiveRange * 0.42);
    const idealMax = effectiveRange * 0.78;
    const radialFactor =
      nearestEnemyDist < idealMin
        ? -0.65
        : nearestEnemyDist > idealMax
          ? 0.55
          : 0.0;
    const strafeScale = 0.3 + aimNorm * 0.75;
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
      stealthNorm,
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
  const centerX = (arena.width - 1) * 0.5;
  const centerZ = (arena.height - 1) * 0.5;
  const centerFalloff = Math.max(9, arena.width * 0.62);
  const allySpreadRadius =
    (arena.width >= 20 ? 6.0 : 4.5) * (0.4 + spreadNorm * 0.9);
  const effectiveEndgameBoost = isEndgame ? endgameNorm : 0;
  const enemyWeight =
    2.4 +
    effectiveEndgameBoost * 1.1 +
    (activePromptAction === 'paint_unpainted' ? 0.8 : 0);
  const neutralWeight =
    1.9 +
    effectiveEndgameBoost * 0.5 +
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
      const singleVal =
        cell.paint === enemyPaint
          ? enemyWeight
          : cell.paint === ownPaint
            ? 0.2
            : neutralWeight;
      let baseVal: number;
      if (clusterNorm > 0.05) {
        const density = scoreClusterDensity(
          arena,
          cell.x,
          cell.z,
          enemyPaint,
          ownPaint,
          enemyWeight,
          neutralWeight,
        );
        const noiseAmp = Math.max(0, 1 - clusterNorm * 1.6) * 1.65;
        baseVal =
          singleVal * (1 - clusterNorm) +
          density * 1.55 * clusterNorm +
          (noiseAmp > 0 ? rng.next() * noiseAmp : 0);
      } else {
        baseVal = (cell.paint === enemyPaint ? 1.4 : 1.2) + rng.next() * 1.8;
      }

      const centerDist = Math.hypot(cell.x - centerX, cell.z - centerZ);
      const centerBonus =
        Math.max(0, 1.0 - centerDist / centerFalloff) *
        (0.2 + highGroundNorm * 1.15);
      const highBonus =
        cell.height >= 2 ? (forceCenter ? 2.4 : 0.1 + highGroundNorm * 1.4) : 0;

      let allyPenalty = 0;
      if (ally && (spreadNorm > 0.05 || forceSplit)) {
        const allyDist = Math.hypot(cell.x - ally.x, cell.z - ally.z);
        if (allyDist < allySpreadRadius) {
          allyPenalty =
            (allySpreadRadius - allyDist) *
            (0.25 + spreadNorm * 0.55 + (forceSplit ? 0.5 : 0));
        }
      }

      const diag = (cell.x - cell.z) / arena.width;
      const laneWeight =
        spreadNorm * 0.65 + stealthNorm * 0.3 + (forceSplit ? 0.7 : 0);
      const laneBonus = diag * laneBias * laneWeight;

      const moveScore =
        (baseVal + centerBonus + highBonus + laneBonus - allyPenalty) /
        (1.6 + dist * (0.95 - clusterNorm * 0.22));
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
    stealthNorm,
  );
  const distToGoal = Math.hypot(bestTargetX - self.x, bestTargetZ - self.z);

  const transitDistThreshold = 5.4 - stealthNorm * 2.8;
  const fastTransitSwim =
    stealthNorm >= 0.25 &&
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
    swim: !hasUsefulShot && self.onOwnInk && stealthNorm >= 0.25,
  };
}
