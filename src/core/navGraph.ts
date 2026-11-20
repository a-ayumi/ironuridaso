import { SIM_CONFIG } from '../config/constants';

export type TileKind = 'grass' | 'path' | 'stone' | 'water';
export type PropKind = 'tree' | 'rock';

export interface GridPoint {
  readonly x: number;
  readonly z: number;
}

export interface NavCell {
  readonly x: number;
  readonly z: number;
  height: number;
  kind: TileKind;
  walkable: boolean;
  prop?: PropKind;
}

export interface NavGrid {
  readonly width: number;
  readonly height: number;
  readonly cells: NavCell[];
  readonly spawn: GridPoint;
}

export interface ReachabilityReport {
  readonly totalWalkable: number;
  readonly reachable: number;
  readonly reachableRatio: number;
  readonly flatCutCount: number;
  readonly flatCutCells: GridPoint[];
}

export function cellIndex(
  grid: Pick<NavGrid, 'width'>,
  x: number,
  z: number,
): number {
  return z * grid.width + x;
}

export function getCell(
  grid: NavGrid,
  x: number,
  z: number,
): NavCell | undefined {
  if (x < 0 || z < 0 || x >= grid.width || z >= grid.height) {
    return undefined;
  }
  return grid.cells[cellIndex(grid, x, z)];
}

/**
 * 12x12 のオリジナル箱庭見本マップを生成する。
 * 小さな池・小道・段差丘・木/岩を配置しつつ、すべての平地が到達可能になるよう構築する。
 */
export function createDemoGrid(width: number, height: number): NavGrid {
  const cells: NavCell[] = [];
  for (let z = 0; z < height; z++) {
    for (let x = 0; x < width; x++) {
      cells.push({
        x,
        z,
        height: 1,
        kind: 'grass',
        walkable: true,
      });
    }
  }

  const setTile = (
    x: number,
    z: number,
    patch: Partial<Pick<NavCell, 'height' | 'kind' | 'walkable' | 'prop'>>,
  ) => {
    const idx = z * width + x;
    const cell = cells[idx];
    if (!cell) return;
    if (patch.height !== undefined) cell.height = patch.height;
    if (patch.kind !== undefined) cell.kind = patch.kind;
    if (patch.walkable !== undefined) cell.walkable = patch.walkable;
    if (patch.prop !== undefined) cell.prop = patch.prop;
  };

  // 右奥の小さな池（1枚水面で描画できるよう連続領域にする）
  for (let z = 1; z <= 3; z++) {
    for (let x = 8; x <= 10; x++) {
      setTile(x, z, { height: 0, kind: 'water', walkable: false });
    }
  }

  // 左奥の段差丘（高さ 2：のぼり 1 で到達可能）
  for (let z = 1; z <= 3; z++) {
    for (let x = 1; x <= 3; x++) {
      setTile(x, z, { height: 2, kind: 'stone', walkable: true });
    }
  }
  setTile(1, 1, { prop: 'rock', walkable: false });

  // 十字の小道（歩きやすい中央動線）
  for (let x = 2; x <= 9; x++) {
    setTile(x, 6, { height: 1, kind: 'path', walkable: true });
  }
  for (let z = 3; z <= 9; z++) {
    setTile(5, z, { height: 1, kind: 'path', walkable: true });
  }

  // 木と岩のプロップ（歩行セルを分断しない位置に配置）
  const treeSpots: readonly GridPoint[] = [
    { x: 0, z: 0 },
    { x: 5, z: 0 },
    { x: 11, z: 4 },
    { x: 1, z: 9 },
    { x: 9, z: 9 },
    { x: 10, z: 10 },
  ];
  for (const pos of treeSpots) {
    setTile(pos.x, pos.z, { prop: 'tree', walkable: false });
  }

  const rockSpots: readonly GridPoint[] = [
    { x: 7, z: 8 },
    { x: 3, z: 10 },
  ];
  for (const pos of rockSpots) {
    setTile(pos.x, pos.z, { kind: 'stone', prop: 'rock', walkable: false });
  }

  return {
    width,
    height,
    cells,
    spawn: { x: 5, z: 6 },
  };
}

/**
 * のぼり（maxClimb）とおり（maxDrop）を分けて通行可能かを判定する。
 */
export function canStep(
  fromCell: NavCell,
  toCell: NavCell,
  maxClimb = SIM_CONFIG.maxClimb,
  maxDrop = SIM_CONFIG.maxDrop,
): boolean {
  if (!toCell.walkable) return false;
  const delta = toCell.height - fromCell.height;
  if (delta > 0) {
    return delta <= maxClimb;
  }
  return -delta <= maxDrop;
}

function getNeighbors(grid: NavGrid, cell: NavCell): NavCell[] {
  const dirs: readonly GridPoint[] = [
    { x: 1, z: 0 },
    { x: -1, z: 0 },
    { x: 0, z: 1 },
    { x: 0, z: -1 },
  ];
  const out: NavCell[] = [];
  for (const d of dirs) {
    const next = getCell(grid, cell.x + d.x, cell.z + d.z);
    if (next && canStep(cell, next)) {
      out.push(next);
    }
  }
  return out;
}

/**
 * A* による最短経路探索。小道（path）を優先する重み付けを行う。
 */
export function findPath(
  grid: NavGrid,
  start: GridPoint,
  goal: GridPoint,
): GridPoint[] {
  const startCell = getCell(grid, start.x, start.z);
  const goalCell = getCell(grid, goal.x, goal.z);
  if (!startCell || !goalCell || !startCell.walkable || !goalCell.walkable) {
    return [];
  }
  if (start.x === goal.x && start.z === goal.z) {
    return [{ x: goal.x, z: goal.z }];
  }

  const key = (x: number, z: number) => `${x},${z}`;
  const startKey = key(start.x, start.z);
  const goalKey = key(goal.x, goal.z);

  const open = new Set<string>([startKey]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[startKey, 0]]);
  const fScore = new Map<string, number>([
    [startKey, Math.abs(goal.x - start.x) + Math.abs(goal.z - start.z)],
  ]);

  const parseKey = (k: string): GridPoint => {
    const [sx, sz] = k.split(',');
    return { x: Number(sx), z: Number(sz) };
  };

  while (open.size > 0) {
    let bestKey: string | null = null;
    let bestF = Number.POSITIVE_INFINITY;
    for (const k of open) {
      const score = fScore.get(k) ?? Number.POSITIVE_INFINITY;
      if (score < bestF) {
        bestF = score;
        bestKey = k;
      }
    }
    if (!bestKey) break;

    if (bestKey === goalKey) {
      const path: GridPoint[] = [];
      let cur: string | undefined = bestKey;
      while (cur && cur !== startKey) {
        path.push(parseKey(cur));
        cur = cameFrom.get(cur);
      }
      path.reverse();
      return path;
    }

    open.delete(bestKey);
    const curPt = parseKey(bestKey);
    const curCell = getCell(grid, curPt.x, curPt.z);
    if (!curCell) continue;

    for (const nb of getNeighbors(grid, curCell)) {
      const nbKey = key(nb.x, nb.z);
      const stepCost = nb.kind === 'path' ? 0.9 : 1.0;
      const tentativeG =
        (gScore.get(bestKey) ?? Number.POSITIVE_INFINITY) + stepCost;
      if (tentativeG < (gScore.get(nbKey) ?? Number.POSITIVE_INFINITY)) {
        cameFrom.set(nbKey, bestKey);
        gScore.set(nbKey, tentativeG);
        const h = Math.abs(goal.x - nb.x) + Math.abs(goal.z - nb.z);
        fScore.set(nbKey, tentativeG + h);
        open.add(nbKey);
      }
    }
  }

  return [];
}

/**
 * 原点（通常はスポーン地点）から BFS で到達可能なセル割合を算出し、
 * 「歩行可能に設定されているのに到達できない升目（flatCut）」を検出する。
 */
export function analyzeReachability(
  grid: NavGrid,
  origin: GridPoint = grid.spawn,
): ReachabilityReport {
  const start = getCell(grid, origin.x, origin.z);
  const visited = new Set<number>();
  const queue: NavCell[] = [];

  if (start?.walkable) {
    const idx = cellIndex(grid, start.x, start.z);
    visited.add(idx);
    queue.push(start);
  }

  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur) continue;
    for (const nb of getNeighbors(grid, cur)) {
      const idx = cellIndex(grid, nb.x, nb.z);
      if (!visited.has(idx)) {
        visited.add(idx);
        queue.push(nb);
      }
    }
  }

  let totalWalkable = 0;
  let reachable = 0;
  const flatCutCells: GridPoint[] = [];

  for (const cell of grid.cells) {
    if (!cell.walkable) continue;
    totalWalkable++;
    const idx = cellIndex(grid, cell.x, cell.z);
    if (visited.has(idx)) {
      reachable++;
    } else {
      flatCutCells.push({ x: cell.x, z: cell.z });
    }
  }

  return {
    totalWalkable,
    reachable,
    reachableRatio: totalWalkable === 0 ? 1 : reachable / totalWalkable,
    flatCutCount: flatCutCells.length,
    flatCutCells,
  };
}
