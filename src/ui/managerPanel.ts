import {
  type ControlMode,
  PROGRESSION_CONFIG,
  SHOT_PATTERN_IDS,
  SHOT_PATTERNS,
  type ShotPatternId,
  STAGE_PRESETS,
  type TeamId,
} from '../config/constants';
import {
  type CareerState,
  CONTRACT_IDS,
  CONTRACTS,
  type ContractId,
  calcContractMultiplier,
  getLeagueDefinition,
  getUpgradeCosts,
  getUsedParamPoints,
  LEAGUES,
  type MemberBuild,
  type MemberId,
  PARAM_KEYS,
  PARAM_META,
  type ParamKey,
  PRESET_IDS,
  PRESET_LABELS,
  PROMPT_ACTION_LABELS,
  PROMPT_ACTIONS,
  PROMPT_CONDITION_LABELS,
  PROMPT_CONDITIONS,
  type PresetId,
  type PromptAction,
  type PromptCondition,
  type PromptRule,
} from '../core/progression';
import type {
  ArenaCard,
  BenchmarkReport,
  QuickMatchSummary,
} from '../core/world';
import { type RadarAxis, RadarChart, SHORT_PARAM_LABELS } from './radarChart';

export type ManagerTab = 'league' | 'arena' | 'roster';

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
  onClaimBailout: () => number;
  onStartLeagueMatch: (
    mode: ControlMode,
    options: {
      readonly betCredits: number;
      readonly contracts: readonly ContractId[];
    },
  ) => void;
  onQuickMatch: (
    count: number,
    contracts: readonly ContractId[],
  ) => QuickMatchSummary;
  getArenaCard: () => ArenaCard;
  onDrawArenaCard: () => ArenaCard;
  onStartArenaBet: (
    card: ArenaCard,
    side: TeamId,
    betCredits: number,
  ) => boolean;
  onAdjustParam: (memberId: MemberId, key: ParamKey, delta: number) => boolean;
  onResetParams: (memberId: MemberId) => boolean;
  onApplyPreset: (memberId: MemberId, preset: PresetId) => boolean;
  onBuyPointsCap: (memberId: MemberId) => boolean;
  onSelectShotPattern: (memberId: MemberId, pattern: ShotPatternId) => boolean;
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

const SHORT_SHOT_NAMES: Record<ShotPatternId, string> = {
  standard: '標準',
  spread: '3拡散',
  burst: '3連',
  sniper: '狙撃',
  lob: '曲射',
};

/**
 * DOM API のみで構築する白黒スタイリッシュモダン 3 タブ管理パネル（リーグ / AI賭場 / 編成）。
 */
export class ManagerPanel {
  private readonly callbacks: ManagerPanelCallbacks;
  private readonly overlayEl: HTMLElement;
  private readonly leagueBadgeEl: HTMLElement;
  private readonly progressPillEl: HTMLElement;
  private readonly creditsPillEl: HTMLElement;
  private readonly streakPillEl: HTMLElement;
  private readonly tabButtons: Record<ManagerTab, HTMLButtonElement>;
  private readonly bodyEl: HTMLElement;

  private openFlag = false;
  private activeTab: ManagerTab = 'league';
  private selectedMember: MemberId = 'w1';
  private selectedContracts = new Set<ContractId>();
  private leagueBetRatio: 0 | 0.25 | 0.5 | 1 = 0;
  private arenaBetSide: TeamId = 'white';
  private arenaBetAmount = 40;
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
    this.overlayEl.setAttribute('aria-label', 'リーグ・AI賭場・編成パネル');

    const modal = document.createElement('div');
    modal.className = 'mgr-modal';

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
    this.creditsPillEl.textContent = '120 CR';
    this.streakPillEl = document.createElement('span');
    this.streakPillEl.className = 'mgr-progress-pill';
    this.streakPillEl.textContent = '連勝 0';
    const closeBtn = this.createButton('閉じる', false, () => {
      this.close();
    });
    headerRight.append(this.creditsPillEl, this.streakPillEl, closeBtn);
    header.append(headerLeft, headerRight);

    const tabs = document.createElement('div');
    tabs.className = 'mgr-tabs';
    const tabLabels: Record<ManagerTab, string> = {
      league: 'リーグ・縛り',
      arena: 'AI賭場',
      roster: '六角形・編成',
    };
    const btnMap = {} as Record<ManagerTab, HTMLButtonElement>;
    for (const tabKey of ['league', 'arena', 'roster'] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mgr-tab-btn';
      btn.textContent = tabLabels[tabKey];
      btn.addEventListener('click', () => {
        this.activeTab = tabKey;
        this.render();
      });
      btnMap[tabKey] = btn;
      tabs.append(btn);
    }
    this.tabButtons = btnMap;

    this.bodyEl = document.createElement('div');
    this.bodyEl.className = 'mgr-body';

    modal.append(header, tabs, this.bodyEl);
    this.overlayEl.append(modal);

    this.overlayEl.addEventListener('click', (e) => {
      if (e.target === this.overlayEl) {
        this.close();
      }
    });

    this.handleKeyDown = (e: KeyboardEvent) => {
      if (this.openFlag && e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    };
    window.addEventListener('keydown', this.handleKeyDown);

    container.appendChild(this.overlayEl);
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

  setQuickMatchSummary(summary: QuickMatchSummary): void {
    this.lastQuickSummary = summary;
    if (this.openFlag) this.render();
  }

  setBenchmarkReport(report: BenchmarkReport): void {
    this.prevBenchmark = this.lastBenchmark;
    this.lastBenchmark = report;
    if (this.openFlag) this.render();
  }

  render(): void {
    const career = this.callbacks.getCareer();
    const league = getLeagueDefinition(career.leagueIndex);
    this.leagueBadgeEl.textContent = league.name;
    this.progressPillEl.textContent =
      league.index >= LEAGUES.length - 1
        ? `最高峰 ${career.leagueWins} 勝`
        : `昇格 ${career.leagueWins} / ${PROGRESSION_CONFIG.leagueWinsToPromote} 勝`;
    this.creditsPillEl.textContent = `${career.credits} CR`;
    this.streakPillEl.textContent = `連勝 ${career.currentWinStreak} (最高 ${career.bestWinStreak})`;

    for (const key of ['league', 'arena', 'roster'] as const) {
      this.tabButtons[key].classList.toggle(
        'mgr-tab-btn-active',
        this.activeTab === key,
      );
    }

    this.bodyEl.replaceChildren();
    if (this.activeTab === 'league') {
      this.renderLeagueTab(career);
    } else if (this.activeTab === 'arena') {
      this.renderArenaTab(career);
    } else {
      this.renderRosterTab(career);
    }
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
    const contractList = [...this.selectedContracts];
    const mult = calcContractMultiplier(contractList);
    const betCredits = Math.floor(career.credits * this.leagueBetRatio);

    const hero = document.createElement('section');
    hero.className = 'mgr-section';

    const heroHead = document.createElement('div');
    heroHead.className = 'mgr-section-head';
    const heroTitle = document.createElement('h3');
    heroTitle.className = 'mgr-section-title';
    heroTitle.textContent = `${league.name} // 敵: ${league.enemyTeamName}`;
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
      this.createMetaCard('ステージ', stagePreset.shortLabel),
      this.createMetaCard(
        '勝利報酬',
        `${Math.round(league.winCredits * mult)} CR (x${mult.toFixed(1)})`,
      ),
      this.createMetaCard('放置収益', `${league.idleCrPerMin} CR / 分`),
    );

    // 縛りコントラクト（ハイリスク・ハイリターン）
    const contractBlock = document.createElement('div');
    contractBlock.className = 'mgr-subblock';
    const contractLabel = document.createElement('div');
    contractLabel.className = 'mgr-subblock-title';
    contractLabel.textContent = `縛りコントラクト（現在報酬倍率 x${mult.toFixed(1)}）`;
    const contractRow = document.createElement('div');
    contractRow.className = 'mgr-contract-row';

    for (const cId of CONTRACT_IDS) {
      const def = CONTRACTS[cId];
      const active = this.selectedContracts.has(cId);
      const btn = this.createButton(
        `${def.label} (+${def.bonusMult.toFixed(1)}x)`,
        active,
        () => {
          if (active) this.selectedContracts.delete(cId);
          else this.selectedContracts.add(cId);
          this.render();
        },
      );
      btn.title = def.desc;
      contractRow.append(btn);
    }
    contractBlock.append(contractLabel, contractRow);

    // リーグ賭けベット選択
    const betBlock = document.createElement('div');
    betBlock.className = 'mgr-subblock';
    const payoutPreview =
      betCredits > 0 ? Math.round(betCredits * (1 + 0.8 * mult)) : 0;
    const betLabel = document.createElement('div');
    betLabel.className = 'mgr-subblock-title';
    betLabel.textContent =
      betCredits > 0
        ? `追加ベット: ${betCredits} CR（勝てば ${payoutPreview} CR 払戻 / 負ければ没収）`
        : '追加ベット: なし（0 CR）';
    const betRow = document.createElement('div');
    betRow.className = 'mgr-bet-row';
    const ratioOptions: ReadonlyArray<{
      readonly r: 0 | 0.25 | 0.5 | 1;
      readonly label: string;
    }> = [
      { r: 0, label: '賭けなし' },
      { r: 0.25, label: '25%賭け' },
      { r: 0.5, label: '50%賭け' },
      { r: 1, label: 'ALL-IN' },
    ];
    for (const opt of ratioOptions) {
      betRow.append(
        this.createButton(
          opt.label,
          this.leagueBetRatio === opt.r,
          () => {
            this.leagueBetRatio = opt.r;
            this.render();
          },
          opt.r > 0 && career.credits <= 0,
        ),
      );
    }
    betBlock.append(betLabel, betRow);

    const actions = document.createElement('div');
    actions.className = 'mgr-inline-actions';
    actions.append(
      this.createButton('AI観戦で出撃', true, () => {
        this.close();
        this.callbacks.onStartLeagueMatch('spectate', {
          betCredits,
          contracts: contractList,
        });
      }),
      this.createButton('手動TPSで参戦', false, () => {
        this.close();
        this.callbacks.onStartLeagueMatch('manual', {
          betCredits,
          contracts: contractList,
        });
      }),
      this.createButton('1試合早送り', false, () => {
        const summary = this.callbacks.onQuickMatch(1, contractList);
        this.lastQuickSummary = summary;
        this.render();
      }),
      this.createButton(
        `放置回収 (+${pendingIdle.credits} CR)`,
        false,
        () => {
          const claimed = this.callbacks.onClaimIdleCredits();
          if (claimed.credits > 0) {
            this.callbacks.onNotify(`放置収益 +${claimed.credits} CR を回収`);
          }
          this.render();
        },
        pendingIdle.credits <= 0,
      ),
    );

    hero.append(heroHead, desc, metaGrid, contractBlock, betBlock, actions);

    if (this.lastQuickSummary) {
      const sum = this.lastQuickSummary;
      const latest = sum.results[sum.results.length - 1];
      const box = document.createElement('div');
      box.className = 'mgr-summary-box';
      const lines: string[] = [
        `早送り結果: ${sum.wins}勝 ${sum.losses}敗 ${sum.draws}分 ／ +${sum.totalCreditsEarned} CR`,
      ];
      if (latest) {
        lines.push(
          `${formatWinnerShort(latest.winner)} (${formatPercent(latest.whiteRatio)} vs ${formatPercent(latest.blackRatio)})`,
        );
      }
      if (sum.promotedCount > 0) {
        lines.push(`昇格！ ${sum.currentLeagueName}`);
      }
      box.textContent = lines.join(' ／ ');
      hero.append(box);
    }

    // D〜S 全5リーグ一覧
    const listSection = document.createElement('section');
    listSection.className = 'mgr-section';
    const listHead = document.createElement('div');
    listHead.className = 'mgr-section-head';
    const listTitle = document.createElement('h3');
    listTitle.className = 'mgr-section-title';
    listTitle.textContent = 'D〜S リーグ一覧（4勝昇格）';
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
      const enemySum =
        item.enemyParams.paint +
        item.enemyParams.aim +
        item.enemyParams.mobility +
        item.enemyParams.ink +
        item.enemyParams.tactics +
        item.enemyParams.teamwork;
      rewardEl.textContent = `敵${enemySum}pt / ${item.winCredits}CR`;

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

  private renderArenaTab(career: CareerState): void {
    const card = this.callbacks.getArenaCard();
    const hitRate =
      career.arenaMatches > 0
        ? Math.round((career.arenaWins / career.arenaMatches) * 100)
        : 0;

    // 戦績＋破産救済ストリップ
    const statsSection = document.createElement('section');
    statsSection.className = 'mgr-section';
    const statsHead = document.createElement('div');
    statsHead.className = 'mgr-section-head';
    const statsTitle = document.createElement('h3');
    statsTitle.className = 'mgr-section-title';
    statsTitle.textContent = 'AI 観戦オッズ賭場（UNDERGROUND ARENA）';
    const statsSub = document.createElement('span');
    statsSub.className = 'mgr-section-sub';
    statsSub.textContent = `的中 ${career.arenaWins}/${career.arenaMatches} (${hitRate}%) | 連勝 ${career.arenaStreak} (最高 ${career.arenaBestStreak})`;
    statsHead.append(statsTitle, statsSub);

    const bailoutNeeded =
      career.credits < PROGRESSION_CONFIG.bailoutThresholdCr;
    const bailRow = document.createElement('div');
    bailRow.className = 'mgr-inline-actions';
    const descEl = document.createElement('span');
    descEl.className = 'mgr-section-sub';
    descEl.textContent =
      '未知 AI チーム同士の六角形ステータス・弾種・オッズを見極めて CR を賭ける観戦勝負。';
    bailRow.append(descEl);
    if (bailoutNeeded) {
      bailRow.append(
        this.createButton(
          `資金補給 (+${PROGRESSION_CONFIG.bailoutCredits} CR)`,
          true,
          () => {
            const added = this.callbacks.onClaimBailout();
            if (added > 0) {
              this.callbacks.onNotify(`スポンサー救済 +${added} CR を受取`);
            }
            this.render();
          },
        ),
      );
    }
    statsSection.append(statsHead, bailRow);

    // 対戦カード
    const cardSection = document.createElement('section');
    cardSection.className = 'mgr-section';
    const cardHead = document.createElement('div');
    cardHead.className = 'mgr-section-head';
    const cardTitle = document.createElement('h3');
    cardTitle.className = 'mgr-section-title';
    cardTitle.textContent = `CARD #${card.cardId} // ${card.title}`;
    const drawBtn = this.createButton('別カードを引く', false, () => {
      this.callbacks.onDrawArenaCard();
      this.render();
    });
    cardHead.append(cardTitle, drawBtn);

    const vsGrid = document.createElement('div');
    vsGrid.className = 'arena-vs-grid';

    const buildSideBox = (
      side: TeamId,
      teamLabel: string,
      name: string,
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

      const top = document.createElement('div');
      top.className = 'arena-team-top';
      const titleSpan = document.createElement('span');
      titleSpan.className = 'arena-team-name';
      titleSpan.textContent = `${teamLabel}: ${name}`;
      const oddsSpan = document.createElement('span');
      oddsSpan.className = 'arena-odds-pill';
      oddsSpan.textContent = `x${odds.toFixed(2)}`;
      top.append(titleSpan, oddsSpan);

      const radar = new RadarChart({ size: 152, readonly: true });
      const p = profiles[0].params;
      const axes: RadarAxis[] = PARAM_KEYS.map((key) => ({
        key,
        label: SHORT_PARAM_LABELS[key],
        value: p[key],
        min: 0,
        max: 10,
      }));
      radar.update(axes, 0);

      const shotsEl = document.createElement('div');
      shotsEl.className = 'arena-shots-line';
      shotsEl.textContent = `弾: ${SHORT_SHOT_NAMES[profiles[0].shotPattern]} / ${SHORT_SHOT_NAMES[profiles[1].shotPattern]}`;

      const pickBtn = this.createButton(
        `${teamLabel}に賭ける (x${odds.toFixed(2)})`,
        this.arenaBetSide === side,
        () => {
          this.arenaBetSide = side;
          this.render();
        },
      );

      box.append(top, radar.element, shotsEl, pickBtn);
      return box;
    };

    vsGrid.append(
      buildSideBox(
        'white',
        '白チーム',
        card.whiteTeamName,
        card.whiteProfiles,
        card.whiteOdds,
      ),
      buildSideBox(
        'black',
        '黒チーム',
        card.blackTeamName,
        card.blackProfiles,
        card.blackOdds,
      ),
    );

    // 賭け金選択＋開始
    const safeBet = Math.min(career.credits, Math.max(10, this.arenaBetAmount));
    const chosenOdds =
      this.arenaBetSide === 'white' ? card.whiteOdds : card.blackOdds;
    const estPayout = Math.round(safeBet * chosenOdds);

    const betRow = document.createElement('div');
    betRow.className = 'mgr-bet-row';
    const betText = document.createElement('span');
    betText.className = 'mgr-section-sub';
    betText.textContent =
      career.credits > 0
        ? `賭け金 ${safeBet} CR -> 的中で ${estPayout} CR 払戻`
        : 'CR 不足（上の資金補給を使用できます）';

    const amounts = [
      { label: '20 CR', val: 20 },
      { label: '50 CR', val: 50 },
      { label: '100 CR', val: 100 },
      { label: 'ALL-IN', val: career.credits },
    ];
    for (const a of amounts) {
      betRow.append(
        this.createButton(
          a.label,
          safeBet === Math.min(career.credits, a.val) && a.val > 0,
          () => {
            this.arenaBetAmount = Math.max(10, a.val);
            this.render();
          },
          career.credits <= 0 ||
            (a.val !== career.credits && career.credits < a.val),
        ),
      );
    }

    const startBtn = this.createButton(
      `賭けてAI観戦開始 (${safeBet} CR)`,
      true,
      () => {
        if (this.callbacks.onStartArenaBet(card, this.arenaBetSide, safeBet)) {
          this.close();
        }
      },
      career.credits <= 0 || safeBet <= 0,
    );

    cardSection.append(cardHead, vsGrid, betText, betRow, startBtn);
    this.bodyEl.append(statsSection, cardSection);
  }

  private renderRosterTab(career: CareerState): void {
    const member = this.getSelectedMember(career);
    const used = getUsedParamPoints(member);
    const remain = Math.max(0, member.pointsCap - used);
    const costs = getUpgradeCosts(member);

    this.bodyEl.append(this.renderMemberSwitch(career));

    // 六角形 6 パラメータセクション
    const paramSection = document.createElement('section');
    paramSection.className = 'mgr-section';

    const paramHead = document.createElement('div');
    paramHead.className = 'mgr-section-head';
    const paramTitle = document.createElement('h3');
    paramTitle.className = 'mgr-section-title';
    paramTitle.textContent = `六角形パラメータ（残り ${remain} / 上限 ${member.pointsCap} pt）`;

    const paramActions = document.createElement('div');
    paramActions.className = 'mgr-inline-actions';
    paramActions.append(
      this.createButton('全リセット', false, () => {
        if (this.callbacks.onResetParams(member.id)) this.render();
      }),
      this.createButton(
        costs.pointsCapCr === null
          ? '上限 MAX'
          : `上限+${PROGRESSION_CONFIG.pointsCapStep} (${costs.pointsCapCr} CR)`,
        true,
        () => {
          if (this.callbacks.onBuyPointsCap(member.id)) {
            this.callbacks.onNotify(
              `${member.name} の上限を +${PROGRESSION_CONFIG.pointsCapStep} 拡張`,
            );
            this.render();
          }
        },
        costs.pointsCapCr === null || career.credits < costs.pointsCapCr,
      ),
    );
    paramHead.append(paramTitle, paramActions);

    const presetRow = document.createElement('div');
    presetRow.className = 'mgr-inline-actions';
    const presetLabel = document.createElement('span');
    presetLabel.className = 'mgr-section-sub';
    presetLabel.textContent = 'プリセット:';
    presetRow.append(presetLabel);
    for (const p of PRESET_IDS) {
      presetRow.append(
        this.createButton(PRESET_LABELS[p], false, () => {
          if (this.callbacks.onApplyPreset(member.id, p)) {
            this.render();
          }
        }),
      );
    }

    const radarLayout = document.createElement('div');
    radarLayout.className = 'mgr-radar-layout';
    const radar = new RadarChart({
      size: 204,
      onAdjust: (key, delta) => {
        if (this.callbacks.onAdjustParam(member.id, key as ParamKey, delta)) {
          this.render();
        }
      },
    });
    const axes: RadarAxis[] = PARAM_KEYS.map((key) => ({
      key,
      label: SHORT_PARAM_LABELS[key],
      value: member.params[key],
      min: PROGRESSION_CONFIG.minParamLevel,
      max: PROGRESSION_CONFIG.maxParamLevel,
    }));
    radar.update(axes, remain);

    const paramGrid = document.createElement('div');
    paramGrid.className = 'mgr-grid-2';
    for (const key of PARAM_KEYS) {
      const meta = PARAM_META[key];
      const val = member.params[key];
      paramGrid.append(
        this.createAdjustableParamCard({
          label: meta.label,
          desc: meta.desc,
          value: val,
          min: PROGRESSION_CONFIG.minParamLevel,
          max: PROGRESSION_CONFIG.maxParamLevel,
          canInc: remain > 0 && val < PROGRESSION_CONFIG.maxParamLevel,
          canDec: val > PROGRESSION_CONFIG.minParamLevel,
          onDec: () => {
            if (this.callbacks.onAdjustParam(member.id, key, -1)) this.render();
          },
          onInc: () => {
            if (this.callbacks.onAdjustParam(member.id, key, 1)) this.render();
          },
        }),
      );
    }

    radarLayout.append(radar.element, paramGrid);
    paramSection.append(paramHead, presetRow, radarLayout);

    // 玉の出かた
    const shotSection = document.createElement('section');
    shotSection.className = 'mgr-section';
    const shotHead = document.createElement('div');
    shotHead.className = 'mgr-section-head';
    const shotTitle = document.createElement('h3');
    shotTitle.className = 'mgr-section-title';
    shotTitle.textContent = '玉の出かた（無料切替）';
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
          this.render();
        }
      });
      shotGrid.append(btn);
    }
    const shotDesc = document.createElement('p');
    shotDesc.className = 'mgr-shot-desc';
    shotDesc.textContent = `${SHOT_PATTERNS[member.shotPattern].label} — ${SHOT_PATTERNS[member.shotPattern].desc}`;
    shotSection.append(shotHead, shotGrid, shotDesc);

    // IF-THEN 作戦プロンプト（最大 2 枠）
    const promptSection = document.createElement('section');
    promptSection.className = 'mgr-section';
    const promptHead = document.createElement('div');
    promptHead.className = 'mgr-section-head';
    const promptTitle = document.createElement('h3');
    promptTitle.className = 'mgr-section-title';
    promptTitle.textContent = `作戦プロンプト（${member.promptSlots} / ${PROGRESSION_CONFIG.maxPromptSlots} 枠）`;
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
        const slotCost = costs.promptSlotCr ?? 180;
        const unlockBtn = this.createButton(
          `解放 (${slotCost} CR)`,
          false,
          () => {
            if (this.callbacks.onBuyPromptSlot(member.id)) {
              this.callbacks.onNotify(`作戦枠 #${i + 1} を解放`);
              this.render();
            }
          },
          career.credits < slotCost,
        );
        lockedRow.append(lockText, unlockBtn);
        promptList.append(lockedRow);
      }
    }
    promptSection.append(promptHead, promptList);

    // 10 試合勝率テスト
    const benchSection = document.createElement('section');
    benchSection.className = 'mgr-section';
    const benchBox = document.createElement('div');
    benchBox.className = 'mgr-bench-box';
    const benchBtn = this.createButton('10試合 勝率テスト', true, () => {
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
        diffText = ` ／ 前回比 ${formatSignedDelta(winDiff, '%')} / 塗 ${formatSignedDelta(paintDiff, '%')}`;
      }
      resultBox.textContent = `${r.leagueName}: 勝率 ${winPct.toFixed(0)}% (${r.wins}勝${r.losses}敗${r.draws}分) | 平均 白${whitePct.toFixed(1)}% vs 黒${blackPct.toFixed(1)}%${diffText}`;
    } else {
      resultBox.textContent =
        '現在の六角形・弾種・作戦で現在リーグ敵と 10 試合即テストします（CR 不変）。';
    }
    benchBox.append(benchBtn, resultBox);
    benchSection.append(benchBox);

    this.bodyEl.append(paramSection, shotSection, promptSection, benchSection);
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
