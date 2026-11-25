import { BATTLE_CONFIG, type TeamId } from '../config/constants';
import {
  type ArenaMap,
  getArenaCell,
  type PaintOwner,
  teamToPaint,
} from './arenaMap';
import { canStep, findPath, getCell } from './navGraph';
import type { Prng } from './prng';

export type AiDirective = 'balanced' | 'turf_focus' | 'ambush' | 'support';

/**
 * Stage C の能力配分育成をそのまま差し込むためのステータス型。
 */
export interface AgentStats {
  paintPower: number;
  mobility: number;
  inkEfficiency: number;
  combat: number;
}

/**
 * Stage C の作戦プロンプト育成をそのまま差し込むための戦術パラメータ型。
 */
export interface AgentTactics {
  mapAwareness: number;
  stealthSkill: number;
  fightCaution: number;
  endgamePaintBoost: number;
  directive: AiDirective;
}

export interface AgentProfile {
  readonly id: string;
  readonly name: string;
  readonly team: TeamId;
  readonly stats: AgentStats;
  readonly tactics: AgentTactics;
}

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

const FALLBACK_TACTICS: AgentTactics = {
  mapAwareness: 0.7,
  stealthSkill: 0.65,
  fightCaution: 0.5,
  endgamePaintBoost: 0.85,
  directive: 'balanced',
};

/**
 * 2 vs 2 既定ロスター（W-1[Player枠], W-2[味方AI], B-1[敵AI], B-2[敵AI]）を返す。
 * 白・黒チームは対称パラメータで構成し、観戦バランスを確保する。
 */
export function createDefaultRoster(): readonly AgentProfile[] {
  return [
    {
      id: 'w1',
      name: 'W-1',
      team: 'white',
      stats: {
        paintPower: 1.0,
        mobility: 1.0,
        inkEfficiency: 1.0,
        combat: 1.0,
      },
      tactics: {
        mapAwareness: 0.75,
        stealthSkill: 0.65,
        fightCaution: 0.5,
        endgamePaintBoost: 0.85,
        directive: 'balanced',
      },
    },
    {
      id: 'w2',
      name: 'W-2',
      team: 'white',
      stats: {
        paintPower: 1.05,
        mobility: 1.0,
        inkEfficiency: 1.05,
        combat: 0.95,
      },
      tactics: {
        mapAwareness: 0.8,
        stealthSkill: 0.7,
        fightCaution: 0.55,
        endgamePaintBoost: 0.92,
        directive: 'turf_focus',
      },
    },
    {
      id: 'b1',
      name: 'B-1',
      team: 'black',
      stats: {
        paintPower: 1.0,
        mobility: 1.0,
        inkEfficiency: 1.0,
        combat: 1.0,
      },
      tactics: {
        mapAwareness: 0.75,
        stealthSkill: 0.65,
        fightCaution: 0.5,
        endgamePaintBoost: 0.85,
        directive: 'balanced',
      },
    },
    {
      id: 'b2',
      name: 'B-2',
      team: 'black',
      stats: {
        paintPower: 1.05,
        mobility: 1.0,
        inkEfficiency: 1.05,
        combat: 0.95,
      },
      tactics: {
        mapAwareness: 0.8,
        stealthSkill: 0.7,
        fightCaution: 0.55,
        endgamePaintBoost: 0.92,
        directive: 'turf_focus',
      },
    },
  ];
}

function hasLineOfSight(
  arena: ArenaMap,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
): boolean {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const samples = Math.max(2, Math.ceil(dist * 2.5));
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
  for (const cell of arena.cells) {
    if (!cell.walkable || cell.paint !== ownPaint) continue;
    const dx = cell.x - x;
    const dz = cell.z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = { x: cell.x, z: cell.z };
    }
  }
  return best;
}

/**
 * 遮蔽壁や敵インクを避けながら目標地点へ向かう移動ベクトルを算出する。
 */
function steerToward(
  arena: ArenaMap,
  self: AiUnitView,
  targetX: number,
  targetZ: number,
  enemyPaint: PaintOwner,
  ownPaint: PaintOwner,
): { moveX: number; moveZ: number } {
  const curX = Math.round(self.x);
  const curZ = Math.round(self.z);
  const curNav = getCell(arena.navGrid, curX, curZ);

  let desiredX = targetX - self.x;
  let desiredZ = targetZ - self.z;
  const distToTarget = Math.hypot(desiredX, desiredZ);

  // 直接見通せない壁越しの目標は A* の次ウェイポイントを参照する
  if (
    distToTarget > 1.5 &&
    !hasLineOfSight(arena, self.x, self.z, targetX, targetZ)
  ) {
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
  const angleOffsets = [
    0,
    Math.PI / 6,
    -Math.PI / 6,
    Math.PI / 3,
    -Math.PI / 3,
    Math.PI / 2,
    -Math.PI / 2,
    (Math.PI * 3) / 4,
    -(Math.PI * 3) / 4,
  ];

  let bestScore = Number.NEGATIVE_INFINITY;
  let bestDx = desiredX / desiredLen;
  let bestDz = desiredZ / desiredLen;

  for (const offset of angleOffsets) {
    const angle = baseAngle + offset;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const probeX = Math.round(self.x + dx * 0.8);
    const probeZ = Math.round(self.z + dz * 0.8);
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
      score -= 1.15;
    } else if (probeCell.paint === ownPaint) {
      score += 0.35;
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
 * 決定論的 2 vs 2 バトル AI。
 * - 低インク時は自色上で潜伏して急速回復
 * - 射程内かつ視線の通る敵と交戦（HP低下時は距離を取る）
 * - 未塗装および敵色セルを優先的に塗装（終盤15秒は塗り重視へシフト）
 */
export function decideAiCommand(
  arena: ArenaMap,
  self: AiUnitView,
  units: readonly AiUnitView[],
  remainingSec: number,
  rng: Prng,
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

  const tactics = self.profile?.tactics ?? FALLBACK_TACTICS;
  const ownPaint = teamToPaint(self.team);
  const enemyPaint: PaintOwner = ownPaint === 1 ? 2 : 1;
  const isEndgame = remainingSec <= 15;
  const lowInkEnter = 22 + Math.round(tactics.stealthSkill * 8);
  const lowInkExit = 72;
  const needInkRecovery =
    self.ink < lowInkEnter || (self.swimming && self.ink < lowInkExit);

  // 視認できる最寄り敵ユニットと味方ユニットを把握
  let nearestEnemy: AiUnitView | null = null;
  let nearestEnemyDist = Number.POSITIVE_INFINITY;
  let ally: AiUnitView | null = null;

  for (const unit of units) {
    if (unit.id === self.id || !unit.alive) continue;
    if (unit.team === self.team) {
      ally = unit;
      continue;
    }
    const dist = Math.hypot(unit.x - self.x, unit.z - self.z);
    if (dist < nearestEnemyDist) {
      nearestEnemyDist = dist;
      nearestEnemy = unit;
    }
  }

  const enemyVisible =
    nearestEnemy !== null &&
    nearestEnemyDist <= BATTLE_CONFIG.shotRange * 1.15 &&
    hasLineOfSight(arena, self.x, self.z, nearestEnemy.x, nearestEnemy.z);

  // 1. インク回復優先（自色上で潜伏回復、自色外なら最寄り自色へ移動）
  if (needInkRecovery) {
    if (self.onOwnInk) {
      let retreatX = self.x;
      let retreatZ = self.z;
      if (nearestEnemy && nearestEnemyDist < 4.5) {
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
      );
      return {
        moveX: steer.moveX * 0.5,
        moveZ: steer.moveZ * 0.5,
        aimX: nearestEnemy ? nearestEnemy.x : retreatX,
        aimZ: nearestEnemy ? nearestEnemy.z : retreatZ,
        fire: false,
        swim: true,
      };
    }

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
    );
    // 足元が自色でないかつ最低1発分インクがあるなら進行方向へ塗って潜伏場所を作る
    const canPaintFoot =
      self.ink >= BATTLE_CONFIG.inkCostPerShot &&
      Math.hypot(dest.x - self.x, dest.z - self.z) > 1.8;
    return {
      moveX: steer.moveX,
      moveZ: steer.moveZ,
      aimX: self.x + steer.moveX * 1.5,
      aimZ: self.z + steer.moveZ * 1.5,
      fire: canPaintFoot,
      swim: !canPaintFoot,
    };
  }

  // 2. 射程内交戦判定（終盤15秒は敵が近距離でない限り塗りを優先）
  const engageRange = isEndgame
    ? BATTLE_CONFIG.shotRange * (0.95 - tactics.endgamePaintBoost * 0.3)
    : BATTLE_CONFIG.shotRange * 1.05;
  const hpRatio = self.hp / Math.max(1, self.maxHp);
  const lowHpThreshold = 0.28 + tactics.fightCaution * 0.2;

  if (
    nearestEnemy &&
    enemyVisible &&
    nearestEnemyDist <= engageRange &&
    self.ink >= BATTLE_CONFIG.inkCostPerShot
  ) {
    const dx = nearestEnemy.x - self.x;
    const dz = nearestEnemy.z - self.z;
    const invDist = nearestEnemyDist > 1e-4 ? 1 / nearestEnemyDist : 1;
    const dirX = dx * invDist;
    const dirZ = dz * invDist;

    // 瀕死かつ自色上なら潜伏退避
    if (hpRatio < lowHpThreshold && self.onOwnInk) {
      const steer = steerToward(
        arena,
        self,
        self.x - dirX * 3,
        self.z - dirZ * 3,
        enemyPaint,
        ownPaint,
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

    // 距離維持しつつ左右へストレーフしながら射撃
    const strafeSign =
      (Math.floor(remainingSec * 0.5) + self.id.charCodeAt(1)) % 2 === 0
        ? 1
        : -1;
    const radialFactor =
      nearestEnemyDist < 2.6 ? -0.65 : nearestEnemyDist > 4.6 ? 0.55 : 0.0;
    const targetMoveX =
      self.x + (dirX * radialFactor - dirZ * strafeSign * 0.9) * 2.0;
    const targetMoveZ =
      self.z + (dirZ * radialFactor + dirX * strafeSign * 0.9) * 2.0;
    const steer = steerToward(
      arena,
      self,
      targetMoveX,
      targetMoveZ,
      enemyPaint,
      ownPaint,
    );

    const aimJitterX = (rng.next() - 0.5) * 0.35;
    const aimJitterZ = (rng.next() - 0.5) * 0.35;
    return {
      moveX: steer.moveX,
      moveZ: steer.moveZ,
      aimX: nearestEnemy.x + aimJitterX,
      aimZ: nearestEnemy.z + aimJitterZ,
      fire: true,
      swim: false,
    };
  }

  // 3. 未塗装・敵色セルの探索（味方とレーンを分散させつつ全域を塗る）
  const laneBias = self.id.endsWith('1') ? -1 : 1;
  const centerX = (arena.width - 1) * 0.5;
  const centerZ = (arena.height - 1) * 0.5;
  const centerFalloff = Math.max(10, arena.width * 0.65);
  const allySpreadRadius = arena.width >= 24 ? 5.5 : 4.0;
  const enemyWeight = isEndgame ? 2.8 + tactics.endgamePaintBoost * 0.6 : 2.5;
  const neutralWeight = isEndgame ? 2.2 : 2.0;

  let bestTargetX = centerX;
  let bestTargetZ = centerZ;
  let bestTargetScore = Number.NEGATIVE_INFINITY;

  // 射程内の最も価値が高い塗りセルも同時に探す
  let bestPaintAimX = centerX;
  let bestPaintAimZ = centerZ;
  let bestPaintAimScore = Number.NEGATIVE_INFINITY;

  for (const cell of arena.cells) {
    if (!cell.paintable || !cell.walkable) continue;
    if (cell.paint === ownPaint) continue;

    const baseVal = cell.paint === enemyPaint ? enemyWeight : neutralWeight;
    const dist = Math.hypot(cell.x - self.x, cell.z - self.z);
    const centerDist = Math.hypot(cell.x - centerX, cell.z - centerZ);
    const centerBonus = isEndgame
      ? 0.15
      : Math.max(0, 1.0 - centerDist / centerFalloff) * 0.6;

    // 味方ユニットと同じ場所へ固まらないように分散ボーナスを付与
    let allyPenalty = 0;
    if (ally) {
      const allyDist = Math.hypot(cell.x - ally.x, cell.z - ally.z);
      if (allyDist < allySpreadRadius) {
        allyPenalty = (allySpreadRadius - allyDist) * 0.35;
      }
    }

    // ユニットごとの緩やかな左右レーン選好（対角線 (x - z) に沿って分離）
    const diag = (cell.x - cell.z) / arena.width;
    const laneBonus = diag * laneBias * 0.35;
    const highBonus = cell.height >= 2 ? 0.25 : 0;

    const moveScore =
      (baseVal + centerBonus + laneBonus + highBonus - allyPenalty) /
      (1.8 + dist * 0.85);
    if (moveScore > bestTargetScore) {
      bestTargetScore = moveScore;
      bestTargetX = cell.x;
      bestTargetZ = cell.z;
    }

    if (dist >= 0.7 && dist <= BATTLE_CONFIG.shotRange * 0.92) {
      const aimScore = baseVal / (1.0 + Math.abs(dist - 3.4) * 0.45);
      if (aimScore > bestPaintAimScore) {
        bestPaintAimScore = aimScore;
        bestPaintAimX = cell.x;
        bestPaintAimZ = cell.z;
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
  );
  const distToGoal = Math.hypot(bestTargetX - self.x, bestTargetZ - self.z);

  // 遠くの未塗装領域まで自色上を高速移動する際は潜伏ダッシュを活用
  const fastTransitSwim =
    self.onOwnInk &&
    bestPaintAimScore < 0 &&
    distToGoal > 3.2 &&
    tactics.stealthSkill >= 0.4;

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

  // 敵インク上なら即座に進行方向を塗って脱出する
  const sweepAngle =
    Math.sin(remainingSec * 3.1 + self.id.charCodeAt(0)) * 0.45;
  const aimX =
    bestPaintAimScore > 0
      ? bestPaintAimX + (rng.next() - 0.5) * 0.5
      : self.x +
        (steer.moveX * Math.cos(sweepAngle) -
          steer.moveZ * Math.sin(sweepAngle)) *
          3.6;
  const aimZ =
    bestPaintAimScore > 0
      ? bestPaintAimZ + (rng.next() - 0.5) * 0.5
      : self.z +
        (steer.moveX * Math.sin(sweepAngle) +
          steer.moveZ * Math.cos(sweepAngle)) *
          3.6;

  return {
    moveX: steer.moveX,
    moveZ: steer.moveZ,
    aimX,
    aimZ,
    fire: self.ink >= BATTLE_CONFIG.inkCostPerShot,
    swim: false,
  };
}
