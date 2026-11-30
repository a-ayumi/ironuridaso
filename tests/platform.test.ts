import { createRequire } from 'node:module';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoundEngine } from '../src/audio/soundEngine';
import {
  CrazyGamesPlatformAdapter,
  createPlatformManager,
  PlatformManager,
  PokiPlatformAdapter,
  resolvePlatformId,
  StandalonePlatformAdapter,
} from '../src/platform';
import type { RawPlatformAdapter } from '../src/platform/types';

const require = createRequire(import.meta.url);
const { buildZipBuffer, listZipEntries } =
  require('../tools/release/zip-writer.cjs') as {
    buildZipBuffer: (entries: Array<{ name: string; data: Buffer }>) => Buffer;
    listZipEntries: (zipBuffer: Buffer) => string[];
  };

function readFirstZipPayload(zipBuf: Buffer, name: string): Buffer {
  const sig = zipBuf.readUInt32LE(0);
  expect(sig).toBe(0x04034b50);
  const method = zipBuf.readUInt16LE(8);
  const compressedSize = zipBuf.readUInt32LE(18);
  const nameLen = zipBuf.readUInt16LE(26);
  const extraLen = zipBuf.readUInt16LE(28);
  const actualName = zipBuf.toString('utf8', 30, 30 + nameLen);
  expect(actualName).toBe(name);
  const start = 30 + nameLen + extraLen;
  const rawPayload = zipBuf.subarray(start, start + compressedSize);
  return method === 8 ? zlib.inflateRawSync(rawPayload) : rawPayload;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('resolvePlatformId', () => {
  it('URL クエリを環境変数より優先し、不正値は standalone へフォールバックする', () => {
    expect(resolvePlatformId('crazygames', '?platform=poki')).toBe('poki');
    expect(resolvePlatformId('itch', '?seed=42')).toBe('itch');
    expect(resolvePlatformId('crazygames', '')).toBe('crazygames');
    expect(resolvePlatformId('invalid', '?platform=unknown')).toBe(
      'standalone',
    );
    expect(resolvePlatformId(undefined, undefined)).toBe('standalone');
  });
});

describe('PlatformManager ライフサイクル不変条件', () => {
  it('gameplayStart/Stop の重複送信と loadingFinished の多重呼び出しを抑止する', async () => {
    const calls: string[] = [];
    const mockAdapter: RawPlatformAdapter = {
      platformId: 'poki',
      capabilities: {
        supportsMidgameAd: true,
        supportsRewardedAd: true,
        allowExternalLinks: false,
        supportsCloudSave: false,
      },
      async init() {
        calls.push('init');
      },
      loadingFinished() {
        calls.push('loadingFinished');
      },
      gameplayStart() {
        calls.push('gameplayStart');
      },
      gameplayStop() {
        calls.push('gameplayStop');
      },
      happyTime() {
        calls.push('happyTime');
      },
      async requestAd() {
        return true;
      },
      readStorage: () => null,
      writeStorage: () => true,
      removeStorage: () => {},
    };

    const manager = new PlatformManager(mockAdapter, {
      minMidgameIntervalMs: 0,
    });
    await Promise.all([manager.init(), manager.init()]);
    manager.loadingFinished();
    manager.loadingFinished();
    manager.gameplayStart();
    manager.gameplayStart();
    manager.gameplayStop();
    manager.gameplayStop();
    manager.gameplayStart();

    expect(calls).toEqual([
      'init',
      'loadingFinished',
      'gameplayStart',
      'gameplayStop',
      'gameplayStart',
    ]);
  });
});

describe('CrazyGamesPlatformAdapter', () => {
  it('adFinished で true・adError で false を返し、広告前後でポーズ/再開フックを対で呼ぶ', async () => {
    const events: string[] = [];
    let nextOutcome: 'finish' | 'error' = 'finish';

    vi.stubGlobal('window', {
      CrazyGames: {
        SDK: {
          init: async () => {
            events.push('sdk:init');
          },
          game: {
            gameplayStart: () => events.push('sdk:gameplayStart'),
            gameplayStop: () => events.push('sdk:gameplayStop'),
            happytime: () => events.push('sdk:happytime'),
          },
          ad: {
            requestAd: (
              _type: 'midgame' | 'rewarded',
              callbacks: {
                adStarted?: () => void;
                adFinished?: () => void;
                adError?: (err: unknown) => void;
              },
            ) => {
              callbacks.adStarted?.();
              if (nextOutcome === 'finish') {
                callbacks.adFinished?.();
              } else {
                callbacks.adError?.(new Error('unfilled'));
              }
            },
          },
        },
      },
    });

    const manager = new PlatformManager(new CrazyGamesPlatformAdapter(), {
      minMidgameIntervalMs: 0,
    });
    await manager.init();
    manager.gameplayStart();

    const grantedOk = await manager.showRewardedAd({
      onAdStart: () => events.push('hook:adStart'),
      onAdEnd: () => events.push('hook:adEnd'),
    });
    expect(grantedOk).toBe(true);

    nextOutcome = 'error';
    const grantedErr = await manager.showMidgameAd({
      onAdStart: () => events.push('hook:adStart'),
      onAdEnd: () => events.push('hook:adEnd'),
    });
    expect(grantedErr).toBe(false);

    expect(events).toEqual([
      'sdk:init',
      'sdk:gameplayStart',
      'sdk:gameplayStop',
      'hook:adStart',
      'hook:adEnd',
      'sdk:gameplayStart',
      'sdk:gameplayStop',
      'hook:adStart',
      'hook:adEnd',
      'sdk:gameplayStart',
    ]);
  });

  it('SDK 不在時も例外を投げず安全に false を返す', async () => {
    vi.stubGlobal('window', {});
    const adapter = new CrazyGamesPlatformAdapter();
    await expect(adapter.init()).resolves.toBeUndefined();
    await expect(adapter.requestAd('midgame', () => {})).resolves.toBe(false);
  });
});

describe('PokiPlatformAdapter', () => {
  it('init() がアドブロッカーで失敗しても続行し、commercialBreak / rewardedBreak を安全に処理する', async () => {
    let rewardReturn = true;
    let shouldThrow = false;

    vi.stubGlobal('window', {
      PokiSDK: {
        init: async () => {
          throw new Error('adblock');
        },
        gameLoadingFinished: () => {},
        gameplayStart: () => {},
        gameplayStop: () => {},
        commercialBreak: async (onStart?: () => void) => {
          onStart?.();
          if (shouldThrow) {
            throw new Error('blocked');
          }
        },
        rewardedBreak: async (opts?: { onStart?: () => void }) => {
          opts?.onStart?.();
          if (shouldThrow) {
            throw new Error('blocked');
          }
          return rewardReturn;
        },
      },
    });

    const manager = new PlatformManager(new PokiPlatformAdapter(), {
      minMidgameIntervalMs: 0,
    });
    await expect(manager.init()).resolves.toBeUndefined();
    expect(manager.getStatus().initialized).toBe(true);

    expect(await manager.showMidgameAd()).toBe(true);
    expect(await manager.showRewardedAd()).toBe(true);

    rewardReturn = false;
    expect(await manager.showRewardedAd()).toBe(false);

    shouldThrow = true;
    expect(await manager.showMidgameAd()).toBe(false);
    expect(await manager.showRewardedAd()).toBe(false);
  });
});

describe('StandalonePlatformAdapter & mockAds', () => {
  it('通常時は外部リンク許可・広告非対応で、mockAds 時のみ広告フックが動作する', async () => {
    const standalone = new StandalonePlatformAdapter('standalone');
    expect(standalone.capabilities.allowExternalLinks).toBe(true);
    expect(standalone.capabilities.supportsMidgameAd).toBe(false);
    expect(standalone.capabilities.supportsRewardedAd).toBe(false);

    const normalMgr = createPlatformManager({
      platformId: 'standalone',
      mockAds: false,
    });
    expect(await normalMgr.showMidgameAd()).toBe(false);
    expect(await normalMgr.showRewardedAd()).toBe(false);

    const hooks: string[] = [];
    const mockMgr = createPlatformManager({
      platformId: 'standalone',
      mockAds: true,
      mountEl: null,
    });
    expect(mockMgr.getCapabilities().supportsRewardedAd).toBe(true);
    const res = await mockMgr.showRewardedAd({
      onAdStart: () => hooks.push('start'),
      onAdEnd: () => hooks.push('end'),
    });
    expect(res).toBe(true);
    expect(hooks).toEqual(['start', 'end']);
  });
});

describe('SoundEngine 一時ミュート制御', () => {
  it('ユーザー設定の有効状態を維持したままプラットフォーム側一時停止を切り替えられる', () => {
    const sound = new SoundEngine();
    sound.setEnabled(true);
    expect(sound.isEnabled()).toBe(true);
    expect(sound.isSuspendedByPlatform()).toBe(false);

    sound.setSuspendedByPlatform(true);
    expect(sound.isEnabled()).toBe(true);
    expect(sound.isSuspendedByPlatform()).toBe(true);

    sound.setSuspendedByPlatform(false);
    expect(sound.isEnabled()).toBe(true);
    expect(sound.isSuspendedByPlatform()).toBe(false);
  });
});

describe('ZIP 出力ユーティリティ (tools/release/zip-writer.cjs)', () => {
  it('POSIX パス固定で index.html をルートに格納し、展開して元データと一致する', () => {
    const htmlSource = '<!doctype html><html><body>ok</body></html>'.repeat(6);
    const zipBuf = buildZipBuffer([
      { name: 'index.html', data: Buffer.from(htmlSource, 'utf8') },
      { name: 'assets\\app.js', data: Buffer.from('console.log(1);', 'utf8') },
    ]);
    const entries = listZipEntries(zipBuf);
    expect(entries).toEqual(['index.html', 'assets/app.js']);
    expect(entries.some((e) => e.includes('\\'))).toBe(false);

    const restored = readFirstZipPayload(zipBuf, 'index.html').toString('utf8');
    expect(restored).toBe(htmlSource);
  });
});
