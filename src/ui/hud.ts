import {
  type ControlMode,
  type QualityLevel,
  STAGE_IDS,
  STAGE_PRESETS,
  type StageId,
} from '../config/constants';
import type { CommentaryEvent, MatchResult, WorldMetrics } from '../core/world';

export interface HudCallbacks {
  onStartManual: () => void;
  onStartSpectate: () => void;
  onOpenManager: () => void;
  onSelectStage: (stageId: StageId) => void;
  onToggleStage: () => void;
  onLoadSaved: () => void;
  onToggleControlMode: () => void;
  onToggleSimSpeed: () => void;
  onToggleQuality: () => void;
  onToggleSound: () => void;
  onToggleQuickDock: () => void;
  onTogglePause: () => void;
  onSave: () => void;
  onRematch: () => void;
}

const MAX_FEED_ITEMS = 3;

function formatRatioPercent(ratio: number): string {
  const pct = Math.max(0, Math.min(100, ratio * 100));
  return `${pct.toFixed(1)}%`;
}

function formatEventTime(timeSec: number): string {
  const clamped = Math.max(0, Math.floor(timeSec));
  const min = Math.floor(clamped / 60);
  const sec = clamped % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function formatWinnerLabel(result: MatchResult): string {
  if (result.winner === 'white') return '白チーム勝利';
  if (result.winner === 'black') return '黒チーム勝利';
  return '引き分け';
}

function formatStageButtonLabel(stageId: StageId): string {
  return STAGE_PRESETS[stageId].shortLabel;
}

function formatClearReason(result: MatchResult): string {
  if (result.clearReason === 'maze_goal') {
    return `決着: 迷路ゴール先着（${result.mazeWinnerName ?? '到達'}）`;
  }
  if (result.clearReason === 'maze_distance') {
    return '決着: タイムアップ・ゴール最短距離判定';
  }
  return '決着: 陣取り塗り面積判定';
}

/**
 * DOM API のみで構築する白黒モノクロ MOC 向けコンパクト HUD。
 */
export class HudController {
  private readonly root: HTMLElement;
  private readonly bottomWrap: HTMLElement;
  private readonly damageVignetteEl: HTMLElement;
  private readonly mazeCompassEl: HTMLElement;
  private readonly crosshairEl: HTMLElement;
  private readonly tpsHintEl: HTMLElement;

  private readonly timerBox: HTMLElement;
  private readonly timerVal: HTMLElement;
  private readonly whitePctVal: HTMLElement;
  private readonly blackPctVal: HTMLElement;
  private readonly turfWhiteBar: HTMLElement;
  private readonly turfBlackBar: HTMLElement;
  private readonly inkFillBar: HTMLElement;
  private readonly inkTextVal: HTMLElement;
  private readonly unitBadgeEl: HTMLElement;

  private readonly managerBtn: HTMLButtonElement;
  private readonly stageBtn: HTMLButtonElement;
  private readonly modeBtn: HTMLButtonElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly qualityBtn: HTMLButtonElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly quickDockBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;

  private readonly feedListEl: HTMLUListElement;
  private readonly feedMetaEl: HTMLElement;
  private lastFeedSignature = '';

  private readonly toastEl: HTMLElement;
  private toastTimer: number | null = null;

  private readonly titleOverlayEl: HTMLElement;
  private readonly titleCareerStripEl: HTMLElement;
  private readonly titleStageButtons = new Map<StageId, HTMLButtonElement>();
  private readonly titleLoadBtn: HTMLButtonElement;

  private readonly resultOverlayEl: HTMLElement;
  private readonly resultWinnerEl: HTMLElement;
  private readonly resultPromoEl: HTMLElement;
  private readonly resultReasonEl: HTMLElement;
  private readonly resultWhitePctEl: HTMLElement;
  private readonly resultBlackPctEl: HTMLElement;
  private readonly resultWhiteBar: HTMLElement;
  private readonly resultBlackBar: HTMLElement;
  private readonly resultKdEl: HTMLElement;
  private readonly resultPaintedEl: HTMLElement;
  private readonly resultRewardEl: HTMLElement;
  private readonly resultRecordEl: HTMLElement;

  constructor(
    container: HTMLElement,
    callbacks: HudCallbacks,
    hasSaved: boolean,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'hud-root';

    // 被弾モノクロビネット
    this.damageVignetteEl = document.createElement('div');
    this.damageVignetteEl.className =
      'hud-damage-vignette hud-damage-vignette-hidden';

    // 手動 TPS 迷路ゴール方向ガイド
    this.mazeCompassEl = document.createElement('div');
    this.mazeCompassEl.className = 'hud-maze-compass hud-maze-compass-hidden';
    this.mazeCompassEl.textContent = '↑ ゴール正面';

    // 手動 TPS モード専用クロスヘア
    this.crosshairEl = document.createElement('div');
    this.crosshairEl.className = 'hud-crosshair hud-crosshair-hidden';
    const tickTop = document.createElement('span');
    tickTop.className = 'hud-crosshair-tick hud-crosshair-top';
    const tickBottom = document.createElement('span');
    tickBottom.className = 'hud-crosshair-tick hud-crosshair-bottom';
    const tickLeft = document.createElement('span');
    tickLeft.className = 'hud-crosshair-tick hud-crosshair-left';
    const tickRight = document.createElement('span');
    tickRight.className = 'hud-crosshair-tick hud-crosshair-right';
    const tickDot = document.createElement('span');
    tickDot.className = 'hud-crosshair-dot';
    this.crosshairEl.append(tickTop, tickBottom, tickLeft, tickRight, tickDot);

    // 上部コンパクトバー
    const topbar = document.createElement('div');
    topbar.className = 'hud-topbar';

    const statusRow = document.createElement('div');
    statusRow.className = 'hud-status-row';

    // 残り時間
    this.timerBox = document.createElement('div');
    this.timerBox.className = 'hud-timer-box';
    const timerLabel = document.createElement('span');
    timerLabel.className = 'hud-timer-label';
    timerLabel.textContent = '残り';
    this.timerVal = document.createElement('span');
    this.timerVal.className = 'hud-timer-value';
    this.timerVal.textContent = '90.0s';
    this.timerBox.append(timerLabel, this.timerVal);

    // 白 vs 黒 塗り率バー
    const turfWrap = document.createElement('div');
    turfWrap.className = 'hud-turf-wrap';

    const whiteReadout = document.createElement('div');
    whiteReadout.className = 'hud-team-readout';
    const whiteSwatch = document.createElement('span');
    whiteSwatch.className = 'hud-team-swatch hud-swatch-white';
    this.whitePctVal = document.createElement('span');
    this.whitePctVal.textContent = '白 0.0%';
    whiteReadout.append(whiteSwatch, this.whitePctVal);

    const turfTrack = document.createElement('div');
    turfTrack.className = 'hud-turf-track';
    this.turfWhiteBar = document.createElement('div');
    this.turfWhiteBar.className = 'hud-turf-white';
    this.turfWhiteBar.style.width = '0%';
    this.turfBlackBar = document.createElement('div');
    this.turfBlackBar.className = 'hud-turf-black';
    this.turfBlackBar.style.width = '0%';
    turfTrack.append(this.turfWhiteBar, this.turfBlackBar);

    const blackReadout = document.createElement('div');
    blackReadout.className = 'hud-team-readout';
    this.blackPctVal = document.createElement('span');
    this.blackPctVal.textContent = '黒 0.0%';
    const blackSwatch = document.createElement('span');
    blackSwatch.className = 'hud-team-swatch hud-swatch-black';
    blackReadout.append(this.blackPctVal, blackSwatch);

    turfWrap.append(whiteReadout, turfTrack, blackReadout);

    // 自機インク残量
    const inkWrap = document.createElement('div');
    inkWrap.className = 'hud-ink-wrap';
    const inkLabel = document.createElement('span');
    inkLabel.className = 'hud-label';
    inkLabel.textContent = 'インク';
    const inkTrack = document.createElement('div');
    inkTrack.className = 'hud-ink-track';
    this.inkFillBar = document.createElement('div');
    this.inkFillBar.className = 'hud-ink-fill';
    this.inkFillBar.style.width = '100%';
    inkTrack.append(this.inkFillBar);
    this.inkTextVal = document.createElement('span');
    this.inkTextVal.className = 'hud-ink-text';
    this.inkTextVal.textContent = '100%';
    this.unitBadgeEl = document.createElement('span');
    this.unitBadgeEl.className = 'hud-unit-badge';
    this.unitBadgeEl.textContent = '待機';
    inkWrap.append(inkLabel, inkTrack, this.inkTextVal, this.unitBadgeEl);

    statusRow.append(this.timerBox, turfWrap, inkWrap);

    // 操作ボタン群
    const controls = document.createElement('div');
    controls.className = 'hud-controls';

    this.managerBtn = this.createButton(
      'D | 育成・リーグ',
      false,
      callbacks.onOpenManager,
    );
    this.managerBtn.classList.add('hud-button-league');

    this.stageBtn = this.createButton(
      '大(90s)',
      false,
      callbacks.onToggleStage,
    );
    this.modeBtn = this.createButton(
      '手動',
      false,
      callbacks.onToggleControlMode,
    );
    this.speedBtn = this.createButton('1x', false, callbacks.onToggleSimSpeed);
    this.qualityBtn = this.createButton(
      '画質: 高',
      false,
      callbacks.onToggleQuality,
    );
    this.soundBtn = this.createButton('音: ON', false, callbacks.onToggleSound);
    this.quickDockBtn = this.createButton(
      '調整',
      false,
      callbacks.onToggleQuickDock,
    );
    this.pauseBtn = this.createButton(
      '一時停止',
      false,
      callbacks.onTogglePause,
    );
    const saveBtn = this.createButton('保存', false, callbacks.onSave);
    const rematchBtn = this.createButton('再戦', false, callbacks.onRematch);

    controls.append(
      this.managerBtn,
      this.stageBtn,
      this.modeBtn,
      this.speedBtn,
      this.qualityBtn,
      this.soundBtn,
      this.quickDockBtn,
      this.pauseBtn,
      saveBtn,
      rematchBtn,
    );
    topbar.append(statusRow, controls);

    // 下部エリア（実況フィード＋トースト＋TPS操作ヒント＋モバイル操作枠）
    this.bottomWrap = document.createElement('div');
    this.bottomWrap.className = 'hud-bottom';

    const bottomInfo = document.createElement('div');
    bottomInfo.className = 'hud-bottom-info';

    const feedBox = document.createElement('div');
    feedBox.className = 'hud-feed';
    const feedHeader = document.createElement('div');
    feedHeader.className = 'hud-feed-header';
    const feedTitle = document.createElement('span');
    feedTitle.textContent = '実況ログ';
    this.feedMetaEl = document.createElement('span');
    this.feedMetaEl.textContent = 'KO 0 / CR 0 / PT 0';
    feedHeader.append(feedTitle, this.feedMetaEl);

    this.feedListEl = document.createElement('ul');
    this.feedListEl.className = 'hud-feed-list';
    feedBox.append(feedHeader, this.feedListEl);

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-status-toast hud-status-toast-hidden';

    bottomInfo.append(feedBox, this.toastEl);

    this.tpsHintEl = document.createElement('div');
    this.tpsHintEl.className = 'hud-tps-hint hud-tps-hint-hidden';
    this.setPointerLocked(false);

    this.bottomWrap.append(bottomInfo, this.tpsHintEl);

    // タイトルオーバーレイ
    this.titleOverlayEl = document.createElement('div');
    this.titleOverlayEl.className = 'hud-overlay';

    const titleCard = document.createElement('div');
    titleCard.className = 'hud-card';

    const titleKicker = document.createElement('p');
    titleKicker.className = 'hud-card-kicker';
    titleKicker.textContent = 'STAGE D / MULTISTAGE・SOUND & QUICK POLYGON';

    const titleHeading = document.createElement('h1');
    titleHeading.className = 'hud-card-title';
    titleHeading.textContent = 'ironuridaso（白黒MOC）';

    const titleDesc = document.createElement('p');
    titleDesc.className = 'hud-card-desc';
    titleDesc.textContent =
      '2 vs 2 塗り＆迷路レース × 5種ショット＆多角形AI育成・D〜Sリーグ';

    this.titleCareerStripEl = document.createElement('div');
    this.titleCareerStripEl.className = 'hud-career-strip';
    this.titleCareerStripEl.textContent = 'D ルーキー | CR 120 | 研究PT 25';

    // ステージ選択トグル（全 5 ステージ）
    const stageSelector = document.createElement('div');
    stageSelector.className = 'hud-stage-selector';
    stageSelector.setAttribute('role', 'group');
    stageSelector.setAttribute('aria-label', 'ステージ選択');

    for (const id of STAGE_IDS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hud-stage-option';
      btn.textContent = STAGE_PRESETS[id].shortLabel;
      btn.title = STAGE_PRESETS[id].desc;
      btn.addEventListener('click', () => {
        callbacks.onSelectStage(id);
      });
      this.titleStageButtons.set(id, btn);
      stageSelector.append(btn);
    }

    const titleHint = document.createElement('p');
    titleHint.className = 'hud-card-hint';
    titleHint.textContent =
      '手動TPS: WASD移動 / クリックで視点ロック(Esc解除) / Q・E・右ドラッグ旋回 / 左長押し・Space発射 / Shift・右長押し潜伏';

    const titleActions = document.createElement('div');
    titleActions.className = 'hud-card-actions';

    const startManualBtn = this.createButton(
      '手動で参戦',
      true,
      callbacks.onStartManual,
    );
    const startSpectateBtn = this.createButton(
      'AI観戦で開始',
      false,
      callbacks.onStartSpectate,
    );
    const titleManagerBtn = this.createButton(
      '育成・リーグを開く',
      false,
      callbacks.onOpenManager,
    );
    this.titleLoadBtn = this.createButton(
      '続きから',
      false,
      callbacks.onLoadSaved,
    );
    this.titleLoadBtn.disabled = !hasSaved;

    titleActions.append(
      startManualBtn,
      startSpectateBtn,
      titleManagerBtn,
      this.titleLoadBtn,
    );
    titleCard.append(
      titleKicker,
      titleHeading,
      titleDesc,
      this.titleCareerStripEl,
      stageSelector,
      titleHint,
      titleActions,
    );
    this.titleOverlayEl.append(titleCard);

    // リザルトオーバーレイ
    this.resultOverlayEl = document.createElement('div');
    this.resultOverlayEl.className = 'hud-overlay hud-overlay-hidden';

    const resultCard = document.createElement('div');
    resultCard.className = 'hud-card';

    const resultKicker = document.createElement('p');
    resultKicker.className = 'hud-card-kicker';
    resultKicker.textContent = 'MATCH RESULT';

    this.resultWinnerEl = document.createElement('h2');
    this.resultWinnerEl.className = 'hud-card-title';
    this.resultWinnerEl.textContent = '引き分け';

    this.resultPromoEl = document.createElement('div');
    this.resultPromoEl.className = 'hud-promo-banner hud-promo-banner-hidden';
    this.resultPromoEl.textContent = '';

    this.resultReasonEl = document.createElement('div');
    this.resultReasonEl.className = 'hud-result-reason';
    this.resultReasonEl.textContent = '';

    const resultScoreRow = document.createElement('div');
    resultScoreRow.className = 'hud-result-score';
    this.resultWhitePctEl = document.createElement('span');
    this.resultWhitePctEl.textContent = '白 0.0%';
    this.resultBlackPctEl = document.createElement('span');
    this.resultBlackPctEl.textContent = '黒 0.0%';
    resultScoreRow.append(this.resultWhitePctEl, this.resultBlackPctEl);

    const resultBar = document.createElement('div');
    resultBar.className = 'hud-turf-track hud-result-bar';
    this.resultWhiteBar = document.createElement('div');
    this.resultWhiteBar.className = 'hud-turf-white';
    this.resultBlackBar = document.createElement('div');
    this.resultBlackBar.className = 'hud-turf-black';
    resultBar.append(this.resultWhiteBar, this.resultBlackBar);

    const resultGrid = document.createElement('div');
    resultGrid.className = 'hud-result-grid';

    const kdCell = this.createResultCell('自機 キル / デス');
    this.resultKdEl = kdCell.valueEl;
    const paintedCell = this.createResultCell('自機 塗りマス数');
    this.resultPaintedEl = paintedCell.valueEl;
    const rewardCell = this.createResultCell('獲得 CR / 研究PT');
    this.resultRewardEl = rewardCell.valueEl;
    const recordCell = this.createResultCell('現在リーグ / 所持');
    this.resultRecordEl = recordCell.valueEl;

    resultGrid.append(
      kdCell.wrap,
      paintedCell.wrap,
      rewardCell.wrap,
      recordCell.wrap,
    );

    const resultActions = document.createElement('div');
    resultActions.className = 'hud-card-actions';
    const playAgainBtn = this.createButton(
      'もう1戦',
      true,
      callbacks.onRematch,
    );
    const resultManagerBtn = this.createButton(
      '育成・リーグを開く',
      false,
      callbacks.onOpenManager,
    );
    resultActions.append(playAgainBtn, resultManagerBtn);

    resultCard.append(
      resultKicker,
      this.resultWinnerEl,
      this.resultPromoEl,
      this.resultReasonEl,
      resultScoreRow,
      resultBar,
      resultGrid,
      resultActions,
    );
    this.resultOverlayEl.append(resultCard);

    this.root.append(
      this.damageVignetteEl,
      this.mazeCompassEl,
      this.crosshairEl,
      topbar,
      this.bottomWrap,
      this.titleOverlayEl,
      this.resultOverlayEl,
    );
    container.appendChild(this.root);
  }

  private createButton(
    label: string,
    primary: boolean,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = primary ? 'hud-button hud-button-primary' : 'hud-button';
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private createResultCell(label: string) {
    const wrap = document.createElement('div');
    wrap.className = 'hud-result-cell';
    const labelEl = document.createElement('span');
    labelEl.className = 'hud-result-cell-label';
    labelEl.textContent = label;
    const valueEl = document.createElement('span');
    valueEl.className = 'hud-result-cell-value';
    valueEl.textContent = '-';
    wrap.append(labelEl, valueEl);
    return { wrap, valueEl };
  }

  getTouchContainer(): HTMLElement {
    return this.bottomWrap;
  }

  getDockContainer(): HTMLElement {
    return this.root;
  }

  setSoundEnabled(enabled: boolean): void {
    this.soundBtn.textContent = enabled ? '音: ON' : '音: OFF';
    this.soundBtn.classList.toggle('hud-button-active', enabled);
  }

  setQuickDockOpen(open: boolean): void {
    this.quickDockBtn.classList.toggle('hud-button-active', open);
  }

  setPointerLocked(locked: boolean): void {
    this.tpsHintEl.textContent = locked
      ? '視点ロック中: マウス旋回 / Esc解除 / WASD移動 / 左長押し・Space発射 / Shift・右長押し潜伏'
      : 'WASD移動 / クリックで視点ロック / Q・E・右ドラッグ旋回 / 左長押し・Space発射 / Shift・右長押し潜伏';
  }

  update(
    metrics: WorldMetrics,
    commentary: readonly CommentaryEvent[],
    goalRelAngleRad?: number | null,
  ): void {
    this.timerVal.textContent = `${Math.max(0, metrics.remainingSec).toFixed(1)}s`;
    const isUrgent =
      metrics.sceneState === 'playing' &&
      metrics.remainingSec > 0 &&
      metrics.remainingSec <= 10;
    this.timerBox.classList.toggle('hud-timer-box-urgent', isUrgent);

    if (metrics.battleMode === 'maze') {
      const wDist = metrics.goalDistanceWhite;
      const bDist = metrics.goalDistanceBlack;
      this.whitePctVal.textContent = `白 残${wDist !== null ? wDist.toFixed(1) : '--'}`;
      this.blackPctVal.textContent = `黒 残${bDist !== null ? bDist.toFixed(1) : '--'}`;
      const maxSpan = Math.max(metrics.gridWidth * 1.8, 36);
      const wWidth =
        wDist !== null
          ? Math.max(4, Math.min(50, (1 - wDist / maxSpan) * 50))
          : 0;
      const bWidth =
        bDist !== null
          ? Math.max(4, Math.min(50, (1 - bDist / maxSpan) * 50))
          : 0;
      this.turfWhiteBar.style.width = `${wWidth.toFixed(1)}%`;
      this.turfBlackBar.style.width = `${bWidth.toFixed(1)}%`;
    } else {
      const whitePctNum = Math.max(0, Math.min(100, metrics.whiteRatio * 100));
      const blackPctNum = Math.max(0, Math.min(100, metrics.blackRatio * 100));
      this.whitePctVal.textContent = `白 ${whitePctNum.toFixed(1)}%`;
      this.blackPctVal.textContent = `黒 ${blackPctNum.toFixed(1)}%`;
      this.turfWhiteBar.style.width = `${whitePctNum.toFixed(1)}%`;
      this.turfBlackBar.style.width = `${blackPctNum.toFixed(1)}%`;
    }

    const inkPct = Math.max(
      0,
      Math.min(100, Math.round(metrics.playerUnit.ink)),
    );
    this.inkFillBar.style.width = `${inkPct}%`;
    this.inkFillBar.classList.toggle('hud-ink-fill-low', inkPct < 25);
    this.inkTextVal.textContent = `${inkPct}%`;

    const badgeText = this.resolveUnitBadge(metrics);
    this.unitBadgeEl.textContent = badgeText;
    this.unitBadgeEl.classList.toggle(
      'hud-unit-badge-active',
      metrics.playerUnit.swimming && metrics.playerUnit.alive,
    );

    this.managerBtn.textContent = `${metrics.leagueName} | 育成`;
    this.titleCareerStripEl.textContent = `${metrics.leagueName}（${metrics.leagueWins}/${metrics.leagueWinsRequired}勝）｜ CR ${metrics.credits} ｜ 研究PT ${metrics.researchPts}`;

    this.stageBtn.textContent = formatStageButtonLabel(metrics.stageId);
    for (const [id, btn] of this.titleStageButtons.entries()) {
      btn.classList.toggle('hud-stage-option-active', metrics.stageId === id);
    }

    this.modeBtn.textContent = this.formatControlMode(metrics.controlMode);
    this.modeBtn.classList.toggle(
      'hud-button-active',
      metrics.controlMode === 'spectate',
    );
    this.speedBtn.textContent = `${metrics.simSpeed}x`;
    this.speedBtn.classList.toggle('hud-button-active', metrics.simSpeed > 1);
    this.qualityBtn.textContent = this.formatQualityLabel(metrics.quality);
    this.pauseBtn.textContent =
      metrics.sceneState === 'paused' ? '再開' : '一時停止';
    this.pauseBtn.disabled =
      metrics.sceneState !== 'playing' && metrics.sceneState !== 'paused';

    const showTpsUi =
      metrics.sceneState === 'playing' && metrics.controlMode === 'manual';
    this.crosshairEl.classList.toggle('hud-crosshair-hidden', !showTpsUi);
    this.crosshairEl.classList.toggle(
      'hud-crosshair-hit',
      showTpsUi && metrics.playerUnit.hitFlash,
    );
    this.damageVignetteEl.classList.toggle(
      'hud-damage-vignette-hidden',
      !(showTpsUi && metrics.playerUnit.damageFlash),
    );
    this.tpsHintEl.classList.toggle('hud-tps-hint-hidden', !showTpsUi);

    const showCompass =
      showTpsUi &&
      metrics.battleMode === 'maze' &&
      metrics.playerUnit.alive &&
      goalRelAngleRad !== undefined &&
      goalRelAngleRad !== null;
    this.mazeCompassEl.classList.toggle(
      'hud-maze-compass-hidden',
      !showCompass,
    );
    if (
      showCompass &&
      goalRelAngleRad !== undefined &&
      goalRelAngleRad !== null
    ) {
      const absA = Math.abs(goalRelAngleRad);
      let arrow = '↑ ゴール正面';
      if (absA >= Math.PI * 0.72) {
        arrow = '↓ ゴール背後';
      } else if (absA > Math.PI * 0.22) {
        arrow = goalRelAngleRad > 0 ? 'ゴール 右 →' : '← ゴール 左';
      }
      const distNote =
        metrics.goalDistanceWhite !== null
          ? ` (残${metrics.goalDistanceWhite.toFixed(1)})`
          : '';
      this.mazeCompassEl.textContent = `${arrow}${distNote}`;
    }

    this.feedMetaEl.textContent = `KO ${metrics.totalKOs} / CR ${metrics.credits} / PT ${metrics.researchPts}`;
    this.renderCommentary(commentary);

    if (metrics.sceneState === 'title') {
      this.titleOverlayEl.classList.remove('hud-overlay-hidden');
    } else {
      this.titleOverlayEl.classList.add('hud-overlay-hidden');
    }

    if (metrics.sceneState === 'gameover' && metrics.matchResult !== null) {
      this.renderResult(metrics, metrics.matchResult);
      this.resultOverlayEl.classList.remove('hud-overlay-hidden');
    } else {
      this.resultOverlayEl.classList.add('hud-overlay-hidden');
    }
  }

  private resolveUnitBadge(metrics: WorldMetrics): string {
    if (metrics.sceneState === 'paused') return '一時停止';
    if (metrics.sceneState === 'gameover') return '終了';
    if (!metrics.playerUnit.alive) {
      return `復帰 ${metrics.playerUnit.respawnTimer.toFixed(1)}s`;
    }
    if (metrics.playerUnit.swimming) return '潜伏中';
    return metrics.controlMode === 'spectate' ? 'AI観戦' : 'TPS';
  }

  private renderCommentary(commentary: readonly CommentaryEvent[]): void {
    const recent = commentary.slice(-MAX_FEED_ITEMS);
    const sig =
      recent.length === 0
        ? 'empty'
        : recent.map((e) => `${e.id}:${e.text}`).join('|');
    if (sig === this.lastFeedSignature) {
      return;
    }
    this.lastFeedSignature = sig;

    this.feedListEl.replaceChildren();
    if (recent.length === 0) {
      const li = document.createElement('li');
      li.className = 'hud-feed-item';
      const timeSpan = document.createElement('span');
      timeSpan.className = 'hud-feed-time';
      timeSpan.textContent = '--:--';
      const textSpan = document.createElement('span');
      textSpan.className = 'hud-feed-text';
      textSpan.textContent = '試合開始を待機中';
      li.append(timeSpan, textSpan);
      this.feedListEl.append(li);
      return;
    }

    for (const ev of recent) {
      const li = document.createElement('li');
      li.className = 'hud-feed-item';
      const timeSpan = document.createElement('span');
      timeSpan.className = 'hud-feed-time';
      timeSpan.textContent = formatEventTime(ev.timeSec);
      const textSpan = document.createElement('span');
      textSpan.className = 'hud-feed-text';
      textSpan.textContent = ev.text;
      li.append(timeSpan, textSpan);
      this.feedListEl.append(li);
    }
  }

  private renderResult(metrics: WorldMetrics, result: MatchResult): void {
    this.resultWinnerEl.textContent = formatWinnerLabel(result);
    this.resultReasonEl.textContent = formatClearReason(result);
    if (result.promoted) {
      this.resultPromoEl.textContent = `リーグ昇格！「${result.leagueName}」へ昇格しました`;
      this.resultPromoEl.classList.remove('hud-promo-banner-hidden');
    } else {
      this.resultPromoEl.classList.add('hud-promo-banner-hidden');
    }
    this.resultWhitePctEl.textContent = `白 ${formatRatioPercent(result.whiteRatio)}`;
    this.resultBlackPctEl.textContent = `黒 ${formatRatioPercent(result.blackRatio)}`;
    this.resultWhiteBar.style.width = formatRatioPercent(result.whiteRatio);
    this.resultBlackBar.style.width = formatRatioPercent(result.blackRatio);
    this.resultKdEl.textContent = `${result.playerKills} / ${result.playerDeaths}`;
    this.resultPaintedEl.textContent = `${result.playerPainted} マス`;
    this.resultRewardEl.textContent = `+${result.rewardCredits} CR / +${result.rewardPts} PT`;
    this.resultRecordEl.textContent = `${metrics.leagueName}｜${metrics.credits} CR`;
  }

  setHasSaved(hasSaved: boolean): void {
    this.titleLoadBtn.disabled = !hasSaved;
  }

  showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hud-status-toast-hidden');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('hud-status-toast-hidden');
      this.toastTimer = null;
    }, 2800);
  }

  private formatControlMode(mode: ControlMode): string {
    return mode === 'spectate' ? 'AI観戦' : '手動';
  }

  private formatQualityLabel(quality: QualityLevel): string {
    return quality === 'high' ? '画質: 高' : '画質: 低';
  }
}
