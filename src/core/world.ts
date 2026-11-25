import {
  BATTLE_CONFIG,
  type ControlMode,
  DEFAULT_STAGE_ID,
  type QualityLevel,
  SAVE_VERSION,
  STAGE_PRESETS,
  type StageId,
  type TeamId,
  WORLD_CONFIG,
} from '../config/constants';
import {
  type ArenaMap,
  createArenaByStage,
  getArenaCell,
  getPaintStats,
  paintCircle,
  teamToPaint,
} from './arenaMap';
import {
  type AgentProfile,
  type AiUnitView,
  createDefaultRoster,
  decideAiCommand,
  type UnitCommand,
} from './battleAi';
import { canStep, type GridPoint, getCell } from './navGraph';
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

export interface UnitSnapshot {
  readonly id: string;
  readonly name: string;
  readonly team: TeamId;
  readonly isPlayerSlot: boolean;
  readonly x: number;
  readonly z: number;
  readonly height: number;
  readonly yaw: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly ink: number;
  readonly maxInk: number;
  readonly swimming: boolean;
  readonly alive: boolean;
  readonly respawnTimer: number;
  readonly kills: number;
  readonly deaths: number;
  readonly paintedTiles: number;
  readonly onOwnInk: boolean;
  readonly onEnemyInk: boolean;
}

export interface ProjectileSnapshot {
  readonly id: number;
  readonly team: TeamId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface CommentaryEvent {
  readonly id: number;
  readonly timeSec: number;
  readonly text: string;
  readonly kind: 'start' | 'ko' | 'lead' | 'endgame' | 'finish';
}

export interface MatchResult {
  readonly winner: TeamId | 'draw';
  readonly whiteRatio: number;
  readonly blackRatio: number;
  readonly rewardPts: number;
  readonly playerKills: number;
  readonly playerDeaths: number;
  readonly playerPainted: number;
}

export interface WorldMetrics {
  readonly seed: number;
  readonly stageId: StageId;
  readonly gridWidth: number;
  readonly gridHeight: number;
  readonly matchDurationSec: number;
  readonly elapsedSec: number;
  readonly remainingSec: number;
  readonly stepCount: number;
  readonly sceneState: SceneState;
  readonly controlMode: ControlMode;
  readonly simSpeed: 1 | 2;
  readonly quality: QualityLevel;
  readonly reachableRatio: number;
  readonly flatCutCount: number;
  readonly whiteRatio: number;
  readonly blackRatio: number;
  readonly whiteCount: number;
  readonly blackCount: number;
  readonly totalKOs: number;
  readonly matchCount: number;
  readonly wins: number;
  readonly researchPts: number;
  readonly playerUnit: {
    readonly x: number;
    readonly z: number;
    readonly hp: number;
    readonly ink: number;
    readonly swimming: boolean;
    readonly alive: boolean;
    readonly kills: number;
    readonly deaths: number;
    readonly paintedTiles: number;
  };
  readonly matchResult: MatchResult | null;
}

interface InternalUnit {
  readonly id: string;
  readonly name: string;
  readonly team: TeamId;
  readonly isPlayerSlot: boolean;
  readonly profile: AgentProfile;
  readonly spawnPoint: GridPoint;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  ink: number;
  maxInk: number;
  swimming: boolean;
  alive: boolean;
  respawnTimer: number;
  fireCooldown: number;
  timeSinceDamage: number;
  kills: number;
  deaths: number;
  paintedTiles: number;
}

interface InternalProjectile {
  readonly id: number;
  readonly ownerId: string;
  readonly team: TeamId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  distTraveled: number;
  maxRange: number;
  damage: number;
  splashRadius: number;
}

const MAX_COMMENTARY_LOG = 24;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * 描画エンジン・DOMに依存しない純粋 TypeScript の 2 vs 2 陣取りバトル核。
 * 固定歩幅 fixedDt（1/30秒）でサブステップ実行し、通常実行と早送りの結果を完全一致させる。
 */
export class GameWorld {
  seed: number;
  quality: QualityLevel;
  stageId: StageId;
  controlMode: ControlMode = 'manual';
  simSpeed: 1 | 2 = 1;
  rng: Prng;
  readonly sceneGraph: StateGraph<SceneState, SceneEvent>;
  readonly actorGraph: StateGraph<ActorAiState, ActorAiEvent>;

  private arena: ArenaMap;
  private units: InternalUnit[] = [];
  private projectiles: InternalProjectile[] = [];
  private commentary: CommentaryEvent[] = [];
  private nextProjectileId = 1;
  private nextCommentaryId = 1;
  private paintVersion = 1;
  private elapsedSec = 0;
  private stepCount = 0;
  private substepAccumulator = 0;

  private matchCount = 0;
  private wins = 0;
  private researchPts = 0;
  private totalKOs = 0;
  private matchResult: MatchResult | null = null;
  private currentLeader: TeamId | null = null;
  private lastLeadEventSec = -10;
  private endgameAnnounced = false;

  private playerInput: UnitCommand = {
    moveX: 0,
    moveZ: 0,
    aimX: 8,
    aimZ: 8,
    fire: false,
    swim: false,
  };

  constructor(
    seed: number = BATTLE_CONFIG.defaultSeed,
    quality: QualityLevel = 'high',
    stageId: StageId = DEFAULT_STAGE_ID,
  ) {
    this.seed = seed >>> 0;
    this.quality = quality;
    this.stageId = stageId;
    this.rng = createRng(this.seed);
    this.arena = createArenaByStage(this.stageId);
    this.sceneGraph = new StateGraph(GAME_SCENE_DEFINITION);
    this.actorGraph = new StateGraph(ACTOR_AI_DEFINITION);
    this.reset(this.seed, this.quality, this.stageId);
  }

  /**
   * 進行実績（試合数・勝利数・研究PT・累計KO）を含めて完全に初期化する。
   */
  reset(
    seed: number = this.seed,
    quality: QualityLevel = this.quality,
    stageId: StageId = this.stageId,
  ): void {
    this.quality = quality;
    this.matchCount = 0;
    this.wins = 0;
    this.researchPts = 0;
    this.totalKOs = 0;
    this.resetMatch(seed, stageId);
  }

  /**
   * 累計実績を保持したままアリーナと試合状態を新しいシード・ステージで初期化する。
   */
  resetMatch(seed: number = this.seed, stageId: StageId = this.stageId): void {
    this.seed = seed >>> 0;
    this.stageId = stageId;
    this.rng = createRng(this.seed);
    this.arena = createArenaByStage(this.stageId);

    this.sceneGraph.reset();
    this.sceneGraph.send('READY');
    this.actorGraph.reset();

    const roster = createDefaultRoster();
    let whiteIdx = 0;
    let blackIdx = 0;
    this.units = roster.map((profile, idx) => {
      const spawns = this.arena.spawns[profile.team];
      const spawnIdx = profile.team === 'white' ? whiteIdx++ : blackIdx++;
      const spawnPoint = spawns[spawnIdx % spawns.length] ?? {
        x: 1,
        z: Math.max(0, this.arena.height - 2),
      };
      const initialYaw =
        profile.team === 'white' ? Math.atan2(1, -1) : Math.atan2(-1, 1);
      return {
        id: profile.id,
        name: profile.name,
        team: profile.team,
        isPlayerSlot: idx === 0,
        profile,
        spawnPoint,
        x: spawnPoint.x,
        z: spawnPoint.z,
        yaw: initialYaw,
        hp: BATTLE_CONFIG.maxHp,
        maxHp: BATTLE_CONFIG.maxHp,
        ink: BATTLE_CONFIG.maxInk,
        maxInk: BATTLE_CONFIG.maxInk,
        swimming: false,
        alive: true,
        respawnTimer: 0,
        fireCooldown: 0,
        timeSinceDamage: 10,
        kills: 0,
        deaths: 0,
        paintedTiles: 0,
      };
    });

    this.projectiles = [];
    this.commentary = [];
    this.nextProjectileId = 1;
    this.nextCommentaryId = 1;
    this.paintVersion += 1;
    this.elapsedSec = 0;
    this.stepCount = 0;
    this.substepAccumulator = 0;
    this.matchResult = null;
    this.currentLeader = null;
    this.lastLeadEventSec = -10;
    this.endgameAnnounced = false;
    this.playerInput = {
      moveX: 0,
      moveZ: 0,
      aimX: (this.arena.width - 1) * 0.5,
      aimZ: (this.arena.height - 1) * 0.5,
      fire: false,
      swim: false,
    };
  }

  /**
   * ステージを切り替えて新しい試合状態へ初期化する。
   */
  setStage(stageId: StageId): void {
    this.resetMatch(this.seed, stageId);
  }

  getStageId(): StageId {
    return this.stageId;
  }

  getMatchDurationSec(): number {
    return STAGE_PRESETS[this.stageId].durationSec;
  }

  private getMaxMatchSteps(): number {
    return Math.round(this.getMatchDurationSec() / WORLD_CONFIG.fixedDt);
  }

  start(): boolean {
    const changed = this.sceneGraph.send('START');
    if (changed && this.commentary.length === 0) {
      this.pushCommentary(
        'start',
        `試合開始！ ${this.getMatchDurationSec()}秒間の陣取りバトル！`,
      );
    }
    return changed;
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

  setControlMode(mode: ControlMode): void {
    this.controlMode = mode;
  }

  setSimSpeed(speed: 1 | 2): void {
    this.simSpeed = speed;
  }

  setPlayerInput(cmd: UnitCommand): void {
    this.playerInput = {
      moveX: Number.isFinite(cmd.moveX) ? cmd.moveX : 0,
      moveZ: Number.isFinite(cmd.moveZ) ? cmd.moveZ : 0,
      aimX: Number.isFinite(cmd.aimX) ? cmd.aimX : this.playerInput.aimX,
      aimZ: Number.isFinite(cmd.aimZ) ? cmd.aimZ : this.playerInput.aimZ,
      fire: Boolean(cmd.fire),
      swim: Boolean(cmd.swim),
    };
  }

  /**
   * 外部から渡された dt（simSpeed 適用）を fixedDt（1/30秒）単位に分割して進める。
   */
  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.advanceSimulation(dt * this.simSpeed);
  }

  /**
   * テスト・検証用の同期早送り。simSpeed に依存せず指定秒数分を fixedDt 刻みで進行させる。
   */
  fastForward(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    this.advanceSimulation(seconds);
  }

  private advanceSimulation(simSeconds: number): void {
    if (this.sceneGraph.getState() !== 'playing') return;
    this.substepAccumulator += simSeconds;
    const step = WORLD_CONFIG.fixedDt;
    while (this.substepAccumulator + 1e-9 >= step) {
      this.substepAccumulator -= step;
      if (this.sceneGraph.getState() !== 'playing') {
        this.substepAccumulator = 0;
        break;
      }
      this.stepFixed(step);
    }
    if (Math.abs(this.substepAccumulator) < 1e-9) {
      this.substepAccumulator = 0;
    }
  }

  private stepFixed(dt: number): void {
    this.stepCount += 1;
    this.elapsedSec = this.stepCount * WORLD_CONFIG.fixedDt;
    const remainingSec = Math.max(
      0,
      this.getMatchDurationSec() - this.elapsedSec,
    );

    if (!this.endgameAnnounced && remainingSec <= 15) {
      this.endgameAnnounced = true;
      this.pushCommentary('endgame', '残り15秒！ ラストスパート！');
    }

    // 1. 全ユニットのスナップショットを構築して AI コマンドを決定
    const unitViews: AiUnitView[] = this.units.map((u) => this.toAiView(u));
    const commands: UnitCommand[] = this.units.map((u, idx) => {
      if (u.isPlayerSlot && this.controlMode === 'manual') {
        return this.playerInput;
      }
      const view = unitViews[idx];
      if (!view) {
        return this.playerInput;
      }
      return decideAiCommand(
        this.arena,
        view,
        unitViews,
        remainingSec,
        this.rng,
      );
    });

    // 2. 各ユニットの移動・潜伏・インク回復・射撃を処理
    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      const cmd = commands[i];
      if (!unit || !cmd) continue;
      this.updateUnit(unit, cmd, dt);
    }

    // 3. 生存ユニット同士の軽い押し戻し（重なり防止）
    this.resolveUnitSeparation();

    // 4. インク弾の飛翔・軌跡塗装・着弾・命中判定を処理
    this.updateProjectiles(dt);

    // 5. リード逆転の実況ログ判定
    this.checkLeadChange();

    // 6. 規定試合時間到達で試合終了
    if (this.stepCount >= this.getMaxMatchSteps()) {
      this.finishMatch();
    }
  }

  private toAiView(unit: InternalUnit): AiUnitView {
    const surface = this.getUnitSurface(unit);
    return {
      id: unit.id,
      team: unit.team,
      x: unit.x,
      z: unit.z,
      hp: unit.hp,
      maxHp: unit.maxHp,
      ink: unit.ink,
      maxInk: unit.maxInk,
      swimming: unit.swimming,
      alive: unit.alive,
      onOwnInk: surface.onOwnInk,
      onEnemyInk: surface.onEnemyInk,
      profile: unit.profile,
    };
  }

  private getUnitSurface(unit: InternalUnit): {
    height: number;
    onOwnInk: boolean;
    onEnemyInk: boolean;
  } {
    const cell = getArenaCell(
      this.arena,
      Math.round(unit.x),
      Math.round(unit.z),
    );
    const ownPaint = teamToPaint(unit.team);
    const enemyPaint = ownPaint === 1 ? 2 : 1;
    return {
      height: cell ? cell.height : 1,
      onOwnInk: cell?.paint === ownPaint,
      onEnemyInk: cell?.paint === enemyPaint,
    };
  }

  private updateUnit(unit: InternalUnit, cmd: UnitCommand, dt: number): void {
    if (!unit.alive) {
      unit.respawnTimer = Math.max(0, unit.respawnTimer - dt);
      if (unit.respawnTimer <= 0) {
        unit.alive = true;
        unit.hp = unit.maxHp;
        unit.ink = unit.maxInk;
        unit.swimming = false;
        unit.fireCooldown = 0;
        unit.timeSinceDamage = 10;
        unit.x = unit.spawnPoint.x;
        unit.z = unit.spawnPoint.z;
        const painted = paintCircle(
          this.arena,
          unit.x,
          unit.z,
          0.85,
          unit.team,
        );
        if (painted > 0) {
          this.paintVersion += 1;
        }
      }
      return;
    }

    unit.fireCooldown = Math.max(0, unit.fireCooldown - dt);
    unit.timeSinceDamage += dt;

    const surfaceBefore = this.getUnitSurface(unit);
    unit.swimming = cmd.swim && surfaceBefore.onOwnInk;

    const mobility = unit.profile.stats.mobility;
    const baseSpeed = unit.swimming
      ? BATTLE_CONFIG.moveSpeedSwim
      : surfaceBefore.onEnemyInk
        ? BATTLE_CONFIG.moveSpeedEnemyInk
        : BATTLE_CONFIG.moveSpeedNormal;
    const speed = baseSpeed * mobility;

    // 移動入力の正規化と軸分離スライド移動
    let mx = cmd.moveX;
    let mz = cmd.moveZ;
    const mLen = Math.hypot(mx, mz);
    if (mLen > 1) {
      mx /= mLen;
      mz /= mLen;
    }

    if (mLen > 1e-4) {
      this.tryMoveAxis(unit, unit.x + mx * speed * dt, unit.z);
      this.tryMoveAxis(unit, unit.x, unit.z + mz * speed * dt);
      if (!cmd.fire) {
        unit.yaw = Math.atan2(mx, mz);
      }
    }

    // 移動後の足元を再評価して潜伏状態を確定
    const surfaceAfter = this.getUnitSurface(unit);
    unit.swimming = cmd.swim && surfaceAfter.onOwnInk;

    // 射撃処理
    const inkCost =
      BATTLE_CONFIG.inkCostPerShot /
      Math.max(0.5, unit.profile.stats.inkEfficiency);
    let firedThisStep = false;

    if (
      cmd.fire &&
      !unit.swimming &&
      unit.fireCooldown <= 0 &&
      unit.ink >= inkCost
    ) {
      this.fireProjectile(unit, cmd.aimX, cmd.aimZ, inkCost);
      firedThisStep = true;
    }

    // インクおよび体力回復
    if (unit.swimming) {
      unit.ink = Math.min(
        unit.maxInk,
        unit.ink + BATTLE_CONFIG.inkRegenSwim * dt,
      );
      unit.hp = Math.min(unit.maxHp, unit.hp + 18 * dt);
    } else {
      if (!firedThisStep) {
        unit.ink = Math.min(
          unit.maxInk,
          unit.ink + BATTLE_CONFIG.inkRegenStanding * dt,
        );
      }
      if (!surfaceAfter.onEnemyInk && unit.timeSinceDamage >= 2.2) {
        unit.hp = Math.min(unit.maxHp, unit.hp + 7 * dt);
      }
    }
  }

  private tryMoveAxis(unit: InternalUnit, nextX: number, nextZ: number): void {
    const clampedX = clamp(nextX, 0.15, this.arena.width - 1 - 0.15);
    const clampedZ = clamp(nextZ, 0.15, this.arena.height - 1 - 0.15);
    const fromCell = getCell(
      this.arena.navGrid,
      Math.round(unit.x),
      Math.round(unit.z),
    );
    const toCell = getCell(
      this.arena.navGrid,
      Math.round(clampedX),
      Math.round(clampedZ),
    );
    if (!toCell?.walkable) return;
    if (
      fromCell &&
      (fromCell.x !== toCell.x || fromCell.z !== toCell.z) &&
      !canStep(fromCell, toCell, BATTLE_CONFIG.maxClimb, BATTLE_CONFIG.maxDrop)
    ) {
      return;
    }
    unit.x = clampedX;
    unit.z = clampedZ;
  }

  private resolveUnitSeparation(): void {
    const minDist = 0.62;
    for (let i = 0; i < this.units.length; i++) {
      const a = this.units[i];
      if (!a?.alive) continue;
      for (let j = i + 1; j < this.units.length; j++) {
        const b = this.units[j];
        if (!b?.alive) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1e-4 && dist < minDist) {
          const push = (minDist - dist) * 0.35;
          const nx = dx / dist;
          const nz = dz / dist;
          this.tryMoveAxis(a, a.x - nx * push, a.z - nz * push);
          this.tryMoveAxis(b, b.x + nx * push, b.z + nz * push);
        }
      }
    }
  }

  private fireProjectile(
    unit: InternalUnit,
    aimX: number,
    aimZ: number,
    inkCost: number,
  ): void {
    unit.ink = Math.max(0, unit.ink - inkCost);
    unit.fireCooldown = BATTLE_CONFIG.fireCooldownSec;

    let dx = aimX - unit.x;
    let dz = aimZ - unit.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.08) {
      dx = Math.sin(unit.yaw);
      dz = Math.cos(unit.yaw);
    } else {
      dx /= dist;
      dz /= dist;
    }
    unit.yaw = Math.atan2(dx, dz);

    // ごくわずかな決定論的拡散を加えて自然な塗り広がりを作る
    const spread = (this.rng.next() - 0.5) * 0.11;
    const cosS = Math.cos(spread);
    const sinS = Math.sin(spread);
    const dirX = dx * cosS - dz * sinS;
    const dirZ = dx * sinS + dz * cosS;

    // 足元セルを塗って敵インクからの脱出性を確保
    const footChanged = paintCircle(
      this.arena,
      unit.x,
      unit.z,
      0.55,
      unit.team,
    );
    if (footChanged > 0) {
      unit.paintedTiles += footChanged;
      this.paintVersion += 1;
    }

    const paintPower = unit.profile.stats.paintPower;
    const rangeJitter = 0.88 + this.rng.next() * 0.22;
    const startCell = getArenaCell(
      this.arena,
      Math.round(unit.x),
      Math.round(unit.z),
    );

    this.projectiles.push({
      id: this.nextProjectileId++,
      ownerId: unit.id,
      team: unit.team,
      x: unit.x + dirX * 0.35,
      y: (startCell ? startCell.height : 1) * 0.5 + 0.45,
      z: unit.z + dirZ * 0.35,
      vx: dirX * BATTLE_CONFIG.shotSpeed,
      vz: dirZ * BATTLE_CONFIG.shotSpeed,
      distTraveled: 0,
      maxRange: BATTLE_CONFIG.shotRange * rangeJitter,
      damage: BATTLE_CONFIG.shotDamage * unit.profile.stats.combat,
      splashRadius: BATTLE_CONFIG.splashRadius * paintPower,
    });
  }

  private updateProjectiles(dt: number): void {
    const surviving: InternalProjectile[] = [];

    for (const proj of this.projectiles) {
      const prevX = proj.x;
      const prevZ = proj.z;
      const stepX = proj.vx * dt;
      const stepZ = proj.vz * dt;
      proj.x += stepX;
      proj.z += stepZ;
      proj.distTraveled += Math.hypot(stepX, stepZ);

      const gx = Math.round(proj.x);
      const gz = Math.round(proj.z);
      const cell = getArenaCell(this.arena, gx, gz);

      // アリーナ外へ出たら消滅
      if (!cell) {
        continue;
      }

      // 遮蔽壁に衝突したら直前位置へ飛沫塗装して消滅
      if (!cell.walkable) {
        this.applySplash(
          proj.ownerId,
          prevX,
          prevZ,
          proj.splashRadius * 0.75,
          proj.team,
        );
        continue;
      }

      // 放物線高度の更新
      const progress = clamp(
        proj.distTraveled / Math.max(0.1, proj.maxRange),
        0,
        1,
      );
      proj.y = cell.height * 0.5 + 0.3 + Math.sin(progress * Math.PI) * 0.65;

      // 飛翔中の直下マス塗装
      const ownPaint = teamToPaint(proj.team);
      if (cell.paintable && cell.paint !== ownPaint) {
        cell.paint = ownPaint;
        this.paintVersion += 1;
        const shooter = this.findUnit(proj.ownerId);
        if (shooter) {
          shooter.paintedTiles += 1;
        }
      }

      // 敵ユニットへの直撃判定
      let hitEnemy = false;
      for (const target of this.units) {
        if (!target.alive || target.team === proj.team) continue;
        const hitRadius = target.swimming ? 0.42 : 0.6;
        if (Math.hypot(target.x - proj.x, target.z - proj.z) <= hitRadius) {
          hitEnemy = true;
          this.applyHit(proj, target);
          break;
        }
      }
      if (hitEnemy) {
        continue;
      }

      // 射程到達で着弾スプラッシュ
      if (proj.distTraveled >= proj.maxRange) {
        this.applySplash(
          proj.ownerId,
          proj.x,
          proj.z,
          proj.splashRadius,
          proj.team,
        );
        continue;
      }

      surviving.push(proj);
    }

    this.projectiles = surviving;
  }

  private applySplash(
    ownerId: string,
    cx: number,
    cz: number,
    radius: number,
    team: TeamId,
  ): void {
    const changed = paintCircle(this.arena, cx, cz, radius, team);
    if (changed > 0) {
      this.paintVersion += 1;
      const shooter = this.findUnit(ownerId);
      if (shooter) {
        shooter.paintedTiles += changed;
      }
    }
  }

  private applyHit(proj: InternalProjectile, target: InternalUnit): void {
    target.hp = Math.max(0, target.hp - proj.damage);
    target.timeSinceDamage = 0;
    this.applySplash(
      proj.ownerId,
      target.x,
      target.z,
      proj.splashRadius,
      proj.team,
    );

    if (target.hp <= 0) {
      target.alive = false;
      target.swimming = false;
      target.respawnTimer = BATTLE_CONFIG.respawnSec;
      target.deaths += 1;
      this.totalKOs += 1;

      const shooter = this.findUnit(proj.ownerId);
      if (shooter) {
        shooter.kills += 1;
      }
      // 撃破時の広範囲インク飛散
      this.applySplash(
        proj.ownerId,
        target.x,
        target.z,
        proj.splashRadius * 1.45,
        proj.team,
      );
      const shooterLabel = shooter ? shooter.name : proj.team.toUpperCase();
      this.pushCommentary('ko', `${shooterLabel} が ${target.name} を撃破！`);
    }
  }

  private checkLeadChange(): void {
    if (this.elapsedSec - this.lastLeadEventSec < 6) return;
    const stats = getPaintStats(this.arena);
    const diff = stats.whiteRatio - stats.blackRatio;
    if (Math.abs(diff) < 0.035) return;

    const leader: TeamId = diff > 0 ? 'white' : 'black';
    if (this.currentLeader !== null && this.currentLeader !== leader) {
      const wPct = Math.round(stats.whiteRatio * 100);
      const bPct = Math.round(stats.blackRatio * 100);
      const teamName = leader === 'white' ? '白チーム' : '黒チーム';
      this.pushCommentary(
        'lead',
        `${teamName}が逆転！（白 ${wPct}% vs 黒 ${bPct}%）`,
      );
      this.lastLeadEventSec = this.elapsedSec;
    }
    this.currentLeader = leader;
  }

  private finishMatch(): void {
    const stats = getPaintStats(this.arena);
    const winner: TeamId | 'draw' =
      stats.whiteCount > stats.blackCount
        ? 'white'
        : stats.blackCount > stats.whiteCount
          ? 'black'
          : 'draw';
    const player = this.units[0];
    const playerKills = player ? player.kills : 0;
    const playerDeaths = player ? player.deaths : 0;
    const playerPainted = player ? player.paintedTiles : 0;

    const winBonus = winner === 'white' ? 40 : winner === 'draw' ? 15 : 0;
    const rewardPts =
      30 + Math.round(stats.whiteRatio * 50) + winBonus + playerKills * 10;

    this.matchCount += 1;
    if (winner === 'white') {
      this.wins += 1;
    }
    this.researchPts += rewardPts;

    this.matchResult = {
      winner,
      whiteRatio: Number(stats.whiteRatio.toFixed(4)),
      blackRatio: Number(stats.blackRatio.toFixed(4)),
      rewardPts,
      playerKills,
      playerDeaths,
      playerPainted,
    };

    const wPct = (stats.whiteRatio * 100).toFixed(1);
    const bPct = (stats.blackRatio * 100).toFixed(1);
    const resultText =
      winner === 'white'
        ? `試合終了！ 白チームの勝利！（${wPct}% vs ${bPct}%）`
        : winner === 'black'
          ? `試合終了！ 黒チームの勝利！（${wPct}% vs ${bPct}%）`
          : `試合終了！ 引き分け！（${wPct}% vs ${bPct}%）`;
    this.pushCommentary('finish', resultText);
    this.sceneGraph.send('FINISH');
  }

  private findUnit(id: string): InternalUnit | undefined {
    return this.units.find((u) => u.id === id);
  }

  private pushCommentary(kind: CommentaryEvent['kind'], text: string): void {
    this.commentary.push({
      id: this.nextCommentaryId++,
      timeSec: Number(this.elapsedSec.toFixed(2)),
      text,
      kind,
    });
    if (this.commentary.length > MAX_COMMENTARY_LOG) {
      this.commentary.shift();
    }
  }

  getArena(): ArenaMap {
    return this.arena;
  }

  getUnits(): readonly UnitSnapshot[] {
    return this.units.map((u) => {
      const surface = this.getUnitSurface(u);
      return {
        id: u.id,
        name: u.name,
        team: u.team,
        isPlayerSlot: u.isPlayerSlot,
        x: u.x,
        z: u.z,
        height: surface.height,
        yaw: u.yaw,
        hp: u.hp,
        maxHp: u.maxHp,
        ink: u.ink,
        maxInk: u.maxInk,
        swimming: u.swimming,
        alive: u.alive,
        respawnTimer: u.respawnTimer,
        kills: u.kills,
        deaths: u.deaths,
        paintedTiles: u.paintedTiles,
        onOwnInk: surface.onOwnInk,
        onEnemyInk: surface.onEnemyInk,
      };
    });
  }

  getProjectiles(): readonly ProjectileSnapshot[] {
    return this.projectiles.map((p) => ({
      id: p.id,
      team: p.team,
      x: p.x,
      y: p.y,
      z: p.z,
    }));
  }

  getCommentary(): readonly CommentaryEvent[] {
    return this.commentary;
  }

  getPaintVersion(): number {
    return this.paintVersion;
  }

  getMetrics(): WorldMetrics {
    const stats = getPaintStats(this.arena);
    const player = this.units[0];
    const matchDurationSec = this.getMatchDurationSec();
    const remainingSec = Math.max(0, matchDurationSec - this.elapsedSec);

    return {
      seed: this.seed,
      stageId: this.stageId,
      gridWidth: this.arena.width,
      gridHeight: this.arena.height,
      matchDurationSec,
      elapsedSec: Number(this.elapsedSec.toFixed(4)),
      remainingSec: Number(remainingSec.toFixed(4)),
      stepCount: this.stepCount,
      sceneState: this.sceneGraph.getState(),
      controlMode: this.controlMode,
      simSpeed: this.simSpeed,
      quality: this.quality,
      reachableRatio: this.arena.reachability.reachableRatio,
      flatCutCount: this.arena.reachability.flatCutCount,
      whiteRatio: Number(stats.whiteRatio.toFixed(4)),
      blackRatio: Number(stats.blackRatio.toFixed(4)),
      whiteCount: stats.whiteCount,
      blackCount: stats.blackCount,
      totalKOs: this.totalKOs,
      matchCount: this.matchCount,
      wins: this.wins,
      researchPts: this.researchPts,
      playerUnit: {
        x: Number((player ? player.x : 0).toFixed(4)),
        z: Number((player ? player.z : 0).toFixed(4)),
        hp: Number((player ? player.hp : 0).toFixed(2)),
        ink: Number((player ? player.ink : 0).toFixed(2)),
        swimming: player ? player.swimming : false,
        alive: player ? player.alive : false,
        kills: player ? player.kills : 0,
        deaths: player ? player.deaths : 0,
        paintedTiles: player ? player.paintedTiles : 0,
      },
      matchResult: this.matchResult,
    };
  }

  toSaveData(): SaveData {
    const currentScene = this.sceneGraph.getState();
    const saveScene = currentScene === 'boot' ? 'title' : currentScene;
    return {
      version: SAVE_VERSION,
      stageId: this.stageId,
      seed: this.seed,
      rngState: this.rng.getState(),
      elapsedSec: this.elapsedSec,
      quality: this.quality,
      controlMode: this.controlMode,
      simSpeed: this.simSpeed,
      scene: saveScene,
      matchCount: this.matchCount,
      wins: this.wins,
      researchPts: this.researchPts,
      totalKOs: this.totalKOs,
      units: this.units.map((u) => ({
        id: u.id,
        team: u.team,
        x: u.x,
        z: u.z,
        yaw: u.yaw,
        hp: u.hp,
        ink: u.ink,
        swimming: u.swimming,
        alive: u.alive,
        respawnTimer: u.respawnTimer,
        kills: u.kills,
        deaths: u.deaths,
        paintedTiles: u.paintedTiles,
      })),
      paint: this.arena.cells.map((c) => c.paint),
    };
  }

  loadSaveData(raw: unknown): { ok: true } | { ok: false; error: string } {
    const parsed = parseSaveData(raw);
    if (!parsed.ok) {
      return parsed;
    }
    const data = parsed.data;
    this.reset(data.seed, data.quality, data.stageId);
    this.controlMode = data.controlMode;
    this.simSpeed = data.simSpeed;
    this.rng.setState(data.rngState);
    this.elapsedSec = data.elapsedSec;
    this.stepCount = Math.round(data.elapsedSec / WORLD_CONFIG.fixedDt);
    this.substepAccumulator = 0;
    this.matchCount = data.matchCount;
    this.wins = data.wins;
    this.researchPts = data.researchPts;
    this.totalKOs = data.totalKOs;

    for (let i = 0; i < this.arena.cells.length; i++) {
      const cell = this.arena.cells[i];
      const savedPaint = data.paint[i];
      if (!cell || savedPaint === undefined) continue;
      cell.paint = cell.paintable ? savedPaint : 0;
    }
    this.paintVersion += 1;

    for (let i = 0; i < this.units.length; i++) {
      const unit = this.units[i];
      const saved = data.units[i];
      if (!unit || !saved) continue;
      unit.x = saved.x;
      unit.z = saved.z;
      unit.yaw = saved.yaw;
      unit.hp = saved.hp;
      unit.ink = saved.ink;
      unit.swimming = saved.swimming;
      unit.alive = saved.alive;
      unit.respawnTimer = saved.respawnTimer;
      unit.kills = saved.kills;
      unit.deaths = saved.deaths;
      unit.paintedTiles = saved.paintedTiles;
      unit.fireCooldown = 0;
    }

    this.projectiles = [];
    this.endgameAnnounced = this.getMatchDurationSec() - this.elapsedSec <= 15;
    this.sceneGraph.setStateUnsafe(data.scene);

    if (data.scene === 'gameover') {
      const stats = getPaintStats(this.arena);
      const winner: TeamId | 'draw' =
        stats.whiteCount > stats.blackCount
          ? 'white'
          : stats.blackCount > stats.whiteCount
            ? 'black'
            : 'draw';
      const player = this.units[0];
      const winBonus = winner === 'white' ? 40 : winner === 'draw' ? 15 : 0;
      const playerKills = player ? player.kills : 0;
      this.matchResult = {
        winner,
        whiteRatio: Number(stats.whiteRatio.toFixed(4)),
        blackRatio: Number(stats.blackRatio.toFixed(4)),
        rewardPts:
          30 + Math.round(stats.whiteRatio * 50) + winBonus + playerKills * 10,
        playerKills,
        playerDeaths: player ? player.deaths : 0,
        playerPainted: player ? player.paintedTiles : 0,
      };
    } else {
      this.matchResult = null;
    }

    return { ok: true };
  }
}
