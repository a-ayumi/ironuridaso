import type {
  AdKind,
  AdLifecycleHooks,
  PlatformCapabilities,
  PlatformStatus,
  RawPlatformAdapter,
} from './types';

export interface PlatformManagerOptions {
  mockAdsEnabled?: boolean;
  minMidgameIntervalMs?: number;
  mockAdRunner?: (kind: AdKind) => Promise<boolean>;
  nowMs?: () => number;
}

const DEFAULT_MIDGAME_INTERVAL_MS = 30_000;

/**
 * ポータル SDK のライフサイクル不変条件（重複送信抑止・広告中一時停止復帰・例外安全）を保証する管理層。
 */
export class PlatformManager {
  private readonly adapter: RawPlatformAdapter;
  private readonly mockAdsEnabled: boolean;
  private readonly minMidgameIntervalMs: number;
  private readonly mockAdRunner?: (kind: AdKind) => Promise<boolean>;
  private readonly nowMs: () => number;

  private initPromise: Promise<void> | null = null;
  private initialized = false;
  private loadingNotified = false;
  private gameplayActive = false;
  private adActive = false;
  private lastMidgameAdAtMs = -Infinity;
  private lastEvent: string | null = null;

  constructor(
    adapter: RawPlatformAdapter,
    options: PlatformManagerOptions = {},
  ) {
    this.adapter = adapter;
    this.mockAdsEnabled = options.mockAdsEnabled ?? false;
    this.minMidgameIntervalMs =
      options.minMidgameIntervalMs ??
      (this.mockAdsEnabled ? 0 : DEFAULT_MIDGAME_INTERVAL_MS);
    this.mockAdRunner = options.mockAdRunner;
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  init(): Promise<void> {
    if (this.initPromise) {
      return this.initPromise;
    }
    this.initPromise = this.adapter
      .init()
      .catch(() => {
        // 初期化失敗時も通常進行させる
      })
      .finally(() => {
        this.initialized = true;
        this.lastEvent = 'init';
      });
    return this.initPromise;
  }

  loadingFinished(): void {
    if (this.loadingNotified) {
      return;
    }
    this.loadingNotified = true;
    this.lastEvent = 'loadingFinished';
    this.adapter.loadingFinished();
  }

  gameplayStart(): void {
    if (this.adActive || this.gameplayActive) {
      return;
    }
    this.gameplayActive = true;
    this.lastEvent = 'gameplayStart';
    this.adapter.gameplayStart();
  }

  gameplayStop(): void {
    if (!this.gameplayActive) {
      return;
    }
    this.gameplayActive = false;
    this.lastEvent = 'gameplayStop';
    this.adapter.gameplayStop();
  }

  happyTime(): void {
    this.lastEvent = 'happyTime';
    this.adapter.happyTime();
  }

  getCapabilities(): PlatformCapabilities {
    const base = this.adapter.capabilities;
    if (!this.mockAdsEnabled) {
      return { ...base };
    }
    return {
      ...base,
      supportsMidgameAd: true,
      supportsRewardedAd: true,
    };
  }

  getStatus(): PlatformStatus {
    return {
      platformId: this.adapter.platformId,
      initialized: this.initialized,
      gameplayActive: this.gameplayActive,
      adActive: this.adActive,
      mockAdsEnabled: this.mockAdsEnabled,
      capabilities: this.getCapabilities(),
      lastEvent: this.lastEvent,
    };
  }

  showMidgameAd(hooks?: AdLifecycleHooks): Promise<boolean> {
    return this.runAd('midgame', hooks);
  }

  showRewardedAd(hooks?: AdLifecycleHooks): Promise<boolean> {
    return this.runAd('rewarded', hooks);
  }

  readStorage(key: string): string | null {
    return this.adapter.readStorage(key);
  }

  writeStorage(key: string, value: string): boolean {
    return this.adapter.writeStorage(key, value);
  }

  removeStorage(key: string): void {
    this.adapter.removeStorage(key);
  }

  private async runAd(
    kind: AdKind,
    hooks?: AdLifecycleHooks,
  ): Promise<boolean> {
    if (this.adActive) {
      return false;
    }

    const caps = this.getCapabilities();
    const supported =
      kind === 'midgame' ? caps.supportsMidgameAd : caps.supportsRewardedAd;
    if (!supported) {
      return false;
    }

    if (kind === 'midgame') {
      const elapsed = this.nowMs() - this.lastMidgameAdAtMs;
      if (elapsed < this.minMidgameIntervalMs) {
        return false;
      }
    }

    const wasGameplayActive = this.gameplayActive;
    this.gameplayStop();
    this.adActive = true;
    this.lastEvent = `ad:${kind}:start`;

    try {
      hooks?.onAdStart?.();
    } catch {
      // 呼び出し側フック例外を握り潰す
    }

    let granted = false;
    try {
      if (this.mockAdsEnabled) {
        granted = this.mockAdRunner ? await this.mockAdRunner(kind) : true;
      } else {
        granted = await this.adapter.requestAd(kind, () => {
          this.lastEvent = `ad:${kind}:started`;
        });
      }
      if (kind === 'midgame') {
        this.lastMidgameAdAtMs = this.nowMs();
      }
      this.lastEvent = `ad:${kind}:${granted ? 'finished' : 'closed'}`;
      return granted;
    } catch {
      this.lastEvent = `ad:${kind}:error`;
      return false;
    } finally {
      this.adActive = false;
      try {
        hooks?.onAdEnd?.();
      } catch {
        // 終了フック例外を握り潰す
      }
      if (wasGameplayActive) {
        this.gameplayStart();
      }
    }
  }
}
