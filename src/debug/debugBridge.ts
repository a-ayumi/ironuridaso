import type {
  ControlMode,
  QualityLevel,
  ShotPatternId,
  SimSpeed,
  StageId,
} from '../config/constants';
import type { CareerState, MemberId } from '../core/progression';
import type {
  BenchmarkReport,
  GameWorld,
  QuickMatchSummary,
  WorldMetrics,
} from '../core/world';
import type { DioramaRenderer } from '../render/dioramaRenderer';
import type { ManagerTab } from '../ui/managerPanel';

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
  setQuickDockOpen: (open: boolean) => void;
  getCameraMode: () => 'tps' | 'overview';
  openManager: (tab?: ManagerTab) => void;
  closeManager: () => void;
  career: () => CareerState;
  benchmark: (matches?: number) => BenchmarkReport;
  quickMatch: (count?: number) => QuickMatchSummary;
  save: () => boolean;
  loadSaved: () => { ok: true } | { ok: false; error: string };
  exportGraphs: () => { scene: string; actorAi: string };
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
  onSetQuickDockOpen: (open: boolean) => void;
  onOpenManager: (tab?: ManagerTab) => void;
  onCloseManager: () => void;
  onRunBenchmark: (matches?: number) => BenchmarkReport;
  onQuickMatch: (count?: number) => QuickMatchSummary;
  onSave: () => boolean;
  onLoadSaved: () => { ok: true } | { ok: false; error: string };
}

/**
 * Playwright ハーネス（verify:smoke / verify:save / verify:capture）から利用する統一デバッグ入口。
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
    setQuickDockOpen: (open: boolean) => {
      deps.onSetQuickDockOpen(open);
    },
    getCameraMode: () => deps.renderer.getActiveCameraMode(),
    openManager: (tab?: ManagerTab) => {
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
  };

  window.__game = bridge;
  return bridge;
}
