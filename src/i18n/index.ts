import type { ShotPatternId, StageId } from '../config/constants';
import type {
  ParamKey,
  PromptAction,
  PromptCondition,
} from '../core/progression';
import {
  LEAGUE_NAMES_I18N,
  type LeagueRankKey,
  PARAM_SHORT_LABELS_I18N,
  PROMPT_ACTION_LABELS_I18N,
  PROMPT_CONDITION_LABELS_I18N,
  SHOT_SHORT_LABELS_I18N,
  STAGE_SHORT_LABELS,
  UI_DICT,
  type UiDictionary,
} from './dict';
import { LOCALES, type Locale } from './types';

export * from './dict';
export * from './types';

export const LANG_STORAGE_KEY = 'ironuridaso_lang_v1';

export function isLocale(value: string | null | undefined): value is Locale {
  return (
    typeof value === 'string' && (LOCALES as readonly string[]).includes(value)
  );
}

export interface ResolveLocaleOptions {
  search?: string;
  saved?: string | null;
  navigatorLang?: string;
  isWebDriver?: boolean;
}

/**
 * 初期表示言語を解決する。
 * クエリ（?lang=）→ 保存設定 → WebDriver時は 'ja'（自動検証互換）→ ブラウザ言語の順に判定する。
 */
export function resolveInitialLocale(
  options: ResolveLocaleOptions = {},
): Locale {
  if (options.search) {
    try {
      const q = new URLSearchParams(options.search).get('lang');
      if (isLocale(q)) {
        return q;
      }
    } catch {
      // 不正クエリ無視
    }
  }
  if (isLocale(options.saved)) {
    return options.saved;
  }
  if (options.isWebDriver) {
    return 'ja';
  }
  const navLang = options.navigatorLang?.trim().toLowerCase();
  if (!navLang) {
    return 'ja';
  }
  return navLang.startsWith('ja') ? 'ja' : 'en';
}

export function getDict(locale: Locale): UiDictionary {
  return UI_DICT[locale];
}

export function getStageShortLabel(locale: Locale, stageId: StageId): string {
  return STAGE_SHORT_LABELS[locale][stageId];
}

export function getParamShortLabel(locale: Locale, key: ParamKey): string {
  return PARAM_SHORT_LABELS_I18N[locale][key];
}

export function getShotShortLabel(
  locale: Locale,
  patternId: ShotPatternId,
): string {
  return SHOT_SHORT_LABELS_I18N[locale][patternId];
}

export function getPromptConditionLabel(
  locale: Locale,
  condition: PromptCondition,
): string {
  return PROMPT_CONDITION_LABELS_I18N[locale][condition];
}

export function getPromptActionLabel(
  locale: Locale,
  action: PromptAction,
): string {
  return PROMPT_ACTION_LABELS_I18N[locale][action];
}

export function getLeagueLabel(
  locale: Locale,
  rank: LeagueRankKey,
  fallbackName?: string,
): string {
  return LEAGUE_NAMES_I18N[locale][rank] ?? fallbackName ?? rank;
}

/**
 * ゲーム内実況メッセージを英語ロケール時のみ簡潔に翻訳する。
 */
export function translateCommentaryText(locale: Locale, text: string): string {
  if (locale === 'ja') {
    return text;
  }

  const mazeStart = text.match(/制限 (\d+)秒/);
  if (text.startsWith('迷路レース開始') && mazeStart) {
    return `Maze Race! Reach center goal (${mazeStart[1]}s)`;
  }

  const turfStart = text.match(/(\d+)秒間の陣取りバトル/);
  if (text.startsWith('試合開始') && turfStart) {
    return `Match Start! ${turfStart[1]}s Turf Battle!`;
  }

  if (text.startsWith('残り15秒')) {
    return '15s Left! Final Push!';
  }

  const koMatch = text.match(/^(.+?) が (.+?) を撃破！$/);
  if (koMatch) {
    return `${koMatch[1]} KO'd ${koMatch[2]}!`;
  }

  const leadMatch = text.match(
    /^(白チーム|黒チーム)が逆転！（白 (\d+)% vs 黒 (\d+)%）$/,
  );
  if (leadMatch) {
    const team = leadMatch[1] === '白チーム' ? 'White' : 'Black';
    return `${team} takes the lead! (W ${leadMatch[2]}% vs B ${leadMatch[3]}%)`;
  }

  const mazeGoalMatch = text.match(
    /^迷路ゴール到達！ (.+?)（(白チーム|黒チーム)）の勝利！(.*)$/,
  );
  if (mazeGoalMatch) {
    const team = mazeGoalMatch[2] === '白チーム' ? 'White' : 'Black';
    return `Goal! ${mazeGoalMatch[1]} (${team}) wins!`;
  }

  if (text.startsWith('時間切れ！')) {
    if (text.includes('白チームの勝利')) {
      return 'Time up! White wins by goal distance!';
    }
    if (text.includes('黒チームの勝利')) {
      return 'Time up! Black wins by goal distance!';
    }
    return 'Time up! Draw by goal distance!';
  }

  const turfEndMatch = text.match(
    /^試合終了！ (白チームの勝利|黒チームの勝利|引き分け)！（([\d.]+)% vs ([\d.]+)%）(.*)$/,
  );
  if (turfEndMatch) {
    const head =
      turfEndMatch[1] === '白チームの勝利'
        ? 'White wins'
        : turfEndMatch[1] === '黒チームの勝利'
          ? 'Black wins'
          : 'Draw';
    return `Finish! ${head}! (${turfEndMatch[2]}% vs ${turfEndMatch[3]}%)`;
  }

  return text;
}
