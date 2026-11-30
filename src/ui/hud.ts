import { STAGE_IDS, type StageId } from '../config/constants';
import type { CommentaryEvent, MatchResult, WorldMetrics } from '../core/world';
import {
  getDict,
  getLeagueLabel,
  getStageShortLabel,
  type LeagueRankKey,
  type Locale,
  translateCommentaryText,
} from '../i18n';
import type { DockTab } from './quickTuneDock';

export interface HudCallbacks {
  onStartManual: () => void;
  onStartSpectate: () => void;
  onOpenManager: (tab?: DockTab) => void;
  onSelectStage: (stageId: StageId) => void;
  onLoadSaved: () => void;
  onRematch: () => void;
  onExitArena: () => void;
  onFastFinishArena: () => void;
  onToggleLocale: () => void;
  onDoubleRewardAd?: () => void;
}

const MAX_FEED_ITEMS = 1;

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

function toLeagueRankKey(leagueName: string): LeagueRankKey {
  const head = leagueName.trim().charAt(0).toUpperCase();
  if (head === 'C' || head === 'B' || head === 'A' || head === 'S') {
    return head;
  }
  return 'D';
}

function formatWinnerLabel(locale: Locale, result: MatchResult): string {
  const d = getDict(locale);
  if (result.winner === 'white') return d.winnerWhite;
  if (result.winner === 'black') return d.winnerBlack;
  return d.winnerDraw;
}

function formatClearReason(locale: Locale, result: MatchResult): string {
  const d = getDict(locale);
  if (result.clearReason === 'maze_goal') {
    return `${d.reasonMazeGoal} (${result.mazeWinnerName ?? d.mazeGoalFallback})`;
  }
  if (result.clearReason === 'maze_distance') {
    return d.reasonMazeDist;
  }
  return d.reasonTurf;
}

/**
 * 上部ボタンを排除した純粋スコアボード・白黒ミニマル HUD。
 */
export class HudController {
  private readonly root: HTMLElement;
  private readonly bottomWrap: HTMLElement;
  private readonly feedBoxEl: HTMLElement;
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
  private readonly inkMeterEl: HTMLElement;
  private readonly inkFillBar: HTMLElement;
  private readonly inkTextVal: HTMLElement;

  private readonly betTicketEl: HTMLElement;
  private readonly betTicketTextEl: HTMLElement;
  private readonly betFastFinishBtn: HTMLButtonElement;

  private readonly feedListEl: HTMLUListElement;
  private lastFeedSignature = '';
  private lastTimerText = '';
  private lastWhiteText = '';
  private lastBlackText = '';
  private lastInkText = '';
  private lastCareerStripText = '';

  private readonly toastEl: HTMLElement;
  private toastTimer: number | null = null;

  private readonly titleOverlayEl: HTMLElement;
  private readonly titleHeadingEl: HTMLElement;
  private readonly titleLangBtn: HTMLButtonElement;
  private readonly titleCareerStripEl: HTMLElement;
  private readonly titleStageSelectorEl: HTMLElement;
  private readonly titleStageButtons = new Map<StageId, HTMLButtonElement>();
  private readonly titleSpectateBtn: HTMLButtonElement;
  private readonly titleManualBtn: HTMLButtonElement;
  private readonly titleArenaBtn: HTMLButtonElement;
  private readonly titleLoadBtn: HTMLButtonElement;

  private readonly resultOverlayEl: HTMLElement;
  private readonly resultKickerEl: HTMLElement;
  private readonly resultWinnerEl: HTMLElement;
  private readonly resultPromoEl: HTMLElement;
  private readonly resultReasonEl: HTMLElement;
  private readonly resultBetBannerEl: HTMLElement;
  private readonly resultWhitePctEl: HTMLElement;
  private readonly resultBlackPctEl: HTMLElement;
  private readonly resultWhiteBar: HTMLElement;
  private readonly resultBlackBar: HTMLElement;
  private readonly resultKdLabelEl: HTMLElement;
  private readonly resultKdEl: HTMLElement;
  private readonly resultPaintedLabelEl: HTMLElement;
  private readonly resultPaintedEl: HTMLElement;
  private readonly resultRewardLabelEl: HTMLElement;
  private readonly resultRewardEl: HTMLElement;
  private readonly resultRecordLabelEl: HTMLElement;
  private readonly resultRecordEl: HTMLElement;
  private readonly resultDoubleAdBtn: HTMLButtonElement;
  private readonly resultReplayBtn: HTMLButtonElement;
  private readonly resultMenuBtn: HTMLButtonElement;
  private lastResultMatchKind: MatchResult['matchKind'] = 'free';
  private autoNextSeconds: number | null = null;
  private pointerLocked = false;
  private locale: Locale;
  private readonly supportsRewardedAd: boolean;

  constructor(
    container: HTMLElement,
    callbacks: HudCallbacks,
    hasSaved: boolean,
    initialLocale: Locale = 'ja',
    supportsRewardedAd = false,
  ) {
    this.locale = initialLocale;
    this.supportsRewardedAd = supportsRewardedAd;
    this.root = document.createElement('div');
    this.root.className = 'hud-root';

    this.damageVignetteEl = document.createElement('div');
    this.damageVignetteEl.className =
      'hud-damage-vignette hud-damage-vignette-hidden';

    this.mazeCompassEl = document.createElement('div');
    this.mazeCompassEl.className = 'hud-maze-compass hud-maze-compass-hidden';
    this.mazeCompassEl.textContent = '↑ ゴール';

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

    // 上部 純粋スコアバー（ボタン類なし）
    const topbar = document.createElement('div');
    topbar.className = 'hud-topbar';

    const statusRow = document.createElement('div');
    statusRow.className = 'hud-status-row';

    this.timerBox = document.createElement('div');
    this.timerBox.className = 'hud-timer-box';
    this.timerVal = document.createElement('span');
    this.timerVal.className = 'hud-timer-value';
    this.timerVal.textContent = '90.0s';
    this.timerBox.append(this.timerVal);

    const turfWrap = document.createElement('div');
    turfWrap.className = 'hud-turf-wrap';

    const whiteReadout = document.createElement('div');
    whiteReadout.className = 'hud-team-readout';
    const whiteSwatch = document.createElement('span');
    whiteSwatch.className = 'hud-team-swatch hud-swatch-white';
    this.whitePctVal = document.createElement('span');
    this.whitePctVal.textContent = '0%';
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
    this.blackPctVal.textContent = '0%';
    const blackSwatch = document.createElement('span');
    blackSwatch.className = 'hud-team-swatch hud-swatch-black';
    blackReadout.append(this.blackPctVal, blackSwatch);

    turfWrap.append(whiteReadout, turfTrack, blackReadout);

    this.inkMeterEl = document.createElement('div');
    this.inkMeterEl.className = 'hud-ink-meter hud-ink-meter-hidden';
    const inkTrack = document.createElement('div');
    inkTrack.className = 'hud-ink-track';
    this.inkFillBar = document.createElement('div');
    this.inkFillBar.className = 'hud-ink-fill';
    this.inkFillBar.style.width = '100%';
    inkTrack.append(this.inkFillBar);
    this.inkTextVal = document.createElement('span');
    this.inkTextVal.className = 'hud-ink-text';
    this.inkTextVal.textContent = '100%';
    this.inkMeterEl.append(inkTrack, this.inkTextVal);

    statusRow.append(this.timerBox, turfWrap, this.inkMeterEl);
    topbar.append(statusRow);

    // 下部エリア（AI賭場チケット + 1行ティッカー + トースト + タッチパッド）
    this.bottomWrap = document.createElement('div');
    this.bottomWrap.className = 'hud-bottom';

    this.betTicketEl = document.createElement('div');
    this.betTicketEl.className = 'hud-bet-ticket hud-bet-ticket-hidden';
    this.betTicketTextEl = document.createElement('span');
    this.betTicketTextEl.className = 'hud-bet-ticket-text';
    this.betFastFinishBtn = this.createButton('即決着', true, () => {
      callbacks.onFastFinishArena();
    });
    this.betTicketEl.append(this.betTicketTextEl, this.betFastFinishBtn);

    const bottomInfo = document.createElement('div');
    bottomInfo.className = 'hud-bottom-info';

    this.feedBoxEl = document.createElement('div');
    this.feedBoxEl.className = 'hud-feed';
    this.feedListEl = document.createElement('ul');
    this.feedListEl.className = 'hud-feed-list';
    this.feedBoxEl.append(this.feedListEl);

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-status-toast hud-status-toast-hidden';

    bottomInfo.append(this.feedBoxEl, this.toastEl);

    this.tpsHintEl = document.createElement('div');
    this.tpsHintEl.className = 'hud-tps-hint hud-tps-hint-hidden';
    this.setPointerLocked(false);

    this.bottomWrap.append(this.betTicketEl, bottomInfo, this.tpsHintEl);

    // タイトルオーバーレイ
    this.titleOverlayEl = document.createElement('div');
    this.titleOverlayEl.className = 'hud-overlay';

    const titleCard = document.createElement('div');
    titleCard.className = 'hud-card';

    this.titleLangBtn = document.createElement('button');
    this.titleLangBtn.type = 'button';
    this.titleLangBtn.className = 'hud-button hud-lang-toggle';
    this.titleLangBtn.addEventListener('click', () => {
      callbacks.onToggleLocale();
    });

    const titleKicker = document.createElement('p');
    titleKicker.className = 'hud-card-kicker';
    titleKicker.textContent = 'IRONURIDASO';

    this.titleHeadingEl = document.createElement('h1');
    this.titleHeadingEl.className = 'hud-card-title';

    this.titleCareerStripEl = document.createElement('div');
    this.titleCareerStripEl.className = 'hud-career-strip';
    this.titleCareerStripEl.textContent = 'D 0/4 | 120 CR';

    this.titleStageSelectorEl = document.createElement('div');
    this.titleStageSelectorEl.className = 'hud-stage-selector';
    this.titleStageSelectorEl.setAttribute('role', 'group');

    for (const id of STAGE_IDS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hud-stage-option';
      btn.addEventListener('click', () => {
        callbacks.onSelectStage(id);
      });
      this.titleStageButtons.set(id, btn);
      this.titleStageSelectorEl.append(btn);
    }

    const titleActions = document.createElement('div');
    titleActions.className = 'hud-card-actions';

    this.titleSpectateBtn = this.createButton(
      '',
      true,
      callbacks.onStartSpectate,
    );
    this.titleManualBtn = this.createButton('', false, callbacks.onStartManual);
    this.titleArenaBtn = this.createButton('', false, () => {
      callbacks.onOpenManager('arena');
    });
    this.titleLoadBtn = this.createButton('', false, callbacks.onLoadSaved);
    this.titleLoadBtn.disabled = !hasSaved;

    titleActions.append(
      this.titleSpectateBtn,
      this.titleManualBtn,
      this.titleArenaBtn,
      this.titleLoadBtn,
    );
    titleCard.append(
      this.titleLangBtn,
      titleKicker,
      this.titleHeadingEl,
      this.titleCareerStripEl,
      this.titleStageSelectorEl,
      titleActions,
    );
    this.titleOverlayEl.append(titleCard);

    // リザルトオーバーレイ
    this.resultOverlayEl = document.createElement('div');
    this.resultOverlayEl.className = 'hud-overlay hud-overlay-hidden';

    const resultCard = document.createElement('div');
    resultCard.className = 'hud-card';

    this.resultKickerEl = document.createElement('p');
    this.resultKickerEl.className = 'hud-card-kicker';
    this.resultKickerEl.textContent = 'RESULT';

    this.resultWinnerEl = document.createElement('h2');
    this.resultWinnerEl.className = 'hud-card-title';

    this.resultPromoEl = document.createElement('div');
    this.resultPromoEl.className = 'hud-promo-banner hud-promo-banner-hidden';
    this.resultPromoEl.textContent = '';

    this.resultReasonEl = document.createElement('div');
    this.resultReasonEl.className = 'hud-result-reason';
    this.resultReasonEl.textContent = '';

    this.resultBetBannerEl = document.createElement('div');
    this.resultBetBannerEl.className =
      'hud-promo-banner hud-promo-banner-hidden';

    const resultScoreRow = document.createElement('div');
    resultScoreRow.className = 'hud-result-score';
    this.resultWhitePctEl = document.createElement('span');
    this.resultWhitePctEl.textContent = '0.0%';
    this.resultBlackPctEl = document.createElement('span');
    this.resultBlackPctEl.textContent = '0.0%';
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

    const kdCell = this.createResultCell('KO / D');
    this.resultKdLabelEl = kdCell.labelEl;
    this.resultKdEl = kdCell.valueEl;
    const paintedCell = this.createResultCell('');
    this.resultPaintedLabelEl = paintedCell.labelEl;
    this.resultPaintedEl = paintedCell.valueEl;
    const rewardCell = this.createResultCell('');
    this.resultRewardLabelEl = rewardCell.labelEl;
    this.resultRewardEl = rewardCell.valueEl;
    const recordCell = this.createResultCell('');
    this.resultRecordLabelEl = recordCell.labelEl;
    this.resultRecordEl = recordCell.valueEl;

    resultGrid.append(
      kdCell.wrap,
      paintedCell.wrap,
      rewardCell.wrap,
      recordCell.wrap,
    );

    const resultActions = document.createElement('div');
    resultActions.className = 'hud-card-actions';
    this.resultDoubleAdBtn = this.createButton('', false, () => {
      callbacks.onDoubleRewardAd?.();
    });
    this.resultDoubleAdBtn.classList.add(
      'hud-button-reward',
      'hud-button-hidden',
    );
    this.resultReplayBtn = this.createButton('', true, () => {
      if (this.lastResultMatchKind === 'arena') {
        callbacks.onExitArena();
      } else {
        callbacks.onRematch();
      }
    });
    this.resultMenuBtn = this.createButton('', false, () => {
      callbacks.onOpenManager(
        this.lastResultMatchKind === 'arena' ? 'arena' : 'roster',
      );
    });
    resultActions.append(
      this.resultDoubleAdBtn,
      this.resultReplayBtn,
      this.resultMenuBtn,
    );

    resultCard.append(
      this.resultKickerEl,
      this.resultWinnerEl,
      this.resultPromoEl,
      this.resultReasonEl,
      this.resultBetBannerEl,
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
    this.applyLocaleTexts();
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
    return { wrap, labelEl, valueEl };
  }

  private applyLocaleTexts(): void {
    const d = getDict(this.locale);
    this.titleLangBtn.textContent = d.langToggleLabel;
    this.titleHeadingEl.textContent = d.appTitle;
    this.titleStageSelectorEl.setAttribute(
      'aria-label',
      d.stageSelectorAriaLabel,
    );
    for (const [id, btn] of this.titleStageButtons.entries()) {
      btn.textContent = getStageShortLabel(this.locale, id);
    }
    this.titleSpectateBtn.textContent = d.modeSpectate;
    this.titleManualBtn.textContent = d.modeManual;
    this.titleArenaBtn.textContent = d.tabArena;
    this.titleLoadBtn.textContent = d.btnContinue;
    this.betFastFinishBtn.textContent = d.btnFastFinish;
    this.resultKickerEl.textContent = d.resultKicker;
    this.resultKdLabelEl.textContent = d.resultLabelKd;
    this.resultPaintedLabelEl.textContent = d.resultLabelPaint;
    this.resultRewardLabelEl.textContent = d.resultLabelReward;
    this.resultRecordLabelEl.textContent = d.resultLabelState;
    this.setPointerLocked(this.pointerLocked);
    this.lastCareerStripText = '';
    this.lastFeedSignature = '';
  }

  setLocale(locale: Locale): void {
    if (this.locale === locale) return;
    this.locale = locale;
    this.applyLocaleTexts();
  }

  setDoubleRewardState(
    available: boolean,
    claimed: boolean,
    rewardCredits: number,
    busy = false,
  ): void {
    const visible =
      this.supportsRewardedAd &&
      this.lastResultMatchKind !== 'arena' &&
      rewardCredits > 0 &&
      (available || claimed || busy);
    this.resultDoubleAdBtn.classList.toggle('hud-button-hidden', !visible);
    if (!visible) {
      return;
    }
    const d = getDict(this.locale);
    if (busy) {
      this.resultDoubleAdBtn.textContent = d.btnDoubleAdLoading;
      this.resultDoubleAdBtn.disabled = true;
      return;
    }
    if (claimed) {
      this.resultDoubleAdBtn.textContent = d.btnDoubleAdClaimed;
      this.resultDoubleAdBtn.disabled = true;
      return;
    }
    this.resultDoubleAdBtn.textContent = `${d.btnDoubleAdPrefix}${rewardCredits}CR`;
    this.resultDoubleAdBtn.disabled = !available;
  }

  getTouchContainer(): HTMLElement {
    return this.bottomWrap;
  }

  getDockContainer(): HTMLElement {
    return this.root;
  }

  setDockFeedSuppressed(suppressed: boolean): void {
    this.feedBoxEl.classList.toggle('hud-feed-suppressed', suppressed);
  }

  setPointerLocked(locked: boolean): void {
    this.pointerLocked = locked;
    const d = getDict(this.locale);
    this.tpsHintEl.textContent = locked ? d.tpsHintLocked : d.tpsHintUnlocked;
  }

  update(
    metrics: WorldMetrics,
    commentary: readonly CommentaryEvent[],
    goalRelAngleRad?: number | null,
  ): void {
    const clampedRem = Math.max(0, metrics.remainingSec);
    const nextTimerText =
      clampedRem >= 10
        ? `${Math.ceil(clampedRem)}s`
        : `${clampedRem.toFixed(1)}s`;
    if (nextTimerText !== this.lastTimerText) {
      this.lastTimerText = nextTimerText;
      this.timerVal.textContent = nextTimerText;
    }
    const isUrgent =
      metrics.sceneState === 'playing' &&
      metrics.remainingSec > 0 &&
      metrics.remainingSec <= 10;
    this.timerBox.classList.toggle('hud-timer-box-urgent', isUrgent);

    if (metrics.battleMode === 'maze') {
      const wDist = metrics.goalDistanceWhite;
      const bDist = metrics.goalDistanceBlack;
      const nextW = `${wDist !== null ? wDist.toFixed(1) : '--'}`;
      const nextB = `${bDist !== null ? bDist.toFixed(1) : '--'}`;
      if (nextW !== this.lastWhiteText) {
        this.lastWhiteText = nextW;
        this.whitePctVal.textContent = nextW;
      }
      if (nextB !== this.lastBlackText) {
        this.lastBlackText = nextB;
        this.blackPctVal.textContent = nextB;
      }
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
      const nextW = `${whitePctNum.toFixed(0)}%`;
      const nextB = `${blackPctNum.toFixed(0)}%`;
      if (nextW !== this.lastWhiteText) {
        this.lastWhiteText = nextW;
        this.whitePctVal.textContent = nextW;
      }
      if (nextB !== this.lastBlackText) {
        this.lastBlackText = nextB;
        this.blackPctVal.textContent = nextB;
      }
      this.turfWhiteBar.style.width = `${whitePctNum.toFixed(1)}%`;
      this.turfBlackBar.style.width = `${blackPctNum.toFixed(1)}%`;
    }

    const inkPct = Math.max(
      0,
      Math.min(100, Math.round(metrics.playerUnit.ink)),
    );
    this.inkFillBar.style.width = `${inkPct}%`;
    this.inkFillBar.classList.toggle('hud-ink-fill-low', inkPct < 25);
    const nextInkText = `${inkPct}%`;
    if (nextInkText !== this.lastInkText) {
      this.lastInkText = nextInkText;
      this.inkTextVal.textContent = nextInkText;
    }
    this.inkMeterEl.classList.toggle(
      'hud-ink-meter-hidden',
      metrics.controlMode === 'spectate',
    );

    const leagueDisplay = getLeagueLabel(
      this.locale,
      toLeagueRankKey(metrics.leagueName),
      metrics.leagueName,
    );
    const nextCareerText = `${leagueDisplay} (${metrics.leagueWins}/${metrics.leagueWinsRequired}) | ${metrics.credits} CR`;
    if (nextCareerText !== this.lastCareerStripText) {
      this.lastCareerStripText = nextCareerText;
      this.titleCareerStripEl.textContent = nextCareerText;
    }
    for (const [id, btn] of this.titleStageButtons.entries()) {
      btn.classList.toggle('hud-stage-option-active', metrics.stageId === id);
    }

    const showTicket =
      metrics.sceneState === 'playing' && metrics.activeBet !== null;
    this.betTicketEl.classList.toggle('hud-bet-ticket-hidden', !showTicket);
    if (showTicket && metrics.activeBet) {
      const b = metrics.activeBet;
      const d = getDict(this.locale);
      const sideLabel =
        b.side === 'white' ? d.betTicketWhite : d.betTicketBlack;
      this.betTicketTextEl.textContent = `BET ${b.betCredits}CR -> ${sideLabel} x${b.multiplier.toFixed(2)}`;
      this.betFastFinishBtn.style.display = '';
    }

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
      const d = getDict(this.locale);
      const absA = Math.abs(goalRelAngleRad);
      let arrow = d.compassGoal;
      if (absA >= Math.PI * 0.72) {
        arrow = d.compassBack;
      } else if (absA > Math.PI * 0.22) {
        arrow = goalRelAngleRad > 0 ? d.compassRight : d.compassLeft;
      }
      const distNote =
        metrics.goalDistanceWhite !== null
          ? ` ${metrics.goalDistanceWhite.toFixed(1)}m`
          : '';
      this.mazeCompassEl.textContent = `${arrow}${distNote}`;
    }

    this.renderCommentary(commentary);

    this.titleOverlayEl.classList.toggle(
      'hud-overlay-hidden',
      metrics.sceneState !== 'title',
    );

    if (metrics.sceneState === 'gameover' && metrics.matchResult !== null) {
      this.renderResult(metrics, metrics.matchResult);
      this.resultOverlayEl.classList.remove('hud-overlay-hidden');
    } else {
      this.resultOverlayEl.classList.add('hud-overlay-hidden');
    }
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
      textSpan.textContent = 'READY';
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
      textSpan.textContent = translateCommentaryText(this.locale, ev.text);
      li.append(timeSpan, textSpan);
      this.feedListEl.append(li);
    }
  }

  private renderResult(metrics: WorldMetrics, result: MatchResult): void {
    const d = getDict(this.locale);
    const leagueDisplay = getLeagueLabel(
      this.locale,
      toLeagueRankKey(result.leagueName),
      result.leagueName,
    );
    this.lastResultMatchKind = result.matchKind;
    this.resultWinnerEl.textContent = formatWinnerLabel(this.locale, result);
    this.resultReasonEl.textContent = formatClearReason(this.locale, result);

    if (result.promoted) {
      this.resultPromoEl.textContent = `${d.promotedPrefix}${leagueDisplay}`;
      this.resultPromoEl.classList.remove('hud-promo-banner-hidden');
    } else {
      this.resultPromoEl.classList.add('hud-promo-banner-hidden');
    }

    if (result.betOutcome !== 'none') {
      const sign = result.betNetCredits >= 0 ? '+' : '';
      const label =
        result.betOutcome === 'win'
          ? `${d.betWin} ${sign}${result.betNetCredits} CR`
          : result.betOutcome === 'refund'
            ? `${d.betRefund} ${result.betCredits} CR`
            : `${d.betLose} ${result.betNetCredits} CR`;
      this.resultBetBannerEl.textContent = label;
      this.resultBetBannerEl.classList.remove('hud-promo-banner-hidden');
    } else {
      this.resultBetBannerEl.classList.add('hud-promo-banner-hidden');
    }

    this.resultWhitePctEl.textContent = `${d.teamWhiteShort} ${formatRatioPercent(result.whiteRatio)}`;
    this.resultBlackPctEl.textContent = `${d.teamBlackShort} ${formatRatioPercent(result.blackRatio)}`;
    this.resultWhiteBar.style.width = formatRatioPercent(result.whiteRatio);
    this.resultBlackBar.style.width = formatRatioPercent(result.blackRatio);
    this.resultKdEl.textContent = `${result.playerKills} / ${result.playerDeaths}`;
    this.resultPaintedEl.textContent = `${result.playerPainted}`;

    const netTotal =
      result.matchKind === 'arena'
        ? `${result.betNetCredits >= 0 ? '+' : ''}${result.betNetCredits} CR`
        : `+${result.rewardCredits} CR`;
    this.resultRewardEl.textContent = netTotal;
    const metricsLeagueDisplay = getLeagueLabel(
      this.locale,
      toLeagueRankKey(metrics.leagueName),
      metrics.leagueName,
    );
    this.resultRecordEl.textContent =
      result.matchKind === 'arena'
        ? `${d.hitCountPrefix}${metrics.arenaWins}/${metrics.arenaMatches} | ${metrics.credits}CR`
        : `${metricsLeagueDisplay} | ${metrics.credits}CR`;

    this.resultReplayBtn.textContent =
      result.matchKind === 'arena'
        ? d.btnBack
        : this.autoNextSeconds !== null
          ? `${d.btnRematch} (${this.autoNextSeconds})`
          : d.btnRematch;
    this.resultMenuBtn.textContent =
      result.matchKind === 'arena' ? d.btnBetAgain : d.btnTrainLeague;
  }

  setAutoNextCountdown(seconds: number | null): void {
    this.autoNextSeconds = seconds;
    if (this.lastResultMatchKind === 'arena') {
      return;
    }
    const d = getDict(this.locale);
    this.resultReplayBtn.textContent =
      seconds !== null ? `${d.btnRematch} (${seconds})` : d.btnRematch;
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
    }, 2400);
  }
}
