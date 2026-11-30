import type { ShotPatternId, StageId } from '../config/constants';
import type {
  ParamKey,
  PromptAction,
  PromptCondition,
} from '../core/progression';
import type { Locale } from './types';

export type LeagueRankKey = 'D' | 'C' | 'B' | 'A' | 'S';

export interface UiDictionary {
  readonly appTitle: string;
  readonly splashAriaLabel: string;
  readonly stageSelectorAriaLabel: string;
  readonly modeSpectate: string;
  readonly modeManual: string;
  readonly tabArena: string;
  readonly tabRoster: string;
  readonly tabLeague: string;
  readonly btnContinue: string;
  readonly langToggleLabel: string;
  readonly langToggleSetting: string;
  readonly resultKicker: string;
  readonly winnerWhite: string;
  readonly winnerBlack: string;
  readonly winnerDraw: string;
  readonly reasonMazeGoal: string;
  readonly reasonMazeDist: string;
  readonly reasonTurf: string;
  readonly mazeGoalFallback: string;
  readonly promotedPrefix: string;
  readonly betWin: string;
  readonly betRefund: string;
  readonly betLose: string;
  readonly teamWhiteShort: string;
  readonly teamBlackShort: string;
  readonly resultLabelKd: string;
  readonly resultLabelPaint: string;
  readonly resultLabelReward: string;
  readonly resultLabelState: string;
  readonly hitCountPrefix: string;
  readonly btnRematch: string;
  readonly btnBack: string;
  readonly btnBetAgain: string;
  readonly btnTrainLeague: string;
  readonly btnDoubleAdPrefix: string;
  readonly btnDoubleAdClaimed: string;
  readonly btnDoubleAdLoading: string;
  readonly btnFastFinish: string;
  readonly betTicketWhite: string;
  readonly betTicketBlack: string;
  readonly compassGoal: string;
  readonly compassBack: string;
  readonly compassRight: string;
  readonly compassLeft: string;
  readonly tpsHintLocked: string;
  readonly tpsHintUnlocked: string;
  readonly dockAriaLabel: string;
  readonly dockBtnManual: string;
  readonly dockBtnSpectate: string;
  readonly dockBtnSettings: string;
  readonly dockStagePrefix: string;
  readonly dockQualityHigh: string;
  readonly dockQualityLow: string;
  readonly dockSoundOn: string;
  readonly dockSoundOff: string;
  readonly dockPause: string;
  readonly dockResume: string;
  readonly dockSave: string;
  readonly dockRematch: string;
  readonly dockToggleAria: string;
  readonly remainPrefix: string;
  readonly capMaxLabel: string;
  readonly promptSlot2Prefix: string;
  readonly promptCondAria: string;
  readonly promptActAria: string;
  readonly paramLowerAriaSuffix: string;
  readonly paramRaiseAriaSuffix: string;
  readonly leagueWinUnit: string;
  readonly leagueStreakPrefix: string;
  readonly leagueIdlePrefix: string;
  readonly leagueBtnSpectate: string;
  readonly leagueBtnManual: string;
  readonly leagueBtnQuick: string;
  readonly leagueBtnBench: string;
  readonly leagueQuickLabel: string;
  readonly leagueBenchLabel: string;
  readonly leagueEnemyPrefix: string;
  readonly leagueTagNow: string;
  readonly leagueTagDone: string;
  readonly arenaBtnNext: string;
  readonly arenaNoFunds: string;
  readonly touchPadLabel: string;
  readonly touchPadAria: string;
  readonly touchSwimLabel: string;
  readonly touchFireLabel: string;
  readonly toastSaved: string;
  readonly toastSaveFailed: string;
  readonly toastNoSave: string;
  readonly toastSaveDiscarded: string;
  readonly toastLoaded: string;
  readonly toastLoadedIdlePrefix: string;
  readonly toastLoadedIdleSuffix: string;
  readonly toastNextLeagueSuffix: string;
  readonly toastNextMatchPrefix: string;
  readonly toastReturnedNormal: string;
  readonly toastBetStartPrefix: string;
  readonly toastStagePrefix: string;
  readonly toastModeSpectate: string;
  readonly toastModeManual: string;
  readonly toastSoundOn: string;
  readonly toastSoundOff: string;
  readonly toastHasSave: string;
  readonly toastLeagueStartSuffix: string;
  readonly toastLocaleChanged: string;
  readonly toastCapUpSuffix: string;
  readonly toastSlot2UnlockedSuffix: string;
  readonly toastIdleClaimedPrefix: string;
  readonly toastBailoutPrefix: string;
  readonly toastDoubleClaimedPrefix: string;
  readonly toastAdUnavailable: string;
}

export const STAGE_SHORT_LABELS: Record<Locale, Record<StageId, string>> = {
  ja: {
    small: '小(60s)',
    bridge: '橋(75s)',
    islands: '4島(75s)',
    large: '大(90s)',
    maze: '迷路(90s)',
  },
  en: {
    small: 'Small(60s)',
    bridge: 'Bridge(75s)',
    islands: 'Islands(75s)',
    large: 'Large(90s)',
    maze: 'Maze(90s)',
  },
};

export const PARAM_SHORT_LABELS_I18N: Record<
  Locale,
  Record<ParamKey, string>
> = {
  ja: {
    paint: '塗り',
    aim: '狙い',
    mobility: '足',
    ink: '節約',
    tactics: '判断',
    teamwork: '連携',
  },
  en: {
    paint: 'Paint',
    aim: 'Aim',
    mobility: 'Move',
    ink: 'Ink',
    tactics: 'IQ',
    teamwork: 'Team',
  },
};

export const SHOT_SHORT_LABELS_I18N: Record<
  Locale,
  Record<ShotPatternId, string>
> = {
  ja: {
    standard: '標準',
    spread: '3拡散',
    burst: '3連',
    sniper: '狙撃',
    lob: '曲射',
  },
  en: {
    standard: 'Std',
    spread: 'Wide',
    burst: 'Burst',
    sniper: 'Snipe',
    lob: 'Lob',
  },
};

export const PROMPT_CONDITION_LABELS_I18N: Record<
  Locale,
  Record<PromptCondition, string>
> = {
  ja: {
    endgame_20s: '終盤20s',
    hp_low_40: 'HP40%↓',
    ink_low_35: 'インク35%↓',
    enemy_near_4: '敵4m内',
    losing_turf: '劣勢時',
    center_enemy: '中央敵色',
    ally_fighting: '味方交戦',
  },
  en: {
    endgame_20s: 'Last 20s',
    hp_low_40: 'HP<40%',
    ink_low_35: 'Ink<35%',
    enemy_near_4: 'Foe<4m',
    losing_turf: 'Losing',
    center_enemy: 'Mid Foe',
    ally_fighting: 'Ally Fight',
  },
};

export const PROMPT_ACTION_LABELS_I18N: Record<
  Locale,
  Record<PromptAction, string>
> = {
  ja: {
    paint_unpainted: '未塗装塗り',
    retreat_swim: '潜伏離脱',
    ambush_swim: '潜伏奇襲',
    take_center: '中央制圧',
    focus_enemy: '敵集中',
    cover_ally: '味方援護',
    split_flank: '逆側展開',
  },
  en: {
    paint_unpainted: 'Paint Turf',
    retreat_swim: 'Swim Heal',
    ambush_swim: 'Ambush',
    take_center: 'Take Mid',
    focus_enemy: 'Focus Foe',
    cover_ally: 'Cover Ally',
    split_flank: 'Flank',
  },
};

export const LEAGUE_NAMES_I18N: Record<
  Locale,
  Record<LeagueRankKey, string>
> = {
  ja: {
    D: 'D ルーキー',
    C: 'C ブロンズ',
    B: 'B シルバー',
    A: 'A ゴールド',
    S: 'S マスター',
  },
  en: {
    D: 'D Rookie',
    C: 'C Bronze',
    B: 'B Silver',
    A: 'A Gold',
    S: 'S Master',
  },
};

export const UI_DICT: Record<Locale, UiDictionary> = {
  ja: {
    appTitle: 'ぬりだそ',
    splashAriaLabel: 'ぬりだそ 起動中',
    stageSelectorAriaLabel: 'ステージ選択',
    modeSpectate: 'AI観戦',
    modeManual: '手動TPS',
    tabArena: '賭場',
    tabRoster: '育成',
    tabLeague: 'リーグ',
    btnContinue: '続きから',
    langToggleLabel: 'EN',
    langToggleSetting: '言語: JA',
    resultKicker: 'RESULT',
    winnerWhite: '白チーム勝利',
    winnerBlack: '黒チーム勝利',
    winnerDraw: '引き分け',
    reasonMazeGoal: 'ゴール先着',
    reasonMazeDist: 'ゴール距離判定',
    reasonTurf: '塗り面積判定',
    mazeGoalFallback: '到達',
    promotedPrefix: '昇格 -> ',
    betWin: '的中',
    betRefund: '返還',
    betLose: '没収',
    teamWhiteShort: '白',
    teamBlackShort: '黒',
    resultLabelKd: 'KO / D',
    resultLabelPaint: '塗り',
    resultLabelReward: '収支',
    resultLabelState: '状態',
    hitCountPrefix: '的中',
    btnRematch: 'もう1戦',
    btnBack: '戻る',
    btnBetAgain: 'もう1回賭ける',
    btnTrainLeague: '育成・リーグ',
    btnDoubleAdPrefix: 'AD 2倍 +',
    btnDoubleAdClaimed: '2倍受取済',
    btnDoubleAdLoading: '広告準備中...',
    btnFastFinish: '即決着',
    betTicketWhite: '白勝',
    betTicketBlack: '黒勝',
    compassGoal: '↑ ゴール',
    compassBack: '↓ 背後',
    compassRight: '→ 右',
    compassLeft: '← 左',
    tpsHintLocked: 'LOCKED // WASD / LMB:撃 / SHIFT:潜 / ESC:解除',
    tpsHintUnlocked: 'WASD / CLICK:視点 / Q・E:旋回 / LMB・SPACE:撃 / SHIFT:潜',
    dockAriaLabel: '統合コマンドパネル',
    dockBtnManual: '手動',
    dockBtnSpectate: '観戦',
    dockBtnSettings: '設定',
    dockStagePrefix: '場: ',
    dockQualityHigh: '画質: 高',
    dockQualityLow: '画質: 低',
    dockSoundOn: '音: ON',
    dockSoundOff: '音: OFF',
    dockPause: '一時停止',
    dockResume: '再開',
    dockSave: '保存',
    dockRematch: '再戦',
    dockToggleAria: 'パネル開閉',
    remainPrefix: '残 ',
    capMaxLabel: 'MAX',
    promptSlot2Prefix: '+作戦枠2',
    promptCondAria: '条件',
    promptActAria: '行動',
    paramLowerAriaSuffix: 'を下げる',
    paramRaiseAriaSuffix: 'を上げる',
    leagueWinUnit: '勝',
    leagueStreakPrefix: '連',
    leagueIdlePrefix: '放置+',
    leagueBtnSpectate: '観戦出撃',
    leagueBtnManual: '手動出撃',
    leagueBtnQuick: '1戦早送',
    leagueBtnBench: '10戦試算',
    leagueQuickLabel: '早送',
    leagueBenchLabel: '10戦',
    leagueEnemyPrefix: '敵',
    leagueTagNow: 'NOW',
    leagueTagDone: '済',
    arenaBtnNext: '次',
    arenaNoFunds: '資金不足',
    touchPadLabel: '移動',
    touchPadAria: '移動パッド',
    touchSwimLabel: '潜伏',
    touchFireLabel: '発射',
    toastSaved: 'セーブ完了',
    toastSaveFailed: '保存失敗',
    toastNoSave: 'セーブデータなし',
    toastSaveDiscarded: '旧版データを破棄しました',
    toastLoaded: 'データを復元しました',
    toastLoadedIdlePrefix: '復元完了 (+',
    toastLoadedIdleSuffix: ' CR 回収可)',
    toastNextLeagueSuffix: ' 次戦',
    toastNextMatchPrefix: '次戦',
    toastReturnedNormal: '通常モードへ戻りました',
    toastBetStartPrefix: '賭場開始',
    toastStagePrefix: '場: ',
    toastModeSpectate: 'AI観戦モード',
    toastModeManual: '手動TPSモード',
    toastSoundOn: '音: ON',
    toastSoundOff: '音: OFF',
    toastHasSave: '保存データあり（「続きから」で再開）',
    toastLeagueStartSuffix: ' 開戦',
    toastLocaleChanged: '日本語に切り替えました',
    toastCapUpSuffix: ' 上限 +',
    toastSlot2UnlockedSuffix: ' 作戦枠2解放',
    toastIdleClaimedPrefix: '放置収益 +',
    toastBailoutPrefix: '補給 +',
    toastDoubleClaimedPrefix: '2倍ボーナス +',
    toastAdUnavailable: '広告を再生できませんでした',
  },
  en: {
    appTitle: 'NURIDASO',
    splashAriaLabel: 'NURIDASO Loading',
    stageSelectorAriaLabel: 'Select Stage',
    modeSpectate: 'Spectate',
    modeManual: 'Play TPS',
    tabArena: 'Arena',
    tabRoster: 'Train',
    tabLeague: 'League',
    btnContinue: 'Continue',
    langToggleLabel: 'JA',
    langToggleSetting: 'Lang: EN',
    resultKicker: 'RESULT',
    winnerWhite: 'WHITE WINS',
    winnerBlack: 'BLACK WINS',
    winnerDraw: 'DRAW',
    reasonMazeGoal: 'GOAL REACHED',
    reasonMazeDist: 'GOAL DISTANCE',
    reasonTurf: 'TURF CONTROL',
    mazeGoalFallback: 'Goal',
    promotedPrefix: 'PROMOTED -> ',
    betWin: 'WIN',
    betRefund: 'REFUND',
    betLose: 'LOST',
    teamWhiteShort: 'W',
    teamBlackShort: 'B',
    resultLabelKd: 'KO / D',
    resultLabelPaint: 'Paint',
    resultLabelReward: 'CR',
    resultLabelState: 'Status',
    hitCountPrefix: 'Hit ',
    btnRematch: 'Rematch',
    btnBack: 'Back',
    btnBetAgain: 'Bet Again',
    btnTrainLeague: 'Train / League',
    btnDoubleAdPrefix: 'AD 2x +',
    btnDoubleAdClaimed: '2x Claimed',
    btnDoubleAdLoading: 'Loading AD...',
    btnFastFinish: 'Fast Sim',
    betTicketWhite: 'W Win',
    betTicketBlack: 'B Win',
    compassGoal: '↑ GOAL',
    compassBack: '↓ BACK',
    compassRight: '→ RIGHT',
    compassLeft: '← LEFT',
    tpsHintLocked: 'LOCKED // WASD / LMB:Fire / SHIFT:Swim / ESC:Unlock',
    tpsHintUnlocked:
      'WASD / CLICK:Aim / Q・E:Turn / LMB・SPACE:Fire / SHIFT:Swim',
    dockAriaLabel: 'Command Panel',
    dockBtnManual: 'Manual',
    dockBtnSpectate: 'Watch',
    dockBtnSettings: 'Set',
    dockStagePrefix: 'Map: ',
    dockQualityHigh: 'Qual: High',
    dockQualityLow: 'Qual: Low',
    dockSoundOn: 'Sound: ON',
    dockSoundOff: 'Sound: OFF',
    dockPause: 'Pause',
    dockResume: 'Resume',
    dockSave: 'Save',
    dockRematch: 'Rematch',
    dockToggleAria: 'Toggle Panel',
    remainPrefix: 'Left ',
    capMaxLabel: 'MAX',
    promptSlot2Prefix: '+Slot 2',
    promptCondAria: 'Condition',
    promptActAria: 'Action',
    paramLowerAriaSuffix: ' -1',
    paramRaiseAriaSuffix: ' +1',
    leagueWinUnit: 'W',
    leagueStreakPrefix: 'S',
    leagueIdlePrefix: 'Idle+',
    leagueBtnSpectate: 'Watch',
    leagueBtnManual: 'Play',
    leagueBtnQuick: '1x Sim',
    leagueBtnBench: '10x Test',
    leagueQuickLabel: 'Sim',
    leagueBenchLabel: '10x',
    leagueEnemyPrefix: 'Foe ',
    leagueTagNow: 'NOW',
    leagueTagDone: 'OK',
    arenaBtnNext: 'Next',
    arenaNoFunds: 'Low CR',
    touchPadLabel: 'MOVE',
    touchPadAria: 'Move Pad',
    touchSwimLabel: 'SWIM',
    touchFireLabel: 'FIRE',
    toastSaved: 'Saved',
    toastSaveFailed: 'Save failed',
    toastNoSave: 'No save data',
    toastSaveDiscarded: 'Discarded outdated save',
    toastLoaded: 'Save loaded',
    toastLoadedIdlePrefix: 'Loaded (+',
    toastLoadedIdleSuffix: ' CR ready)',
    toastNextLeagueSuffix: ' Next',
    toastNextMatchPrefix: 'Next',
    toastReturnedNormal: 'Back to normal mode',
    toastBetStartPrefix: 'Arena',
    toastStagePrefix: 'Map: ',
    toastModeSpectate: 'Spectate Mode',
    toastModeManual: 'Manual TPS Mode',
    toastSoundOn: 'Sound: ON',
    toastSoundOff: 'Sound: OFF',
    toastHasSave: 'Save found (press Continue)',
    toastLeagueStartSuffix: ' Start',
    toastLocaleChanged: 'Switched to English',
    toastCapUpSuffix: ' Cap +',
    toastSlot2UnlockedSuffix: ' Slot 2 unlocked',
    toastIdleClaimedPrefix: 'Idle +',
    toastBailoutPrefix: 'Supply +',
    toastDoubleClaimedPrefix: '2x Bonus +',
    toastAdUnavailable: 'Ad unavailable',
  },
};
