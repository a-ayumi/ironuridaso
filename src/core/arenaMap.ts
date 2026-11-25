import {
  type BattleMode,
  STAGE_PRESETS,
  type StageId,
  type TeamId,
} from '../config/constants';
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
  readonly stageId: StageId;
  readonly battleMode: BattleMode;
  readonly goalPoint: GridPoint | null;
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

interface ArenaBuilderContext {
  readonly width: number;
  readonly height: number;
  readonly cells: ArenaCell[];
  patchCell: (
    x: number,
    z: number,
    patch: Partial<
      Pick<
        ArenaCell,
        'height' | 'walkable' | 'paintable' | 'paint' | 'spawnTeam'
      >
    >,
  ) => void;
  patchSymmetric: (
    x: number,
    z: number,
    patch: Partial<Pick<ArenaCell, 'height' | 'walkable' | 'paintable'>>,
  ) => void;
}

function createBuilderContext(
  width: number,
  height: number,
): ArenaBuilderContext {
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

  const patchCell: ArenaBuilderContext['patchCell'] = (x, z, patch) => {
    if (x < 0 || z < 0 || x >= width || z >= height) return;
    const cell = cells[z * width + x];
    if (!cell) return;
    if (patch.height !== undefined) cell.height = patch.height;
    if (patch.walkable !== undefined) cell.walkable = patch.walkable;
    if (patch.paintable !== undefined) cell.paintable = patch.paintable;
    if (patch.paint !== undefined) cell.paint = patch.paint;
    if (patch.spawnTeam !== undefined) cell.spawnTeam = patch.spawnTeam;
  };

  const patchSymmetric: ArenaBuilderContext['patchSymmetric'] = (
    x,
    z,
    patch,
  ) => {
    patchCell(x, z, patch);
    patchCell(width - 1 - x, height - 1 - z, patch);
  };

  return { width, height, cells, patchCell, patchSymmetric };
}

function finalizeArena(
  ctx: ArenaBuilderContext,
  stageId: StageId,
  battleMode: BattleMode,
  goalPoint: GridPoint | null,
): ArenaMap {
  const { width, height, cells, patchCell } = ctx;

  // スポーン領域: white=(1..2, H-3..H-2), black=(W-3..W-2, 1..2)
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
    stageId,
    battleMode,
    goalPoint,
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

function buildSmallLayout(ctx: ArenaBuilderContext): void {
  const { width, height, patchCell, patchSymmetric } = ctx;
  const cxStart = Math.max(0, Math.floor(width / 2) - 2);
  const cxEnd = Math.min(width - 1, Math.floor(width / 2) + 1);
  const czStart = Math.max(0, Math.floor(height / 2) - 2);
  const czEnd = Math.min(height - 1, Math.floor(height / 2) + 1);
  for (let z = czStart; z <= czEnd; z++) {
    for (let x = cxStart; x <= cxEnd; x++) {
      patchCell(x, z, { height: 2, walkable: true, paintable: true });
    }
  }

  const midA = Math.floor(width / 2) - 1;
  const midB = Math.floor(width / 2);
  patchSymmetric(midA, czStart - 1, { height: 1.5 });
  patchSymmetric(midB, czStart - 1, { height: 1.5 });
  patchSymmetric(cxStart - 1, midA, { height: 1.5 });
  patchSymmetric(cxStart - 1, midB, { height: 1.5 });

  if (width >= 16 && height >= 16) {
    patchSymmetric(2, 7, { height: 2 });
    patchSymmetric(2, 8, { height: 2 });
    patchSymmetric(3, 7, { height: 1.5 });
    patchSymmetric(3, 8, { height: 1.5 });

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

function buildBridgeLayout(ctx: ArenaBuilderContext): void {
  const { patchCell, patchSymmetric } = ctx;
  // 中央を横切る狭い橋＆高台（7..10, 7..10）
  for (let z = 7; z <= 10; z++) {
    for (let x = 7; x <= 10; x++) {
      patchCell(x, z, { height: 2, walkable: true, paintable: true });
    }
  }
  // 橋への 4 方向アプローチスロープ（height=1.5）
  patchSymmetric(8, 6, { height: 1.5 });
  patchSymmetric(9, 6, { height: 1.5 });
  patchSymmetric(6, 8, { height: 1.5 });
  patchSymmetric(6, 9, { height: 1.5 });

  // 左右の小さな回り道スロープ高台
  patchSymmetric(1, 8, { height: 1.5 });
  patchSymmetric(2, 8, { height: 1.5 });
  patchSymmetric(1, 9, { height: 2 });
  patchSymmetric(2, 9, { height: 2 });

  // 中央ラインを仕切る点対称の橋脚遮蔽壁（中央橋と左右迂回路を明確化）
  const bridgeHalfWalls: readonly GridPoint[] = [
    { x: 3, z: 8 },
    { x: 4, z: 8 },
    { x: 5, z: 8 },
    { x: 5, z: 9 },
    { x: 4, z: 13 },
    { x: 5, z: 13 },
    { x: 3, z: 4 },
    { x: 10, z: 4 },
  ];
  for (const wall of bridgeHalfWalls) {
    patchSymmetric(wall.x, wall.z, {
      height: 3,
      walkable: false,
      paintable: false,
    });
  }
}

function buildIslandsLayout(ctx: ArenaBuilderContext): void {
  const { patchCell, patchSymmetric } = ctx;
  // 4 つの高台島（height=2）
  for (let z = 3; z <= 6; z++) {
    for (let x = 3; x <= 6; x++) {
      patchSymmetric(x, z, { height: 2, walkable: true, paintable: true });
      patchSymmetric(19 - x, z, { height: 2, walkable: true, paintable: true });
    }
  }

  // 中央ハブ（height=1.5）と中心クラウン（height=2）
  for (let z = 8; z <= 11; z++) {
    for (let x = 8; x <= 11; x++) {
      patchCell(x, z, { height: 1.5, walkable: true, paintable: true });
    }
  }
  patchCell(9, 9, { height: 2 });
  patchCell(10, 9, { height: 2 });
  patchCell(9, 10, { height: 2 });
  patchCell(10, 10, { height: 2 });

  // 島同士と中央を結ぶスロープ通路（height=1.5）
  const islandSlopes: readonly GridPoint[] = [
    { x: 7, z: 5 },
    { x: 7, z: 6 },
    { x: 5, z: 7 },
    { x: 6, z: 7 },
    { x: 12, z: 5 },
    { x: 12, z: 6 },
    { x: 13, z: 7 },
    { x: 14, z: 7 },
    { x: 9, z: 4 },
    { x: 10, z: 4 },
    { x: 4, z: 9 },
    { x: 4, z: 10 },
  ];
  for (const pt of islandSlopes) {
    patchSymmetric(pt.x, pt.z, { height: 1.5 });
  }

  // 裏取り用遮蔽壁（walkable=false, paintable=false, height=3）
  const islandHalfWalls: readonly GridPoint[] = [
    { x: 8, z: 3 },
    { x: 8, z: 4 },
    { x: 3, z: 8 },
    { x: 4, z: 8 },
    { x: 7, z: 9 },
    { x: 6, z: 15 },
    { x: 7, z: 15 },
  ];
  for (const wall of islandHalfWalls) {
    patchSymmetric(wall.x, wall.z, {
      height: 3,
      walkable: false,
      paintable: false,
    });
  }
}

function buildLargeLayout(ctx: ArenaBuilderContext): void {
  const { width, height, patchCell, patchSymmetric } = ctx;
  const cxStart = Math.floor(width / 2) - 3;
  const cxEnd = Math.floor(width / 2) + 2;
  const czStart = Math.floor(height / 2) - 3;
  const czEnd = Math.floor(height / 2) + 2;
  for (let z = czStart; z <= czEnd; z++) {
    for (let x = cxStart; x <= cxEnd; x++) {
      patchCell(x, z, { height: 2, walkable: true, paintable: true });
    }
  }

  const midA = Math.floor(width / 2) - 1;
  const midB = Math.floor(width / 2);
  patchSymmetric(midA, czStart - 1, { height: 1.5 });
  patchSymmetric(midB, czStart - 1, { height: 1.5 });
  patchSymmetric(cxStart - 1, midA, { height: 1.5 });
  patchSymmetric(cxStart - 1, midB, { height: 1.5 });

  patchSymmetric(3, 11, { height: 2 });
  patchSymmetric(4, 11, { height: 2 });
  patchSymmetric(3, 12, { height: 2 });
  patchSymmetric(4, 12, { height: 2 });
  patchSymmetric(5, 11, { height: 1.5 });
  patchSymmetric(5, 12, { height: 1.5 });
  patchSymmetric(3, 10, { height: 1.5 });
  patchSymmetric(4, 10, { height: 1.5 });

  patchSymmetric(5, 4, { height: 1.5 });
  patchSymmetric(6, 4, { height: 1.5 });
  patchSymmetric(5, 5, { height: 1.5 });
  patchSymmetric(6, 5, { height: 1.5 });

  const largeHalfWalls: readonly GridPoint[] = [
    { x: 4, z: 18 },
    { x: 5, z: 18 },
    { x: 6, z: 18 },
    { x: 7, z: 7 },
    { x: 8, z: 7 },
    { x: 7, z: 8 },
    { x: 7, z: 15 },
    { x: 7, z: 16 },
    { x: 3, z: 15 },
    { x: 3, z: 16 },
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
}

function buildMazeLayout(ctx: ArenaBuilderContext): void {
  const { patchCell, patchSymmetric } = ctx;

  // 中央ゴール台座（9..10, 9..10 は height=2、周囲 1 周は height=1.5）
  for (let z = 8; z <= 11; z++) {
    for (let x = 8; x <= 11; x++) {
      patchCell(x, z, { height: 1.5, walkable: true, paintable: true });
    }
  }
  patchCell(9, 9, { height: 2 });
  patchCell(10, 9, { height: 2 });
  patchCell(9, 10, { height: 2 });
  patchCell(10, 10, { height: 2 });

  // ショートカット段差スロープ（height=1.5）
  patchSymmetric(3, 9, { height: 1.5 });
  patchSymmetric(3, 10, { height: 1.5 });
  patchSymmetric(9, 3, { height: 1.5 });
  patchSymmetric(10, 3, { height: 1.5 });

  // 点対称の迷路壁（h=3, walkable=false, paintable=false）。全通路 1〜2 マス幅で複数分岐を確保
  const mazeHalfWalls: readonly GridPoint[] = [
    // 中央ゴール室の風車型エントランス壁
    { x: 7, z: 7 },
    { x: 8, z: 7 },
    { x: 9, z: 7 },
    { x: 7, z: 8 },
    { x: 7, z: 9 },
    // スポーン前方の水平迷路壁
    { x: 3, z: 15 },
    { x: 4, z: 15 },
    { x: 5, z: 15 },
    { x: 6, z: 15 },
    { x: 7, z: 15 },
    // 西・東の縦通路バッフル
    { x: 4, z: 10 },
    { x: 4, z: 11 },
    { x: 4, z: 12 },
    { x: 4, z: 13 },
    // 内周バッフル
    { x: 6, z: 12 },
    { x: 6, z: 13 },
    { x: 7, z: 13 },
    { x: 8, z: 13 },
    { x: 9, z: 13 },
    // 外周コーナー分岐壁
    { x: 2, z: 4 },
    { x: 3, z: 4 },
    { x: 4, z: 4 },
    { x: 5, z: 4 },
    { x: 2, z: 6 },
    { x: 2, z: 7 },
    { x: 2, z: 8 },
    { x: 5, z: 6 },
    { x: 5, z: 7 },
    { x: 5, z: 8 },
    { x: 6, z: 8 },
    { x: 8, z: 2 },
    { x: 8, z: 3 },
    { x: 8, z: 4 },
    // 追加迷路バッフル（直線ショートカットを曲げて駆け引きを増やす）
    { x: 1, z: 12 },
    { x: 2, z: 12 },
    { x: 8, z: 16 },
    { x: 9, z: 16 },
    { x: 10, z: 16 },
  ];
  for (const wall of mazeHalfWalls) {
    patchSymmetric(wall.x, wall.z, {
      height: 3,
      walkable: false,
      paintable: false,
    });
  }
}

/**
 * ステージプリセット（small / bridge / islands / large / maze）に応じた点対称アリーナを生成する。
 */
export function createArenaByStage(stageId: StageId): ArenaMap {
  const preset = STAGE_PRESETS[stageId];
  const ctx = createBuilderContext(preset.width, preset.height);

  switch (stageId) {
    case 'small':
      buildSmallLayout(ctx);
      return finalizeArena(ctx, stageId, preset.mode, null);
    case 'bridge':
      buildBridgeLayout(ctx);
      return finalizeArena(ctx, stageId, preset.mode, null);
    case 'islands':
      buildIslandsLayout(ctx);
      return finalizeArena(ctx, stageId, preset.mode, null);
    case 'large':
      buildLargeLayout(ctx);
      return finalizeArena(ctx, stageId, preset.mode, null);
    case 'maze':
      buildMazeLayout(ctx);
      return finalizeArena(ctx, stageId, preset.mode, { x: 9, z: 9 });
  }
}

/**
 * 互換 API: 幅・高さ指定で標準対称アリーナ（16x16 / 24x24）を生成する。
 */
export function createSymmetricArena(width: number, height: number): ArenaMap {
  if (width >= 24 && height >= 24) {
    const ctx = createBuilderContext(width, height);
    buildLargeLayout(ctx);
    return finalizeArena(ctx, 'large', 'turf', null);
  }
  const ctx = createBuilderContext(width, height);
  buildSmallLayout(ctx);
  return finalizeArena(ctx, 'small', 'turf', null);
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
