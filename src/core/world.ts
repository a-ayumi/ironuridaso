import {
  BATTLE_CONFIG,
  type BattleMode,
  type ControlMode,
  DEFAULT_STAGE_ID,
  PROGRESSION_CONFIG,
  type QualityLevel,
  SAVE_VERSION,
  SHOT_PATTERN_IDS,
  SHOT_PATTERNS,
  type ShotPatternId,
  type SimSpeed,
  STAGE_IDS,
  STAGE_PRESETS,
  type StageId,
  type TeamId,
  WORLD_CONFIG,
} from '../config/constants';
import {
  type ArenaMap,
  createArenaByStage,
  getArenaCell,
  type PaintStats,
  paintCircle,
  teamToPaint,
} from './arenaMap';
import {
  type AiUnitView,
  type BattleAiContext,
  decideAiCommand,
  type UnitCommand,
} from './battleAi';
import { canStep, type GridPoint, getCell } from './navGraph';
import { createRng, type Prng } from './prng';
import {
  type AgentProfile,
  adjustMemberParam,
  applyContractToProfiles,
  applyParamPreset,
  buildLeagueEnemyProfiles,
  buildTeamProfilesFromCareer,
  buyPointsCap,
  buyPromptSlot,
  type CareerState,
  type ContractId,
  calcContractMultiplier,
  calcIdleCredits,
  cloneCareer,
  computeEffectiveParams,
  createInitialCareer,
  type EffectiveUnitParams,
  getLeagueDefinition,
  type HexParams,
  LEAGUES,
  type MemberId,
  type ParamKey,
  type PresetId,
  type PromptRule,
  resetMemberParams,
  setMemberShotPattern,
  setPromptRule,
} from './progression';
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
  readonly pattern: ShotPatternId;
  readonly radius: number;
}

export type FxEventKind =
  | 'shot'
  | 'splash'
  | 'ko'
  | 'swim_ripple'
  | 'goal'
  | 'countdown'
  | 'finish'
  | 'promote';

export interface FxEvent {
  readonly id: number;
  readonly kind: FxEventKind;
  readonly team?: TeamId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius?: number;
  readonly pattern?: ShotPatternId;
  readonly timeSec: number;
}

export interface CommentaryEvent {
  readonly id: number;
  readonly timeSec: number;
  readonly text: string;
  readonly kind: 'start' | 'ko' | 'lead' | 'endgame' | 'finish';
}

export type MatchClearReason = 'turf_score' | 'maze_goal' | 'maze_distance';
export type MatchKind = 'free' | 'league' | 'arena';
export type BetOutcome = 'none' | 'win' | 'lose' | 'refund';

export interface ActiveBetInfo {
  readonly kind: 'league' | 'arena';
  readonly betCredits: number;
  readonly side: TeamId;
  readonly multiplier: number;
  readonly contracts: readonly ContractId[];
  readonly cardTitle?: string;
}

export interface ArenaCard {
  readonly cardId: number;
  readonly seed: number;
  readonly stageId: StageId;
  readonly title: string;
  readonly whiteTeamName: string;
  readonly blackTeamName: string;
  readonly whiteProfiles: readonly [AgentProfile, AgentProfile];
  readonly blackProfiles: readonly [AgentProfile, AgentProfile];
  readonly whiteOdds: number;
  readonly blackOdds: number;
  readonly whiteEstWinRate: number;
}

export interface MatchResult {
  readonly winner: TeamId | 'draw';
  readonly clearReason: MatchClearReason;
  readonly mazeWinnerName: string | null;
  readonly matchKind: MatchKind;
  readonly whiteRatio: number;
  readonly blackRatio: number;
  readonly rewardCredits: number;
  readonly betCredits: number;
  readonly betNetCredits: number;
  readonly betOutcome: BetOutcome;
  readonly contractMultiplier: number;
  readonly promoted: boolean;
  readonly leagueName: string;
  readonly playerKills: number;
  readonly playerDeaths: number;
  readonly playerPainted: number;
}

export interface QuickMatchEntry {
  readonly seed: number;
  readonly stageId: StageId;
  readonly battleMode: BattleMode;
  readonly winner: TeamId | 'draw';
  readonly clearReason: MatchClearReason;
  readonly whiteRatio: number;
  readonly blackRatio: number;
  readonly rewardCredits: number;
  readonly promoted: boolean;
  readonly leagueNameAfter: string;
}

export interface QuickMatchSummary {
  readonly matches: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly totalCreditsEarned: number;
  readonly promotedCount: number;
  readonly currentLeagueIndex: number;
  readonly currentLeagueName: string;
  readonly results: readonly QuickMatchEntry[];
}

export interface BenchmarkReport {
  readonly matches: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly winRate: number;
  readonly avgWhiteRatio: number;
  readonly avgBlackRatio: number;
  readonly avgKOs: number;
  readonly stageId: StageId;
  readonly battleMode: BattleMode;
  readonly leagueIndex: number;
  readonly leagueName: string;
}

export interface WorldMetrics {
  readonly seed: number;
  readonly stageId: StageId;
  readonly battleMode: BattleMode;
  readonly matchKind: MatchKind;
  readonly activeBet: ActiveBetInfo | null;
  readonly gridWidth: number;
  readonly gridHeight: number;
  readonly matchDurationSec: number;
  readonly elapsedSec: number;
  readonly remainingSec: number;
  readonly stepCount: number;
  readonly sceneState: SceneState;
  readonly controlMode: ControlMode;
  readonly simSpeed: SimSpeed;
  readonly quality: QualityLevel;
  readonly reachableRatio: number;
  readonly flatCutCount: number;
  readonly whiteRatio: number;
  readonly blackRatio: number;
  readonly whiteCount: number;
  readonly blackCount: number;
  readonly goalDistanceWhite: number | null;
  readonly goalDistanceBlack: number | null;
  readonly mazeWinnerName: string | null;
  readonly totalKOs: number;
  readonly matchCount: number;
  readonly wins: number;
  readonly credits: number;
  readonly currentWinStreak: number;
  readonly bestWinStreak: number;
  readonly bestContractMult: number;
  readonly arenaMatches: number;
  readonly arenaWins: number;
  readonly arenaStreak: number;
  readonly arenaBestStreak: number;
  readonly leagueIndex: number;
  readonly leagueName: string;
  readonly leagueWins: number;
  readonly leagueWinsRequired: number;
  readonly playerUnit: {
    readonly x: number;
    readonly z: number;
    readonly hp: number;
    readonly ink: number;
    readonly swimming: boolean;
    readonly alive: boolean;
    readonly respawnTimer: number;
    readonly hitFlash: boolean;
    readonly damageFlash: boolean;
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
  profile: AgentProfile;
  effective: EffectiveUnitParams;
  readonly spawnPoint: GridPoint;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  ink: number;
  maxInk: number;
  swimming: boolean;
  alive: boolean;
  respawnTimer: number;
  fireCooldown: number;
  burstRemaining: number;
  burstTimer: number;
  burstAimX: number;
  burstAimZ: number;
  swimRippleTimer: number;
  timeSinceDamage: number;
  kills: number;
  deaths: number;
  paintedTiles: number;
}

interface InternalProjectile {
  readonly id: number;
  readonly ownerId: string;
  readonly team: TeamId;
  readonly pattern: ShotPatternId;
  readonly radius: number;
  readonly arcHeight: number;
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
const MAX_FX_EVENTS = 120;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * 描画エンジン・DOM・音声に依存しない純粋 TypeScript の 2 vs 2 陣取り＆迷路レースバトル核。
 * 固定歩幅 fixedDt（1/30秒）でサブステップ実行し、通常実行と早送りの結果を完全一致させる。
 */
export class GameWorld {
  seed: number;
  quality: QualityLevel;
  stageId: StageId;
  controlMode: ControlMode = 'manual';
  simSpeed: SimSpeed = 1;
  soundEnabled = true;
  rng: Prng;
  readonly sceneGraph: StateGraph<SceneState, SceneEvent>;
  readonly actorGraph: StateGraph<ActorAiState, ActorAiEvent>;

  private career: CareerState;
  private customRoster: readonly AgentProfile[] | null = null;
  private arena: ArenaMap;
  private units: InternalUnit[] = [];
  private projectiles: InternalProjectile[] = [];
  private commentary: CommentaryEvent[] = [];
  private fxEvents: FxEvent[] = [];
  private nextProjectileId = 1;
  private nextCommentaryId = 1;
  private nextFxEventId = 1;
  private paintVersion = 1;
  private cachedStatsArena: ArenaMap | null = null;
  private cachedStatsVersion = -1;
  private cachedPaintStats: PaintStats = {
    paintableTotal: 0,
    whiteCount: 0,
    blackCount: 0,
    neutralCount: 0,
    whiteRatio: 0,
    blackRatio: 0,
  };
  private cachedAiContext: BattleAiContext = {
    whiteRatio: 0,
    blackRatio: 0,
    centerWhiteCount: 0,
    centerBlackCount: 0,
  };
  private elapsedSec = 0;
  private stepCount = 0;
  private substepAccumulator = 0;

  private totalKOs = 0;
  private matchResult: MatchResult | null = null;
  private mazeWinnerName: string | null = null;
  private currentLeader: TeamId | null = null;
  private lastLeadEventSec = -10;
  private endgameAnnounced = false;
  private lastCountdownSec = 11;
  private lastPlayerHitSec = -10;
  private lastPlayerDamagedSec = -10;
  private quickMatchNonce = 0;
  private arenaCardNonce = 0;
  private activeMatchKind: MatchKind = 'free';
  private activeContracts: ContractId[] = [];
  private activeBet: ActiveBetInfo | null = null;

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
    this.career = createInitialCareer(Date.now());
    this.rng = createRng(this.seed);
    this.arena = createArenaByStage(this.stageId);
    this.sceneGraph = new StateGraph(GAME_SCENE_DEFINITION);
    this.actorGraph = new StateGraph(ACTOR_AI_DEFINITION);
    this.reset(this.seed, this.quality, this.stageId);
  }

  /**
   * 進行実績（キャリア・リーグ・育成・累計KO）を含めて完全に初期化する。
   */
  reset(
    seed: number = this.seed,
    quality: QualityLevel = this.quality,
    stageId: StageId = this.stageId,
  ): void {
    this.quality = quality;
    this.career = createInitialCareer(Date.now());
    this.customRoster = null;
    this.totalKOs = 0;
    this.quickMatchNonce = 0;
    this.arenaCardNonce = 0;
    this.activeMatchKind = 'free';
    this.activeContracts = [];
    this.activeBet = null;
    this.resetMatch(seed, stageId);
  }

  /**
   * キャリア状態を保持したままアリーナと試合状態を新しいシード・ステージで初期化する。
   */
  resetMatch(seed: number = this.seed, stageId: StageId = this.stageId): void {
    this.seed = seed >>> 0;
    this.stageId = stageId;
    this.rng = createRng(this.seed);
    this.arena = createArenaByStage(this.stageId);

    this.sceneGraph.reset();
    this.sceneGraph.send('READY');
    this.actorGraph.reset();

    const roster = this.resolveActiveRoster();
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
        effective: computeEffectiveParams(profile),
        spawnPoint,
        x: spawnPoint.x,
        z: spawnPoint.z,
        vx: 0,
        vz: 0,
        yaw: initialYaw,
        hp: BATTLE_CONFIG.maxHp,
        maxHp: BATTLE_CONFIG.maxHp,
        ink: BATTLE_CONFIG.maxInk,
        maxInk: BATTLE_CONFIG.maxInk,
        swimming: false,
        alive: true,
        respawnTimer: 0,
        fireCooldown: 0,
        burstRemaining: 0,
        burstTimer: 0,
        burstAimX: (this.arena.width - 1) * 0.5,
        burstAimZ: (this.arena.height - 1) * 0.5,
        swimRippleTimer: 0,
        timeSinceDamage: 10,
        kills: 0,
        deaths: 0,
        paintedTiles: 0,
      };
    });

    this.projectiles = [];
    this.commentary = [];
    this.fxEvents = [];
    this.nextProjectileId = 1;
    this.nextCommentaryId = 1;
    this.paintVersion += 1;
    this.elapsedSec = 0;
    this.stepCount = 0;
    this.substepAccumulator = 0;
    this.matchResult = null;
    this.mazeWinnerName = null;
    this.currentLeader = null;
    this.lastLeadEventSec = -10;
    this.endgameAnnounced = false;
    this.lastCountdownSec = 11;
    this.lastPlayerHitSec = -10;
    this.lastPlayerDamagedSec = -10;
    this.cachedStatsVersion = -1;
    this.playerInput = {
      moveX: 0,
      moveZ: 0,
      aimX: (this.arena.width - 1) * 0.5,
      aimZ: (this.arena.height - 1) * 0.5,
      fire: false,
      swim: false,
    };
  }

  private resolveActiveRoster(): readonly AgentProfile[] {
    if (this.customRoster && this.customRoster.length === 4) {
      return this.customRoster;
    }
    const whites = buildTeamProfilesFromCareer(this.career);
    const blacks = buildLeagueEnemyProfiles(this.career.leagueIndex);
    return [whites[0], whites[1], blacks[0], blacks[1]];
  }

  /**
   * 検証・ベンチマーク用にカスタム 4 体ロスターを差し込む（null でキャリア準拠へ戻す）。
   */
  setCustomRoster(profiles: readonly AgentProfile[] | null): void {
    this.customRoster = profiles ? [...profiles] : null;
  }

  setStage(stageId: StageId): void {
    this.customRoster = null;
    this.activeMatchKind = 'free';
    this.activeContracts = [];
    this.activeBet = null;
    this.resetMatch(this.seed, stageId);
  }

  getStageId(): StageId {
    return this.stageId;
  }

  getBattleMode(): BattleMode {
    return this.arena.battleMode;
  }

  getMatchDurationSec(): number {
    return STAGE_PRESETS[this.stageId].durationSec;
  }

  private getMaxMatchSteps(): number {
    return Math.round(this.getMatchDurationSec() / WORLD_CONFIG.fixedDt);
  }

  getCareer(): CareerState {
    return cloneCareer(this.career);
  }

  applyCareerMutation(fn: (career: CareerState) => void): CareerState {
    fn(this.career);
    this.syncActiveWhiteUnitsFromCareer();
    return this.getCareer();
  }

  private syncActiveWhiteUnitsFromCareer(): void {
    if (this.activeMatchKind === 'arena') {
      return;
    }
    if (this.customRoster && this.activeMatchKind === 'free') {
      return;
    }
    const baseWhites = buildTeamProfilesFromCareer(this.career);
    const blacks = buildLeagueEnemyProfiles(this.career.leagueIndex);
    const transformed =
      this.activeContracts.length > 0
        ? applyContractToProfiles(baseWhites, blacks, this.activeContracts)
        : [baseWhites[0], baseWhites[1], blacks[0], blacks[1]];
    const whites = [transformed[0], transformed[1]];
    for (const profile of whites) {
      const unit = this.units.find((u) => u.id === profile.id);
      if (!unit) continue;
      unit.profile = profile;
      unit.effective = computeEffectiveParams(profile);
      unit.burstRemaining = 0;
      unit.burstTimer = 0;
    }
  }

  setShotPattern(memberId: MemberId, pattern: ShotPatternId): boolean {
    const ok = setMemberShotPattern(this.career, memberId, pattern);
    if (ok) this.syncActiveWhiteUnitsFromCareer();
    return ok;
  }

  adjustParam(memberId: MemberId, key: ParamKey, delta: number): boolean {
    const ok = adjustMemberParam(this.career, memberId, key, delta);
    if (ok) this.syncActiveWhiteUnitsFromCareer();
    return ok;
  }

  resetParams(memberId: MemberId): boolean {
    const ok = resetMemberParams(this.career, memberId);
    if (ok) this.syncActiveWhiteUnitsFromCareer();
    return ok;
  }

  applyPreset(memberId: MemberId, preset: PresetId): boolean {
    const ok = applyParamPreset(this.career, memberId, preset);
    if (ok) this.syncActiveWhiteUnitsFromCareer();
    return ok;
  }

  buyPointsCap(memberId: MemberId): boolean {
    return buyPointsCap(this.career, memberId);
  }

  buyPromptSlot(memberId: MemberId): boolean {
    return buyPromptSlot(this.career, memberId);
  }

  updatePrompt(
    memberId: MemberId,
    slotIndex: number,
    patch: Partial<PromptRule>,
  ): boolean {
    const ok = setPromptRule(this.career, memberId, slotIndex, patch);
    if (ok) this.syncActiveWhiteUnitsFromCareer();
    return ok;
  }

  claimBailoutCredits(): number {
    if (this.career.credits >= PROGRESSION_CONFIG.bailoutThresholdCr) {
      return 0;
    }
    this.career.credits += PROGRESSION_CONFIG.bailoutCredits;
    return PROGRESSION_CONFIG.bailoutCredits;
  }

  getPendingIdleCredits(nowMs: number = Date.now()): {
    readonly credits: number;
    readonly elapsedSec: number;
  } {
    return calcIdleCredits(this.career, nowMs);
  }

  claimIdleCredits(nowMs: number = Date.now()): {
    readonly credits: number;
    readonly elapsedSec: number;
  } {
    const idle = calcIdleCredits(this.career, nowMs);
    if (idle.credits > 0) {
      this.career.credits += idle.credits;
    }
    if (Number.isFinite(nowMs) && nowMs > this.career.lastSavedAtMs) {
      this.career.lastSavedAtMs = Math.floor(nowMs);
    }
    return idle;
  }

  /**
   * 縛りコントラクト＆CR ベット付きで現在リーグ戦を開始する。
   */
  startLeagueMatch(
    mode: ControlMode,
    seed?: number,
    options?: {
      readonly betCredits?: number;
      readonly contracts?: readonly ContractId[];
    },
  ): void {
    const league = getLeagueDefinition(this.career.leagueIndex);
    const betCredits = clamp(
      Math.floor(options?.betCredits ?? 0),
      0,
      this.career.credits,
    );
    if (betCredits > 0) {
      this.career.credits -= betCredits;
    }
    const contracts = [...new Set(options?.contracts ?? [])];
    const mult = calcContractMultiplier(contracts);

    const whites = buildTeamProfilesFromCareer(this.career);
    const blacks = buildLeagueEnemyProfiles(this.career.leagueIndex);
    const rostered =
      contracts.length > 0
        ? applyContractToProfiles(whites, blacks, contracts)
        : [whites[0], whites[1], blacks[0], blacks[1]];

    this.activeMatchKind = 'league';
    this.activeContracts = contracts;
    this.activeBet =
      betCredits > 0 || contracts.length > 0
        ? {
            kind: 'league',
            betCredits,
            side: 'white',
            multiplier: mult,
            contracts,
          }
        : null;
    this.customRoster = [...rostered];
    this.controlMode = mode;
    const nextSeed = seed !== undefined ? seed >>> 0 : (this.seed + 17) >>> 0;
    this.resetMatch(nextSeed, league.stageId);
    this.start();
  }

  /**
   * AI 観戦賭場（UNDERGROUND ARENA）用の未知の白 vs 黒対戦カードと事前試算オッズを生成する。
   */
  generateArenaCard(nonce?: number): ArenaCard {
    const cardId =
      nonce !== undefined
        ? Math.max(1, Math.floor(nonce))
        : ++this.arenaCardNonce;
    const cardSeed = (this.seed + cardId * 977 + 13) >>> 0;
    const cardRng = createRng(cardSeed);
    const stageId =
      STAGE_IDS[Math.floor(cardRng.next() * STAGE_IDS.length)] ?? 'small';

    const archetypes: ReadonlyArray<{
      readonly title: string;
      readonly params: HexParams;
      readonly shots: readonly [ShotPatternId, ShotPatternId];
    }> = [
      {
        title: 'へぼ見習い隊',
        params: {
          paint: 1,
          aim: 0,
          mobility: 1,
          ink: 0,
          tactics: 1,
          teamwork: 1,
        },
        shots: ['standard', 'standard'],
      },
      {
        title: '3拡散突撃隊',
        params: {
          paint: 5,
          aim: 3,
          mobility: 7,
          ink: 4,
          tactics: 3,
          teamwork: 4,
        },
        shots: ['spread', 'spread'],
      },
      {
        title: '精密狙撃隊',
        params: {
          paint: 3,
          aim: 8,
          mobility: 3,
          ink: 4,
          tactics: 6,
          teamwork: 3,
        },
        shots: ['sniper', 'standard'],
      },
      {
        title: '曲射ボム要塞',
        params: {
          paint: 8,
          aim: 4,
          mobility: 3,
          ink: 7,
          tactics: 5,
          teamwork: 4,
        },
        shots: ['lob', 'lob'],
      },
      {
        title: '潜伏連弾隊',
        params: {
          paint: 4,
          aim: 5,
          mobility: 8,
          ink: 5,
          tactics: 5,
          teamwork: 6,
        },
        shots: ['burst', 'spread'],
      },
      {
        title: '均衡オールラウンダ',
        params: {
          paint: 5,
          aim: 5,
          mobility: 5,
          ink: 5,
          tactics: 5,
          teamwork: 5,
        },
        shots: ['standard', 'burst'],
      },
    ];

    const whiteIdx = Math.floor(cardRng.next() * archetypes.length);
    let blackIdx = Math.floor(cardRng.next() * archetypes.length);
    if (blackIdx === whiteIdx) {
      blackIdx = (whiteIdx + 1) % archetypes.length;
    }
    const arch0 = {
      title: '均衡オールラウンダ',
      params: {
        paint: 5,
        aim: 5,
        mobility: 5,
        ink: 5,
        tactics: 5,
        teamwork: 5,
      },
      shots: ['standard', 'burst'] as readonly [ShotPatternId, ShotPatternId],
    };
    const wArch = archetypes[whiteIdx] ?? arch0;
    const bArch = archetypes[blackIdx] ?? arch0;

    const jitterParams = (base: HexParams): HexParams => ({
      paint: clamp(base.paint + Math.floor(cardRng.next() * 3) - 1, 0, 10),
      aim: clamp(base.aim + Math.floor(cardRng.next() * 3) - 1, 0, 10),
      mobility: clamp(
        base.mobility + Math.floor(cardRng.next() * 3) - 1,
        0,
        10,
      ),
      ink: clamp(base.ink + Math.floor(cardRng.next() * 3) - 1, 0, 10),
      tactics: clamp(base.tactics + Math.floor(cardRng.next() * 3) - 1, 0, 10),
      teamwork: clamp(
        base.teamwork + Math.floor(cardRng.next() * 3) - 1,
        0,
        10,
      ),
    });

    const randomShot = (fallback: ShotPatternId): ShotPatternId =>
      cardRng.next() < 0.35
        ? (SHOT_PATTERN_IDS[
            Math.floor(cardRng.next() * SHOT_PATTERN_IDS.length)
          ] ?? fallback)
        : fallback;

    const wParams = jitterParams(wArch.params);
    const bParams = jitterParams(bArch.params);
    const whiteProfiles: readonly [AgentProfile, AgentProfile] = [
      {
        id: 'w1',
        name: 'W-1',
        team: 'white',
        shotPattern: randomShot(wArch.shots[0]),
        params: wParams,
        prompts: [
          { when: 'endgame_20s', action: 'paint_unpainted', enabled: true },
        ],
      },
      {
        id: 'w2',
        name: 'W-2',
        team: 'white',
        shotPattern: randomShot(wArch.shots[1]),
        params: wParams,
        prompts: [{ when: 'hp_low_40', action: 'retreat_swim', enabled: true }],
      },
    ];
    const blackProfiles: readonly [AgentProfile, AgentProfile] = [
      {
        id: 'b1',
        name: 'B-1',
        team: 'black',
        shotPattern: randomShot(bArch.shots[0]),
        params: bParams,
        prompts: [
          { when: 'endgame_20s', action: 'paint_unpainted', enabled: true },
        ],
      },
      {
        id: 'b2',
        name: 'B-2',
        team: 'black',
        shotPattern: randomShot(bArch.shots[1]),
        params: bParams,
        prompts: [{ when: 'hp_low_40', action: 'retreat_swim', enabled: true }],
      },
    ];

    const sampleBench = runHeadToHeadBenchmark(
      whiteProfiles,
      blackProfiles,
      stageId,
      6,
      0,
      (cardSeed + 501) >>> 0,
    );
    const rawEst =
      (sampleBench.wins + sampleBench.draws * 0.5) /
      Math.max(1, sampleBench.matches);
    const estWinRate = clamp(rawEst, 0.18, 0.82);
    const whiteOdds = Number(clamp(0.94 / estWinRate, 1.15, 4.4).toFixed(2));
    const blackOdds = Number(
      clamp(0.94 / (1 - estWinRate), 1.15, 4.4).toFixed(2),
    );

    return {
      cardId,
      seed: (cardSeed + 71) >>> 0,
      stageId,
      title: `${STAGE_PRESETS[stageId].shortLabel} ${wArch.title} vs ${bArch.title}`,
      whiteTeamName: wArch.title,
      blackTeamName: bArch.title,
      whiteProfiles,
      blackProfiles,
      whiteOdds,
      blackOdds,
      whiteEstWinRate: Number(estWinRate.toFixed(2)),
    };
  }

  /**
   * AI 観戦賭場のカードへ CR を賭けて AI 観戦を開始する。
   */
  startArenaBetMatch(
    card: ArenaCard,
    betSide: TeamId,
    betCredits: number,
  ): boolean {
    const safeBet = clamp(Math.floor(betCredits), 0, this.career.credits);
    if (safeBet <= 0) return false;

    this.career.credits -= safeBet;
    const odds = betSide === 'white' ? card.whiteOdds : card.blackOdds;
    this.activeMatchKind = 'arena';
    this.activeContracts = [];
    this.activeBet = {
      kind: 'arena',
      betCredits: safeBet,
      side: betSide,
      multiplier: odds,
      contracts: [],
      cardTitle: card.title,
    };
    this.customRoster = [
      card.whiteProfiles[0],
      card.whiteProfiles[1],
      card.blackProfiles[0],
      card.blackProfiles[1],
    ];
    this.controlMode = 'spectate';
    this.resetMatch(card.seed, card.stageId);
    this.start();
    return true;
  }

  /**
   * 指定試合数をヘッドレス早送りで即消化し、報酬・昇格をキャリアへ反映してサマリーを返す。
   */
  simulateQuickMatches(
    count: number,
    contracts: readonly ContractId[] = [],
  ): QuickMatchSummary {
    const safeCount = clamp(Math.floor(count), 1, 20);
    const results: QuickMatchEntry[] = [];
    let wins = 0;
    let losses = 0;
    let draws = 0;
    let totalCreditsEarned = 0;
    let promotedCount = 0;
    const mult = calcContractMultiplier(contracts);

    for (let i = 0; i < safeCount; i++) {
      this.quickMatchNonce += 1;
      const league = getLeagueDefinition(this.career.leagueIndex);
      const matchSeed = (this.seed + this.quickMatchNonce * 131 + i * 17) >>> 0;
      const whites = buildTeamProfilesFromCareer(this.career);
      const blacks = buildLeagueEnemyProfiles(this.career.leagueIndex);
      const rostered =
        contracts.length > 0
          ? applyContractToProfiles(whites, blacks, contracts)
          : [whites[0], whites[1], blacks[0], blacks[1]];
      const outcome = runSingleHeadlessMatch(
        rostered,
        league.stageId,
        matchSeed,
      );

      const applied = this.applyLeagueOutcome(outcome.winner, mult);
      if (outcome.winner === 'white') {
        wins += 1;
      } else if (outcome.winner === 'black') {
        losses += 1;
      } else {
        draws += 1;
      }
      this.totalKOs += outcome.totalKOs;
      totalCreditsEarned += applied.rewardCredits;
      if (applied.promoted) {
        promotedCount += 1;
      }

      results.push({
        seed: matchSeed,
        stageId: league.stageId,
        battleMode: STAGE_PRESETS[league.stageId].mode,
        winner: outcome.winner,
        clearReason: outcome.clearReason,
        whiteRatio: outcome.whiteRatio,
        blackRatio: outcome.blackRatio,
        rewardCredits: applied.rewardCredits,
        promoted: applied.promoted,
        leagueNameAfter: applied.leagueName,
      });
    }

    const finalLeague = getLeagueDefinition(this.career.leagueIndex);
    return {
      matches: safeCount,
      wins,
      losses,
      draws,
      totalCreditsEarned,
      promotedCount,
      currentLeagueIndex: finalLeague.index,
      currentLeagueName: finalLeague.name,
      results,
    };
  }

  /**
   * 現在の育成・知性・プロンプト設定 vs 現在リーグ敵で純粋勝率テスト（キャリア不変）を実行する。
   */
  runBenchmark(matches = 10): BenchmarkReport {
    const safeMatches = clamp(Math.floor(matches), 1, 30);
    const league = getLeagueDefinition(this.career.leagueIndex);
    const whites = buildTeamProfilesFromCareer(this.career);
    const blacks = buildLeagueEnemyProfiles(this.career.leagueIndex);

    return runHeadToHeadBenchmark(
      whites,
      blacks,
      league.stageId,
      safeMatches,
      league.index,
    );
  }

  start(): boolean {
    const changed = this.sceneGraph.send('START');
    if (changed && this.commentary.length === 0) {
      const modeText =
        this.arena.battleMode === 'maze'
          ? `迷路レース開始！ 中央ゴールへ先着せよ（制限 ${this.getMatchDurationSec()}秒）`
          : `試合開始！ ${this.getMatchDurationSec()}秒間の陣取りバトル！`;
      this.pushCommentary('start', modeText);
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

  setSimSpeed(speed: SimSpeed): void {
    this.simSpeed = speed;
  }

  setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = Boolean(enabled);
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

  private ensureBoardStatsCache(): {
    readonly stats: PaintStats;
    readonly aiContext: BattleAiContext;
  } {
    if (
      this.cachedStatsArena === this.arena &&
      this.cachedStatsVersion === this.paintVersion
    ) {
      return {
        stats: this.cachedPaintStats,
        aiContext: this.cachedAiContext,
      };
    }

    let paintableTotal = 0;
    let whiteCount = 0;
    let blackCount = 0;
    let neutralCount = 0;
    let centerWhiteCount = 0;
    let centerBlackCount = 0;

    for (const cell of this.arena.cells) {
      if (!cell.paintable) continue;
      paintableTotal += 1;
      if (cell.paint === 1) {
        whiteCount += 1;
        if (cell.height >= 2) centerWhiteCount += 1;
      } else if (cell.paint === 2) {
        blackCount += 1;
        if (cell.height >= 2) centerBlackCount += 1;
      } else {
        neutralCount += 1;
      }
    }

    const whiteRatio = paintableTotal > 0 ? whiteCount / paintableTotal : 0;
    const blackRatio = paintableTotal > 0 ? blackCount / paintableTotal : 0;
    this.cachedPaintStats = {
      paintableTotal,
      whiteCount,
      blackCount,
      neutralCount,
      whiteRatio,
      blackRatio,
    };
    this.cachedAiContext = {
      whiteRatio,
      blackRatio,
      centerWhiteCount,
      centerBlackCount,
    };
    this.cachedStatsArena = this.arena;
    this.cachedStatsVersion = this.paintVersion;

    return {
      stats: this.cachedPaintStats,
      aiContext: this.cachedAiContext,
    };
  }

  private computeBattleAiContext(): BattleAiContext {
    return this.ensureBoardStatsCache().aiContext;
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

    // 残り 10 秒カウントダウンイベント（各秒 1 回）
    const ceilRem = Math.ceil(remainingSec);
    if (ceilRem >= 1 && ceilRem <= 10 && ceilRem < this.lastCountdownSec) {
      this.lastCountdownSec = ceilRem;
      this.pushFxEvent({
        kind: 'countdown',
        x: (this.arena.width - 1) * 0.5,
        y: 1.5,
        z: (this.arena.height - 1) * 0.5,
      });
    }

    // 1. 全ユニットのスナップショットと盤面サマリーを構築して AI コマンドを決定
    const aiCtx = this.computeBattleAiContext();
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
        aiCtx,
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

    // 5. 迷路レースのゴール到達チェック
    if (this.arena.battleMode === 'maze' && this.arena.goalPoint) {
      const goal = this.arena.goalPoint;
      for (const unit of this.units) {
        if (!unit.alive) continue;
        const d = Math.hypot(unit.x - goal.x, unit.z - goal.z);
        if (d <= BATTLE_CONFIG.mazeGoalRadius) {
          this.mazeWinnerName = unit.name;
          const goalCell = getArenaCell(this.arena, goal.x, goal.z);
          this.pushFxEvent({
            kind: 'goal',
            team: unit.team,
            x: goal.x,
            y: (goalCell ? goalCell.height : 2) * 0.45 + 0.6,
            z: goal.z,
            radius: 1.6,
          });
          this.finishMatch(unit.team, 'maze_goal', unit.name);
          return;
        }
      }
    }

    // 6. リード逆転の実況ログ判定（陣取りモード）
    if (this.arena.battleMode === 'turf') {
      this.checkLeadChange();
    }

    // 7. 規定試合時間到達で試合終了
    if (this.stepCount >= this.getMaxMatchSteps()) {
      this.finishMatchByTimeout();
    }
  }

  private toAiView(unit: InternalUnit): AiUnitView {
    const surface = this.getUnitSurface(unit);
    return {
      id: unit.id,
      team: unit.team,
      x: unit.x,
      z: unit.z,
      vx: unit.vx,
      vz: unit.vz,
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
      unit.vx = 0;
      unit.vz = 0;
      unit.burstRemaining = 0;
      unit.respawnTimer = Math.max(0, unit.respawnTimer - dt);
      if (unit.respawnTimer <= 0) {
        unit.alive = true;
        unit.hp = unit.maxHp;
        unit.ink = unit.maxInk;
        unit.swimming = false;
        unit.fireCooldown = 0;
        unit.burstRemaining = 0;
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

    const prevX = unit.x;
    const prevZ = unit.z;

    unit.fireCooldown = Math.max(0, unit.fireCooldown - dt);
    unit.timeSinceDamage += dt;
    unit.swimRippleTimer = Math.max(0, unit.swimRippleTimer - dt);

    const surfaceBefore = this.getUnitSurface(unit);
    unit.swimming = cmd.swim && surfaceBefore.onOwnInk;

    const baseSpeed = unit.swimming
      ? BATTLE_CONFIG.moveSpeedSwim
      : surfaceBefore.onEnemyInk
        ? BATTLE_CONFIG.moveSpeedEnemyInk
        : BATTLE_CONFIG.moveSpeedNormal;
    const speed = baseSpeed * unit.effective.mobilityMult;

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

    unit.vx = (unit.x - prevX) / dt;
    unit.vz = (unit.z - prevZ) / dt;

    const surfaceAfter = this.getUnitSurface(unit);
    unit.swimming = cmd.swim && surfaceAfter.onOwnInk;

    // 潜伏波紋 FxEvent（一定間隔で発行）
    if (unit.swimming && surfaceAfter.onOwnInk && unit.swimRippleTimer <= 0) {
      unit.swimRippleTimer = 0.34;
      this.pushFxEvent({
        kind: 'swim_ripple',
        team: unit.team,
        x: unit.x,
        y: surfaceAfter.height * 0.45 + 0.42,
        z: unit.z,
        radius: 0.55,
      });
    }

    // 進行中の 3 点バースト後続弾処理
    let firedThisStep = false;
    if (unit.burstRemaining > 0) {
      if (unit.swimming) {
        unit.burstRemaining = 0;
      } else {
        unit.burstTimer -= dt;
        if (unit.burstTimer <= 0) {
          const patternCfg = SHOT_PATTERNS[unit.profile.shotPattern];
          this.spawnShotVolley(
            unit,
            unit.burstAimX,
            unit.burstAimZ,
            patternCfg.id,
          );
          unit.burstRemaining -= 1;
          unit.burstTimer = patternCfg.burstIntervalSec;
          firedThisStep = true;
        }
      }
    }

    // 新規射撃トリガー
    const patternCfg = SHOT_PATTERNS[unit.profile.shotPattern];
    const inkCost =
      (BATTLE_CONFIG.inkCostPerShot * patternCfg.inkCostMul) /
      Math.max(0.5, unit.effective.inkEfficiencyMult);

    if (
      cmd.fire &&
      !unit.swimming &&
      unit.fireCooldown <= 0 &&
      unit.burstRemaining === 0 &&
      unit.ink >= inkCost
    ) {
      this.triggerShotPattern(unit, cmd.aimX, cmd.aimZ, inkCost);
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

  private triggerShotPattern(
    unit: InternalUnit,
    aimX: number,
    aimZ: number,
    inkCost: number,
  ): void {
    const patternCfg = SHOT_PATTERNS[unit.profile.shotPattern];
    unit.ink = Math.max(0, unit.ink - inkCost);
    unit.fireCooldown =
      (BATTLE_CONFIG.fireCooldownSec * patternCfg.cooldownMul) /
      Math.max(0.5, unit.effective.fireRateMult);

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

    this.spawnShotVolley(unit, aimX, aimZ, patternCfg.id);

    if (patternCfg.burstCount > 1) {
      unit.burstRemaining = patternCfg.burstCount - 1;
      unit.burstTimer = patternCfg.burstIntervalSec;
      unit.burstAimX = aimX;
      unit.burstAimZ = aimZ;
    }
  }

  private spawnShotVolley(
    unit: InternalUnit,
    aimX: number,
    aimZ: number,
    patternId: ShotPatternId,
  ): void {
    const patternCfg = SHOT_PATTERNS[patternId];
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

    const isManualPlayer = unit.isPlayerSlot && this.controlMode === 'manual';
    const scatterRad = isManualPlayer ? 0.08 : unit.effective.aimScatterRad;
    const startCell = getArenaCell(
      this.arena,
      Math.round(unit.x),
      Math.round(unit.z),
    );
    const startY = (startCell ? startCell.height : 1) * 0.45 + 0.85;

    const pellets = patternCfg.pellets;
    for (let p = 0; p < pellets; p++) {
      const fanOffset =
        pellets > 1
          ? ((p / (pellets - 1)) * 2 - 1) * patternCfg.spreadAngle
          : 0;
      const jitter =
        (this.rng.next() - 0.5) *
        (scatterRad + (pellets === 1 ? patternCfg.spreadAngle : 0));
      const angleDelta = fanOffset + jitter;
      const cosA = Math.cos(angleDelta);
      const sinA = Math.sin(angleDelta);
      const dirX = dx * cosA - dz * sinA;
      const dirZ = dx * sinA + dz * cosA;

      const rangeJitter = 0.9 + this.rng.next() * 0.18;
      const shotSpeed = BATTLE_CONFIG.shotSpeed * patternCfg.speedMul;
      const maxRange =
        BATTLE_CONFIG.shotRange *
        patternCfg.rangeMul *
        unit.effective.shotRangeMult *
        rangeJitter;

      this.projectiles.push({
        id: this.nextProjectileId++,
        ownerId: unit.id,
        team: unit.team,
        pattern: patternId,
        radius: patternCfg.radius,
        arcHeight: patternCfg.arcHeight,
        x: unit.x + dirX * 0.35,
        y: startY,
        z: unit.z + dirZ * 0.35,
        vx: dirX * shotSpeed,
        vz: dirZ * shotSpeed,
        distTraveled: 0,
        maxRange,
        damage:
          BATTLE_CONFIG.shotDamage *
          patternCfg.damageMul *
          unit.effective.damageMult,
        splashRadius: Math.min(
          2.35,
          BATTLE_CONFIG.splashRadius *
            patternCfg.splashMul *
            unit.effective.paintRadiusMult,
        ),
      });
    }

    this.pushFxEvent({
      kind: 'shot',
      team: unit.team,
      x: unit.x,
      y: startY,
      z: unit.z,
      pattern: patternId,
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

      if (!cell) {
        continue;
      }

      const progress = clamp(
        proj.distTraveled / Math.max(0.1, proj.maxRange),
        0,
        1,
      );
      const isLobHigh = proj.arcHeight > 0 && progress > 0.1 && progress < 0.88;

      // 遮蔽壁への衝突判定（lob の高放物線飛行中は壁を越える！）
      if (!cell.walkable && !isLobHigh) {
        this.applySplash(
          proj.ownerId,
          prevX,
          prevZ,
          proj.splashRadius * 0.75,
          proj.team,
          proj.pattern,
        );
        continue;
      }

      // 放物線高度の更新
      const baseHeight = (cell.walkable ? cell.height : 1) * 0.45 + 0.7;
      proj.y =
        baseHeight + Math.sin(progress * Math.PI) * (0.65 + proj.arcHeight);

      // 飛翔中の直下マス塗装（sniper は中間点補間で途切れのない直線塗り）
      const ownPaint = teamToPaint(proj.team);
      if (proj.pattern === 'sniper') {
        const midCell = getArenaCell(
          this.arena,
          Math.round((prevX + proj.x) * 0.5),
          Math.round((prevZ + proj.z) * 0.5),
        );
        if (midCell?.paintable && midCell.paint !== ownPaint) {
          midCell.paint = ownPaint;
          this.paintVersion += 1;
          const shooter = this.findUnit(proj.ownerId);
          if (shooter) shooter.paintedTiles += 1;
        }
      }
      if (!isLobHigh && cell.paintable && cell.paint !== ownPaint) {
        cell.paint = ownPaint;
        this.paintVersion += 1;
        const shooter = this.findUnit(proj.ownerId);
        if (shooter) {
          shooter.paintedTiles += 1;
        }
      }

      // 敵ユニットへの直撃判定（高空の lob 弾は着弾付近のみ命中）
      let hitEnemy = false;
      if (!isLobHigh) {
        for (const target of this.units) {
          if (!target.alive || target.team === proj.team) continue;
          const hitRadius = (target.swimming ? 0.42 : 0.6) + proj.radius * 0.5;
          if (Math.hypot(target.x - proj.x, target.z - proj.z) <= hitRadius) {
            hitEnemy = true;
            this.applyHit(proj, target);
            break;
          }
        }
      }
      if (hitEnemy) {
        continue;
      }

      // 射程到達で着弾スプラッシュ（lob は着弾周囲の敵にも爆風ダメージ）
      if (proj.distTraveled >= proj.maxRange) {
        this.applySplash(
          proj.ownerId,
          proj.x,
          proj.z,
          proj.splashRadius,
          proj.team,
          proj.pattern,
        );
        if (proj.pattern === 'lob') {
          const blastRadius = Math.min(1.45, proj.splashRadius * 0.75);
          for (const target of this.units) {
            if (!target.alive || target.team === proj.team) continue;
            if (
              Math.hypot(target.x - proj.x, target.z - proj.z) <= blastRadius
            ) {
              this.applyHit(proj, target);
            }
          }
        }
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
    pattern?: ShotPatternId,
  ): void {
    const changed = paintCircle(this.arena, cx, cz, radius, team);
    if (changed > 0) {
      this.paintVersion += 1;
      const shooter = this.findUnit(ownerId);
      if (shooter) {
        shooter.paintedTiles += changed;
      }
    }
    const cell = getArenaCell(this.arena, Math.round(cx), Math.round(cz));
    this.pushFxEvent({
      kind: 'splash',
      team,
      x: cx,
      y: (cell ? cell.height : 1) * 0.45 + 0.45,
      z: cz,
      radius,
      pattern,
    });
  }

  private applyHit(proj: InternalProjectile, target: InternalUnit): void {
    target.hp = Math.max(0, target.hp - proj.damage);
    target.timeSinceDamage = 0;
    if (proj.ownerId === this.units[0]?.id) {
      this.lastPlayerHitSec = this.elapsedSec;
    }
    if (target.isPlayerSlot) {
      this.lastPlayerDamagedSec = this.elapsedSec;
    }
    this.applySplash(
      proj.ownerId,
      target.x,
      target.z,
      proj.splashRadius,
      proj.team,
      proj.pattern,
    );

    if (target.hp <= 0) {
      target.alive = false;
      target.swimming = false;
      target.burstRemaining = 0;
      target.respawnTimer = BATTLE_CONFIG.respawnSec;
      target.deaths += 1;
      this.totalKOs += 1;

      const shooter = this.findUnit(proj.ownerId);
      if (shooter) {
        shooter.kills += 1;
      }
      this.applySplash(
        proj.ownerId,
        target.x,
        target.z,
        proj.splashRadius * 1.45,
        proj.team,
        proj.pattern,
      );
      const cell = getArenaCell(
        this.arena,
        Math.round(target.x),
        Math.round(target.z),
      );
      this.pushFxEvent({
        kind: 'ko',
        team: proj.team,
        x: target.x,
        y: (cell ? cell.height : 1) * 0.45 + 0.8,
        z: target.z,
        radius: 1.4,
      });
      const shooterLabel = shooter ? shooter.name : proj.team.toUpperCase();
      this.pushCommentary('ko', `${shooterLabel} が ${target.name} を撃破！`);
    }
  }

  private checkLeadChange(): void {
    if (this.elapsedSec - this.lastLeadEventSec < 6) return;
    const stats = this.ensureBoardStatsCache().stats;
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

  private getTeamGoalDistance(team: TeamId): number | null {
    const goal = this.arena.goalPoint;
    if (!goal) return null;
    const distMap = this.arena.goalDistanceMap;
    let best = Number.POSITIVE_INFINITY;
    for (const u of this.units) {
      if (u.team !== team) continue;
      const gx = Math.max(0, Math.min(this.arena.width - 1, Math.round(u.x)));
      const gz = Math.max(0, Math.min(this.arena.height - 1, Math.round(u.z)));
      const bfsSteps = distMap ? distMap[gz * this.arena.width + gx] : -1;
      const d =
        bfsSteps !== undefined && bfsSteps >= 0
          ? bfsSteps + Math.hypot(u.x - gx, u.z - gz) * 0.5
          : Math.hypot(u.x - goal.x, u.z - goal.z);
      if (d < best) best = d;
    }
    return Number.isFinite(best) ? Number(best.toFixed(2)) : null;
  }

  private applyLeagueOutcome(
    winner: TeamId | 'draw',
    contractMult = 1.0,
  ): {
    readonly rewardCredits: number;
    readonly promoted: boolean;
    readonly leagueName: string;
  } {
    const league = getLeagueDefinition(this.career.leagueIndex);
    const rate =
      winner === 'white'
        ? contractMult
        : winner === 'draw'
          ? 0.5 * contractMult
          : PROGRESSION_CONFIG.lossRewardRate;
    const rewardCredits = Math.round(league.winCredits * rate);

    this.career.credits += rewardCredits;
    this.career.totalMatches += 1;

    let promoted = false;
    if (winner === 'white') {
      this.career.totalWins += 1;
      this.career.currentWinStreak += 1;
      this.career.bestWinStreak = Math.max(
        this.career.bestWinStreak,
        this.career.currentWinStreak,
      );
      this.career.bestContractMult = Math.max(
        this.career.bestContractMult,
        contractMult,
      );
      if (this.career.leagueIndex < LEAGUES.length - 1) {
        this.career.leagueWins += 1;
        if (this.career.leagueWins >= PROGRESSION_CONFIG.leagueWinsToPromote) {
          this.career.leagueIndex += 1;
          this.career.leagueWins = 0;
          promoted = true;
        }
      } else {
        this.career.leagueWins += 1;
      }
    } else if (winner === 'black') {
      this.career.currentWinStreak = 0;
    }

    const afterLeague = getLeagueDefinition(this.career.leagueIndex);
    return {
      rewardCredits,
      promoted,
      leagueName: afterLeague.name,
    };
  }

  private finishMatchByTimeout(): void {
    const stats = this.ensureBoardStatsCache().stats;
    if (this.arena.battleMode === 'maze' && this.arena.goalPoint) {
      const dw = this.getTeamGoalDistance('white') ?? 999;
      const db = this.getTeamGoalDistance('black') ?? 999;
      let winner: TeamId | 'draw';
      if (Math.abs(dw - db) > 0.05) {
        winner = dw < db ? 'white' : 'black';
      } else {
        winner =
          stats.whiteCount > stats.blackCount
            ? 'white'
            : stats.blackCount > stats.whiteCount
              ? 'black'
              : 'draw';
      }
      this.finishMatch(winner, 'maze_distance', null);
      return;
    }

    const winner: TeamId | 'draw' =
      stats.whiteCount > stats.blackCount
        ? 'white'
        : stats.blackCount > stats.whiteCount
          ? 'black'
          : 'draw';
    this.finishMatch(winner, 'turf_score', null);
  }

  private finishMatch(
    winner: TeamId | 'draw',
    clearReason: MatchClearReason,
    mazeWinnerName: string | null,
  ): void {
    const stats = this.ensureBoardStatsCache().stats;
    const player = this.units[0];
    const playerKills = player ? player.kills : 0;
    const playerDeaths = player ? player.deaths : 0;
    const playerPainted = player ? player.paintedTiles : 0;

    this.mazeWinnerName = mazeWinnerName;
    const bet = this.activeBet;
    let rewardCredits = 0;
    const betCredits = bet ? bet.betCredits : 0;
    let betNetCredits = 0;
    let betOutcome: BetOutcome = 'none';
    const contractMultiplier = bet ? bet.multiplier : 1.0;
    let promoted = false;
    let leagueName = getLeagueDefinition(this.career.leagueIndex).name;

    if (this.activeMatchKind === 'arena' && bet) {
      this.career.arenaMatches += 1;
      if (winner === bet.side) {
        const payout = Math.round(bet.betCredits * bet.multiplier);
        this.career.credits += payout;
        this.career.arenaWins += 1;
        this.career.arenaStreak += 1;
        this.career.arenaBestStreak = Math.max(
          this.career.arenaBestStreak,
          this.career.arenaStreak,
        );
        betOutcome = 'win';
        betNetCredits = payout - bet.betCredits;
        rewardCredits = payout;
      } else if (winner === 'draw') {
        this.career.credits += bet.betCredits;
        betOutcome = 'refund';
        betNetCredits = 0;
        rewardCredits = bet.betCredits;
      } else {
        this.career.arenaStreak = 0;
        betOutcome = 'lose';
        betNetCredits = -bet.betCredits;
      }
    } else {
      const applied = this.applyLeagueOutcome(winner, contractMultiplier);
      rewardCredits = applied.rewardCredits;
      promoted = applied.promoted;
      leagueName = applied.leagueName;
      if (betCredits > 0) {
        if (winner === 'white') {
          const payout = Math.round(
            betCredits * (1 + 0.8 * contractMultiplier),
          );
          this.career.credits += payout;
          betOutcome = 'win';
          betNetCredits = payout - betCredits;
        } else if (winner === 'draw') {
          this.career.credits += betCredits;
          betOutcome = 'refund';
          betNetCredits = 0;
        } else {
          betOutcome = 'lose';
          betNetCredits = -betCredits;
        }
      }
    }

    this.matchResult = {
      winner,
      clearReason,
      mazeWinnerName,
      matchKind: this.activeMatchKind,
      whiteRatio: Number(stats.whiteRatio.toFixed(4)),
      blackRatio: Number(stats.blackRatio.toFixed(4)),
      rewardCredits,
      betCredits,
      betNetCredits,
      betOutcome,
      contractMultiplier,
      promoted,
      leagueName,
      playerKills,
      playerDeaths,
      playerPainted,
    };

    const promoNote = promoted ? ` ${leagueName}へ昇格！` : '';
    let resultText: string;
    if (clearReason === 'maze_goal' && mazeWinnerName) {
      const teamLabel = winner === 'white' ? '白チーム' : '黒チーム';
      resultText = `迷路ゴール到達！ ${mazeWinnerName}（${teamLabel}）の勝利！${promoNote}`;
    } else if (clearReason === 'maze_distance') {
      const teamLabel =
        winner === 'white'
          ? '白チームの勝利'
          : winner === 'black'
            ? '黒チームの勝利'
            : '引き分け';
      resultText = `時間切れ！ ゴール最接近判定で${teamLabel}！${promoNote}`;
    } else {
      const wPct = (stats.whiteRatio * 100).toFixed(1);
      const bPct = (stats.blackRatio * 100).toFixed(1);
      resultText =
        winner === 'white'
          ? `試合終了！ 白チームの勝利！（${wPct}% vs ${bPct}%）${promoNote}`
          : winner === 'black'
            ? `試合終了！ 黒チームの勝利！（${wPct}% vs ${bPct}%）`
            : `試合終了！ 引き分け！（${wPct}% vs ${bPct}%）`;
    }
    this.pushCommentary('finish', resultText);
    this.pushFxEvent({
      kind: 'finish',
      team: winner === 'draw' ? undefined : winner,
      x: (this.arena.width - 1) * 0.5,
      y: 1.5,
      z: (this.arena.height - 1) * 0.5,
    });
    if (promoted) {
      this.pushFxEvent({
        kind: 'promote',
        team: 'white',
        x: (this.arena.width - 1) * 0.5,
        y: 2.0,
        z: (this.arena.height - 1) * 0.5,
      });
    }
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

  private pushFxEvent(event: Omit<FxEvent, 'id' | 'timeSec'>): void {
    this.fxEvents.push({
      id: this.nextFxEventId++,
      ...event,
      timeSec: Number(this.elapsedSec.toFixed(3)),
    });
    if (this.fxEvents.length > MAX_FX_EVENTS) {
      this.fxEvents.shift();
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
      pattern: p.pattern,
      radius: p.radius,
    }));
  }

  getRecentFxEvents(afterId: number): readonly FxEvent[] {
    if (this.fxEvents.length === 0) return [];
    const last = this.fxEvents[this.fxEvents.length - 1];
    if (!last || last.id <= afterId) return [];
    return this.fxEvents.filter((e) => e.id > afterId);
  }

  getCommentary(): readonly CommentaryEvent[] {
    return this.commentary;
  }

  getPaintVersion(): number {
    return this.paintVersion;
  }

  getMetrics(): WorldMetrics {
    const stats = this.ensureBoardStatsCache().stats;
    const player = this.units[0];
    const matchDurationSec = this.getMatchDurationSec();
    const remainingSec = Math.max(0, matchDurationSec - this.elapsedSec);
    const league = getLeagueDefinition(this.career.leagueIndex);
    const hitFlash =
      this.elapsedSec >= this.lastPlayerHitSec &&
      this.elapsedSec - this.lastPlayerHitSec <= 0.18;
    const damageFlash =
      this.elapsedSec >= this.lastPlayerDamagedSec &&
      this.elapsedSec - this.lastPlayerDamagedSec <= 0.28;

    return {
      seed: this.seed,
      stageId: this.stageId,
      battleMode: this.arena.battleMode,
      matchKind: this.activeMatchKind,
      activeBet: this.activeBet,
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
      goalDistanceWhite: this.getTeamGoalDistance('white'),
      goalDistanceBlack: this.getTeamGoalDistance('black'),
      mazeWinnerName: this.mazeWinnerName,
      totalKOs: this.totalKOs,
      matchCount: this.career.totalMatches,
      wins: this.career.totalWins,
      credits: this.career.credits,
      currentWinStreak: this.career.currentWinStreak,
      bestWinStreak: this.career.bestWinStreak,
      bestContractMult: this.career.bestContractMult,
      arenaMatches: this.career.arenaMatches,
      arenaWins: this.career.arenaWins,
      arenaStreak: this.career.arenaStreak,
      arenaBestStreak: this.career.arenaBestStreak,
      leagueIndex: league.index,
      leagueName: league.name,
      leagueWins: this.career.leagueWins,
      leagueWinsRequired: PROGRESSION_CONFIG.leagueWinsToPromote,
      playerUnit: {
        x: Number((player ? player.x : 0).toFixed(4)),
        z: Number((player ? player.z : 0).toFixed(4)),
        hp: Number((player ? player.hp : 0).toFixed(2)),
        ink: Number((player ? player.ink : 0).toFixed(2)),
        swimming: player ? player.swimming : false,
        alive: player ? player.alive : false,
        respawnTimer: Number((player ? player.respawnTimer : 0).toFixed(2)),
        hitFlash,
        damageFlash,
        kills: player ? player.kills : 0,
        deaths: player ? player.deaths : 0,
        paintedTiles: player ? player.paintedTiles : 0,
      },
      matchResult: this.matchResult,
    };
  }

  toSaveData(nowMs: number = Date.now()): SaveData {
    const currentScene = this.sceneGraph.getState();
    const saveScene = currentScene === 'boot' ? 'title' : currentScene;
    const savedCareer = cloneCareer(this.career);
    if (Number.isFinite(nowMs) && nowMs >= 0) {
      savedCareer.lastSavedAtMs = Math.floor(nowMs);
      this.career.lastSavedAtMs = savedCareer.lastSavedAtMs;
    }

    return {
      version: SAVE_VERSION,
      stageId: this.stageId,
      battleMode: this.arena.battleMode,
      soundEnabled: this.soundEnabled,
      seed: this.seed,
      rngState: this.rng.getState(),
      elapsedSec: this.elapsedSec,
      quality: this.quality,
      controlMode: this.controlMode,
      simSpeed: this.simSpeed,
      scene: saveScene,
      matchCount: savedCareer.totalMatches,
      wins: savedCareer.totalWins,
      totalKOs: this.totalKOs,
      career: savedCareer,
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
    this.quality = data.quality;
    if (data.soundEnabled !== undefined) {
      this.soundEnabled = data.soundEnabled;
    }
    this.career = cloneCareer(data.career);
    this.customRoster = null;
    this.activeMatchKind = 'free';
    this.activeContracts = [];
    this.activeBet = null;
    this.resetMatch(data.seed, data.stageId);
    this.controlMode = data.controlMode;
    this.simSpeed = data.simSpeed;
    this.rng.setState(data.rngState);
    this.elapsedSec = data.elapsedSec;
    this.stepCount = Math.round(data.elapsedSec / WORLD_CONFIG.fixedDt);
    this.substepAccumulator = 0;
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
      unit.burstRemaining = 0;
    }

    this.projectiles = [];
    this.endgameAnnounced = this.getMatchDurationSec() - this.elapsedSec <= 15;
    this.lastCountdownSec = Math.min(
      11,
      Math.ceil(Math.max(0, this.getMatchDurationSec() - this.elapsedSec)) + 1,
    );
    this.sceneGraph.setStateUnsafe(data.scene);

    if (data.scene === 'gameover') {
      const stats = this.ensureBoardStatsCache().stats;
      const winner: TeamId | 'draw' =
        stats.whiteCount > stats.blackCount
          ? 'white'
          : stats.blackCount > stats.whiteCount
            ? 'black'
            : 'draw';
      const player = this.units[0];
      const league = getLeagueDefinition(this.career.leagueIndex);
      const rate =
        winner === 'white'
          ? 1.0
          : winner === 'draw'
            ? 0.6
            : PROGRESSION_CONFIG.lossRewardRate;
      this.matchResult = {
        winner,
        clearReason:
          this.arena.battleMode === 'maze' ? 'maze_distance' : 'turf_score',
        mazeWinnerName: null,
        matchKind: 'league',
        whiteRatio: Number(stats.whiteRatio.toFixed(4)),
        blackRatio: Number(stats.blackRatio.toFixed(4)),
        rewardCredits: Math.round(league.winCredits * rate),
        betCredits: 0,
        betNetCredits: 0,
        betOutcome: 'none',
        contractMultiplier: 1.0,
        promoted: false,
        leagueName: league.name,
        playerKills: player ? player.kills : 0,
        playerDeaths: player ? player.deaths : 0,
        playerPainted: player ? player.paintedTiles : 0,
      };
    } else {
      this.matchResult = null;
    }

    return { ok: true };
  }
}

function runSingleHeadlessMatch(
  roster: readonly AgentProfile[],
  stageId: StageId,
  seed: number,
): {
  readonly winner: TeamId | 'draw';
  readonly clearReason: MatchClearReason;
  readonly whiteRatio: number;
  readonly blackRatio: number;
  readonly totalKOs: number;
} {
  const sim = new GameWorld(seed, 'low', stageId);
  sim.setCustomRoster(roster);
  sim.resetMatch(seed, stageId);
  sim.setControlMode('spectate');
  sim.start();
  sim.fastForward(STAGE_PRESETS[stageId].durationSec);
  const metrics = sim.getMetrics();
  return {
    winner: metrics.matchResult?.winner ?? 'draw',
    clearReason: metrics.matchResult?.clearReason ?? 'turf_score',
    whiteRatio: metrics.whiteRatio,
    blackRatio: metrics.blackRatio,
    totalKOs: metrics.totalKOs,
  };
}

/**
 * 任意の白チーム・黒チーム構成で複数試合をヘッドレス早送りし、勝率と平均塗り率を計測する。
 */
export function runHeadToHeadBenchmark(
  whiteTeam: readonly [AgentProfile, AgentProfile],
  blackTeam: readonly [AgentProfile, AgentProfile],
  stageId: StageId,
  matches: number,
  leagueIndex = 0,
  seedBase = 1001,
): BenchmarkReport {
  const safeMatches = clamp(Math.floor(matches), 1, 50);
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let sumWhite = 0;
  let sumBlack = 0;
  let sumKOs = 0;

  for (let i = 0; i < safeMatches; i++) {
    const outcome = runSingleHeadlessMatch(
      [whiteTeam[0], whiteTeam[1], blackTeam[0], blackTeam[1]],
      stageId,
      (seedBase + i * 37) >>> 0,
    );
    if (outcome.winner === 'white') {
      wins += 1;
    } else if (outcome.winner === 'black') {
      losses += 1;
    } else {
      draws += 1;
    }
    sumWhite += outcome.whiteRatio;
    sumBlack += outcome.blackRatio;
    sumKOs += outcome.totalKOs;
  }

  const league = getLeagueDefinition(leagueIndex);
  return {
    matches: safeMatches,
    wins,
    losses,
    draws,
    winRate: Number((wins / safeMatches).toFixed(4)),
    avgWhiteRatio: Number((sumWhite / safeMatches).toFixed(4)),
    avgBlackRatio: Number((sumBlack / safeMatches).toFixed(4)),
    avgKOs: Number((sumKOs / safeMatches).toFixed(2)),
    stageId,
    battleMode: STAGE_PRESETS[stageId].mode,
    leagueIndex: league.index,
    leagueName: league.name,
  };
}
