import {
  type ControlMode,
  PROGRESSION_CONFIG,
  type QualityLevel,
  SHOT_PATTERN_IDS,
  type ShotPatternId,
  type SimSpeed,
  type StageId,
  type TeamId,
} from '../config/constants';
import {
  type CareerState,
  getLeagueDefinition,
  getUpgradeCosts,
  getUsedParamPoints,
  LEAGUES,
  type MemberBuild,
  type MemberId,
  PARAM_KEYS,
  type ParamKey,
  PROMPT_ACTIONS,
  PROMPT_CONDITIONS,
  type PromptAction,
  type PromptCondition,
  type PromptRule,
} from '../core/progression';
import type { SceneState } from '../core/stateMachine';
import type {
  ArenaCard,
  BenchmarkReport,
  MatchKind,
  QuickMatchSummary,
} from '../core/world';
import {
  getDict,
  getLeagueLabel,
  getParamShortLabel,
  getPromptActionLabel,
  getPromptConditionLabel,
  getShotShortLabel,
  getStageShortLabel,
  type LeagueRankKey,
  type Locale,
} from '../i18n';
import { type RadarAxis, RadarChart, SHORT_PARAM_LABELS } from './radarChart';

export type DockTab = 'roster' | 'league' | 'arena';

export interface DockControlState {
  readonly controlMode: ControlMode;
  readonly simSpeed: SimSpeed;
  readonly quality: QualityLevel;
  readonly soundEnabled: boolean;
  readonly stageId: StageId;
  readonly sceneState: SceneState;
  readonly matchKind: MatchKind;
}

export interface QuickTuneDockCallbacks {
  getCareer: () => CareerState;
  getPendingIdleCredits: () => {
    readonly credits: number;
    readonly elapsedSec: number;
  };
  onClaimIdleCredits: () => {
    readonly credits: number;
    readonly elapsedSec: number;
  };
  onClaimBailout: () => number | Promise<number>;
  onStartLeagueMatch: (mode: ControlMode) => void;
  onQuickMatch: (count: number) => QuickMatchSummary;
  onRunBenchmark: (matches: number) => BenchmarkReport;
  getArenaCard: () => ArenaCard;
  onDrawArenaCard: () => ArenaCard;
  onStartArenaBet: (
    card: ArenaCard,
    side: TeamId,
    betCredits: number,
  ) => boolean;
  onAdjustParam: (memberId: MemberId, key: ParamKey, delta: number) => boolean;
  onResetParams: (memberId: MemberId) => boolean;
  onSelectShotPattern: (memberId: MemberId, pattern: ShotPatternId) => boolean;
  onBuyPointsCap: (memberId: MemberId) => boolean;
  onBuyPromptSlot: (memberId: MemberId) => boolean;
  onUpdatePrompt: (
    memberId: MemberId,
    slotIndex: number,
    patch: Partial<PromptRule>,
  ) => boolean;
  onToggleControlMode: () => void;
  onToggleSimSpeed: () => void;
  onToggleStage: () => void;
  onToggleQuality: () => void;
  onToggleSound: () => void;
  onTogglePause: () => void;
  onToggleLocale: () => void;
  onSave: () => void;
  onRematch: () => void;
  onToggleOpen: (open: boolean) => void;
  onTabChange?: (tab: DockTab) => void;
  onNotify: (message: string) => void;
}

function toLeagueRankKey(leagueName: string): LeagueRankKey {
  const head = leagueName.trim().charAt(0).toUpperCase();
  if (head === 'C' || head === 'B' || head === 'A' || head === 'S') {
    return head;
  }
  return 'D';
}

/**
 * 全操作を集約したメインページ統合パネル（スマホ下部固定シート / PC 右ドック）。
 * 差分シグネチャ比較により 60fps ループ中でも不要な DOM 再構築を行わず、試合中のクリック・タップを確実に受け付ける。
 */
export class QuickTuneDock {
  private readonly callbacks: QuickTuneDockCallbacks;
  private readonly root: HTMLElement;
  private readonly tabButtons: Record<DockTab, HTMLButtonElement>;
  private readonly creditsEl: HTMLElement;
  private readonly modeBtn: HTMLButtonElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly settingsBtn: HTMLButtonElement;
  private readonly settingsPopover: HTMLElement;
  private readonly stageBtn: HTMLButtonElement;
  private readonly qualityBtn: HTMLButtonElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly langBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly saveBtn: HTMLButtonElement;
  private readonly rematchBtn: HTMLButtonElement;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly bodyEl: HTMLElement;

  private locale: Locale;
  private readonly supportsRewardedAd: boolean;
  private activeTab: DockTab = 'roster';
  private openFlag = false;
  private sceneVisible = false;
  private collapsedBarVisible = false;
  private settingsOpen = false;
  private selectedMember: MemberId = 'w1';
  private arenaBetSide: TeamId = 'white';
  private arenaBetAmount = 40;
  private lastQuickSummary: QuickMatchSummary | null = null;
  private lastBenchmark: BenchmarkReport | null = null;
  private lastBodySignature = '';
  private lastControlsSignature = '';
  private lastControlState: DockControlState | null = null;
  private lastMatchKind: MatchKind = 'free';

  constructor(
    container: HTMLElement,
    callbacks: QuickTuneDockCallbacks,
    initialLocale: Locale = 'ja',
    supportsRewardedAd = false,
  ) {
    this.callbacks = callbacks;
    this.locale = initialLocale;
    this.supportsRewardedAd = supportsRewardedAd;
    const d = getDict(this.locale);

    this.root = document.createElement('aside');
    this.root.className = 'quick-dock quick-dock-hidden';
    this.root.setAttribute('aria-label', d.dockAriaLabel);

    const stopPropagation = (e: Event) => e.stopPropagation();
    this.root.addEventListener('pointerdown', stopPropagation);
    this.root.addEventListener('mousedown', stopPropagation);
    this.root.addEventListener('wheel', stopPropagation);

    // 常設 1 行バー（タブ＋操作一式＋開閉）
    const tabBar = document.createElement('div');
    tabBar.className = 'dock-tabbar';

    const tabsLeft = document.createElement('div');
    tabsLeft.className = 'dock-tabs-group';
    const tabMeta: ReadonlyArray<{
      readonly id: DockTab;
      readonly label: string;
    }> = [
      { id: 'roster', label: d.tabRoster },
      { id: 'league', label: d.tabLeague },
      { id: 'arena', label: d.tabArena },
    ];
    const btnMap = {} as Record<DockTab, HTMLButtonElement>;
    for (const t of tabMeta) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dock-tab-btn';
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        if (this.lastMatchKind === 'arena') return;
        this.setSettingsOpen(false);
        if (this.activeTab === t.id && this.openFlag) {
          this.callbacks.onToggleOpen(false);
          return;
        }
        this.activeTab = t.id;
        this.callbacks.onTabChange?.(t.id);
        if (!this.openFlag) {
          this.callbacks.onToggleOpen(true);
        } else {
          this.render(true);
        }
      });
      btnMap[t.id] = btn;
      tabsLeft.append(btn);
    }
    this.tabButtons = btnMap;

    const barRight = document.createElement('div');
    barRight.className = 'dock-bar-right';

    this.creditsEl = document.createElement('span');
    this.creditsEl.className = 'dock-cr-badge';
    this.creditsEl.textContent = '120CR';

    this.modeBtn = this.createBtn(d.dockBtnManual, false, () => {
      this.setSettingsOpen(false);
      this.callbacks.onToggleControlMode();
    });

    this.speedBtn = this.createBtn('1x', false, () => {
      this.callbacks.onToggleSimSpeed();
    });

    const settingsWrap = document.createElement('div');
    settingsWrap.className = 'dock-settings-wrap';
    this.settingsBtn = this.createBtn(d.dockBtnSettings, false, () => {
      this.setSettingsOpen(!this.settingsOpen);
    });

    this.settingsPopover = document.createElement('div');
    this.settingsPopover.className =
      'dock-settings-popover dock-settings-popover-hidden';
    this.stageBtn = this.createBtn(
      `${d.dockStagePrefix}${getStageShortLabel(this.locale, 'large')}`,
      false,
      () => {
        this.callbacks.onToggleStage();
      },
    );
    this.qualityBtn = this.createBtn(d.dockQualityHigh, false, () => {
      this.callbacks.onToggleQuality();
    });
    this.soundBtn = this.createBtn(d.dockSoundOn, false, () => {
      this.callbacks.onToggleSound();
    });
    this.langBtn = this.createBtn(d.langToggleSetting, false, () => {
      this.callbacks.onToggleLocale();
    });
    this.pauseBtn = this.createBtn(d.dockPause, false, () => {
      this.callbacks.onTogglePause();
    });
    this.saveBtn = this.createBtn(d.dockSave, false, () => {
      this.callbacks.onSave();
      this.setSettingsOpen(false);
    });
    this.rematchBtn = this.createBtn(d.dockRematch, false, () => {
      this.callbacks.onRematch();
      this.setSettingsOpen(false);
    });
    this.settingsPopover.append(
      this.stageBtn,
      this.qualityBtn,
      this.soundBtn,
      this.langBtn,
      this.pauseBtn,
      this.saveBtn,
      this.rematchBtn,
    );
    settingsWrap.append(this.settingsBtn, this.settingsPopover);

    this.toggleBtn = document.createElement('button');
    this.toggleBtn.type = 'button';
    this.toggleBtn.className = 'quick-dock-btn dock-collapse-btn';
    this.toggleBtn.textContent = '▼';
    this.toggleBtn.setAttribute('aria-label', d.dockToggleAria);
    this.toggleBtn.addEventListener('click', () => {
      this.setSettingsOpen(false);
      this.callbacks.onToggleOpen(!this.openFlag);
    });

    barRight.append(
      this.creditsEl,
      this.modeBtn,
      this.speedBtn,
      settingsWrap,
      this.toggleBtn,
    );
    tabBar.append(tabsLeft, barRight);

    this.bodyEl = document.createElement('div');
    this.bodyEl.className = 'dock-body';

    this.root.append(tabBar, this.bodyEl);
    container.append(this.root);

    window.addEventListener('pointerdown', (e) => {
      if (this.settingsOpen && !this.root.contains(e.target as Node)) {
        this.setSettingsOpen(false);
      }
    });

    this.render(true);
  }

  private setSettingsOpen(open: boolean): void {
    this.settingsOpen = open;
    this.settingsBtn.classList.toggle('quick-dock-btn-active', open);
    this.settingsPopover.classList.toggle(
      'dock-settings-popover-hidden',
      !open,
    );
  }

  setState(
    open: boolean,
    sceneVisible: boolean,
    collapsedBarVisible: boolean,
  ): void {
    const stateChanged =
      this.openFlag !== open ||
      this.sceneVisible !== sceneVisible ||
      this.collapsedBarVisible !== collapsedBarVisible;

    this.openFlag = open;
    this.sceneVisible = sceneVisible;
    this.collapsedBarVisible = collapsedBarVisible;

    const showDock =
      this.sceneVisible && (this.openFlag || this.collapsedBarVisible);

    if (stateChanged) {
      this.root.classList.toggle('quick-dock-hidden', !showDock);
      this.root.classList.toggle(
        'quick-dock-collapsed',
        showDock && !this.openFlag,
      );
      this.toggleBtn.textContent = this.openFlag ? '▼' : '▲';
      if (!showDock) {
        this.setSettingsOpen(false);
      }
    }

    if (showDock) {
      this.render(false);
    }
  }

  setLocale(locale: Locale): void {
    if (this.locale === locale) return;
    this.locale = locale;
    const d = getDict(this.locale);
    this.root.setAttribute('aria-label', d.dockAriaLabel);
    this.tabButtons.roster.textContent = d.tabRoster;
    this.tabButtons.league.textContent = d.tabLeague;
    this.tabButtons.arena.textContent = d.tabArena;
    this.settingsBtn.textContent = d.dockBtnSettings;
    this.langBtn.textContent = d.langToggleSetting;
    this.saveBtn.textContent = d.dockSave;
    this.rematchBtn.textContent = d.dockRematch;
    this.toggleBtn.setAttribute('aria-label', d.dockToggleAria);
    this.lastControlsSignature = '';
    if (this.lastControlState) {
      this.updateControls(this.lastControlState);
    }
    this.render(true);
  }

  updateControls(state: DockControlState): void {
    this.lastControlState = state;
    const sig = `${this.locale}|${state.controlMode}|${state.simSpeed}|${state.quality}|${state.soundEnabled}|${state.stageId}|${state.sceneState}|${state.matchKind}`;
    if (sig === this.lastControlsSignature) {
      return;
    }
    this.lastControlsSignature = sig;
    this.lastMatchKind = state.matchKind;
    const isArena = state.matchKind === 'arena';
    const d = getDict(this.locale);

    this.modeBtn.textContent =
      state.controlMode === 'spectate' ? d.dockBtnSpectate : d.dockBtnManual;
    this.modeBtn.classList.toggle(
      'quick-dock-btn-active',
      state.controlMode === 'spectate',
    );
    this.modeBtn.disabled = isArena;

    this.speedBtn.textContent = `${state.simSpeed}x`;
    this.speedBtn.classList.toggle('quick-dock-btn-active', state.simSpeed > 1);

    this.stageBtn.textContent = `${d.dockStagePrefix}${getStageShortLabel(this.locale, state.stageId)}`;
    this.qualityBtn.textContent =
      state.quality === 'high' ? d.dockQualityHigh : d.dockQualityLow;
    this.soundBtn.textContent = state.soundEnabled
      ? d.dockSoundOn
      : d.dockSoundOff;
    this.soundBtn.classList.toggle('quick-dock-btn-active', state.soundEnabled);
    this.langBtn.textContent = d.langToggleSetting;
    this.pauseBtn.textContent =
      state.sceneState === 'paused' ? d.dockResume : d.dockPause;
    this.pauseBtn.disabled =
      state.sceneState !== 'playing' && state.sceneState !== 'paused';

    for (const id of ['roster', 'league', 'arena'] as const) {
      this.tabButtons[id].disabled = isArena;
    }
    this.toggleBtn.disabled = isArena;
  }

  setTab(tab: DockTab): void {
    if (this.activeTab === tab) return;
    this.activeTab = tab;
    this.render(true);
  }

  getTab(): DockTab {
    return this.activeTab;
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  setQuickMatchSummary(summary: QuickMatchSummary): void {
    this.lastQuickSummary = summary;
    this.render(true);
  }

  setBenchmarkReport(report: BenchmarkReport): void {
    this.lastBenchmark = report;
    this.render(true);
  }

  render(force = true): void {
    const career = this.callbacks.getCareer();
    this.creditsEl.textContent = `${career.credits}CR`;

    for (const id of ['roster', 'league', 'arena'] as const) {
      this.tabButtons[id].classList.toggle(
        'dock-tab-btn-active',
        this.activeTab === id && this.openFlag,
      );
    }

    if (!this.openFlag) {
      this.lastBodySignature = '';
      return;
    }

    const pendingIdle =
      this.activeTab === 'league'
        ? this.callbacks.getPendingIdleCredits()
        : null;
    const arenaCard =
      this.activeTab === 'arena' ? this.callbacks.getArenaCard() : null;

    const sig = JSON.stringify({
      locale: this.locale,
      ad: this.supportsRewardedAd,
      tab: this.activeTab,
      mem: this.selectedMember,
      side: this.arenaBetSide,
      bet: this.arenaBetAmount,
      cr: career.credits,
      li: career.leagueIndex,
      lw: career.leagueWins,
      ws: career.currentWinStreak,
      am: career.arenaMatches,
      aw: career.arenaWins,
      idle: pendingIdle?.credits ?? 0,
      cardId: arenaCard?.cardId ?? 0,
      cardSeed: arenaCard?.seed ?? 0,
      qs: this.lastQuickSummary
        ? `${this.lastQuickSummary.wins}/${this.lastQuickSummary.matches}/${this.lastQuickSummary.totalCreditsEarned}`
        : '',
      bm: this.lastBenchmark
        ? `${this.lastBenchmark.winRate}/${this.lastBenchmark.avgWhiteRatio}`
        : '',
      members: career.members,
    });

    if (!force && sig === this.lastBodySignature) {
      return;
    }
    this.lastBodySignature = sig;

    this.bodyEl.replaceChildren();
    if (this.activeTab === 'roster') {
      this.renderRosterTab(career);
    } else if (this.activeTab === 'league') {
      this.renderLeagueTab(career);
    } else {
      this.renderArenaTab(career);
    }
  }

  private createBtn(
    label: string,
    active: boolean,
    onClick: () => void,
    disabled = false,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = active
      ? 'quick-dock-btn quick-dock-btn-active'
      : 'quick-dock-btn';
    btn.textContent = label;
    btn.disabled = disabled;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private getMember(career: CareerState): MemberBuild {
    return this.selectedMember === 'w1' ? career.members[0] : career.members[1];
  }

  private renderRosterTab(career: CareerState): void {
    const d = getDict(this.locale);
    const member = this.getMember(career);
    const used = getUsedParamPoints(member);
    const remain = Math.max(0, member.pointsCap - used);
    const costs = getUpgradeCosts(member);

    // 行1: W-1 / W-2 | 残 X/Y | 0(リセット) + 上限+3(CR)
    const topRow = document.createElement('div');
    topRow.className = 'dock-row-between';

    const memberGroup = document.createElement('div');
    memberGroup.className = 'quick-dock-pill-group';
    memberGroup.append(
      this.createBtn('W-1', this.selectedMember === 'w1', () => {
        this.selectedMember = 'w1';
        this.render(true);
      }),
      this.createBtn('W-2', this.selectedMember === 'w2', () => {
        this.selectedMember = 'w2';
        this.render(true);
      }),
    );

    const remainBadge = document.createElement('span');
    remainBadge.className = 'quick-dock-remain';
    remainBadge.textContent = `${d.remainPrefix}${remain}/${member.pointsCap}`;

    const capGroup = document.createElement('div');
    capGroup.className = 'quick-dock-pill-group';
    capGroup.append(
      this.createBtn('0', false, () => {
        this.callbacks.onResetParams(member.id);
      }),
      this.createBtn(
        costs.pointsCapCr === null
          ? d.capMaxLabel
          : `+${PROGRESSION_CONFIG.pointsCapStep}(${costs.pointsCapCr})`,
        costs.pointsCapCr !== null && career.credits >= costs.pointsCapCr,
        () => {
          if (this.callbacks.onBuyPointsCap(member.id)) {
            this.callbacks.onNotify(
              `${member.name}${d.toastCapUpSuffix}${PROGRESSION_CONFIG.pointsCapStep}`,
            );
            this.render(true);
          }
        },
        costs.pointsCapCr === null || career.credits < costs.pointsCapCr,
      ),
    );

    topRow.append(memberGroup, remainBadge, capGroup);

    // 中央: 六角形チャート + 6頂点直接 [- ラベル値 +] チップ
    const hexStage = document.createElement('div');
    hexStage.className = 'dock-hex-stage';

    const radar = new RadarChart({
      size: 112,
      hideLabels: true,
      onAdjust: (key, delta) => {
        this.callbacks.onAdjustParam(member.id, key as ParamKey, delta);
      },
    });
    const axes: RadarAxis[] = PARAM_KEYS.map((key) => ({
      key,
      label: getParamShortLabel(this.locale, key) ?? SHORT_PARAM_LABELS[key],
      value: member.params[key],
      min: PROGRESSION_CONFIG.minParamLevel,
      max: PROGRESSION_CONFIG.maxParamLevel,
    }));
    radar.update(axes, remain);
    hexStage.append(radar.element);

    PARAM_KEYS.forEach((key, idx) => {
      const val = member.params[key];
      const paramLabel = getParamShortLabel(this.locale, key);
      const node = document.createElement('div');
      node.className = `dock-hex-node dock-hex-node-${idx}`;

      const decBtn = this.createBtn(
        '-',
        false,
        () => {
          this.callbacks.onAdjustParam(member.id, key, -1);
        },
        val <= PROGRESSION_CONFIG.minParamLevel,
      );
      decBtn.classList.add('quick-param-step');
      decBtn.setAttribute(
        'aria-label',
        `${paramLabel}${d.paramLowerAriaSuffix}`,
      );

      const valLabel = document.createElement('span');
      valLabel.className = 'dock-hex-val';
      valLabel.textContent = `${paramLabel}${val}`;

      const incBtn = this.createBtn(
        '+',
        false,
        () => {
          this.callbacks.onAdjustParam(member.id, key, 1);
        },
        remain <= 0 || val >= PROGRESSION_CONFIG.maxParamLevel,
      );
      incBtn.classList.add('quick-param-step');
      incBtn.setAttribute(
        'aria-label',
        `${paramLabel}${d.paramRaiseAriaSuffix}`,
      );

      node.append(decBtn, valLabel, incBtn);
      hexStage.append(node);
    });

    // 5種弾
    const shotRow = document.createElement('div');
    shotRow.className = 'quick-dock-shot-grid';
    for (const id of SHOT_PATTERN_IDS) {
      shotRow.append(
        this.createBtn(
          getShotShortLabel(this.locale, id),
          member.shotPattern === id,
          () => {
            this.callbacks.onSelectShotPattern(member.id, id);
          },
        ),
      );
    }

    // 作戦プロンプト
    const promptCol = document.createElement('div');
    promptCol.className = 'dock-prompt-col';
    for (let i = 0; i < member.promptSlots; i++) {
      const rule = member.prompts[i];
      if (!rule) continue;

      const line = document.createElement('div');
      line.className = 'dock-prompt-line';

      const toggle = this.createBtn(
        rule.enabled ? `#${i + 1}ON` : `#${i + 1}OFF`,
        rule.enabled,
        () => {
          this.callbacks.onUpdatePrompt(member.id, i, {
            enabled: !rule.enabled,
          });
        },
      );

      const whenSel = document.createElement('select');
      whenSel.className = 'dock-select';
      whenSel.setAttribute('aria-label', `#${i + 1} ${d.promptCondAria}`);
      for (const cond of PROMPT_CONDITIONS) {
        const opt = document.createElement('option');
        opt.value = cond;
        opt.textContent = getPromptConditionLabel(this.locale, cond);
        if (cond === rule.when) opt.selected = true;
        whenSel.append(opt);
      }
      whenSel.addEventListener('change', () => {
        this.callbacks.onUpdatePrompt(member.id, i, {
          when: whenSel.value as PromptCondition,
        });
      });

      const actionSel = document.createElement('select');
      actionSel.className = 'dock-select';
      actionSel.setAttribute('aria-label', `#${i + 1} ${d.promptActAria}`);
      for (const act of PROMPT_ACTIONS) {
        const opt = document.createElement('option');
        opt.value = act;
        opt.textContent = getPromptActionLabel(this.locale, act);
        if (act === rule.action) opt.selected = true;
        actionSel.append(opt);
      }
      actionSel.addEventListener('change', () => {
        this.callbacks.onUpdatePrompt(member.id, i, {
          action: actionSel.value as PromptAction,
        });
      });

      line.append(toggle, whenSel, actionSel);
      promptCol.append(line);
    }

    if (
      member.promptSlots < PROGRESSION_CONFIG.maxPromptSlots &&
      costs.promptSlotCr !== null
    ) {
      promptCol.append(
        this.createBtn(
          `${d.promptSlot2Prefix} (${costs.promptSlotCr}CR)`,
          false,
          () => {
            if (this.callbacks.onBuyPromptSlot(member.id)) {
              this.callbacks.onNotify(
                `${member.name}${d.toastSlot2UnlockedSuffix}`,
              );
              this.render(true);
            }
          },
          career.credits < costs.promptSlotCr,
        ),
      );
    }

    this.bodyEl.append(topRow, hexStage, shotRow, promptCol);
  }

  private renderLeagueTab(career: CareerState): void {
    const d = getDict(this.locale);
    const league = getLeagueDefinition(career.leagueIndex);
    const pendingIdle = this.callbacks.getPendingIdleCredits();

    const headRow = document.createElement('div');
    headRow.className = 'dock-row-between';

    const rankEl = document.createElement('span');
    rankEl.className = 'dock-rank-badge';
    rankEl.textContent = getLeagueLabel(
      this.locale,
      toLeagueRankKey(league.name),
      league.name,
    );

    const statEl = document.createElement('span');
    statEl.className = 'dock-mono-meta';
    statEl.textContent =
      league.index >= LEAGUES.length - 1
        ? `${career.leagueWins}${d.leagueWinUnit} | ${d.leagueStreakPrefix}${career.currentWinStreak}`
        : `${career.leagueWins}/${PROGRESSION_CONFIG.leagueWinsToPromote}${d.leagueWinUnit} | ${d.leagueStreakPrefix}${career.currentWinStreak}`;

    const idleBtn = this.createBtn(
      `${d.leagueIdlePrefix}${pendingIdle.credits}`,
      pendingIdle.credits > 0,
      () => {
        const claimed = this.callbacks.onClaimIdleCredits();
        if (claimed.credits > 0) {
          this.callbacks.onNotify(
            `${d.toastIdleClaimedPrefix}${claimed.credits}CR`,
          );
        }
        this.render(true);
      },
      pendingIdle.credits <= 0,
    );

    headRow.append(rankEl, statEl, idleBtn);

    const actionGrid = document.createElement('div');
    actionGrid.className = 'dock-action-grid';
    actionGrid.append(
      this.createBtn(d.leagueBtnSpectate, true, () => {
        this.callbacks.onStartLeagueMatch('spectate');
      }),
      this.createBtn(d.leagueBtnManual, false, () => {
        this.callbacks.onStartLeagueMatch('manual');
      }),
      this.createBtn(d.leagueBtnQuick, false, () => {
        this.lastQuickSummary = this.callbacks.onQuickMatch(1);
        this.render(true);
      }),
      this.createBtn(d.leagueBtnBench, false, () => {
        this.lastBenchmark = this.callbacks.onRunBenchmark(10);
        this.render(true);
      }),
    );

    this.bodyEl.append(headRow, actionGrid);

    if (this.lastBenchmark || this.lastQuickSummary) {
      const strip = document.createElement('div');
      strip.className = 'dock-result-strip';
      const parts: string[] = [];
      if (this.lastQuickSummary) {
        const s = this.lastQuickSummary;
        parts.push(
          `${d.leagueQuickLabel} ${s.wins}/${s.matches} +${s.totalCreditsEarned}CR`,
        );
      }
      if (this.lastBenchmark) {
        const b = this.lastBenchmark;
        parts.push(
          `${d.leagueBenchLabel} ${Math.round(b.winRate * 100)}% (${d.teamWhiteShort}${Math.round(b.avgWhiteRatio * 100)}/${d.teamBlackShort}${Math.round(b.avgBlackRatio * 100)})`,
        );
      }
      strip.textContent = parts.join(' | ');
      this.bodyEl.append(strip);
    }

    const listWrap = document.createElement('div');
    listWrap.className = 'dock-league-list';
    for (const item of LEAGUES) {
      const isCurrent = item.index === career.leagueIndex;
      const isUnlocked = item.index <= career.leagueIndex;
      const row = document.createElement('div');
      row.className = isCurrent
        ? 'dock-league-row dock-league-row-current'
        : isUnlocked
          ? 'dock-league-row'
          : 'dock-league-row dock-league-row-locked';

      const enemySum = PARAM_KEYS.reduce(
        (acc, k) => acc + item.enemyParams[k],
        0,
      );
      const rRank = document.createElement('span');
      rRank.className = 'dock-league-rank';
      rRank.textContent = item.rank;

      const rStage = document.createElement('span');
      rStage.className = 'dock-mono-meta';
      rStage.textContent = getStageShortLabel(this.locale, item.stageId);

      const rEnemy = document.createElement('span');
      rEnemy.className = 'dock-mono-meta';
      rEnemy.textContent = `${d.leagueEnemyPrefix}${enemySum}`;

      const rReward = document.createElement('span');
      rReward.className = 'dock-mono-meta';
      rReward.textContent = `${item.winCredits}CR`;

      const rStat = document.createElement('span');
      rStat.className = isCurrent
        ? 'dock-league-tag dock-league-tag-now'
        : 'dock-league-tag';
      rStat.textContent = isCurrent
        ? d.leagueTagNow
        : isUnlocked
          ? d.leagueTagDone
          : '--';

      row.append(rRank, rStage, rEnemy, rReward, rStat);
      listWrap.append(row);
    }
    this.bodyEl.append(listWrap);
  }

  private renderArenaTab(career: CareerState): void {
    const d = getDict(this.locale);
    const card = this.callbacks.getArenaCard();
    const hitRate =
      career.arenaMatches > 0
        ? Math.round((career.arenaWins / career.arenaMatches) * 100)
        : 0;

    const headRow = document.createElement('div');
    headRow.className = 'dock-row-between';

    const metaEl = document.createElement('span');
    metaEl.className = 'dock-mono-meta';
    metaEl.textContent = `#${card.cardId} ${getStageShortLabel(this.locale, card.stageId)} | ${career.arenaWins}/${career.arenaMatches}(${hitRate}%)`;

    const headBtns = document.createElement('div');
    headBtns.className = 'quick-dock-pill-group';
    if (career.credits < PROGRESSION_CONFIG.bailoutThresholdCr) {
      const supplyLabel = this.supportsRewardedAd
        ? `AD +${PROGRESSION_CONFIG.bailoutCredits}CR`
        : `+${PROGRESSION_CONFIG.bailoutCredits}CR`;
      headBtns.append(
        this.createBtn(supplyLabel, true, () => {
          void Promise.resolve(this.callbacks.onClaimBailout()).then(
            (added) => {
              if (added > 0) {
                this.callbacks.onNotify(`${d.toastBailoutPrefix}${added}CR`);
              }
              this.render(true);
            },
          );
        }),
      );
    }
    headBtns.append(
      this.createBtn(d.arenaBtnNext, false, () => {
        this.callbacks.onDrawArenaCard();
        this.render(true);
      }),
    );
    headRow.append(metaEl, headBtns);

    const vsGrid = document.createElement('div');
    vsGrid.className = 'arena-vs-grid';

    const buildTeamBox = (
      side: TeamId,
      teamLabel: string,
      profiles: readonly [
        ArenaCard['whiteProfiles'][number],
        ArenaCard['whiteProfiles'][number],
      ],
      odds: number,
    ) => {
      const box = document.createElement('div');
      box.className =
        this.arenaBetSide === side
          ? 'arena-team-card arena-team-card-selected'
          : 'arena-team-card';
      box.setAttribute('role', 'button');
      box.tabIndex = 0;
      box.addEventListener('click', () => {
        this.arenaBetSide = side;
        this.render(true);
      });
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.arenaBetSide = side;
          this.render(true);
        }
      });

      const top = document.createElement('div');
      top.className = 'arena-team-top';
      const titleSpan = document.createElement('span');
      titleSpan.className = 'arena-team-name';
      titleSpan.textContent = teamLabel;
      const oddsSpan = document.createElement('span');
      oddsSpan.className = 'arena-odds-pill';
      oddsSpan.textContent = `x${odds.toFixed(2)}`;
      top.append(titleSpan, oddsSpan);

      const radar = new RadarChart({ size: 104, readonly: true });
      const axes: RadarAxis[] = PARAM_KEYS.map((key) => ({
        key,
        label: getParamShortLabel(this.locale, key),
        value: Math.round(
          (profiles[0].params[key] + profiles[1].params[key]) / 2,
        ),
        min: 0,
        max: 10,
      }));
      radar.update(axes, 0);

      const shotsEl = document.createElement('div');
      shotsEl.className = 'arena-shots-line';
      shotsEl.textContent = `${getShotShortLabel(this.locale, profiles[0].shotPattern)}/${getShotShortLabel(this.locale, profiles[1].shotPattern)}`;

      box.append(top, radar.element, shotsEl);
      return box;
    };

    vsGrid.append(
      buildTeamBox(
        'white',
        d.teamWhiteShort,
        card.whiteProfiles,
        card.whiteOdds,
      ),
      buildTeamBox(
        'black',
        d.teamBlackShort,
        card.blackProfiles,
        card.blackOdds,
      ),
    );

    const safeBet = Math.min(career.credits, Math.max(10, this.arenaBetAmount));
    const chosenOdds =
      this.arenaBetSide === 'white' ? card.whiteOdds : card.blackOdds;
    const estPayout = Math.round(safeBet * chosenOdds);

    const betBar = document.createElement('div');
    betBar.className = 'dock-bet-bar';
    const betChips = document.createElement('div');
    betChips.className = 'quick-dock-pill-group';
    for (const amt of [20, 50, 100]) {
      betChips.append(
        this.createBtn(
          `${amt}`,
          this.arenaBetAmount === amt && career.credits >= amt,
          () => {
            this.arenaBetAmount = amt;
            this.render(true);
          },
          career.credits < 10,
        ),
      );
    }
    betChips.append(
      this.createBtn(
        'ALL',
        career.credits > 0 && this.arenaBetAmount === career.credits,
        () => {
          this.arenaBetAmount = career.credits;
          this.render(true);
        },
        career.credits <= 0,
      ),
    );

    const sideText =
      this.arenaBetSide === 'white' ? d.teamWhiteShort : d.teamBlackShort;
    const startBtn = this.createBtn(
      career.credits > 0
        ? `${sideText} ${safeBet}→${estPayout}`
        : d.arenaNoFunds,
      true,
      () => {
        this.callbacks.onStartArenaBet(card, this.arenaBetSide, safeBet);
      },
      career.credits <= 0 || safeBet <= 0,
    );

    betBar.append(betChips, startBtn);
    this.bodyEl.append(headRow, vsGrid, betBar);
  }
}
