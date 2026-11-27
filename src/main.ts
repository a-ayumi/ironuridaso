import './styles/main.css';
import { SoundEngine } from './audio/soundEngine';
import {
  BATTLE_CONFIG,
  type ControlMode,
  type QualityLevel,
  SAVE_KEY,
  type ShotPatternId,
  type SimSpeed,
  STAGE_IDS,
  STAGE_PRESETS,
  type StageId,
  WORLD_CONFIG,
} from './config/constants';
import type { ContractId, MemberId, ParamKey } from './core/progression';
import { type ArenaCard, GameWorld } from './core/world';
import { attachDebugBridge } from './debug/debugBridge';
import { DioramaRenderer } from './render/dioramaRenderer';
import { HudController } from './ui/hud';
import { InputController } from './ui/inputController';
import { ManagerPanel, type ManagerTab } from './ui/managerPanel';
import { QuickTuneDock } from './ui/quickTuneDock';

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
  const stage: StageId =
    stageParam && (STAGE_IDS as readonly string[]).includes(stageParam)
      ? (stageParam as StageId)
      : 'large';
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

function nextSimSpeed(current: SimSpeed): SimSpeed {
  if (current === 1) return 2;
  if (current === 2) return 4;
  return 1;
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
  const soundEngine = new SoundEngine();
  soundEngine.setEnabled(world.soundEnabled);
  let renderEnabled = true;
  let lastAudioFxId = 0;
  let quickDockUserOverride: boolean | null = null;
  let currentArenaCard: ArenaCard | null = null;

  const isDesktopWide = (): boolean => window.innerWidth >= 900;
  const resolveDockOpen = (mode: ControlMode): boolean =>
    quickDockUserOverride !== null
      ? quickDockUserOverride
      : isDesktopWide() && mode === 'spectate';

  const getOrCreateArenaCard = (): ArenaCard => {
    if (!currentArenaCard) {
      currentArenaCard = world.generateArenaCard();
    }
    return currentArenaCard;
  };

  const flushAudioFxCursor = (): void => {
    const evs = world.getRecentFxEvents(lastAudioFxId);
    for (const ev of evs) {
      if (ev.id > lastAudioFxId) {
        lastAudioFxId = ev.id;
      }
    }
  };

  const hasSavedInitial = readRawSave() !== null;

  const saveToStorage = (): boolean => {
    try {
      const payload = JSON.stringify(world.toSaveData(Date.now()));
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
      hud.showToast('旧版または破損セーブを破棄しました');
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
    soundEngine.setEnabled(world.soundEnabled);
    lastAudioFxId = 0;
    flushAudioFxCursor();
    syncVisuals();
    const idle = world.getPendingIdleCredits(Date.now());
    if (idle.credits > 0) {
      hud.showToast(
        `復元完了：放置収益 +${idle.credits} CR を「メニュー」から回収できます`,
      );
    } else {
      hud.showToast('セーブデータを復元しました');
    }
    return { ok: true };
  };

  const applyQuality = (quality: QualityLevel): void => {
    world.setQuality(quality);
    renderer.setQuality(quality);
    syncVisuals();
  };

  const applyControlMode = (mode: ControlMode): void => {
    world.setControlMode(mode);
    quickDockUserOverride = null;
    syncVisuals();
  };

  const applySoundEnabled = (enabled: boolean): void => {
    world.setSoundEnabled(enabled);
    soundEngine.setEnabled(enabled);
    syncVisuals();
  };

  const applySimSpeed = (speed: SimSpeed): void => {
    world.setSimSpeed(speed);
    syncVisuals();
  };

  const applyStage = (stageId: StageId, autoStart: boolean): void => {
    world.setStage(stageId);
    lastAudioFxId = 0;
    if (autoStart) {
      world.start();
    }
    syncVisuals();
  };

  const startRematch = (): void => {
    currentSeed = (currentSeed + 1) >>> 0;
    world.setCustomRoster(null);
    world.resetMatch(currentSeed, world.getStageId());
    lastAudioFxId = 0;
    world.start();
    syncVisuals();
    hud.showToast(`新しい試合を開始しました (seed: ${currentSeed})`);
  };

  const openManager = (tab?: ManagerTab): void => {
    input.exitPointerLock();
    managerPanel.open(tab);
    syncVisuals();
  };

  const closeManager = (): void => {
    managerPanel.close();
    syncVisuals();
  };

  const runQuickMatch = (count = 1, contracts: readonly ContractId[] = []) => {
    const summary = world.simulateQuickMatches(count, contracts);
    managerPanel.setQuickMatchSummary(summary);
    syncVisuals();
    return summary;
  };

  const runBenchmark = (matches = 10) => {
    const report = world.runBenchmark(matches);
    managerPanel.setBenchmarkReport(report);
    syncVisuals();
    return report;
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
      onOpenManager: (tab) => {
        openManager(tab);
      },
      onSelectStage: (stageId) => {
        applyStage(stageId, false);
      },
      onToggleStage: () => {
        const currentIdx = STAGE_IDS.indexOf(world.getStageId());
        const nextStage =
          STAGE_IDS[(currentIdx + 1) % STAGE_IDS.length] ?? 'large';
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
        applySimSpeed(nextSimSpeed(world.getMetrics().simSpeed));
      },
      onToggleQuality: () => {
        applyQuality(world.quality === 'high' ? 'low' : 'high');
      },
      onToggleSound: () => {
        soundEngine.unlock();
        const nextSound = !world.soundEnabled;
        applySoundEnabled(nextSound);
        hud.showToast(
          nextSound ? '効果音を ON にしました' : '効果音を OFF にしました',
        );
      },
      onToggleQuickDock: () => {
        const currentOpen = resolveDockOpen(world.getMetrics().controlMode);
        quickDockUserOverride = !currentOpen;
        syncVisuals();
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
      onFastFinishArena: () => {
        const rem = world.getMetrics().remainingSec;
        if (rem > 0) {
          world.fastForward(rem + 1);
          flushAudioFxCursor();
          currentArenaCard = null;
          syncVisuals();
        }
      },
    },
    hasSavedInitial,
  );

  const managerPanel = new ManagerPanel(appEl, {
    getCareer: () => world.getCareer(),
    getPendingIdleCredits: () => world.getPendingIdleCredits(Date.now()),
    onClaimIdleCredits: () => {
      const res = world.claimIdleCredits(Date.now());
      syncVisuals();
      return res;
    },
    onClaimBailout: () => {
      const added = world.claimBailoutCredits();
      if (added > 0) syncVisuals();
      return added;
    },
    onStartLeagueMatch: (mode, options) => {
      currentSeed = (currentSeed + 17) >>> 0;
      world.startLeagueMatch(mode, currentSeed, options);
      lastAudioFxId = 0;
      quickDockUserOverride = null;
      syncVisuals();
      hud.showToast(`${world.getMetrics().leagueName} のリーグ戦を開始`);
    },
    onQuickMatch: (count, contracts) => runQuickMatch(count, contracts),
    getArenaCard: () => getOrCreateArenaCard(),
    onDrawArenaCard: () => {
      currentArenaCard = world.generateArenaCard();
      return currentArenaCard;
    },
    onStartArenaBet: (card, side, betCredits) => {
      const ok = world.startArenaBetMatch(card, side, betCredits);
      if (ok) {
        currentArenaCard = null;
        lastAudioFxId = 0;
        syncVisuals();
        hud.showToast(
          `AI賭場スタート：${side === 'white' ? '白' : '黒'}へ ${betCredits} CR ベット`,
        );
      }
      return ok;
    },
    onAdjustParam: (memberId, key, delta) => {
      const ok = world.adjustParam(memberId, key, delta);
      if (ok) syncVisuals();
      return ok;
    },
    onResetParams: (memberId) => {
      const ok = world.resetParams(memberId);
      if (ok) syncVisuals();
      return ok;
    },
    onApplyPreset: (memberId, preset) => {
      const ok = world.applyPreset(memberId, preset);
      if (ok) syncVisuals();
      return ok;
    },
    onBuyPointsCap: (memberId) => {
      const ok = world.buyPointsCap(memberId);
      if (ok) syncVisuals();
      return ok;
    },
    onSelectShotPattern: (memberId, pattern) => {
      const ok = world.setShotPattern(memberId, pattern);
      if (ok) syncVisuals();
      return ok;
    },
    onBuyPromptSlot: (memberId) => {
      const ok = world.buyPromptSlot(memberId);
      if (ok) syncVisuals();
      return ok;
    },
    onUpdatePrompt: (memberId, slotIndex, patch) => {
      const ok = world.updatePrompt(memberId, slotIndex, patch);
      if (ok) syncVisuals();
      return ok;
    },
    onRunBenchmark: (matches) => runBenchmark(matches),
    onNotify: (message) => {
      hud.showToast(message);
    },
    onOpenStateChange: () => {
      syncVisuals();
    },
  });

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
      if (managerPanel.isOpen()) return false;
      const m = world.getMetrics();
      return m.sceneState === 'playing' && m.controlMode === 'manual';
    },
    onPointerLockChange: (locked) => {
      hud.setPointerLocked(locked);
    },
  });

  const quickDock = new QuickTuneDock(hud.getDockContainer(), {
    getCareer: () => world.getCareer(),
    onAdjustParam: (memberId, key, delta) => {
      const ok = world.adjustParam(memberId, key, delta);
      if (ok) syncVisuals();
      return ok;
    },
    onResetParams: (memberId) => {
      const ok = world.resetParams(memberId);
      if (ok) syncVisuals();
      return ok;
    },
    onApplyPreset: (memberId, preset) => {
      const ok = world.applyPreset(memberId, preset);
      if (ok) syncVisuals();
      return ok;
    },
    onSelectShotPattern: (memberId, pattern) => {
      const ok = world.setShotPattern(memberId, pattern);
      if (ok) {
        hud.showToast(
          `${memberId.toUpperCase()} の弾種を変更し即時反映しました`,
        );
        syncVisuals();
      }
      return ok;
    },
    onUpdatePrompt: (memberId, slotIndex, patch) => {
      const ok = world.updatePrompt(memberId, slotIndex, patch);
      if (ok) syncVisuals();
      return ok;
    },
    onOpenManager: (tab) => {
      openManager(tab);
    },
    onToggleOpen: (open) => {
      quickDockUserOverride = open;
      syncVisuals();
    },
  });

  const computeGoalRelAngleRad = (
    metrics: ReturnType<typeof world.getMetrics>,
  ): number | null => {
    const goal = world.getArena().goalPoint;
    if (!goal || metrics.battleMode !== 'maze') return null;
    const dx = goal.x - metrics.playerUnit.x;
    const dz = goal.z - metrics.playerUnit.z;
    const yaw = renderer.getTpsYaw();
    const fwdDot = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    const rightDot = dx * -Math.cos(yaw) + dz * Math.sin(yaw);
    return Math.atan2(rightDot, fwdDot);
  };

  const syncVisuals = (): void => {
    const metrics = world.getMetrics();
    const allowTouch =
      !managerPanel.isOpen() &&
      metrics.sceneState === 'playing' &&
      metrics.controlMode === 'manual';
    input.setTouchVisible(allowTouch);
    const dockOpen = resolveDockOpen(metrics.controlMode);
    const dockSceneVisible =
      metrics.sceneState === 'playing' &&
      metrics.matchKind !== 'arena' &&
      !managerPanel.isOpen();
    quickDock.setState(dockOpen, dockSceneVisible);
    hud.setQuickDockOpen(dockOpen && metrics.matchKind !== 'arena');
    hud.setSoundEnabled(world.soundEnabled);
    renderer.sync(world);
    hud.update(metrics, world.getCommentary(), computeGoalRelAngleRad(metrics));
    if (managerPanel.isOpen()) {
      managerPanel.render();
    }
    if (renderEnabled) {
      renderer.render();
    }
  };

  attachDebugBridge({
    world,
    renderer,
    onSyncVisuals: () => {
      flushAudioFxCursor();
      syncVisuals();
    },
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
    onSetSoundEnabled: (enabled) => {
      applySoundEnabled(enabled);
    },
    onSetShotPattern: (memberId: MemberId, pattern: ShotPatternId) => {
      const ok = world.setShotPattern(memberId, pattern);
      if (ok) syncVisuals();
      return ok;
    },
    onAdjustParam: (memberId: MemberId, key: ParamKey, delta: number) => {
      const ok = world.adjustParam(memberId, key, delta);
      if (ok) syncVisuals();
      return ok;
    },
    onSetQuickDockOpen: (open: boolean) => {
      quickDockUserOverride = open;
      syncVisuals();
    },
    onGetArenaCard: () => getOrCreateArenaCard(),
    onStartArenaBet: (card, side, betCredits) => {
      const ok = world.startArenaBetMatch(card, side, betCredits);
      if (ok) {
        currentArenaCard = null;
        lastAudioFxId = 0;
        syncVisuals();
      }
      return ok;
    },
    onOpenManager: openManager,
    onCloseManager: closeManager,
    onRunBenchmark: runBenchmark,
    onQuickMatch: (count = 1) => runQuickMatch(count),
    onSave: saveToStorage,
    onLoadSaved: loadFromStorage,
  });

  if (!opts.autostart && hasSavedInitial) {
    hud.showToast(
      '保存データがあります。「続きから」で再開・放置収益回収ができます',
    );
  }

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
    soundEngine.unlock();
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

    if (managerPanel.isOpen()) {
      return;
    }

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

    const fxEvents = world.getRecentFxEvents(lastAudioFxId);
    for (const ev of fxEvents) {
      if (ev.id > lastAudioFxId) {
        lastAudioFxId = ev.id;
      }
    }
    if (
      fxEvents.length > 0 &&
      soundEngine.isEnabled() &&
      beforeMetrics.sceneState === 'playing'
    ) {
      soundEngine.playEvents(fxEvents);
    }

    const metrics = world.getMetrics();
    input.setTouchVisible(
      metrics.sceneState === 'playing' && metrics.controlMode === 'manual',
    );
    const dockOpen = resolveDockOpen(metrics.controlMode);
    const dockSceneVisible =
      metrics.sceneState === 'playing' && metrics.matchKind !== 'arena';
    quickDock.setState(dockOpen, dockSceneVisible);
    hud.setQuickDockOpen(dockOpen && metrics.matchKind !== 'arena');
    renderer.sync(world);
    hud.update(metrics, world.getCommentary(), computeGoalRelAngleRad(metrics));
    if (renderEnabled) {
      renderer.render();
    }
  };

  window.requestAnimationFrame(tick);
}

bootstrap();
