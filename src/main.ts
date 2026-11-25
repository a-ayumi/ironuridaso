import './styles/main.css';
import {
  BATTLE_CONFIG,
  type ControlMode,
  type QualityLevel,
  SAVE_KEY,
  STAGE_PRESETS,
  type StageId,
  WORLD_CONFIG,
} from './config/constants';
import { GameWorld } from './core/world';
import { attachDebugBridge } from './debug/debugBridge';
import { DioramaRenderer } from './render/dioramaRenderer';
import { HudController } from './ui/hud';
import { InputController } from './ui/inputController';

interface BootOptions {
  seed: number;
  quality: QualityLevel;
  autostart: boolean;
  mode: ControlMode;
  stage: StageId;
}

function parseBootOptions(search: string): BootOptions {
  const params = new URLSearchParams(search);
  const rawSeed = params.get('seed');
  let seed: number = BATTLE_CONFIG.defaultSeed;
  if (rawSeed !== null) {
    const parsed = Number(rawSeed);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 0xffffffff) {
      seed = parsed;
    }
  }
  const quality: QualityLevel =
    params.get('quality') === 'low' ? 'low' : 'high';
  const autostartParam = params.get('autostart');
  const autostart = autostartParam === '1' || autostartParam === 'true';
  const modeParam = params.get('mode');
  const mode: ControlMode = modeParam === 'spectate' ? 'spectate' : 'manual';
  const stageParam = params.get('stage');
  const stage: StageId = stageParam === 'small' ? 'small' : 'large';
  return { seed, quality, autostart, mode, stage };
}

function readRawSave(): unknown | null {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function bootstrap(): void {
  const appEl = document.getElementById('app');
  if (!appEl) {
    throw new Error('#app が見つかりません');
  }

  const opts = parseBootOptions(window.location.search);
  let currentSeed = opts.seed;
  const world = new GameWorld(currentSeed, opts.quality, opts.stage);
  world.setControlMode(opts.mode);
  if (opts.autostart) {
    world.start();
  }

  const renderer = new DioramaRenderer(appEl, world);
  let renderEnabled = true;

  const hasSavedInitial = readRawSave() !== null;

  const saveToStorage = (): boolean => {
    try {
      const payload = JSON.stringify(world.toSaveData());
      window.localStorage.setItem(SAVE_KEY, payload);
      hud.setHasSaved(true);
      hud.showToast('セーブデータを保存しました');
      return true;
    } catch {
      hud.showToast('保存に失敗しました');
      return false;
    }
  };

  const loadFromStorage = (): { ok: true } | { ok: false; error: string } => {
    const raw = readRawSave();
    if (raw === null) {
      hud.showToast('有効なセーブデータがありません');
      return { ok: false, error: 'missing or invalid json' };
    }
    const res = world.loadSaveData(raw);
    if (!res.ok) {
      hud.showToast('破損セーブを検出したため破棄しました');
      try {
        window.localStorage.removeItem(SAVE_KEY);
      } catch {
        // storage disabled
      }
      hud.setHasSaved(false);
      return res;
    }
    currentSeed = world.getMetrics().seed;
    renderer.setQuality(world.quality);
    syncVisuals();
    hud.showToast('セーブデータを復元しました');
    return { ok: true };
  };

  const applyQuality = (quality: QualityLevel): void => {
    world.setQuality(quality);
    renderer.setQuality(quality);
    syncVisuals();
  };

  const applyControlMode = (mode: ControlMode): void => {
    world.setControlMode(mode);
    syncVisuals();
  };

  const applySimSpeed = (speed: 1 | 2): void => {
    world.setSimSpeed(speed);
    syncVisuals();
  };

  const applyStage = (stageId: StageId, autoStart: boolean): void => {
    world.setStage(stageId);
    if (autoStart) {
      world.start();
    }
    syncVisuals();
  };

  const startRematch = (): void => {
    currentSeed = (currentSeed + 1) >>> 0;
    world.resetMatch(currentSeed, world.getStageId());
    world.start();
    syncVisuals();
    hud.showToast(`新しい試合を開始しました (seed: ${currentSeed})`);
  };

  const hud = new HudController(
    appEl,
    {
      onStartManual: () => {
        world.setControlMode('manual');
        world.start();
        syncVisuals();
      },
      onStartSpectate: () => {
        world.setControlMode('spectate');
        world.start();
        syncVisuals();
      },
      onSelectStage: (stageId) => {
        applyStage(stageId, false);
      },
      onToggleStage: () => {
        const nextStage: StageId =
          world.getStageId() === 'small' ? 'large' : 'small';
        const wasTitle = world.sceneGraph.getState() === 'title';
        applyStage(nextStage, !wasTitle);
        hud.showToast(
          `ステージを「${STAGE_PRESETS[nextStage].label}」に切替えました`,
        );
      },
      onLoadSaved: () => {
        loadFromStorage();
      },
      onToggleControlMode: () => {
        const nextMode: ControlMode =
          world.getMetrics().controlMode === 'manual' ? 'spectate' : 'manual';
        applyControlMode(nextMode);
        hud.showToast(
          nextMode === 'spectate'
            ? 'AI観戦モード（俯瞰）に切替えました'
            : '手動操作モード（TPS）に切替えました',
        );
      },
      onToggleSimSpeed: () => {
        const nextSpeed: 1 | 2 = world.getMetrics().simSpeed === 1 ? 2 : 1;
        applySimSpeed(nextSpeed);
      },
      onToggleQuality: () => {
        applyQuality(world.quality === 'high' ? 'low' : 'high');
      },
      onTogglePause: () => {
        const state = world.sceneGraph.getState();
        if (state === 'playing') {
          world.pause();
        } else if (state === 'paused') {
          world.resume();
        }
        syncVisuals();
      },
      onSave: () => {
        saveToStorage();
      },
      onRematch: () => {
        startRematch();
      },
    },
    hasSavedInitial,
  );

  const canvasEl =
    appEl.querySelector<HTMLCanvasElement>('canvas.stage-canvas') ?? appEl;
  const input = new InputController({
    canvas: canvasEl,
    touchContainer: hud.getTouchContainer(),
    getTpsYaw: () => renderer.getTpsYaw(),
    addTpsYaw: (deltaYaw) => {
      renderer.setTpsYaw(renderer.getTpsYaw() + deltaYaw);
    },
    isManualPlaying: () => {
      const m = world.getMetrics();
      return m.sceneState === 'playing' && m.controlMode === 'manual';
    },
    onPointerLockChange: (locked) => {
      hud.setPointerLocked(locked);
    },
  });

  const syncVisuals = (): void => {
    const metrics = world.getMetrics();
    input.setTouchVisible(
      metrics.sceneState === 'playing' && metrics.controlMode === 'manual',
    );
    renderer.sync(world);
    hud.update(metrics, world.getCommentary());
    if (renderEnabled) {
      renderer.render();
    }
  };

  attachDebugBridge({
    world,
    renderer,
    onSyncVisuals: syncVisuals,
    onSetRenderEnabled: (enabled) => {
      renderEnabled = enabled;
    },
    onSetQuality: applyQuality,
    onSetControlMode: applyControlMode,
    onSetSimSpeed: applySimSpeed,
    onSetStage: (stageId) => {
      const wasActive = world.sceneGraph.getState() === 'playing';
      applyStage(stageId, wasActive);
    },
    onSave: saveToStorage,
    onLoadSaved: loadFromStorage,
  });

  syncVisuals();

  window.addEventListener('resize', () => {
    renderer.resize(appEl.clientWidth, appEl.clientHeight);
    if (renderEnabled) {
      renderer.render();
    }
  });

  let lastInputAt = performance.now();
  const markActive = () => {
    lastInputAt = performance.now();
  };
  window.addEventListener('pointerdown', markActive, { passive: true });
  window.addEventListener('pointermove', markActive, { passive: true });
  window.addEventListener('keydown', markActive);

  let lastFrameAt = performance.now();
  let lastRenderAt = 0;

  const tick = (now: number) => {
    window.requestAnimationFrame(tick);

    if (document.visibilityState === 'hidden') {
      lastFrameAt = now;
      return;
    }

    const idleSec = (now - lastInputAt) / 1000;
    const baseFps =
      world.quality === 'high'
        ? WORLD_CONFIG.fpsCapHigh
        : WORLD_CONFIG.fpsCapLow;
    const targetFps =
      idleSec > WORLD_CONFIG.idleThresholdSec
        ? Math.min(baseFps, WORLD_CONFIG.idleFpsCap)
        : baseFps;
    const minFrameIntervalMs = 1000 / targetFps;

    if (now - lastRenderAt < minFrameIntervalMs * 0.92) {
      return;
    }

    const rawDt = (now - lastFrameAt) / 1000;
    lastFrameAt = now;
    lastRenderAt = now;

    const maxDt = WORLD_CONFIG.fixedDt * WORLD_CONFIG.maxSubstepsPerFrame;
    const clampedDt = Math.min(Math.max(0, rawDt), maxDt);

    const beforeMetrics = world.getMetrics();
    if (
      beforeMetrics.sceneState === 'playing' &&
      beforeMetrics.controlMode === 'manual'
    ) {
      input.stepYaw(clampedDt);
      const cmd = input.getCommand(
        beforeMetrics.playerUnit.x,
        beforeMetrics.playerUnit.z,
      );
      world.setPlayerInput(cmd);
    }

    world.update(clampedDt);
    const metrics = world.getMetrics();
    input.setTouchVisible(
      metrics.sceneState === 'playing' && metrics.controlMode === 'manual',
    );
    renderer.sync(world);
    hud.update(metrics, world.getCommentary());
    if (renderEnabled) {
      renderer.render();
    }
  };

  window.requestAnimationFrame(tick);
}

bootstrap();
