import { describe, expect, it } from 'vitest';
import { SHOT_PATTERN_IDS, STAGE_IDS } from '../src/config/constants';
import {
  LEAGUES,
  PARAM_KEYS,
  PROMPT_ACTIONS,
  PROMPT_CONDITIONS,
} from '../src/core/progression';
import { GameWorld } from '../src/core/world';
import {
  getDict,
  getLeagueLabel,
  getParamShortLabel,
  getPromptActionLabel,
  getPromptConditionLabel,
  getShotShortLabel,
  getStageShortLabel,
  LOCALES,
  resolveInitialLocale,
  translateCommentaryText,
} from '../src/i18n';

describe('resolveInitialLocale', () => {
  it('クエリ最優先・保存値フォールバック・WebDriver時はja維持・通常時はブラウザ言語で判定する', () => {
    expect(
      resolveInitialLocale({
        search: '?lang=en',
        saved: 'ja',
        navigatorLang: 'ja-JP',
        isWebDriver: true,
      }),
    ).toBe('en');
    expect(
      resolveInitialLocale({
        search: '?lang=ja',
        saved: 'en',
        navigatorLang: 'en-US',
      }),
    ).toBe('ja');
    expect(
      resolveInitialLocale({
        search: '?seed=42',
        saved: 'en',
        navigatorLang: 'ja-JP',
        isWebDriver: true,
      }),
    ).toBe('en');
    expect(
      resolveInitialLocale({
        search: '?seed=42',
        saved: null,
        navigatorLang: 'en-US',
        isWebDriver: true,
      }),
    ).toBe('ja');
    expect(
      resolveInitialLocale({
        search: '',
        saved: null,
        navigatorLang: 'en-US',
        isWebDriver: false,
      }),
    ).toBe('en');
    expect(
      resolveInitialLocale({
        search: '',
        saved: null,
        navigatorLang: 'ja-JP',
        isWebDriver: false,
      }),
    ).toBe('ja');
  });
});

describe('日英辞書網羅性検証', () => {
  it('全ステージ・パラメータ・弾種・作戦・リーグ・UI文字列が日英ともに空文字でない', () => {
    for (const locale of LOCALES) {
      const dict = getDict(locale);
      for (const value of Object.values(dict)) {
        expect(typeof value).toBe('string');
        expect(value.length).toBeGreaterThan(0);
      }
      for (const stageId of STAGE_IDS) {
        expect(getStageShortLabel(locale, stageId).length).toBeGreaterThan(0);
      }
      for (const key of PARAM_KEYS) {
        expect(getParamShortLabel(locale, key).length).toBeGreaterThan(0);
      }
      for (const pat of SHOT_PATTERN_IDS) {
        expect(getShotShortLabel(locale, pat).length).toBeGreaterThan(0);
      }
      for (const cond of PROMPT_CONDITIONS) {
        expect(getPromptConditionLabel(locale, cond).length).toBeGreaterThan(0);
      }
      for (const act of PROMPT_ACTIONS) {
        expect(getPromptActionLabel(locale, act).length).toBeGreaterThan(0);
      }
      for (const league of LEAGUES) {
        expect(
          getLeagueLabel(locale, league.rank, league.name).length,
        ).toBeGreaterThan(0);
      }
    }
  });

  it('translateCommentaryText が主要イベント文言を英語変換できる', () => {
    expect(
      translateCommentaryText('en', '試合開始！ 90秒間の陣取りバトル！'),
    ).toBe('Match Start! 90s Turf Battle!');
    expect(
      translateCommentaryText(
        'en',
        '迷路レース開始！ 中央ゴールへ先着せよ（制限 90秒）',
      ),
    ).toBe('Maze Race! Reach center goal (90s)');
    expect(translateCommentaryText('en', '残り15秒！ ラストスパート！')).toBe(
      '15s Left! Final Push!',
    );
    expect(translateCommentaryText('en', 'W-1 が B-2 を撃破！')).toBe(
      "W-1 KO'd B-2!",
    );
    expect(
      translateCommentaryText('en', '白チームが逆転！（白 52% vs 黒 44%）'),
    ).toBe('White takes the lead! (W 52% vs B 44%)');
    expect(
      translateCommentaryText(
        'en',
        '試合終了！ 白チームの勝利！（55.2% vs 38.1%）',
      ),
    ).toBe('Finish! White wins! (55.2% vs 38.1%)');
  });
});

describe('GameWorld リワード報酬2倍の二重受取防止', () => {
  it('試合終了後のみ1回限り報酬2倍を付与し、2回目は0を返し、次戦でリセットされる', () => {
    const world = new GameWorld(42, 'high', 'small');
    world.start();
    expect(world.canDoubleMatchReward()).toBe(false);
    expect(world.claimMatchRewardDouble()).toBe(0);

    world.fastForward(65);
    const metrics = world.getMetrics();
    expect(metrics.sceneState).toBe('gameover');
    const reward = metrics.matchResult?.rewardCredits ?? 0;
    expect(reward).toBeGreaterThan(0);
    expect(world.canDoubleMatchReward()).toBe(true);

    const creditsBefore = world.getCareer().credits;
    const bonus1 = world.claimMatchRewardDouble();
    expect(bonus1).toBe(reward);
    expect(world.getCareer().credits).toBe(creditsBefore + reward);
    expect(world.isMatchRewardDoubled()).toBe(true);
    expect(world.canDoubleMatchReward()).toBe(false);

    const bonus2 = world.claimMatchRewardDouble();
    expect(bonus2).toBe(0);
    expect(world.getCareer().credits).toBe(creditsBefore + reward);

    world.resetMatch(43, 'small');
    expect(world.isMatchRewardDoubled()).toBe(false);
    expect(world.canDoubleMatchReward()).toBe(false);
  });
});
