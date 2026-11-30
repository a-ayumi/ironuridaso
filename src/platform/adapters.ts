import { getCrazyGamesSdk, getPokiSdk } from './sdkGlobals';
import type {
  AdKind,
  PlatformCapabilities,
  PlatformId,
  RawPlatformAdapter,
} from './types';

const SDK_INIT_TIMEOUT_MS = 3000;

function withTimeout(promise: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = globalThis.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve();
      }
    }, ms);
    promise
      .then(() => {
        if (!settled) {
          settled = true;
          globalThis.clearTimeout(timer);
          resolve();
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          globalThis.clearTimeout(timer);
          resolve();
        }
      });
  });
}

function safeReadLocalStorage(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteLocalStorage(key: string, value: string): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemoveLocalStorage(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.removeItem(key);
  } catch {
    // ストレージ無効環境では無視
  }
}

/**
 * 単独Web（GitHub Pages）および itch.io 向けの標準アダプター。
 */
export class StandalonePlatformAdapter implements RawPlatformAdapter {
  readonly platformId: PlatformId;
  readonly capabilities: PlatformCapabilities = {
    supportsMidgameAd: false,
    supportsRewardedAd: false,
    allowExternalLinks: true,
    supportsCloudSave: false,
  };

  constructor(platformId: 'standalone' | 'itch' = 'standalone') {
    this.platformId = platformId;
  }

  async init(): Promise<void> {
    // 外部 SDK 初期化なし
  }

  loadingFinished(): void {}

  gameplayStart(): void {}

  gameplayStop(): void {}

  happyTime(): void {}

  async requestAd(): Promise<boolean> {
    return false;
  }

  readStorage(key: string): string | null {
    return safeReadLocalStorage(key);
  }

  writeStorage(key: string, value: string): boolean {
    return safeWriteLocalStorage(key, value);
  }

  removeStorage(key: string): void {
    safeRemoveLocalStorage(key);
  }
}

/**
 * CrazyGames SDK v3 向けアダプター。
 */
export class CrazyGamesPlatformAdapter implements RawPlatformAdapter {
  readonly platformId: PlatformId = 'crazygames';
  readonly capabilities: PlatformCapabilities = {
    supportsMidgameAd: true,
    supportsRewardedAd: true,
    allowExternalLinks: false,
    supportsCloudSave: false,
  };

  async init(): Promise<void> {
    const sdk = getCrazyGamesSdk();
    if (!sdk) {
      return;
    }
    try {
      await withTimeout(sdk.init(), SDK_INIT_TIMEOUT_MS);
    } catch {
      // アドブロック・オフライン環境でもゲーム起動を止めない
    }
  }

  loadingFinished(): void {
    // CrazyGames SDK v3 は gameplayStart で計測開始するため追加呼び出し不要
  }

  gameplayStart(): void {
    try {
      getCrazyGamesSdk()?.game?.gameplayStart();
    } catch {
      // 例外握り潰し
    }
  }

  gameplayStop(): void {
    try {
      getCrazyGamesSdk()?.game?.gameplayStop();
    } catch {
      // 例外握り潰し
    }
  }

  happyTime(): void {
    try {
      getCrazyGamesSdk()?.game?.happytime?.();
    } catch {
      // 例外握り潰し
    }
  }

  requestAd(kind: AdKind, onStarted: () => void): Promise<boolean> {
    const sdk = getCrazyGamesSdk();
    if (!sdk?.ad?.requestAd) {
      return Promise.resolve(false);
    }

    return new Promise((resolve) => {
      let settled = false;
      const done = (result: boolean) => {
        if (settled) {
          return;
        }
        settled = true;
        resolve(result);
      };

      try {
        sdk.ad.requestAd(kind, {
          adStarted: () => {
            try {
              onStarted();
            } catch {
              // フック例外を握り潰す
            }
          },
          adFinished: () => done(true),
          adError: () => done(false),
        });
      } catch {
        done(false);
      }
    });
  }

  readStorage(key: string): string | null {
    return safeReadLocalStorage(key);
  }

  writeStorage(key: string, value: string): boolean {
    return safeWriteLocalStorage(key, value);
  }

  removeStorage(key: string): void {
    safeRemoveLocalStorage(key);
  }
}

/**
 * Poki SDK v2 向けアダプター。
 */
export class PokiPlatformAdapter implements RawPlatformAdapter {
  readonly platformId: PlatformId = 'poki';
  readonly capabilities: PlatformCapabilities = {
    supportsMidgameAd: true,
    supportsRewardedAd: true,
    allowExternalLinks: false,
    supportsCloudSave: false,
  };

  async init(): Promise<void> {
    const sdk = getPokiSdk();
    if (!sdk) {
      return;
    }
    try {
      await withTimeout(sdk.init(), SDK_INIT_TIMEOUT_MS);
    } catch {
      // アドブロッカー有効時も進行可能にする
    }
  }

  loadingFinished(): void {
    try {
      getPokiSdk()?.gameLoadingFinished();
    } catch {
      // 例外握り潰し
    }
  }

  gameplayStart(): void {
    try {
      getPokiSdk()?.gameplayStart();
    } catch {
      // 例外握り潰し
    }
  }

  gameplayStop(): void {
    try {
      getPokiSdk()?.gameplayStop();
    } catch {
      // 例外握り潰し
    }
  }

  happyTime(): void {
    try {
      getPokiSdk()?.happyTime?.(1);
    } catch {
      // 例外握り潰し
    }
  }

  async requestAd(kind: AdKind, onStarted: () => void): Promise<boolean> {
    const sdk = getPokiSdk();
    if (!sdk) {
      return false;
    }

    try {
      if (kind === 'midgame') {
        await sdk.commercialBreak(onStarted);
        return true;
      }
      const granted = await sdk.rewardedBreak({
        size: 'medium',
        onStart: onStarted,
      });
      return Boolean(granted);
    } catch {
      return false;
    }
  }

  readStorage(key: string): string | null {
    return safeReadLocalStorage(key);
  }

  writeStorage(key: string, value: string): boolean {
    return safeWriteLocalStorage(key, value);
  }

  removeStorage(key: string): void {
    safeRemoveLocalStorage(key);
  }
}
