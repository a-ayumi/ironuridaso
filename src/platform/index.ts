import {
  CrazyGamesPlatformAdapter,
  PokiPlatformAdapter,
  StandalonePlatformAdapter,
} from './adapters';
import { runMockAdOverlay } from './mockAdOverlay';
import { PlatformManager } from './platformManager';
import {
  PLATFORM_IDS,
  type PlatformId,
  type RawPlatformAdapter,
} from './types';

export * from './adapters';
export * from './platformManager';
export * from './sdkGlobals';
export * from './types';

function isPlatformId(value: string | undefined | null): value is PlatformId {
  return (
    typeof value === 'string' &&
    (PLATFORM_IDS as readonly string[]).includes(value)
  );
}

/**
 * URL クエリ（?platform=...）とビルド時環境変数（VITE_PLATFORM）からターゲットを決定する。
 */
export function resolvePlatformId(
  envPlatform?: string,
  search?: string,
): PlatformId {
  if (search) {
    try {
      const queryPlatform = new URLSearchParams(search).get('platform');
      if (isPlatformId(queryPlatform)) {
        return queryPlatform;
      }
    } catch {
      // 不正クエリは無視
    }
  }
  if (isPlatformId(envPlatform)) {
    return envPlatform;
  }
  return 'standalone';
}

export function createPlatformAdapter(
  platformId: PlatformId,
): RawPlatformAdapter {
  switch (platformId) {
    case 'crazygames':
      return new CrazyGamesPlatformAdapter();
    case 'poki':
      return new PokiPlatformAdapter();
    case 'itch':
      return new StandalonePlatformAdapter('itch');
    default:
      return new StandalonePlatformAdapter('standalone');
  }
}

export interface CreatePlatformManagerOptions {
  platformId?: PlatformId;
  mockAds?: boolean;
  mountEl?: HTMLElement | null;
  minMidgameIntervalMs?: number;
}

/**
 * 環境に応じた PlatformManager インスタンスを生成する。
 */
export function createPlatformManager(
  options: CreatePlatformManagerOptions = {},
): PlatformManager {
  const platformId = options.platformId ?? 'standalone';
  const mockAdsEnabled = options.mockAds ?? false;
  const adapter = createPlatformAdapter(platformId);
  return new PlatformManager(adapter, {
    mockAdsEnabled,
    minMidgameIntervalMs: options.minMidgameIntervalMs,
    mockAdRunner: mockAdsEnabled
      ? (kind) => runMockAdOverlay(options.mountEl ?? null, kind)
      : undefined,
  });
}
