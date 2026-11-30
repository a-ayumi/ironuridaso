import type {
  ControlMode,
  QualityLevel,
  ShotPatternId,
  SimSpeed,
  StageId,
  TeamId,
} from '../config/constants';
import type { CareerState, MemberId, ParamKey } from '../core/progression';
import type {
  ArenaCard,
  BenchmarkReport,
  GameWorld,
  QuickMatchSummary,
  WorldMetrics,
} from '../core/world';
import type { Locale } from '../i18n';
import type { AdKind, PlatformStatus } from '../platform';
import type { DioramaRenderer } from '../render/dioramaRenderer';
import type { DockTab } from '../ui/quickTuneDock';

export interface GameDebugBridge {
  readonly world: GameWorld;
  readonly renderer: DioramaRenderer;
  state: () => WorldMetrics;
  seed: (nextSeed: number) => void;
  start: () => boolean;
  step: (dt?: number) => void;
  fastForward: (seconds: number) => void;
  setRenderEnabled: (enabled: boolean) => void;
  setQuality: (quality: QualityLevel) => void;
  setControlMode: (mode: ControlMode) => void;
  setSimSpeed: (speed: SimSpeed) => void;
  setStage: (stageId: StageId) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setShotPattern: (memberId: MemberId, pattern: ShotPatternId) => boolean;
  adjustParam: (memberId: MemberId, key: ParamKey, delta: number) => boolean;
  setQuickDockOpen: (open: boolean) => void;
  getArenaCard: () => ArenaCard;
  startArenaBet: (card: ArenaCard, side: TeamId, betCredits: number) => boolean;
  getCameraMode: () => 'tps' | 'overview';
  openManager: (tab?: DockTab) => void;
  closeManager: () => void;
  career: () => CareerState;
  benchmark: (matches?: number) => BenchmarkReport;
  quickMatch: (count?: number) => QuickMatchSummary;
  save: () => boolean;
  loadSaved: () => { ok: true } | { ok: false; error: string };
  exportGraphs: () => { scene: string; actorAi: string };
  platformStatus: () => PlatformStatus;
  testAd: (kind: AdKind) => Promise<boolean>;
  getLocale: () => Locale;
  setLocale: (locale: Locale) => void;
}

declare global {
  interface Window {
    __game?: GameDebugBridge;
  }
}

export interface DebugBridgeDeps {
  world: GameWorld;
  renderer: DioramaRenderer;
  onSyncVisuals: () => void;
  onSetRenderEnabled: (enabled: boolean) => void;
  onSetQuality: (quality: QualityLevel) => void;
  onSetControlMode: (mode: ControlMode) => void;
  onSetSimSpeed: (speed: SimSpeed) => void;
  onSetStage: (stageId: StageId) => void;
  onSetSoundEnabled: (enabled: boolean) => void;
  onSetShotPattern: (memberId: MemberId, pattern: ShotPatternId) => boolean;
  onAdjustParam: (memberId: MemberId, key: ParamKey, delta: number) => boolean;
  onSetQuickDockOpen: (open: boolean) => void;
  onGetArenaCard: () => ArenaCard;
  onStartArenaBet: (
    card: ArenaCard,
    side: TeamId,
    betCredits: number,
  ) => boolean;
  onOpenManager: (tab?: DockTab) => void;
  onCloseManager: () => void;
  onRunBenchmark: (matches?: number) => BenchmarkReport;
  onQuickMatch: (count?: number) => QuickMatchSummary;
  onSave: () => boolean;
  onLoadSaved: () => { ok: true } | { ok: false; error: string };
  onGetPlatformStatus: () => PlatformStatus;
  onTestAd: (kind: AdKind) => Promise<boolean>;
  onGetLocale: () => Locale;
  onSetLocale: (locale: Locale) => void;
}

/**
 * Playwright ハーネスから利用する統一デバッグ入口。
 */
export function attachDebugBridge(deps: DebugBridgeDeps): GameDebugBridge {
  const bridge: GameDebugBridge = {
    world: deps.world,
    renderer: deps.renderer,
    state: () => deps.world.getMetrics(),
    seed: (nextSeed: number) => {
      deps.world.reset(nextSeed, deps.world.quality, deps.world.getStageId());
      deps.onSyncVisuals();
    },
    start: () => {
      const changed = deps.world.start();
      deps.onSyncVisuals();
      return changed;
    },
    step: (dt = 1 / 30) => {
      deps.world.update(dt);
      deps.onSyncVisuals();
    },
    fastForward: (seconds: number) => {
      deps.world.fastForward(seconds);
      deps.onSyncVisuals();
    },
    setRenderEnabled: (enabled: boolean) => {
      deps.onSetRenderEnabled(enabled);
    },
    setQuality: (quality: QualityLevel) => {
      deps.onSetQuality(quality);
    },
    setControlMode: (mode: ControlMode) => {
      deps.onSetControlMode(mode);
    },
    setSimSpeed: (speed: SimSpeed) => {
      deps.onSetSimSpeed(speed);
    },
    setStage: (stageId: StageId) => {
      deps.onSetStage(stageId);
    },
    setSoundEnabled: (enabled: boolean) => {
      deps.onSetSoundEnabled(enabled);
    },
    setShotPattern: (memberId: MemberId, pattern: ShotPatternId) =>
      deps.onSetShotPattern(memberId, pattern),
    adjustParam: (memberId: MemberId, key: ParamKey, delta: number) =>
      deps.onAdjustParam(memberId, key, delta),
    setQuickDockOpen: (open: boolean) => {
      deps.onSetQuickDockOpen(open);
    },
    getArenaCard: () => deps.onGetArenaCard(),
    startArenaBet: (card: ArenaCard, side: TeamId, betCredits: number) =>
      deps.onStartArenaBet(card, side, betCredits),
    getCameraMode: () => deps.renderer.getActiveCameraMode(),
    openManager: (tab?: DockTab) => {
      deps.onOpenManager(tab);
    },
    closeManager: () => {
      deps.onCloseManager();
    },
    career: () => deps.world.getCareer(),
    benchmark: (matches = 10) => deps.onRunBenchmark(matches),
    quickMatch: (count = 1) => deps.onQuickMatch(count),
    save: () => deps.onSave(),
    loadSaved: () => deps.onLoadSaved(),
    exportGraphs: () => ({
      scene: deps.world.sceneGraph.toMermaid(),
      actorAi: deps.world.actorGraph.toMermaid(),
    }),
    platformStatus: () => deps.onGetPlatformStatus(),
    testAd: (kind: AdKind) => deps.onTestAd(kind),
    getLocale: () => deps.onGetLocale(),
    setLocale: (locale: Locale) => deps.onSetLocale(locale),
  };

  window.__game = bridge;
  return bridge;
}
