import type { ControlMode, QualityLevel, StageId } from '../config/constants';
import type { GameWorld, WorldMetrics } from '../core/world';
import type { DioramaRenderer } from '../render/dioramaRenderer';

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
  setSimSpeed: (speed: 1 | 2) => void;
  setStage: (stageId: StageId) => void;
  getCameraMode: () => 'tps' | 'overview';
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
  onSetSimSpeed: (speed: 1 | 2) => void;
  onSetStage: (stageId: StageId) => void;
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
    setSimSpeed: (speed: 1 | 2) => {
      deps.onSetSimSpeed(speed);
    },
    setStage: (stageId: StageId) => {
      deps.onSetStage(stageId);
    },
    getCameraMode: () => deps.renderer.getActiveCameraMode(),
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
