import { STAGE_PRESETS, type StageId, type TeamId } from '../config/constants';
import {
  analyzeReachability,
  type GridPoint,
  type NavCell,
  type NavGrid,
  type ReachabilityReport,
} from './navGraph';

/**
 * マスの塗装状態（0=中立, 1=white, 2=black）。
 */
export type PaintOwner = 0 | 1 | 2;

export interface ArenaCell {
  readonly x: number;
  readonly z: number;
  height: number;
  walkable: boolean;
  paintable: boolean;
  paint: PaintOwner;
  spawnTeam?: TeamId;
}

export interface ArenaMap {
  readonly width: number;
  readonly height: number;
  readonly cells: ArenaCell[];
  readonly spawns: Record<TeamId, readonly GridPoint[]>;
  readonly navGrid: NavGrid;
  readonly reachability: ReachabilityReport;
}

export interface PaintStats {
  readonly paintableTotal: number;
  readonly whiteCount: number;
  readonly blackCount: number;
  readonly neutralCount: number;
  readonly whiteRatio: number;
  readonly blackRatio: number;
}

export function teamToPaint(team: TeamId): PaintOwner {
  return team === 'white' ? 1 : 2;
}

export function enemyTeamOf(team: TeamId): TeamId {
  return team === 'white' ? 'black' : 'white';
}

export function getArenaCell(
  arena: ArenaMap,
  x: number,
  z: number,
): ArenaCell | undefined {
  if (x < 0 || z < 0 || x >= arena.width || z >= arena.height) {
    return undefined;
  }
  return arena.cells[z * arena.width + x];
}

/**
 * ステージプリセット（small=16x16 / large=24x24）に応じた点対称アリーナを生成する。
 */
export function createArenaByStage(stageId: StageId): ArenaMap {
  const preset = STAGE_PRESETS[stageId];
  return createSymmetricArena(preset.width, preset.height);
}

/**
 * 点対称の箱庭アリーナ（16x16 および 24x24 対応）を生成する。
 * 中央高台（height=2）、4方向スロープ（height=1.5）、左右対称の遮蔽壁（walkable=false/paintable=false）、
 * および white(1..2, H-3..H-2) / black(W-3..W-2, 1..2) のスポーン領域を備える。
 */
export function createSymmetricArena(width: number, height: number): ArenaMap {
  const cells: ArenaCell[] = [];
  for (let z = 0; z < height; z++) {
    for (let x = 0; x < width; x++) {
      cells.push({
        x,
        z,
        height: 1,
        walkable: true,
        paintable: true,
        paint: 0,
      });
    }
  }

  const patchCell = (
    x: number,
    z: number,
    patch: Partial<
      Pick<
        ArenaCell,
        'height' | 'walkable' | 'paintable' | 'paint' | 'spawnTeam'
      >
    >,
  ) => {
    if (x < 0 || z < 0 || x >= width || z >= height) return;
    const cell = cells[z * width + x];
    if (!cell) return;
    if (patch.height !== undefined) cell.height = patch.height;
    if (patch.walkable !== undefined) cell.walkable = patch.walkable;
    if (patch.paintable !== undefined) cell.paintable = patch.paintable;
    if (patch.paint !== undefined) cell.paint = patch.paint;
    if (patch.spawnTeam !== undefined) cell.spawnTeam = patch.spawnTeam;
  };

  /**
   * 点対称のペアへ同一の地形属性を適用する。
   */
  const patchSymmetric = (
    x: number,
    z: number,
    patch: Partial<Pick<ArenaCell, 'height' | 'walkable' | 'paintable'>>,
  ) => {
    patchCell(x, z, patch);
    patchCell(width - 1 - x, height - 1 - z, patch);
  };

  if (width >= 24 && height >= 24) {
    // 24x24 大ステージ: 中央 6x6 高台（height=2）
    const cxStart = Math.floor(width / 2) - 3;
    const cxEnd = Math.floor(width / 2) + 2;
    const czStart = Math.floor(height / 2) - 3;
    const czEnd = Math.floor(height / 2) + 2;
    for (let z = czStart; z <= czEnd; z++) {
      for (let x = cxStart; x <= cxEnd; x++) {
        patchCell(x, z, { height: 2, walkable: true, paintable: true });
      }
    }

    // 中央高台への 4 方向スロープ（height=1.5）
    const midA = Math.floor(width / 2) - 1;
    const midB = Math.floor(width / 2);
    patchSymmetric(midA, czStart - 1, { height: 1.5 });
    patchSymmetric(midB, czStart - 1, { height: 1.5 });
    patchSymmetric(cxStart - 1, midA, { height: 1.5 });
    patchSymmetric(cxStart - 1, midB, { height: 1.5 });

    // 左右サイドの回り込み高台（height=2）とアプローチスロープ（height=1.5）
    patchSymmetric(3, 11, { height: 2 });
    patchSymmetric(4, 11, { height: 2 });
    patchSymmetric(3, 12, { height: 2 });
    patchSymmetric(4, 12, { height: 2 });
    patchSymmetric(5, 11, { height: 1.5 });
    patchSymmetric(5, 12, { height: 1.5 });
    patchSymmetric(3, 10, { height: 1.5 });
    patchSymmetric(4, 10, { height: 1.5 });

    // 外周寄りの低段テラス（height=1.5）
    patchSymmetric(5, 4, { height: 1.5 });
    patchSymmetric(6, 4, { height: 1.5 });
    patchSymmetric(5, 5, { height: 1.5 });
    patchSymmetric(6, 5, { height: 1.5 });

    // 点対称の遮蔽壁ブロック（walkable=false, paintable=false, height=3）
    const largeHalfWalls: readonly GridPoint[] = [
      // スポーン前方の遮蔽バー
      { x: 4, z: 18 },
      { x: 5, z: 18 },
      { x: 6, z: 18 },
      // 中央高台の斜め外側のL字遮蔽
      { x: 7, z: 7 },
      { x: 8, z: 7 },
      { x: 7, z: 8 },
      // 反対斜め方向の遮蔽柱
      { x: 7, z: 15 },
      { x: 7, z: 16 },
      // サイド回り込み通路の遮蔽壁
      { x: 3, z: 15 },
      { x: 3, z: 16 },
      // 上下中央ラインの遮蔽バー
      { x: 11, z: 4 },
      { x: 12, z: 4 },
    ];
    for (const wall of largeHalfWalls) {
      patchSymmetric(wall.x, wall.z, {
        height: 3,
        walkable: false,
        paintable: false,
      });
    }
  } else {
    // 16x16 小ステージ: 中央 4x4 高台（height=2）
    const cxStart = Math.max(0, Math.floor(width / 2) - 2);
    const cxEnd = Math.min(width - 1, Math.floor(width / 2) + 1);
    const czStart = Math.max(0, Math.floor(height / 2) - 2);
    const czEnd = Math.min(height - 1, Math.floor(height / 2) + 1);
    for (let z = czStart; z <= czEnd; z++) {
      for (let x = cxStart; x <= cxEnd; x++) {
        patchCell(x, z, { height: 2, walkable: true, paintable: true });
      }
    }

    // 中央高台への段差スロープ（height=1.5）
    const midA = Math.floor(width / 2) - 1;
    const midB = Math.floor(width / 2);
    patchSymmetric(midA, czStart - 1, { height: 1.5 });
    patchSymmetric(midB, czStart - 1, { height: 1.5 });
    patchSymmetric(cxStart - 1, midA, { height: 1.5 });
    patchSymmetric(cxStart - 1, midB, { height: 1.5 });

    // サイドの段差見張り台（height=2）とアプローチスロープ（height=1.5）
    if (width >= 16 && height >= 16) {
      patchSymmetric(2, 7, { height: 2 });
      patchSymmetric(2, 8, { height: 2 });
      patchSymmetric(3, 7, { height: 1.5 });
      patchSymmetric(3, 8, { height: 1.5 });

      // 点対称の遮蔽壁ブロック（walkable=false, paintable=false, height=3）
      const smallHalfWalls: readonly GridPoint[] = [
        { x: 4, z: 11 },
        { x: 5, z: 11 },
        { x: 5, z: 5 },
        { x: 3, z: 3 },
        { x: 4, z: 3 },
        { x: 2, z: 10 },
      ];
      for (const wall of smallHalfWalls) {
        patchSymmetric(wall.x, wall.z, {
          height: 3,
          walkable: false,
          paintable: false,
        });
      }
    }
  }

  // スポーン領域: 16x16 は white=(1..2, 13..14)/black=(13..14, 1..2)、24x24 は white=(1..2, 21..22)/black=(21..22, 1..2)
  const whiteMinX = 1;
  const whiteMaxX = Math.min(2, width - 1);
  const whiteMinZ = Math.max(0, height - 3);
  const whiteMaxZ = Math.max(0, height - 2);

  for (let z = whiteMinZ; z <= whiteMaxZ; z++) {
    for (let x = whiteMinX; x <= whiteMaxX; x++) {
      patchCell(x, z, {
        height: 1,
        walkable: true,
        paintable: true,
        paint: 1,
        spawnTeam: 'white',
      });
      patchCell(width - 1 - x, height - 1 - z, {
        height: 1,
        walkable: true,
        paintable: true,
        paint: 2,
        spawnTeam: 'black',
      });
    }
  }

  const whiteSpawns: readonly GridPoint[] = [
    { x: whiteMinX, z: whiteMaxZ },
    { x: whiteMaxX, z: whiteMinZ },
  ];
  const blackSpawns: readonly GridPoint[] = [
    { x: width - 1 - whiteMinX, z: height - 1 - whiteMaxZ },
    { x: width - 1 - whiteMaxX, z: height - 1 - whiteMinZ },
  ];

  const navCells: NavCell[] = cells.map((cell) => ({
    x: cell.x,
    z: cell.z,
    height: cell.height,
    kind: cell.walkable ? (cell.height > 1 ? 'stone' : 'grass') : 'stone',
    walkable: cell.walkable,
  }));

  const navGrid: NavGrid = {
    width,
    height,
    cells: navCells,
    spawn: whiteSpawns[0] ?? { x: 1, z: Math.max(0, height - 2) },
  };
  const reachability = analyzeReachability(navGrid, navGrid.spawn);

  return {
    width,
    height,
    cells,
    spawns: {
      white: whiteSpawns,
      black: blackSpawns,
    },
    navGrid,
    reachability,
  };
}

/**
 * 指定座標を中心に円形範囲の paintable セルを自チーム色で塗る。
 * 色が変化したセル数を返す。
 */
export function paintCircle(
  arena: ArenaMap,
  cx: number,
  cz: number,
  radius: number,
  team: TeamId,
): number {
  if (!Number.isFinite(cx) || !Number.isFinite(cz) || radius < 0) {
    return 0;
  }
  const owner = teamToPaint(team);
  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(arena.width - 1, Math.ceil(cx + radius));
  const minZ = Math.max(0, Math.floor(cz - radius));
  const maxZ = Math.min(arena.height - 1, Math.ceil(cz + radius));
  const radiusSq = radius * radius;
  let changed = 0;

  for (let z = minZ; z <= maxZ; z++) {
    const dz = z - cz;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      if (dx * dx + dz * dz > radiusSq + 1e-9) continue;
      const cell = arena.cells[z * arena.width + x];
      if (!cell?.paintable) continue;
      if (cell.paint !== owner) {
        cell.paint = owner;
        changed += 1;
      }
    }
  }
  return changed;
}

/**
 * アリーナ全体の塗装セル数・塗り率を集計する。
 */
export function getPaintStats(arena: ArenaMap): PaintStats {
  let paintableTotal = 0;
  let whiteCount = 0;
  let blackCount = 0;
  let neutralCount = 0;

  for (const cell of arena.cells) {
    if (!cell.paintable) continue;
    paintableTotal += 1;
    if (cell.paint === 1) {
      whiteCount += 1;
    } else if (cell.paint === 2) {
      blackCount += 1;
    } else {
      neutralCount += 1;
    }
  }

  return {
    paintableTotal,
    whiteCount,
    blackCount,
    neutralCount,
    whiteRatio: paintableTotal > 0 ? whiteCount / paintableTotal : 0,
    blackRatio: paintableTotal > 0 ? blackCount / paintableTotal : 0,
  };
}
