import {
  type ControlMode,
  PROGRESSION_CONFIG,
  SHOT_PATTERN_IDS,
  SHOT_PATTERNS,
  type ShotPatternId,
  STAGE_PRESETS,
} from '../config/constants';
import {
  type CareerState,
  GEAR_META,
  GEAR_SLOTS,
  type GearSlot,
  getLeagueDefinition,
  getUpgradeCosts,
  getUsedIqPoints,
  getUsedStatPoints,
  INTEL_KEYS,
  INTEL_META,
  INTEL_PRESET_LABELS,
  type IntelKey,
  type IntelPresetId,
  LEAGUES,
  type MemberBuild,
  type MemberId,
  PROMPT_ACTION_LABELS,
  PROMPT_ACTIONS,
  PROMPT_CONDITION_LABELS,
  PROMPT_CONDITIONS,
  type PromptAction,
  type PromptCondition,
  type PromptRule,
  STAT_KEYS,
  STAT_META,
  type StatKey,
} from '../core/progression';
import type { BenchmarkReport, QuickMatchSummary } from '../core/world';
import { type RadarAxis, RadarChart } from './radarChart';

export type ManagerTab = 'league' | 'roster' | 'prompt';

export interface ManagerPanelCallbacks {
  getCareer: () => CareerState;
  getPendingIdleCredits: () => {
    readonly credits: number;
    readonly elapsedSec: number;
  };
  onClaimIdleCredits: () => {
    readonly credits: number;
    readonly elapsedSec: number;
  };
  onStartLeagueMatch: (mode: ControlMode) => void;
  onQuickMatch: (count: number) => QuickMatchSummary;
  onAdjustStat: (memberId: MemberId, key: StatKey, delta: number) => boolean;
  onResetStats: (memberId: MemberId) => boolean;
  onBuyStatCap: (memberId: MemberId) => boolean;
  onUpgradeGear: (memberId: MemberId, slot: GearSlot) => boolean;
  onSelectShotPattern: (memberId: MemberId, pattern: ShotPatternId) => boolean;
  onAdjustIntel: (memberId: MemberId, key: IntelKey, delta: number) => boolean;
  onResetIntel: (memberId: MemberId) => boolean;
  onApplyPreset: (memberId: MemberId, preset: IntelPresetId) => boolean;
  onBuyIqCap: (memberId: MemberId) => boolean;
  onBuyPromptSlot: (memberId: MemberId) => boolean;
  onUpdatePrompt: (
    memberId: MemberId,
    slotIndex: number,
    patch: Partial<PromptRule>,
  ) => boolean;
  onRunBenchmark: (matches: number) => BenchmarkReport;
  onNotify: (message: string) => void;
  onOpenStateChange?: (open: boolean) => void;
}

const PRESET_ORDER: readonly IntelPresetId[] = [
  'balanced',
  'turf',
  'ambush',
  'center',
];

const SHORT_STAT_LABELS: Record<StatKey, string> = {
  paintPower: '塗り',
  mobility: '機動',
  inkEfficiency: '効率',
  combat: '火力',
};

const SHORT_INTEL_LABELS: Record<IntelKey, string> = {
  clusterScan: '索敵',
  highGroundFocus: '高台',
  flankStealth: '潜伏',
  inkDiscipline: '節約',
  aimLead: '偏差',
  retreatSense: '離脱',
  teamSpread: '分散',
  endgameRush: '終盤',
};

function formatPercent(ratio: number): string {
  return `${(Math.max(0, Math.min(1, ratio)) * 100).toFixed(1)}%`;
}

function formatSignedDelta(delta: number, suffix: string): string {
  const sign = delta >= 0 ? '+' : '';
  return `${sign}${delta.toFixed(1)}${suffix}`;
}

function formatWinnerShort(winner: 'white' | 'black' | 'draw'): string {
  if (winner === 'white') return '白勝利';
  if (winner === 'black') return '黒勝利';
  return '引分';
}

/**
 * DOM API のみで構築する白黒モノクロ MOC 育成・リーグ・AIプロンプト管理パネル。
 */
export class ManagerPanel {
  private readonly callbacks: ManagerPanelCallbacks;
  private readonly overlayEl: HTMLElement;
  private readonly leagueBadgeEl: HTMLElement;
  private readonly progressPillEl: HTMLElement;
  private readonly creditsPillEl: HTMLElement;
  private readonly researchPillEl: HTMLElement;
  private readonly tabButtons: Record<ManagerTab, HTMLButtonElement>;
  private readonly bodyEl: HTMLElement;

  private openFlag = false;
  private activeTab: ManagerTab = 'league';
  private selectedMember: MemberId = 'w1';
  private lastQuickSummary: QuickMatchSummary | null = null;
  private lastBenchmark: BenchmarkReport | null = null;
  private prevBenchmark: BenchmarkReport | null = null;

  private readonly handleKeyDown: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement, callbacks: ManagerPanelCallbacks) {
    this.callbacks = callbacks;

    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'mgr-overlay mgr-overlay-hidden';
    this.overlayEl.setAttribute('role', 'dialog');
    this.overlayEl.setAttribute('aria-modal', 'true');
    this.overlayEl.setAttribute('aria-label', '育成・リーグ管理パネル');

    const modal = document.createElement('div');
    modal.className = 'mgr-modal';

    // ヘッダー
    const header = document.createElement('div');
    header.className = 'mgr-header';

    const headerLeft = document.createElement('div');
    headerLeft.className = 'mgr-header-left';
    this.leagueBadgeEl = document.createElement('span');
    this.leagueBadgeEl.className = 'mgr-league-badge';
    this.leagueBadgeEl.textContent = 'D ルーキー';
    this.progressPillEl = document.createElement('span');
    this.progressPillEl.className = 'mgr-progress-pill';
    this.progressPillEl.textContent = '0 / 4 勝';
    headerLeft.append(this.leagueBadgeEl, this.progressPillEl);

    const headerRight = document.createElement('div');
    headerRight.className = 'mgr-header-right';
    this.creditsPillEl = document.createElement('span');
    this.creditsPillEl.className = 'mgr-resource-pill';
    this.creditsPillEl.textContent = 'CR 0';
    this.researchPillEl = document.createElement('span');
    this.researchPillEl.className = 'mgr-resource-pill';
    this.researchPillEl.textContent = '研究PT 0';
    const closeBtn = this.createButton('閉じる', false, () => {
      this.close();
    });
    headerRight.append(this.creditsPillEl, this.researchPillEl, closeBtn);
    header.append(headerLeft, headerRight);

    // タブバー
    const tabs = document.createElement('div');
    tabs.className = 'mgr-tabs';
    tabs.setAttribute('role', 'tablist');

    const leagueTab = this.createTabButton('league', 'リーグ');
    const rosterTab = this.createTabButton('roster', '能力・ギア');
    const promptTab = this.createTabButton('prompt', 'AI思考プロンプト');
    this.tabButtons = {
      league: leagueTab,
      roster: rosterTab,
      prompt: promptTab,
    };
    tabs.append(leagueTab, rosterTab, promptTab);

    // スクロール本体
    this.bodyEl = document.createElement('div');
    this.bodyEl.className = 'mgr-body';

    modal.append(header, tabs, this.bodyEl);
    this.overlayEl.append(modal);
    container.appendChild(this.overlayEl);

    this.overlayEl.addEventListener('click', (e) => {
      if (e.target === this.overlayEl) {
        this.close();
      }
    });

    this.handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && this.openFlag) {
        this.close();
      }
    };
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private createTabButton(tab: ManagerTab, label: string): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mgr-tab-btn';
    btn.textContent = label;
    btn.setAttribute('role', 'tab');
    btn.addEventListener('click', () => {
      this.activeTab = tab;
      this.render();
    });
    return btn;
  }

  private createButton(
    label: string,
    primary: boolean,
    onClick: () => void,
    disabled = false,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = primary ? 'hud-button hud-button-primary' : 'hud-button';
    btn.textContent = label;
    btn.disabled = disabled;
    btn.addEventListener('click', onClick);
    return btn;
  }

  open(tab?: ManagerTab): void {
    if (tab) {
      this.activeTab = tab;
    }
    this.openFlag = true;
    this.overlayEl.classList.remove('mgr-overlay-hidden');
    this.render();
    this.callbacks.onOpenStateChange?.(true);
  }

  close(): void {
    if (!this.openFlag) return;
    this.openFlag = false;
    this.overlayEl.classList.add('mgr-overlay-hidden');
    this.callbacks.onOpenStateChange?.(false);
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  getActiveTab(): ManagerTab {
    return this.activeTab;
  }

  setQuickMatchSummary(summary: QuickMatchSummary): void {
    this.lastQuickSummary = summary;
    if (this.openFlag) {
      this.render();
    }
  }

  setBenchmarkReport(report: BenchmarkReport): void {
    if (this.lastBenchmark) {
      this.prevBenchmark = this.lastBenchmark;
    }
    this.lastBenchmark = report;
    if (this.openFlag) {
      this.render();
    }
  }

  render(): void {
    const career = this.callbacks.getCareer();
    const league = getLeagueDefinition(career.leagueIndex);
    const isTopLeague = career.leagueIndex >= LEAGUES.length - 1;

    this.leagueBadgeEl.textContent = league.name;
    this.progressPillEl.textContent = isTopLeague
      ? `最高ランク（通算 ${career.totalWins}勝）`
      : `昇格 ${career.leagueWins} / ${PROGRESSION_CONFIG.leagueWinsToPromote} 勝`;
    this.creditsPillEl.textContent = `CR ${career.credits}`;
    this.researchPillEl.textContent = `研究PT ${career.researchPts}`;

    for (const tabKey of ['league', 'roster', 'prompt'] as const) {
      const btn = this.tabButtons[tabKey];
      const active = this.activeTab === tabKey;
      btn.classList.toggle('mgr-tab-btn-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }

    this.bodyEl.replaceChildren();
    if (this.activeTab === 'league') {
      this.renderLeagueTab(career);
    } else if (this.activeTab === 'roster') {
      this.renderRosterTab(career);
    } else {
      this.renderPromptTab(career);
    }
  }

  private renderMemberSwitch(career: CareerState): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'mgr-member-switch';
    const labels: Record<MemberId, string> = {
      w1: `${career.members[0].name}（エース / 自機）`,
      w2: `${career.members[1].name}（相棒 AI）`,
    };
    for (const id of ['w1', 'w2'] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        this.selectedMember === id
          ? 'mgr-member-btn mgr-member-btn-active'
          : 'mgr-member-btn';
      btn.textContent = labels[id];
      btn.addEventListener('click', () => {
        this.selectedMember = id;
        this.render();
      });
      wrap.append(btn);
    }
    return wrap;
  }

  private getSelectedMember(career: CareerState): MemberBuild {
    return this.selectedMember === 'w1' ? career.members[0] : career.members[1];
  }

  private renderLeagueTab(career: CareerState): void {
    const league = getLeagueDefinition(career.leagueIndex);
    const stagePreset = STAGE_PRESETS[league.stageId];
    const pendingIdle = this.callbacks.getPendingIdleCredits();

    // 現在リーグ情報セクション
    const hero = document.createElement('section');
    hero.className = 'mgr-section';

    const heroHead = document.createElement('div');
    heroHead.className = 'mgr-section-head';
    const heroTitle = document.createElement('h3');
    heroTitle.className = 'mgr-section-title';
    heroTitle.textContent = `現在リーグ: ${league.name}（敵: ${league.enemyTeamName}）`;
    const heroSub = document.createElement('span');
    heroSub.className = 'mgr-section-sub';
    heroSub.textContent = `通算 ${career.totalWins}勝 / ${career.totalMatches}戦`;
    heroHead.append(heroTitle, heroSub);

    const desc = document.createElement('p');
    desc.className = 'mgr-league-desc';
    desc.textContent = league.enemyStyleDesc;

    const metaGrid = document.createElement('div');
    metaGrid.className = 'mgr-league-meta';
    metaGrid.append(
      this.createMetaCard('対象ステージ', stagePreset.label),
      this.createMetaCard(
        '勝利報酬',
        `+${league.winCredits} CR / +${league.winResearchPts} 研究PT`,
      ),
      this.createMetaCard('放置収益レート', `${league.idleCrPerMin} CR / 分`),
    );

    const actions = document.createElement('div');
    actions.className = 'mgr-inline-actions';
    const spectateBtn = this.createButton('AI観戦でリーグ戦', true, () => {
      this.close();
      this.callbacks.onStartLeagueMatch('spectate');
    });
    const manualBtn = this.createButton('手動TPSで参戦', false, () => {
      this.close();
      this.callbacks.onStartLeagueMatch('manual');
    });
    const quick1Btn = this.createButton('1試合を即早送り', false, () => {
      const summary = this.callbacks.onQuickMatch(1);
      this.lastQuickSummary = summary;
      this.render();
    });
    const quick3Btn = this.createButton('3試合まとめ早送り', false, () => {
      const summary = this.callbacks.onQuickMatch(3);
      this.lastQuickSummary = summary;
      this.render();
    });
    const idleBtn = this.createButton(
      `放置収益を回収（+${pendingIdle.credits} CR）`,
      false,
      () => {
        const claimed = this.callbacks.onClaimIdleCredits();
        if (claimed.credits > 0) {
          this.callbacks.onNotify(
            `放置収益 +${claimed.credits} CR を回収しました`,
          );
        }
        this.render();
      },
      pendingIdle.credits <= 0,
    );
    actions.append(spectateBtn, manualBtn, quick1Btn, quick3Btn, idleBtn);

    hero.append(heroHead, desc, metaGrid, actions);

    // 直近の早送り結果サマリー
    if (this.lastQuickSummary) {
      const sum = this.lastQuickSummary;
      const latest = sum.results[sum.results.length - 1];
      const box = document.createElement('div');
      box.className = 'mgr-summary-box';
      const lines: string[] = [
        `早送り結果（${sum.matches}戦）: ${sum.wins}勝 ${sum.losses}敗 ${sum.draws}分 ／ 獲得 +${sum.totalCreditsEarned} CR・+${sum.totalResearchEarned} 研究PT`,
      ];
      if (latest) {
        lines.push(
          `最終戦: ${formatWinnerShort(latest.winner)}（白 ${formatPercent(latest.whiteRatio)} vs 黒 ${formatPercent(latest.blackRatio)}）`,
        );
      }
      if (sum.promotedCount > 0) {
        lines.push(`昇格達成！ 現在のリーグは「${sum.currentLeagueName}」です`);
      }
      box.textContent = lines.join(' ／ ');
      hero.append(box);
    }

    // D〜S 全5リーグ一覧表
    const listSection = document.createElement('section');
    listSection.className = 'mgr-section';
    const listHead = document.createElement('div');
    listHead.className = 'mgr-section-head';
    const listTitle = document.createElement('h3');
    listTitle.className = 'mgr-section-title';
    listTitle.textContent = 'D〜S 全 5 リーグ一覧（各 4 勝で自動昇格）';
    listHead.append(listTitle);

    const listWrap = document.createElement('div');
    listWrap.className = 'mgr-league-list';
    for (const item of LEAGUES) {
      const isCurrent = item.index === career.leagueIndex;
      const isUnlocked = item.index <= career.leagueIndex;
      const row = document.createElement('div');
      row.className = isCurrent
        ? 'mgr-league-row mgr-league-row-current'
        : isUnlocked
          ? 'mgr-league-row'
          : 'mgr-league-row mgr-league-row-locked';

      const nameEl = document.createElement('span');
      nameEl.className = 'mgr-league-name';
      nameEl.textContent = item.name;

      const stageEl = document.createElement('span');
      stageEl.className = 'mgr-league-mono';
      stageEl.textContent = STAGE_PRESETS[item.stageId].shortLabel;

      const enemyEl = document.createElement('span');
      enemyEl.textContent = item.enemyTeamName;

      const rewardEl = document.createElement('span');
      rewardEl.className = 'mgr-league-mono';
      rewardEl.textContent = `勝 ${item.winCredits}CR / ${item.idleCrPerMin}/分`;

      const statusEl = document.createElement('span');
      statusEl.className = isCurrent
        ? 'mgr-league-status mgr-league-status-current'
        : 'mgr-league-status';
      statusEl.textContent = isCurrent
        ? '現在地'
        : isUnlocked
          ? '解放済'
          : '未解放';

      row.append(nameEl, stageEl, enemyEl, rewardEl, statusEl);
      listWrap.append(row);
    }

    listSection.append(listHead, listWrap);
    this.bodyEl.append(hero, listSection);
  }

  private renderRosterTab(career: CareerState): void {
    const member = this.getSelectedMember(career);
    const usedStat = getUsedStatPoints(member);
    const remainStat = member.statPointsCap - usedStat;
    const costs = getUpgradeCosts(member);

    this.bodyEl.append(this.renderMemberSwitch(career));

    // 基礎能力 4 項目セクション
    const statSection = document.createElement('section');
    statSection.className = 'mgr-section';

    const statHead = document.createElement('div');
    statHead.className = 'mgr-section-head';
    const statTitle = document.createElement('h3');
    statTitle.className = 'mgr-section-title';
    statTitle.textContent = `基礎能力 4 項目（残り ${remainStat} / 上限 ${member.statPointsCap} pt）`;

    const statActions = document.createElement('div');
    statActions.className = 'mgr-inline-actions';
    const resetBtn = this.createButton('全リセット', false, () => {
      if (this.callbacks.onResetStats(member.id)) {
        this.render();
      }
    });
    const buyCapLabel =
      costs.statCapCr === null
        ? '能力上限 最大'
        : `能力上限+${PROGRESSION_CONFIG.statCapStep}（${costs.statCapCr} CR）`;
    const buyCapBtn = this.createButton(
      buyCapLabel,
      true,
      () => {
        if (this.callbacks.onBuyStatCap(member.id)) {
          this.callbacks.onNotify(
            `${member.name} の能力上限を +${PROGRESSION_CONFIG.statCapStep} 拡張しました`,
          );
          this.render();
        }
      },
      costs.statCapCr === null || career.credits < costs.statCapCr,
    );
    statActions.append(resetBtn, buyCapBtn);
    statHead.append(statTitle, statActions);

    const statGrid = document.createElement('div');
    statGrid.className = 'mgr-grid-2';
    for (const key of STAT_KEYS) {
      const meta = STAT_META[key];
      const val = member.stats[key];
      const card = this.createAdjustableParamCard({
        label: meta.label,
        desc: meta.desc,
        value: val,
        min: PROGRESSION_CONFIG.minStatLevel,
        max: PROGRESSION_CONFIG.maxStatLevel,
        canInc: remainStat > 0 && val < PROGRESSION_CONFIG.maxStatLevel,
        canDec: val > PROGRESSION_CONFIG.minStatLevel,
        onDec: () => {
          if (this.callbacks.onAdjustStat(member.id, key, -1)) {
            this.render();
          }
        },
        onInc: () => {
          if (this.callbacks.onAdjustStat(member.id, key, 1)) {
            this.render();
          }
        },
      });
      statGrid.append(card);
    }

    statSection.append(statHead);

    const statRadarLayout = document.createElement('div');
    statRadarLayout.className = 'mgr-radar-layout';
    const statRadar = new RadarChart({
      size: 204,
      onAdjust: (key, delta) => {
        if (this.callbacks.onAdjustStat(member.id, key as StatKey, delta)) {
          this.render();
        }
      },
    });
    const statAxes: RadarAxis[] = STAT_KEYS.map((key) => ({
      key,
      label: SHORT_STAT_LABELS[key],
      value: member.stats[key],
      min: PROGRESSION_CONFIG.minStatLevel,
      max: PROGRESSION_CONFIG.maxStatLevel,
    }));
    statRadar.update(statAxes, remainStat);
    statRadarLayout.append(statRadar.element, statGrid);
    statSection.append(statRadarLayout);

    // 玉の出かた（5種ショットパターン、いつでも無料切替）
    const shotSection = document.createElement('section');
    shotSection.className = 'mgr-section';
    const shotHead = document.createElement('div');
    shotHead.className = 'mgr-section-head';
    const shotTitle = document.createElement('h3');
    shotTitle.className = 'mgr-section-title';
    shotTitle.textContent = '玉の出かた（ショットカスタム・無料切替）';
    shotHead.append(shotTitle);

    const shotGrid = document.createElement('div');
    shotGrid.className = 'mgr-shot-grid';
    for (const patternId of SHOT_PATTERN_IDS) {
      const cfg = SHOT_PATTERNS[patternId];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        member.shotPattern === patternId
          ? 'mgr-shot-btn mgr-shot-btn-active'
          : 'mgr-shot-btn';
      btn.textContent = cfg.label;
      btn.addEventListener('click', () => {
        if (this.callbacks.onSelectShotPattern(member.id, patternId)) {
          this.callbacks.onNotify(
            `${member.name} の玉の出かたを「${cfg.label}」に変更しました`,
          );
          this.render();
        }
      });
      shotGrid.append(btn);
    }

    const shotDesc = document.createElement('p');
    shotDesc.className = 'mgr-shot-desc';
    shotDesc.textContent = `現在選択中: ${SHOT_PATTERNS[member.shotPattern].label} — ${SHOT_PATTERNS[member.shotPattern].desc}`;
    shotSection.append(shotHead, shotGrid, shotDesc);

    // ギア 4 部位セクション
    const gearSection = document.createElement('section');
    gearSection.className = 'mgr-section';
    const gearHead = document.createElement('div');
    gearHead.className = 'mgr-section-head';
    const gearTitle = document.createElement('h3');
    gearTitle.className = 'mgr-section-title';
    gearTitle.textContent = 'ギア 4 部位（CR で恒久強化）';
    gearHead.append(gearTitle);

    const gearGrid = document.createElement('div');
    gearGrid.className = 'mgr-grid-2';
    for (const slot of GEAR_SLOTS) {
      const meta = GEAR_META[slot];
      const lv = member.gear[slot];
      const cost = costs.gearCr[slot];

      const card = document.createElement('div');
      card.className = 'mgr-param-card';

      const top = document.createElement('div');
      top.className = 'mgr-param-top';
      const nameEl = document.createElement('span');
      nameEl.className = 'mgr-param-name';
      nameEl.textContent = meta.label;
      const lvEl = document.createElement('span');
      lvEl.className = 'mgr-param-val';
      lvEl.textContent = `Lv ${lv} / ${PROGRESSION_CONFIG.maxGearLevel}`;
      top.append(nameEl, lvEl);

      const descEl = document.createElement('span');
      descEl.className = 'mgr-param-desc';
      descEl.textContent = meta.desc;

      const barRow = document.createElement('div');
      barRow.className = 'mgr-param-bar-row';
      const track = document.createElement('div');
      track.className = 'mgr-bar-track';
      const fill = document.createElement('div');
      fill.className = 'mgr-bar-fill';
      fill.style.width = `${(lv / PROGRESSION_CONFIG.maxGearLevel) * 100}%`;
      track.append(fill);

      const btnLabel = cost === null ? 'MAX' : `強化 ${cost} CR`;
      const upBtn = this.createButton(
        btnLabel,
        false,
        () => {
          if (this.callbacks.onUpgradeGear(member.id, slot)) {
            this.callbacks.onNotify(
              `${member.name} の${meta.label}を Lv${lv + 1} に強化しました`,
            );
            this.render();
          }
        },
        cost === null || career.credits < cost,
      );
      barRow.append(track, upBtn);

      card.append(top, descEl, barRow);
      gearGrid.append(card);
    }

    gearSection.append(gearHead, gearGrid);
    this.bodyEl.append(statSection, shotSection, gearSection);
  }

  private renderPromptTab(career: CareerState): void {
    const member = this.getSelectedMember(career);
    const usedIq = getUsedIqPoints(member);
    const remainIq = member.iqPointsCap - usedIq;
    const costs = getUpgradeCosts(member);

    this.bodyEl.append(this.renderMemberSwitch(career));

    // 細分化 8 知性パラメータ
    const intelSection = document.createElement('section');
    intelSection.className = 'mgr-section';

    const intelHead = document.createElement('div');
    intelHead.className = 'mgr-section-head';
    const intelTitle = document.createElement('h3');
    intelTitle.className = 'mgr-section-title';
    intelTitle.textContent = `細分化 8 知性パラメータ（残り ${remainIq} / 上限 ${member.iqPointsCap} IQ）`;

    const intelActions = document.createElement('div');
    intelActions.className = 'mgr-inline-actions';
    const resetIqBtn = this.createButton('全リセット', false, () => {
      if (this.callbacks.onResetIntel(member.id)) {
        this.render();
      }
    });
    const buyIqLabel =
      costs.iqCapPt === null
        ? 'IQ上限 最大'
        : `IQ上限+${PROGRESSION_CONFIG.iqCapStep}（${costs.iqCapPt} 研究PT）`;
    const buyIqBtn = this.createButton(
      buyIqLabel,
      true,
      () => {
        if (this.callbacks.onBuyIqCap(member.id)) {
          this.callbacks.onNotify(
            `${member.name} の IQ 上限を +${PROGRESSION_CONFIG.iqCapStep} 拡張しました`,
          );
          this.render();
        }
      },
      costs.iqCapPt === null || career.researchPts < costs.iqCapPt,
    );
    intelActions.append(resetIqBtn, buyIqBtn);
    intelHead.append(intelTitle, intelActions);

    // プリセット行
    const presetRow = document.createElement('div');
    presetRow.className = 'mgr-inline-actions';
    const presetLabel = document.createElement('span');
    presetLabel.className = 'mgr-section-sub';
    presetLabel.textContent = 'プリセット配分:';
    presetRow.append(presetLabel);
    for (const presetId of PRESET_ORDER) {
      const btn = this.createButton(
        INTEL_PRESET_LABELS[presetId],
        false,
        () => {
          if (this.callbacks.onApplyPreset(member.id, presetId)) {
            this.callbacks.onNotify(
              `${member.name} に「${INTEL_PRESET_LABELS[presetId]}」配分を適用しました`,
            );
            this.render();
          }
        },
      );
      presetRow.append(btn);
    }

    const intelGrid = document.createElement('div');
    intelGrid.className = 'mgr-grid-2';
    for (const key of INTEL_KEYS) {
      const meta = INTEL_META[key];
      const val = member.intel[key];
      const card = this.createAdjustableParamCard({
        label: meta.label,
        desc: meta.desc,
        value: val,
        min: PROGRESSION_CONFIG.minIntelLevel,
        max: PROGRESSION_CONFIG.maxIntelLevel,
        canInc: remainIq > 0 && val < PROGRESSION_CONFIG.maxIntelLevel,
        canDec: val > PROGRESSION_CONFIG.minIntelLevel,
        onDec: () => {
          if (this.callbacks.onAdjustIntel(member.id, key, -1)) {
            this.render();
          }
        },
        onInc: () => {
          if (this.callbacks.onAdjustIntel(member.id, key, 1)) {
            this.render();
          }
        },
      });
      intelGrid.append(card);
    }

    const intelRadarLayout = document.createElement('div');
    intelRadarLayout.className = 'mgr-radar-layout';
    const intelRadar = new RadarChart({
      size: 204,
      onAdjust: (key, delta) => {
        if (this.callbacks.onAdjustIntel(member.id, key as IntelKey, delta)) {
          this.render();
        }
      },
    });
    const intelAxes: RadarAxis[] = INTEL_KEYS.map((key) => ({
      key,
      label: SHORT_INTEL_LABELS[key],
      value: member.intel[key],
      min: PROGRESSION_CONFIG.minIntelLevel,
      max: PROGRESSION_CONFIG.maxIntelLevel,
    }));
    intelRadar.update(intelAxes, remainIq);
    intelRadarLayout.append(intelRadar.element, intelGrid);

    intelSection.append(intelHead, presetRow, intelRadarLayout);

    // IF-THEN 作戦プロンプト（1〜3 枠）
    const promptSection = document.createElement('section');
    promptSection.className = 'mgr-section';

    const promptHead = document.createElement('div');
    promptHead.className = 'mgr-section-head';
    const promptTitle = document.createElement('h3');
    promptTitle.className = 'mgr-section-title';
    promptTitle.textContent = `IF-THEN 作戦プロンプト（解放 ${member.promptSlots} / ${PROGRESSION_CONFIG.maxPromptSlots} 枠）`;
    promptHead.append(promptTitle);

    const promptList = document.createElement('div');
    promptList.className = 'mgr-prompt-list';
    for (let i = 0; i < PROGRESSION_CONFIG.maxPromptSlots; i++) {
      if (i < member.promptSlots) {
        const rule = member.prompts[i] ?? {
          when: 'endgame_20s' as PromptCondition,
          action: 'paint_unpainted' as PromptAction,
          enabled: false,
        };
        const row = document.createElement('div');
        row.className = 'mgr-prompt-row';

        const tag = document.createElement('span');
        tag.className = 'mgr-slot-tag';
        tag.textContent = `#${i + 1}`;

        const condSelect = document.createElement('select');
        condSelect.className = 'mgr-select';
        condSelect.setAttribute('aria-label', `枠${i + 1} 条件`);
        for (const cond of PROMPT_CONDITIONS) {
          const opt = document.createElement('option');
          opt.value = cond;
          opt.textContent = PROMPT_CONDITION_LABELS[cond];
          opt.selected = cond === rule.when;
          condSelect.append(opt);
        }
        condSelect.addEventListener('change', () => {
          this.callbacks.onUpdatePrompt(member.id, i, {
            when: condSelect.value as PromptCondition,
          });
        });

        const arrow = document.createElement('span');
        arrow.className = 'mgr-arrow';
        arrow.textContent = '→';

        const actSelect = document.createElement('select');
        actSelect.className = 'mgr-select';
        actSelect.setAttribute('aria-label', `枠${i + 1} 行動`);
        for (const act of PROMPT_ACTIONS) {
          const opt = document.createElement('option');
          opt.value = act;
          opt.textContent = PROMPT_ACTION_LABELS[act];
          opt.selected = act === rule.action;
          actSelect.append(opt);
        }
        actSelect.addEventListener('change', () => {
          this.callbacks.onUpdatePrompt(member.id, i, {
            action: actSelect.value as PromptAction,
          });
        });

        const toggleBtn = this.createButton(
          rule.enabled ? 'ON' : 'OFF',
          rule.enabled,
          () => {
            this.callbacks.onUpdatePrompt(member.id, i, {
              enabled: !rule.enabled,
            });
            this.render();
          },
        );

        row.append(tag, condSelect, arrow, actSelect, toggleBtn);
        promptList.append(row);
      } else {
        const lockedRow = document.createElement('div');
        lockedRow.className = 'mgr-prompt-row-locked';

        const lockText = document.createElement('span');
        lockText.className = 'mgr-section-sub';
        lockText.textContent = `#${i + 1} 未解放スロット`;

        const isNextUnlock = i === member.promptSlots;
        const slotCost = PROGRESSION_CONFIG.promptSlotCostsPt[i] ?? 80;
        const unlockBtn = this.createButton(
          isNextUnlock ? `枠を解放（${slotCost} 研究PT）` : '前の枠を先に解放',
          false,
          () => {
            if (this.callbacks.onBuyPromptSlot(member.id)) {
              this.callbacks.onNotify(
                `${member.name} の作戦プロンプト枠 #${i + 1} を解放しました`,
              );
              this.render();
            }
          },
          !isNextUnlock || career.researchPts < slotCost,
        );
        lockedRow.append(lockText, unlockBtn);
        promptList.append(lockedRow);
      }
    }

    promptSection.append(promptHead, promptList);

    // 10試合 勝率テストセクション
    const benchSection = document.createElement('section');
    benchSection.className = 'mgr-section';

    const benchHead = document.createElement('div');
    benchHead.className = 'mgr-section-head';
    const benchTitle = document.createElement('h3');
    benchTitle.className = 'mgr-section-title';
    benchTitle.textContent = '10試合 勝率テスト（キャリア残高不変の純粋検証）';
    benchHead.append(benchTitle);

    const benchBox = document.createElement('div');
    benchBox.className = 'mgr-bench-box';

    const benchBtn = this.createButton('10試合 勝率テストを実行', true, () => {
      const report = this.callbacks.onRunBenchmark(10);
      this.setBenchmarkReport(report);
    });

    const resultBox = document.createElement('div');
    resultBox.className = 'mgr-bench-result';
    if (this.lastBenchmark) {
      const r = this.lastBenchmark;
      const winPct = r.winRate * 100;
      const whitePct = r.avgWhiteRatio * 100;
      const blackPct = r.avgBlackRatio * 100;
      let diffText = '';
      if (this.prevBenchmark) {
        const winDiff = winPct - this.prevBenchmark.winRate * 100;
        const paintDiff = whitePct - this.prevBenchmark.avgWhiteRatio * 100;
        diffText = ` ／ 前回比 勝率 ${formatSignedDelta(winDiff, '%')}・白塗り ${formatSignedDelta(paintDiff, '%')}`;
      }
      resultBox.textContent = `対象: ${r.leagueName}（${r.matches}戦）｜勝率 ${winPct.toFixed(1)}%（${r.wins}勝 ${r.losses}敗 ${r.draws}分）｜平均塗り 白 ${whitePct.toFixed(1)}% vs 黒 ${blackPct.toFixed(1)}%｜平均KO ${r.avgKOs.toFixed(1)}${diffText}`;
    } else {
      resultBox.textContent =
        '現在設定の 8 知性＋プロンプトで 10 試合即テストし、勝率と平均塗り率の変化を確認できます。';
    }

    benchBox.append(benchBtn, resultBox);
    benchSection.append(benchHead, benchBox);

    this.bodyEl.append(intelSection, promptSection, benchSection);
  }

  private createMetaCard(label: string, value: string): HTMLElement {
    const card = document.createElement('div');
    card.className = 'mgr-meta-card';
    const labelEl = document.createElement('span');
    labelEl.className = 'mgr-meta-label';
    labelEl.textContent = label;
    const valEl = document.createElement('span');
    valEl.className = 'mgr-meta-value';
    valEl.textContent = value;
    card.append(labelEl, valEl);
    return card;
  }

  private createAdjustableParamCard(opts: {
    label: string;
    desc: string;
    value: number;
    min: number;
    max: number;
    canInc: boolean;
    canDec: boolean;
    onDec: () => void;
    onInc: () => void;
  }): HTMLElement {
    const card = document.createElement('div');
    card.className = 'mgr-param-card';

    const top = document.createElement('div');
    top.className = 'mgr-param-top';
    const nameEl = document.createElement('span');
    nameEl.className = 'mgr-param-name';
    nameEl.textContent = opts.label;
    const valEl = document.createElement('span');
    valEl.className = 'mgr-param-val';
    valEl.textContent = `${opts.value} / ${opts.max}`;
    top.append(nameEl, valEl);

    const descEl = document.createElement('span');
    descEl.className = 'mgr-param-desc';
    descEl.textContent = opts.desc;

    const barRow = document.createElement('div');
    barRow.className = 'mgr-param-bar-row';

    const decBtn = document.createElement('button');
    decBtn.type = 'button';
    decBtn.className = 'mgr-step-btn';
    decBtn.textContent = '-';
    decBtn.disabled = !opts.canDec;
    decBtn.setAttribute('aria-label', `${opts.label}を減らす`);
    decBtn.addEventListener('click', opts.onDec);

    const track = document.createElement('div');
    track.className = 'mgr-bar-track';
    const fill = document.createElement('div');
    fill.className = 'mgr-bar-fill';
    const ratio =
      opts.max > opts.min
        ? ((opts.value - opts.min) / (opts.max - opts.min)) * 100
        : 0;
    fill.style.width = `${Math.max(0, Math.min(100, ratio))}%`;
    track.append(fill);

    const incBtn = document.createElement('button');
    incBtn.type = 'button';
    incBtn.className = 'mgr-step-btn';
    incBtn.textContent = '+';
    incBtn.disabled = !opts.canInc;
    incBtn.setAttribute('aria-label', `${opts.label}を増やす`);
    incBtn.addEventListener('click', opts.onInc);

    barRow.append(decBtn, track, incBtn);
    card.append(top, descEl, barRow);
    return card;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    this.overlayEl.remove();
  }
}
