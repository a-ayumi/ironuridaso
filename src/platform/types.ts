export const PLATFORM_IDS = [
  'standalone',
  'itch',
  'crazygames',
  'poki',
] as const;

export type PlatformId = (typeof PLATFORM_IDS)[number];

export type AdKind = 'midgame' | 'rewarded';

export interface AdLifecycleHooks {
  onAdStart?: () => void;
  onAdEnd?: () => void;
}

export interface PlatformCapabilities {
  supportsMidgameAd: boolean;
  supportsRewardedAd: boolean;
  allowExternalLinks: boolean;
  supportsCloudSave: boolean;
}

export interface PlatformStatus {
  platformId: PlatformId;
  initialized: boolean;
  gameplayActive: boolean;
  adActive: boolean;
  mockAdsEnabled: boolean;
  capabilities: PlatformCapabilities;
  lastEvent: string | null;
}

export interface RawPlatformAdapter {
  readonly platformId: PlatformId;
  readonly capabilities: PlatformCapabilities;
  init(): Promise<void>;
  loadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  happyTime(): void;
  requestAd(kind: AdKind, onStarted: () => void): Promise<boolean>;
  readStorage(key: string): string | null;
  writeStorage(key: string, value: string): boolean;
  removeStorage(key: string): void;
}
