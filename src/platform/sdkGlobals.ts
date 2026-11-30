export interface CrazyGamesAdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (error: unknown, errorData?: unknown) => void;
}

export interface CrazyGamesSdkV3 {
  init: () => Promise<void>;
  game: {
    gameplayStart: () => void;
    gameplayStop: () => void;
    happytime?: () => void;
  };
  ad: {
    requestAd: (
      type: 'midgame' | 'rewarded',
      callbacks: CrazyGamesAdCallbacks,
    ) => void;
  };
  data?: {
    getItem?: (key: string) => string | null;
    setItem?: (key: string, value: string) => void;
    removeItem?: (key: string) => void;
  };
}

export interface PokiRewardedBreakOptions {
  size?: 'small' | 'medium' | 'large';
  onStart?: () => void;
}

export interface PokiSdkV2 {
  init: () => Promise<void>;
  gameLoadingFinished: () => void;
  gameplayStart: () => void;
  gameplayStop: () => void;
  happyTime?: (intensity?: number) => void;
  commercialBreak: (onStart?: () => void) => Promise<void>;
  rewardedBreak: (
    opts?: PokiRewardedBreakOptions | (() => void),
  ) => Promise<boolean>;
}

interface PlatformSdkWindow extends Window {
  CrazyGames?: {
    SDK?: CrazyGamesSdkV3;
  };
  PokiSDK?: PokiSdkV2;
}

/**
 * CrazyGames SDK v3 グローバル参照を安全に取得する。
 */
export function getCrazyGamesSdk(): CrazyGamesSdkV3 | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as PlatformSdkWindow;
  return win.CrazyGames?.SDK ?? null;
}

/**
 * Poki SDK v2 グローバル参照を安全に取得する。
 */
export function getPokiSdk(): PokiSdkV2 | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as PlatformSdkWindow;
  return win.PokiSDK ?? null;
}
