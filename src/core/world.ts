import {
  type QualityLevel,
  SIM_CONFIG,
  WORLD_CONFIG,
} from '../config/constants';
import {
  analyzeReachability,
  createDemoGrid,
  findPath,
  type GridPoint,
  getCell,
  type NavGrid,
  type ReachabilityReport,
} from './navGraph';
import { createRng, type Prng } from './prng';
import { parseSaveData, type SaveData } from './saveSchema';
import {
  ACTOR_AI_DEFINITION,
  type ActorAiEvent,
  type ActorAiState,
  GAME_SCENE_DEFINITION,
  type SceneEvent,
  type SceneState,
  StateGraph,
} from './stateMachine';

export interface CollectibleItem {
  readonly id: number;
  readonly x: number;
  readonly z: number;
}

export interface ActorStateSnapshot {
  x: number;
  z: number;
  yaw: number;
  energy: number;
  state: ActorAiState;
  height: number;
}

export interface WorldMetrics {
  readonly seed: number;
  readonly elapsedSec: number;
  readonly stepCount: number;
  readonly collected: number;
  readonly stuckRecoveries: number;
  readonly reachableRatio: number;
  readonly flatCutCount: number;
  readonly sceneState: SceneState;
  readonly actorState: ActorAiState;
  readonly actorPos: { readonly x: number; readonly z: number };
  readonly actorEnergy: number;
  readonly itemCount: number;
  readonly quality: QualityLevel;
}

/**
 * 描画エンジン・DOMに依存しない純粋TypeScriptのシミュレーション核。
 * 固定歩幅 fixedDt（1/30秒）でサブステップ実行し、通常実行と早送りの結果を一致させる。
 */
export class GameWorld {
  seed: number;
  quality: QualityLevel;
  rng: Prng;
  grid: NavGrid;
  reachability: ReachabilityReport;
  readonly sceneGraph: StateGraph<SceneState, SceneEvent>;
  readonly actorGraph: StateGraph<ActorAiState, ActorAiEvent>;

  actor: {
    x: number;
    z: number;
    yaw: number;
    energy: number;
    restTimer: number;
    stuckTimer: number;
    lastProgressPos: { x: number; z: number };
  };

  items: CollectibleItem[] = [];
  nextItemId = 1;
  respawnTimer = 0;
  currentPath: GridPoint[] = [];
  targetItemId: number | null = null;
  elapsedSec = 0;
  stepCount = 0;
  collected = 0;
  stuckRecoveries = 0;
  private substepAccumulator = 0;

  constructor(
    seed: number = SIM_CONFIG.defaultSeed,
    quality: QualityLevel = 'high',
  ) {
    this.seed = seed >>> 0;
    this.quality = quality;
    this.rng = createRng(this.seed);
    this.grid = createDemoGrid(WORLD_CONFIG.gridWidth, WORLD_CONFIG.gridHeight);
    this.reachability = analyzeReachability(this.grid, this.grid.spawn);
    this.sceneGraph = new StateGraph(GAME_SCENE_DEFINITION);
    this.actorGraph = new StateGraph(ACTOR_AI_DEFINITION);
    this.actor = this.createInitialActor();
    this.reset(this.seed, this.quality);
  }

  private createInitialActor() {
    return {
      x: this.grid.spawn.x,
      z: this.grid.spawn.z,
      yaw: 0,
      energy: 100,
      restTimer: 0,
      stuckTimer: 0,
      lastProgressPos: { x: this.grid.spawn.x, z: this.grid.spawn.z },
    };
  }

  reset(seed: number = this.seed, quality: QualityLevel = this.quality): void {
    this.seed = seed >>> 0;
    this.quality = quality;
    this.rng = createRng(this.seed);
    this.grid = createDemoGrid(WORLD_CONFIG.gridWidth, WORLD_CONFIG.gridHeight);
    this.reachability = analyzeReachability(this.grid, this.grid.spawn);

    this.sceneGraph.reset();
    this.sceneGraph.send('READY');
    this.actorGraph.reset();

    this.actor = this.createInitialActor();
    this.items = [];
    this.nextItemId = 1;
    this.respawnTimer = 0;
    this.currentPath = [];
    this.targetItemId = null;
    this.elapsedSec = 0;
    this.stepCount = 0;
    this.collected = 0;
    this.stuckRecoveries = 0;
    this.substepAccumulator = 0;

    for (let i = 0; i < SIM_CONFIG.initialItemCount; i++) {
      this.spawnItem();
    }
  }

  start(): boolean {
    return this.sceneGraph.send('START');
  }

  pause(): boolean {
    return this.sceneGraph.send('PAUSE');
  }

  resume(): boolean {
    return this.sceneGraph.send('RESUME');
  }

  setQuality(quality: QualityLevel): void {
    this.quality = quality;
  }

  /**
   * 外部から渡された任意の dt を fixedDt（1/30秒）単位に分割して進める。
   */
  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (this.sceneGraph.getState() !== 'playing') return;

    this.substepAccumulator += dt;
    const step = WORLD_CONFIG.fixedDt;
    while (this.substepAccumulator + 1e-9 >= step) {
      this.substepAccumulator -= step;
      if (this.sceneGraph.getState() !== 'playing') break;
      this.stepFixed(step);
    }
  }

  /**
   * テスト・検証用の同期早送り。描画なしで指定秒数分を fixedDt 刻みで進行させる。
   */
  fastForward(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    this.update(seconds);
  }

  private stepFixed(dt: number): void {
    this.stepCount += 1;
    this.elapsedSec = this.stepCount * WORLD_CONFIG.fixedDt;

    if (this.items.length < SIM_CONFIG.maxItemCount) {
      this.respawnTimer += dt;
      if (this.respawnTimer >= SIM_CONFIG.itemRespawnSec) {
        this.respawnTimer -= SIM_CONFIG.itemRespawnSec;
        this.spawnItem();
      }
    } else {
      this.respawnTimer = 0;
    }

    const aiState = this.actorGraph.getState();

    if (aiState === 'rest') {
      this.actor.restTimer += dt;
      this.actor.energy = Math.min(
        100,
        this.actor.energy + (100 / SIM_CONFIG.restDurationSec) * dt,
      );
      if (this.actor.restTimer >= SIM_CONFIG.restDurationSec) {
        this.actor.energy = 100;
        this.actor.restTimer = 0;
        this.actorGraph.send('RECOVERED');
      }
      return;
    }

    if (aiState === 'stuck') {
      this.actorGraph.send('RECOVER_STEP');
      return;
    }

    if (aiState === 'recover') {
      this.actor.x = Math.round(this.actor.x);
      this.actor.z = Math.round(this.actor.z);
      this.actor.stuckTimer = 0;
      this.actor.lastProgressPos = { x: this.actor.x, z: this.actor.z };
      this.currentPath = [];
      this.targetItemId = null;
      this.stuckRecoveries += 1;
      this.actorGraph.send('CLEARED');
      return;
    }

    if (aiState === 'idle') {
      this.decideNextAction();
      return;
    }

    // forage または roam 状態での移動・収集処理
    this.actor.energy = Math.max(
      0,
      this.actor.energy - SIM_CONFIG.energyDrainPerSec * dt,
    );
    if (this.actor.energy <= 15) {
      this.currentPath = [];
      this.targetItemId = null;
      this.actor.restTimer = 0;
      this.actorGraph.send('LOW_ENERGY');
      return;
    }

    this.moveAlongPath(dt);

    if (this.actorGraph.getState() === 'forage') {
      const target = this.items.find((item) => item.id === this.targetItemId);
      if (!target) {
        this.actorGraph.send('BLOCKED');
        return;
      }
      const dist = Math.hypot(target.x - this.actor.x, target.z - this.actor.z);
      if (dist <= SIM_CONFIG.collectRadius) {
        this.items = this.items.filter((item) => item.id !== target.id);
        this.collected += 1;
        this.targetItemId = null;
        this.currentPath = [];
        this.actor.stuckTimer = 0;
        this.actorGraph.send('COLLECTED');
        return;
      }
      if (this.currentPath.length === 0) {
        // 経路終点に着いたがまだ範囲外だった場合は再探索またはスタック処理へ
        const curCell = {
          x: Math.round(this.actor.x),
          z: Math.round(this.actor.z),
        };
        const retry = findPath(this.grid, curCell, {
          x: target.x,
          z: target.z,
        });
        if (retry.length > 0) {
          this.currentPath = retry;
        } else {
          this.actorGraph.send('BLOCKED');
        }
      }
    } else if (this.actorGraph.getState() === 'roam') {
      if (this.items.length > 0 && this.actor.energy > 25) {
        const nearest = this.findNearestReachableItem();
        if (nearest) {
          this.targetItemId = nearest.item.id;
          this.currentPath = nearest.path;
          this.actorGraph.send('FOUND_ITEM');
          return;
        }
      }
      if (this.currentPath.length === 0) {
        this.actorGraph.send('ARRIVED');
      }
    }
  }

  private decideNextAction(): void {
    if (this.actor.energy <= 20) {
      this.actor.restTimer = 0;
      this.actorGraph.send('LOW_ENERGY');
      return;
    }

    const nearest = this.findNearestReachableItem();
    if (nearest) {
      this.targetItemId = nearest.item.id;
      this.currentPath = nearest.path;
      this.actor.stuckTimer = 0;
      this.actor.lastProgressPos = { x: this.actor.x, z: this.actor.z };
      this.actorGraph.send('FOUND_ITEM');
      return;
    }

    const walkable = this.grid.cells.filter((c) => c.walkable);
    if (walkable.length === 0) return;
    const curPt = { x: Math.round(this.actor.x), z: Math.round(this.actor.z) };
    const picked = walkable[this.rng.int(0, walkable.length - 1)];
    if (!picked) return;
    const patrolPath = findPath(this.grid, curPt, { x: picked.x, z: picked.z });
    if (patrolPath.length > 0) {
      this.targetItemId = null;
      this.currentPath = patrolPath;
      this.actor.stuckTimer = 0;
      this.actor.lastProgressPos = { x: this.actor.x, z: this.actor.z };
      this.actorGraph.send('PATROL');
    }
  }

  private findNearestReachableItem(): {
    item: CollectibleItem;
    path: GridPoint[];
  } | null {
    const start = { x: Math.round(this.actor.x), z: Math.round(this.actor.z) };
    let best: { item: CollectibleItem; path: GridPoint[] } | null = null;
    for (const item of this.items) {
      const path = findPath(this.grid, start, { x: item.x, z: item.z });
      if (path.length === 0) continue;
      if (!best || path.length < best.path.length) {
        best = { item, path };
      }
    }
    return best;
  }

  private moveAlongPath(dt: number): void {
    const nextPt = this.currentPath[0];
    if (!nextPt) return;

    const dx = nextPt.x - this.actor.x;
    const dz = nextPt.z - this.actor.z;
    const dist = Math.hypot(dx, dz);
    const maxStep = SIM_CONFIG.actorSpeed * dt;

    if (dist <= Math.max(maxStep, SIM_CONFIG.waypointRadius * 0.5)) {
      this.actor.x = nextPt.x;
      this.actor.z = nextPt.z;
      this.currentPath.shift();
    } else {
      const nx = dx / dist;
      const nz = dz / dist;
      this.actor.x += nx * maxStep;
      this.actor.z += nz * maxStep;
      this.actor.yaw = Math.atan2(nx, nz);
    }

    const moved = Math.hypot(
      this.actor.x - this.actor.lastProgressPos.x,
      this.actor.z - this.actor.lastProgressPos.z,
    );
    if (moved >= 0.05) {
      this.actor.stuckTimer = 0;
      this.actor.lastProgressPos = { x: this.actor.x, z: this.actor.z };
    } else {
      this.actor.stuckTimer += dt;
      if (this.actor.stuckTimer >= SIM_CONFIG.stuckLimitSec) {
        this.actorGraph.send('BLOCKED');
      }
    }
  }

  private spawnItem(): void {
    const curX = Math.round(this.actor.x);
    const curZ = Math.round(this.actor.z);
    const occupied = new Set(this.items.map((item) => `${item.x},${item.z}`));
    occupied.add(`${curX},${curZ}`);

    const candidates = this.grid.cells.filter(
      (cell) => cell.walkable && !occupied.has(`${cell.x},${cell.z}`),
    );
    if (candidates.length === 0) return;

    const chosen = candidates[this.rng.int(0, candidates.length - 1)];
    if (!chosen) return;

    this.items.push({
      id: this.nextItemId++,
      x: chosen.x,
      z: chosen.z,
    });
  }

  getActorSnapshot(): ActorStateSnapshot {
    const cell = getCell(
      this.grid,
      Math.round(this.actor.x),
      Math.round(this.actor.z),
    );
    return {
      x: this.actor.x,
      z: this.actor.z,
      yaw: this.actor.yaw,
      energy: this.actor.energy,
      state: this.actorGraph.getState(),
      height: cell ? cell.height : 1,
    };
  }

  getMetrics(): WorldMetrics {
    return {
      seed: this.seed,
      elapsedSec: Number(this.elapsedSec.toFixed(4)),
      stepCount: this.stepCount,
      collected: this.collected,
      stuckRecoveries: this.stuckRecoveries,
      reachableRatio: this.reachability.reachableRatio,
      flatCutCount: this.reachability.flatCutCount,
      sceneState: this.sceneGraph.getState(),
      actorState: this.actorGraph.getState(),
      actorPos: {
        x: Number(this.actor.x.toFixed(4)),
        z: Number(this.actor.z.toFixed(4)),
      },
      actorEnergy: Number(this.actor.energy.toFixed(2)),
      itemCount: this.items.length,
      quality: this.quality,
    };
  }

  toSaveData(): SaveData {
    const currentScene = this.sceneGraph.getState();
    const saveScene = currentScene === 'boot' ? 'title' : currentScene;
    return {
      version: 1,
      seed: this.seed,
      rngState: this.rng.getState(),
      elapsedSec: this.elapsedSec,
      quality: this.quality,
      scene: saveScene,
      collected: this.collected,
      stuckRecoveries: this.stuckRecoveries,
      actor: {
        x: this.actor.x,
        z: this.actor.z,
        state: this.actorGraph.getState(),
        energy: this.actor.energy,
        restTimer: this.actor.restTimer,
      },
      items: this.items.map((item) => ({
        id: item.id,
        x: item.x,
        z: item.z,
      })),
      nextItemId: this.nextItemId,
      respawnTimer: this.respawnTimer,
    };
  }

  loadSaveData(raw: unknown): { ok: true } | { ok: false; error: string } {
    const parsed = parseSaveData(raw);
    if (!parsed.ok) {
      return parsed;
    }
    const data = parsed.data;
    this.reset(data.seed, data.quality);
    this.rng.setState(data.rngState);
    this.elapsedSec = data.elapsedSec;
    this.stepCount = Math.round(data.elapsedSec / WORLD_CONFIG.fixedDt);
    this.substepAccumulator = 0;
    this.collected = data.collected;
    this.stuckRecoveries = data.stuckRecoveries;
    this.actor.x = data.actor.x;
    this.actor.z = data.actor.z;
    this.actor.energy = data.actor.energy;
    this.actor.restTimer = data.actor.restTimer;
    this.actor.lastProgressPos = { x: data.actor.x, z: data.actor.z };
    this.actor.stuckTimer = 0;
    this.items = data.items.map((item) => ({ ...item }));
    this.nextItemId = data.nextItemId;
    this.respawnTimer = data.respawnTimer;
    this.currentPath = [];
    this.targetItemId = null;

    this.sceneGraph.setStateUnsafe(data.scene);
    this.actorGraph.setStateUnsafe(data.actor.state);
    return { ok: true };
  }
}
