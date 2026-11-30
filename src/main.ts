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
  type StageId,
  WORLD_CONFIG,
} from './config/constants';
import type { MemberId, ParamKey } from './core/progression';
import { parseSaveData } from './core/saveSchema';
import { type ArenaCard, GameWorld } from './core/world';
import { attachDebugBridge } from './debug/debugBridge';
import {
  getDict,
  getLeagueLabel,
  getStageShortLabel,
  LANG_STORAGE_KEY,
  type LeagueRankKey,
  type Locale,
  resolveInitialLocale,
} from './i18n';
import {
  type AdLifecycleHooks,
  createPlatformManager,
  type PlatformId,
  resolvePlatformId,
} from './platform';
import { DioramaRenderer } from './render/dioramaRenderer';
import { HudController } from './ui/hud';
import { InputController } from './ui/inputController';
import { type DockTab, QuickTuneDock } from './ui/quickTuneDock';

interface BootOptions {
  seed: number;
  quality: QualityLevel;
  autostart: boolean;
  mode: ControlMode;
  stage: StageId;
  platform: PlatformId;
  mockAds: boolean;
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
  const mockAdsParam = params.get('mockads');
  const mockAds = mockAdsParam === '1' || mockAdsParam === 'true';
  const platform = resolvePlatformId(import.meta.env.VITE_PLATFORM, search);
  return { seed, quality, autostart, mode, stage, platform, mockAds };
}

function nextSimSpeed(current: SimSpeed): SimSpeed {
  if (current === 1) return 2;
  if (current === 2) return 4;
  return 1;
}

function nextStageId(current: StageId): StageId {
  const idx = STAGE_IDS.indexOf(current);
  return STAGE_IDS[(idx + 1) % STAGE_IDS.length] ?? 'large';
}

function toLeagueRankKey(leagueName: string): LeagueRankKey {
  const head = leagueName.trim().charAt(0).toUpperCase();
  if (head === 'C' || head === 'B' || head === 'A' || head === 'S') {
    return head;
  }
  return 'D';
}

function mountBootSplash(container: HTMLElement, locale: Locale): void {
  const d = getDict(locale);
  const splash = document.createElement('div');
  splash.className = 'app-splash';
  splash.setAttribute('role', 'status');
  splash.setAttribute('aria-label', d.splashAriaLabel);

  const inner = document.createElement('div');
  inner.className = 'app-splash-inner';

  const icon = document.createElement('img');
  icon.className = 'app-splash-icon';
  icon.src = './icon-192.png';
  icon.alt = d.appTitle;
  icon.width = 96;
  icon.height = 96;

  const title = document.createElement('div');
  title.className = 'app-splash-title';
  title.textContent = d.appTitle;

  const sub = document.createElement('div');
  sub.className = 'app-splash-sub';
  sub.textContent = 'IRONURIDASO';

  const bar = document.createElement('div');
  bar.className = 'app-splash-bar';
  const fill = document.createElement('span');
  fill.className = 'app-splash-bar-fill';
  bar.append(fill);

  inner.append(icon, title, sub, bar);
  splash.append(inner);
  container.append(splash);

  let closed = false;
  let autoTimer: number | null = null;
  const closeSplash = () => {
    if (closed) return;
    closed = true;
    if (autoTimer !== null) {
      window.clearTimeout(autoTimer);
      autoTimer = null;
    }
    window.removeEventListener('pointerdown', closeSplash, true);
    window.removeEventListener('keydown', closeSplash, true);
    splash.classList.add('app-splash-out');
    window.setTimeout(() => {
      splash.remove();
    }, 340);
  };

  window.addEventListener('pointerdown', closeSplash, {
    capture: true,
    passive: true,
  });
  window.addEventListener('keydown', closeSplash, { capture: true });
  autoTimer = window.setTimeout(closeSplash, 1550);
}

function bootstrap(): void {
  const appEl = document.getElementById('app');
  if (!appEl) {
    throw new Error('#app が見つかりません');
  }

  const opts = parseBootOptions(window.location.search);
  const platform = createPlatformManager({
    platformId: opts.platform,
    mockAds: opts.mockAds,
    mountEl: appEl,
  });
  const platformCaps = platform.getCapabilities();
  let currentLocale: Locale = resolveInitialLocale({
    search: window.location.search,
    saved: platform.readStorage(LANG_STORAGE_KEY),
    navigatorLang:
      typeof navigator !== 'undefined' ? navigator.language : undefined,
    isWebDriver:
      typeof navigator !== 'undefined' ? Boolean(navigator.webdriver) : false,
  });
  if (typeof document !== 'undefined') {
    document.documentElement.lang = currentLocale;
  }
  void platform.init().finally(() => {
    platform.loadingFinished();
  });

  const readRawSave = (): unknown | null => {
    try {
      const raw = platform.readStorage(SAVE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  };

  let currentSeed = opts.seed;
  const world = new GameWorld(currentSeed, opts.quality, opts.stage);
  world.setControlMode(opts.mode);
  if (opts.autostart) {
    world.start();
  }

  const renderer = new DioramaRenderer(appEl, world);
  const soundEngine = new SoundEngine();
  if (!opts.autostart) {
    const initialSave = readRawSave();
    if (initialSave !== null) {
      const parsed = parseSaveData(initialSave);
      if (parsed.ok) {
        const savedCareer = parsed.data.career;
        world.applyCareerMutation((c) => {
          c.credits = savedCareer.credits;
          c.leagueIndex = savedCareer.leagueIndex;
          c.leagueWins = savedCareer.leagueWins;
          c.totalMatches = savedCareer.totalMatches;
          c.totalWins = savedCareer.totalWins;
          c.currentWinStreak = savedCareer.currentWinStreak;
          c.bestWinStreak = savedCareer.bestWinStreak;
          c.arenaMatches = savedCareer.arenaMatches;
          c.arenaWins = savedCareer.arenaWins;
          c.arenaStreak = savedCareer.arenaStreak;
          c.arenaBestStreak = savedCareer.arenaBestStreak;
          c.lastSavedAtMs = savedCareer.lastSavedAtMs;
          c.members = structuredClone(savedCareer.members);
        });
        world.setSoundEnabled(parsed.data.soundEnabled ?? true);
      }
    }
  }
  soundEngine.setEnabled(world.soundEnabled);
  let renderEnabled = true;
  let lastAudioFxId = 0;
  let quickDockUserOverride: boolean | null = null;
  let currentArenaCard: ArenaCard | null = null;
  let preArenaStageId: StageId | null = null;
  let autoNextTimer: number | null = null;
  let autoNextRemain = 0;
  let adPausedByPlatform = false;
  let rewardAdBusy = false;

  const syncPlatformGameplay = (sceneState: string): void => {
    const visible =
      typeof document === 'undefined' || document.visibilityState === 'visible';
    if (sceneState === 'playing' && !adPausedByPlatform && visible) {
      platform.gameplayStart();
    } else {
      platform.gameplayStop();
    }
  };

  const adLifecycleHooks: AdLifecycleHooks = {
    onAdStart: () => {
      adPausedByPlatform = true;
      cancelAutoNext();
      input.exitPointerLock();
      soundEngine.setSuspendedByPlatform(true);
    },
    onAdEnd: () => {
      adPausedByPlatform = false;
      if (document.visibilityState === 'visible') {
        soundEngine.setSuspendedByPlatform(false);
      }
      syncPlatformGameplay(world.sceneGraph.getState());
    },
  };

  const cancelAutoNext = (): void => {
    if (autoNextTimer !== null) {
      window.clearInterval(autoNextTimer);
      autoNextTimer = null;
    }
    autoNextRemain = 0;
    hud.setAutoNextCountdown(null);
  };

  const scheduleAutoNext = (): void => {
    cancelAutoNext();
    autoNextRemain = 3;
    hud.setAutoNextCountdown(autoNextRemain);
    autoNextTimer = window.setInterval(() => {
      autoNextRemain -= 1;
      if (autoNextRemain <= 0) {
        cancelAutoNext();
        if (world.sceneGraph.getState() === 'gameover') {
          startRematch();
        }
        return;
      }
      hud.setAutoNextCountdown(autoNextRemain);
    }, 1000);
  };

  const resolveDockOpen = (mode: ControlMode, matchKind: string): boolean => {
    if (matchKind === 'arena') return false;
    return quickDockUserOverride !== null
      ? quickDockUserOverride
      : mode === 'spectate';
  };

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

  const saveToStorage = (silent = false): boolean => {
    const d = getDict(currentLocale);
    try {
      const payload = JSON.stringify(world.toSaveData(Date.now()));
      const written = platform.writeStorage(SAVE_KEY, payload);
      if (!written) {
        if (!silent) {
          hud.showToast(d.toastSaveFailed);
        }
        return false;
      }
      hud.setHasSaved(true);
      if (!silent) {
        hud.showToast(d.toastSaved);
      }
      return true;
    } catch {
      if (!silent) {
        hud.showToast(d.toastSaveFailed);
      }
      return false;
    }
  };

  const autoSave = (): void => {
    if (!opts.autostart) {
      saveToStorage(true);
    }
  };

  const loadFromStorage = (): { ok: true } | { ok: false; error: string } => {
    cancelAutoNext();
    const d = getDict(currentLocale);
    const raw = readRawSave();
    if (raw === null) {
      hud.showToast(d.toastNoSave);
      return { ok: false, error: 'missing or invalid json' };
    }
    const res = world.loadSaveData(raw);
    if (!res.ok) {
      hud.showToast(d.toastSaveDiscarded);
      platform.removeStorage(SAVE_KEY);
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
        `${d.toastLoadedIdlePrefix}${idle.credits}${d.toastLoadedIdleSuffix}`,
      );
    } else {
      hud.showToast(d.toastLoaded);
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
    cancelAutoNext();
    world.setStage(stageId);
    lastAudioFxId = 0;
    if (autoStart) {
      world.start();
    }
    syncVisuals();
  };

  const startRematch = (): void => {
    cancelAutoNext();
    soundEngine.unlock();
    currentSeed = (currentSeed + 1) >>> 0;
    const prev = world.getMetrics();
    lastAudioFxId = 0;
    const d = getDict(currentLocale);
    if (prev.matchKind === 'league') {
      world.startLeagueMatch(prev.controlMode, currentSeed);
      syncVisuals();
      soundEngine.playUiConfirm();
      const leagueLabel = getLeagueLabel(
        currentLocale,
        toLeagueRankKey(world.getMetrics().leagueName),
        world.getMetrics().leagueName,
      );
      hud.showToast(`${leagueLabel}${d.toastNextLeagueSuffix}`);
      return;
    }
    const nextStage = nextStageId(world.getStageId());
    world.setCustomRoster(null);
    world.resetMatch(currentSeed, nextStage);
    world.start();
    syncVisuals();
    soundEngine.playUiConfirm();
    hud.showToast(
      `${d.toastNextMatchPrefix} (${getStageShortLabel(currentLocale, nextStage)})`,
    );
  };

  const requestRematchWithAd = (): void => {
    if (platformCaps.supportsMidgameAd && !adPausedByPlatform) {
      cancelAutoNext();
      void platform.showMidgameAd(adLifecycleHooks).finally(() => {
        startRematch();
      });
      return;
    }
    startRematch();
  };

  const openManager = (tab?: DockTab): void => {
    cancelAutoNext();
    input.exitPointerLock();
    const scene = world.sceneGraph.getState();
    if (scene === 'title') {
      world.setControlMode('spectate');
      world.start();
    } else if (scene === 'gameover') {
      if (tab === 'arena') {
        currentArenaCard = null;
      }
      world.setCustomRoster(null);
      world.resetMatch(currentSeed, world.getStageId());
      world.setControlMode('spectate');
      world.start();
    }
    if (tab) {
      quickDock.setTab(tab);
    }
    quickDockUserOverride = true;
    syncVisuals();
  };

  const closeManager = (): void => {
    quickDockUserOverride = false;
    syncVisuals();
  };

  const runQuickMatch = (count = 1) => {
    const summary = world.simulateQuickMatches(count);
    quickDock.setQuickMatchSummary(summary);
    syncVisuals();
    autoSave();
    return summary;
  };

  const runBenchmark = (matches = 10) => {
    const report = world.runBenchmark(matches);
    quickDock.setBenchmarkReport(report);
    syncVisuals();
    return report;
  };

  const toggleStageCycle = (): void => {
    const currentIdx = STAGE_IDS.indexOf(world.getStageId());
    const nextStage = STAGE_IDS[(currentIdx + 1) % STAGE_IDS.length] ?? 'large';
    const wasTitle = world.sceneGraph.getState() === 'title';
    applyStage(nextStage, !wasTitle);
    const d = getDict(currentLocale);
    hud.showToast(
      `${d.toastStagePrefix}${getStageShortLabel(currentLocale, nextStage)}`,
    );
  };

  const toggleControlModeCycle = (): void => {
    const nextMode: ControlMode =
      world.getMetrics().controlMode === 'manual' ? 'spectate' : 'manual';
    applyControlMode(nextMode);
    const d = getDict(currentLocale);
    hud.showToast(
      nextMode === 'spectate' ? d.toastModeSpectate : d.toastModeManual,
    );
  };

  let applyLocale = (_nextLocale: Locale): void => {};
  const toggleLocale = (): void => {
    applyLocale(currentLocale === 'ja' ? 'en' : 'ja');
  };

  const hud = new HudController(
    appEl,
    {
      onStartManual: () => {
        cancelAutoNext();
        soundEngine.unlock();
        world.setControlMode('manual');
        quickDockUserOverride = null;
        world.start();
        syncVisuals();
        soundEngine.playUiConfirm();
      },
      onStartSpectate: () => {
        cancelAutoNext();
        soundEngine.unlock();
        world.setControlMode('spectate');
        quickDockUserOverride = null;
        world.start();
        syncVisuals();
        soundEngine.playUiConfirm();
      },
      onOpenManager: (tab) => {
        openManager(tab);
      },
      onSelectStage: (stageId) => {
        applyStage(stageId, false);
      },
      onLoadSaved: () => {
        loadFromStorage();
      },
      onRematch: () => {
        requestRematchWithAd();
      },
      onToggleLocale: toggleLocale,
      onDoubleRewardAd: () => {
        if (
          rewardAdBusy ||
          !platformCaps.supportsRewardedAd ||
          !world.canDoubleMatchReward()
        ) {
          return;
        }
        rewardAdBusy = true;
        cancelAutoNext();
        syncVisuals();
        void platform
          .showRewardedAd(adLifecycleHooks)
          .then((granted) => {
            const d = getDict(currentLocale);
            if (granted) {
              const bonus = world.claimMatchRewardDouble();
              if (bonus > 0) {
                soundEngine.playUpgradeChime();
                autoSave();
                hud.showToast(`${d.toastDoubleClaimedPrefix}${bonus}CR`);
              }
            } else {
              hud.showToast(d.toastAdUnavailable);
            }
          })
          .finally(() => {
            rewardAdBusy = false;
            syncVisuals();
          });
      },
      onExitArena: () => {
        cancelAutoNext();
        soundEngine.unlock();
        const returnStage = preArenaStageId ?? world.getStageId();
        preArenaStageId = null;
        currentArenaCard = null;
        world.setStage(returnStage);
        world.setControlMode('spectate');
        world.start();
        quickDock.setTab('roster');
        quickDockUserOverride = true;
        syncVisuals();
        soundEngine.playUiConfirm();
        hud.showToast(getDict(currentLocale).toastReturnedNormal);
      },
      onFastFinishArena: () => {
        if (world.sceneGraph.getState() === 'playing') {
          const rem = world.getMetrics().remainingSec;
          world.fastForward(Math.max(1, rem + 1));
          flushAudioFxCursor();
          currentArenaCard = null;
          syncVisuals();
          const res = world.getMetrics().matchResult;
          if (res?.betOutcome === 'win') {
            soundEngine.playUpgradeChime();
          }
          autoSave();
        }
      },
    },
    hasSavedInitial,
    currentLocale,
    platformCaps.supportsRewardedAd,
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
      const dockOpen = resolveDockOpen(m.controlMode, m.matchKind);
      if (dockOpen) return false;
      return m.sceneState === 'playing' && m.controlMode === 'manual';
    },
    onPointerLockChange: (locked) => {
      hud.setPointerLocked(locked);
    },
  });
  input.setLocale(currentLocale);

  const quickDock = new QuickTuneDock(
    hud.getDockContainer(),
    {
      getCareer: () => world.getCareer(),
      getPendingIdleCredits: () => world.getPendingIdleCredits(Date.now()),
      onClaimIdleCredits: () => {
        const res = world.claimIdleCredits(Date.now());
        syncVisuals();
        if (res.credits > 0) {
          soundEngine.playUpgradeChime();
        }
        autoSave();
        return res;
      },
      onClaimBailout: async () => {
        if (platformCaps.supportsRewardedAd) {
          const granted = await platform.showRewardedAd(adLifecycleHooks);
          if (!granted) {
            hud.showToast(getDict(currentLocale).toastAdUnavailable);
            return 0;
          }
        }
        const added = world.claimBailoutCredits();
        if (added > 0) {
          syncVisuals();
          soundEngine.playUpgradeChime();
          autoSave();
        }
        return added;
      },
      onStartLeagueMatch: (mode) => {
        cancelAutoNext();
        soundEngine.unlock();
        currentSeed = (currentSeed + 17) >>> 0;
        world.startLeagueMatch(mode, currentSeed);
        lastAudioFxId = 0;
        quickDockUserOverride = mode === 'manual' ? false : null;
        syncVisuals();
        soundEngine.playUiConfirm();
        const d = getDict(currentLocale);
        const leagueLabel = getLeagueLabel(
          currentLocale,
          toLeagueRankKey(world.getMetrics().leagueName),
          world.getMetrics().leagueName,
        );
        hud.showToast(`${leagueLabel}${d.toastLeagueStartSuffix}`);
      },
      onQuickMatch: (count) => runQuickMatch(count),
      onRunBenchmark: (matches) => runBenchmark(matches),
      getArenaCard: () => getOrCreateArenaCard(),
      onDrawArenaCard: () => {
        currentArenaCard = world.generateArenaCard();
        return currentArenaCard;
      },
      onStartArenaBet: (card, side, betCredits) => {
        cancelAutoNext();
        soundEngine.unlock();
        const stageBeforeArena = world.getStageId();
        const ok = world.startArenaBetMatch(card, side, betCredits);
        if (ok) {
          preArenaStageId = stageBeforeArena;
          currentArenaCard = null;
          lastAudioFxId = 0;
          syncVisuals();
          soundEngine.playUiConfirm();
          const d = getDict(currentLocale);
          const sideText =
            side === 'white' ? d.teamWhiteShort : d.teamBlackShort;
          hud.showToast(
            `${d.toastBetStartPrefix}: ${sideText} ${betCredits}CR`,
          );
        }
        return ok;
      },
      onAdjustParam: (memberId, key, delta) => {
        const ok = world.adjustParam(memberId, key, delta);
        if (ok) {
          syncVisuals();
          soundEngine.playStepTick(delta > 0);
          autoSave();
        }
        return ok;
      },
      onResetParams: (memberId) => {
        const ok = world.resetParams(memberId);
        if (ok) {
          syncVisuals();
          soundEngine.playStepTick(false);
          autoSave();
        }
        return ok;
      },
      onSelectShotPattern: (memberId, pattern) => {
        const ok = world.setShotPattern(memberId, pattern);
        if (ok) {
          syncVisuals();
          soundEngine.playStepTick(true);
          autoSave();
        }
        return ok;
      },
      onBuyPointsCap: (memberId) => {
        const ok = world.buyPointsCap(memberId);
        if (ok) {
          syncVisuals();
          soundEngine.playUpgradeChime();
          autoSave();
        }
        return ok;
      },
      onBuyPromptSlot: (memberId) => {
        const ok = world.buyPromptSlot(memberId);
        if (ok) {
          syncVisuals();
          soundEngine.playUpgradeChime();
          autoSave();
        }
        return ok;
      },
      onUpdatePrompt: (memberId, slotIndex, patch) => {
        const ok = world.updatePrompt(memberId, slotIndex, patch);
        if (ok) {
          syncVisuals();
          soundEngine.playStepTick(true);
          autoSave();
        }
        return ok;
      },
      onToggleControlMode: toggleControlModeCycle,
      onToggleSimSpeed: () => {
        applySimSpeed(nextSimSpeed(world.getMetrics().simSpeed));
      },
      onToggleStage: toggleStageCycle,
      onToggleQuality: () => {
        applyQuality(world.quality === 'high' ? 'low' : 'high');
      },
      onToggleSound: () => {
        const nextSound = !world.soundEnabled;
        applySoundEnabled(nextSound);
        if (nextSound) {
          soundEngine.unlock();
          soundEngine.playUiConfirm();
        }
        autoSave();
        const d = getDict(currentLocale);
        hud.showToast(nextSound ? d.toastSoundOn : d.toastSoundOff);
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
      onToggleLocale: toggleLocale,
      onSave: () => saveToStorage(false),
      onRematch: requestRematchWithAd,
      onToggleOpen: (open) => {
        quickDockUserOverride = open;
        syncVisuals();
      },
      onNotify: (message) => {
        hud.showToast(message);
      },
    },
    currentLocale,
    platformCaps.supportsRewardedAd,
  );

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

  const syncDockAndInsets = (
    metrics: ReturnType<typeof world.getMetrics>,
  ): void => {
    const inActiveMatch =
      metrics.sceneState === 'playing' || metrics.sceneState === 'paused';
    const dockOpen = resolveDockOpen(metrics.controlMode, metrics.matchKind);

    quickDock.setState(dockOpen, inActiveMatch, inActiveMatch);
    quickDock.updateControls({
      controlMode: metrics.controlMode,
      simSpeed: metrics.simSpeed,
      quality: metrics.quality,
      soundEnabled: world.soundEnabled,
      stageId: metrics.stageId,
      sceneState: metrics.sceneState,
      matchKind: metrics.matchKind,
    });
    hud.setDockFeedSuppressed(
      inActiveMatch && dockOpen && window.innerWidth < 900,
    );

    const allowTouch =
      metrics.sceneState === 'playing' &&
      metrics.controlMode === 'manual' &&
      !dockOpen;
    input.setTouchVisible(allowTouch);

    if (inActiveMatch && metrics.controlMode === 'spectate') {
      if (window.innerWidth < 900) {
        renderer.setOverviewInsets(0, dockOpen ? 0.36 : 0.06);
      } else {
        renderer.setOverviewInsets(dockOpen ? 0.15 : 0, 0);
      }
    } else {
      renderer.setOverviewInsets(0, 0);
    }
  };

  const syncVisuals = (): void => {
    const metrics = world.getMetrics();
    syncPlatformGameplay(metrics.sceneState);
    syncDockAndInsets(metrics);
    renderer.sync(world);
    hud.update(metrics, world.getCommentary(), computeGoalRelAngleRad(metrics));
    hud.setDoubleRewardState(
      world.canDoubleMatchReward(),
      world.isMatchRewardDoubled(),
      metrics.matchResult?.rewardCredits ?? 0,
      rewardAdBusy,
    );
    hud.setDoubleRewardState(
      world.canDoubleMatchReward(),
      world.isMatchRewardDoubled(),
      metrics.matchResult?.rewardCredits ?? 0,
      rewardAdBusy,
    );
    if (renderEnabled) {
      renderer.render();
    }
  };

  applyLocale = (nextLocale: Locale): void => {
    if (currentLocale === nextLocale) {
      return;
    }
    currentLocale = nextLocale;
    if (typeof document !== 'undefined') {
      document.documentElement.lang = nextLocale;
    }
    platform.writeStorage(LANG_STORAGE_KEY, nextLocale);
    hud.setLocale(nextLocale);
    quickDock.setLocale(nextLocale);
    input.setLocale(nextLocale);
    syncVisuals();
    hud.showToast(getDict(nextLocale).toastLocaleChanged);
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
      const stageBeforeArena = world.getStageId();
      const ok = world.startArenaBetMatch(card, side, betCredits);
      if (ok) {
        preArenaStageId = stageBeforeArena;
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
    onSave: () => saveToStorage(false),
    onLoadSaved: loadFromStorage,
    onGetPlatformStatus: () => platform.getStatus(),
    onTestAd: (kind) =>
      kind === 'rewarded'
        ? platform.showRewardedAd(adLifecycleHooks)
        : platform.showMidgameAd(adLifecycleHooks),
    onGetLocale: () => currentLocale,
    onSetLocale: applyLocale,
  });

  if (!opts.autostart) {
    mountBootSplash(appEl, currentLocale);
    if (hasSavedInitial) {
      hud.showToast(getDict(currentLocale).toastHasSave);
    }
  }

  syncVisuals();

  window.addEventListener('resize', () => {
    renderer.resize(appEl.clientWidth, appEl.clientHeight);
    syncDockAndInsets(world.getMetrics());
    if (renderEnabled) {
      renderer.render();
    }
  });

  let lastInputAt = performance.now();
  const markActivityOnly = () => {
    lastInputAt = performance.now();
  };
  const markUserGesture = () => {
    lastInputAt = performance.now();
    soundEngine.unlock();
  };
  window.addEventListener('pointermove', markActivityOnly, { passive: true });
  window.addEventListener('touchstart', markUserGesture, {
    capture: true,
    passive: true,
  });
  window.addEventListener('touchend', markUserGesture, {
    capture: true,
    passive: true,
  });
  window.addEventListener('pointerdown', markUserGesture, {
    capture: true,
    passive: true,
  });
  window.addEventListener('click', markUserGesture, {
    capture: true,
    passive: true,
  });
  window.addEventListener('keydown', markUserGesture, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      soundEngine.setSuspendedByPlatform(true);
      platform.gameplayStop();
      autoSave();
    } else {
      if (!adPausedByPlatform) {
        soundEngine.setSuspendedByPlatform(false);
      }
      syncPlatformGameplay(world.sceneGraph.getState());
    }
  });
  window.addEventListener('pagehide', () => {
    autoSave();
  });

  let lastFrameAt = performance.now();
  let lastRenderAt = 0;

  const tick = (now: number) => {
    window.requestAnimationFrame(tick);

    if (document.visibilityState === 'hidden' || adPausedByPlatform) {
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
    const dockOpenBefore = resolveDockOpen(
      beforeMetrics.controlMode,
      beforeMetrics.matchKind,
    );
    if (
      beforeMetrics.sceneState === 'playing' &&
      beforeMetrics.controlMode === 'manual' &&
      !dockOpenBefore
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
    if (
      beforeMetrics.sceneState === 'playing' &&
      metrics.sceneState === 'gameover'
    ) {
      if (metrics.matchResult?.betOutcome === 'win') {
        soundEngine.playUpgradeChime();
      }
      if (
        metrics.matchResult?.promoted ||
        metrics.matchResult?.winner === 'white'
      ) {
        platform.happyTime();
      }
      syncPlatformGameplay(metrics.sceneState);
      autoSave();
    } else if (beforeMetrics.sceneState !== metrics.sceneState) {
      syncPlatformGameplay(metrics.sceneState);
    }
    syncDockAndInsets(metrics);
    renderer.sync(world);
    hud.update(metrics, world.getCommentary(), computeGoalRelAngleRad(metrics));
    hud.setDoubleRewardState(
      world.canDoubleMatchReward(),
      world.isMatchRewardDoubled(),
      metrics.matchResult?.rewardCredits ?? 0,
      rewardAdBusy,
    );
    if (
      beforeMetrics.sceneState === 'playing' &&
      metrics.sceneState === 'gameover' &&
      !opts.autostart &&
      metrics.matchResult?.winner === 'white' &&
      metrics.matchResult.matchKind !== 'arena'
    ) {
      scheduleAutoNext();
    }
    if (renderEnabled) {
      renderer.render();
    }
  };

  window.requestAnimationFrame(tick);
}

bootstrap();
