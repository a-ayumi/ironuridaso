import './styles/main.css';
import {
  type QualityLevel,
  SAVE_KEY,
  SIM_CONFIG,
  WORLD_CONFIG,
} from './config/constants';
import { GameWorld } from './core/world';
import { attachDebugBridge } from './debug/debugBridge';
import { DioramaRenderer } from './render/dioramaRenderer';
import { HudController } from './ui/hud';

function parseBootOptions(search: string): {
  seed: number;
  quality: QualityLevel;
  autostart: boolean;
} {
  const params = new URLSearchParams(search);
  const rawSeed = params.get('seed');
  let seed: number = SIM_CONFIG.defaultSeed;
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
  return { seed, quality, autostart };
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
  const world = new GameWorld(opts.seed, opts.quality);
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
    renderer.setQuality(world.quality);
    syncVisuals();
    hud.showToast('セーブデータを復元しました');
    return { ok: true };
  };

  const applyQuality = (quality: QualityLevel): void => {
    world.setQuality(quality);
    renderer.setQuality(quality);
    hud.update(world.getMetrics());
  };

  const hud = new HudController(
    appEl,
    {
      onStart: () => {
        world.start();
        syncVisuals();
      },
      onLoadSaved: () => {
        loadFromStorage();
      },
      onTogglePause: () => {
        if (world.sceneGraph.getState() === 'playing') {
          world.pause();
        } else if (world.sceneGraph.getState() === 'paused') {
          world.resume();
        }
        hud.update(world.getMetrics());
      },
      onToggleQuality: () => {
        applyQuality(world.quality === 'high' ? 'low' : 'high');
      },
      onSave: () => {
        saveToStorage();
      },
      onReset: () => {
        world.reset(opts.seed, world.quality);
        world.start();
        syncVisuals();
        hud.showToast('ワールドを初期化しました');
      },
    },
    hasSavedInitial,
  );

  const syncVisuals = (): void => {
    renderer.sync(world);
    hud.update(world.getMetrics());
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

    world.update(clampedDt);
    renderer.sync(world);
    hud.update(world.getMetrics());
    if (renderEnabled) {
      renderer.render();
    }
  };

  window.requestAnimationFrame(tick);
}

bootstrap();
