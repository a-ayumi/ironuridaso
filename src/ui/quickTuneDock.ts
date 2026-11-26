import {
  PROGRESSION_CONFIG,
  SHOT_PATTERN_IDS,
  SHOT_PATTERNS,
  type ShotPatternId,
} from '../config/constants';
import {
  type CareerState,
  getUsedIqPoints,
  getUsedStatPoints,
  INTEL_KEYS,
  type IntelKey,
  type IntelPresetId,
  type MemberBuild,
  type MemberId,
  PROMPT_ACTION_LABELS,
  PROMPT_CONDITION_LABELS,
  type PromptRule,
  STAT_KEYS,
  type StatKey,
} from '../core/progression';
import type { ManagerTab } from './managerPanel';
import {
  type RadarAxis,
  RadarChart,
  SHORT_INTEL_LABELS,
  SHORT_STAT_LABELS,
} from './radarChart';

type ChartKind = 'stats' | 'intel';

export interface QuickTuneDockCallbacks {
  getCareer: () => CareerState;
  onAdjustStat: (memberId: MemberId, key: StatKey, delta: number) => boolean;
  onResetStats: (memberId: MemberId) => boolean;
  onAdjustIntel: (memberId: MemberId, key: IntelKey, delta: number) => boolean;
  onResetIntel: (memberId: MemberId) => boolean;
  onApplyPreset: (memberId: MemberId, preset: IntelPresetId) => boolean;
  onSelectShotPattern: (memberId: MemberId, pattern: ShotPatternId) => boolean;
  onUpdatePrompt: (
    memberId: MemberId,
    slotIndex: number,
    patch: Partial<PromptRule>,
  ) => boolean;
  onOpenManager: (tab: ManagerTab) => void;
  onToggleOpen: (open: boolean) => void;
}

const SHORT_SHOT_LABELS: Record<ShotPatternId, string> = {
  standard: '標準',
  spread: '3拡散',
  burst: '3連',
  sniper: '狙撃',
  lob: '曲射',
};

const PRESET_SHORT_BUTTONS: ReadonlyArray<{
  readonly id: IntelPresetId;
  readonly label: string;
}> = [
  { id: 'balanced', label: '均衡' },
  { id: 'turf', label: '塗' },
  { id: 'ambush', label: '潜' },
  { id: 'center', label: '中' },
];

/**
 * バトル画面の右側空きスペース（モバイル時は開閉オーバーレイ）に配置する
 * ドラッグ伸縮多角形レーダー＋玉の出かた即時切替ドック。
 */
export class QuickTuneDock {
  private readonly callbacks: QuickTuneDockCallbacks;
  private readonly root: HTMLElement;
  private readonly remainEl: HTMLElement;
  private readonly memberBtns: Record<MemberId, HTMLButtonElement>;
  private readonly kindBtns: Record<ChartKind, HTMLButtonElement>;
  private readonly radar: RadarChart;
  private readonly presetRow: HTMLElement;
  private readonly shotBtns: Record<ShotPatternId, HTMLButtonElement>;
  private readonly shotDescEl: HTMLElement;
  private readonly promptRow: HTMLElement;

  private openFlag = false;
  private visibleInScene = false;
  private selectedMember: MemberId = 'w1';
  private chartKind: ChartKind = 'intel';

  constructor(container: HTMLElement, callbacks: QuickTuneDockCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('aside');
    this.root.className = 'quick-dock quick-dock-hidden';
    this.root.setAttribute('aria-label', 'クイック調整ドック');

    // ドック操作が背後の 3D キャンバス入力（PointerLock / 射撃）へ漏れないよう遮断
    const stopPropagation = (e: Event) => e.stopPropagation();
    this.root.addEventListener('pointerdown', stopPropagation);
    this.root.addEventListener('mousedown', stopPropagation);
    this.root.addEventListener('wheel', stopPropagation);

    // ヘッダー
    const header = document.createElement('div');
    header.className = 'quick-dock-header';
    const title = document.createElement('span');
    title.className = 'quick-dock-title';
    title.textContent = 'クイック調整';

    const headerRight = document.createElement('div');
    headerRight.className = 'quick-dock-header-right';
    this.remainEl = document.createElement('span');
    this.remainEl.className = 'quick-dock-remain';
    this.remainEl.textContent = '残 0';
    const closeBtn = this.createBtn('×', () => {
      this.callbacks.onToggleOpen(false);
    });
    closeBtn.classList.add('quick-dock-close');
    closeBtn.setAttribute('aria-label', '調整ドックを閉じる');
    headerRight.append(this.remainEl, closeBtn);
    header.append(title, headerRight);

    // メンバー切替＋4角/8角切替
    const switchRow = document.createElement('div');
    switchRow.className = 'quick-dock-switch-row';

    const memberGroup = document.createElement('div');
    memberGroup.className = 'quick-dock-pill-group';
    this.memberBtns = {
      w1: this.createBtn('W-1', () => {
        this.selectedMember = 'w1';
        this.render();
      }),
      w2: this.createBtn('W-2', () => {
        this.selectedMember = 'w2';
        this.render();
      }),
    };
    memberGroup.append(this.memberBtns.w1, this.memberBtns.w2);

    const kindGroup = document.createElement('div');
    kindGroup.className = 'quick-dock-pill-group';
    this.kindBtns = {
      stats: this.createBtn('能力4角', () => {
        this.chartKind = 'stats';
        this.render();
      }),
      intel: this.createBtn('知性8角', () => {
        this.chartKind = 'intel';
        this.render();
      }),
    };
    kindGroup.append(this.kindBtns.stats, this.kindBtns.intel);
    switchRow.append(memberGroup, kindGroup);

    // 多角形レーダーチャート
    this.radar = new RadarChart({
      size: 214,
      onAdjust: (key, delta) => {
        if (this.chartKind === 'stats') {
          this.callbacks.onAdjustStat(
            this.selectedMember,
            key as StatKey,
            delta,
          );
        } else {
          this.callbacks.onAdjustIntel(
            this.selectedMember,
            key as IntelKey,
            delta,
          );
        }
      },
    });

    const radarHint = document.createElement('div');
    radarHint.className = 'quick-dock-hint';
    radarHint.textContent = '頂点をドラッグで伸縮（試合中リアルタイム反映）';

    // リセット＆プリセット＆詳細行
    const toolsRow = document.createElement('div');
    toolsRow.className = 'quick-dock-tools';

    const resetBtn = this.createBtn('0リセット', () => {
      if (this.chartKind === 'stats') {
        this.callbacks.onResetStats(this.selectedMember);
      } else {
        this.callbacks.onResetIntel(this.selectedMember);
      }
    });

    this.presetRow = document.createElement('div');
    this.presetRow.className = 'quick-dock-preset-group';
    for (const p of PRESET_SHORT_BUTTONS) {
      const pBtn = this.createBtn(p.label, () => {
        this.callbacks.onApplyPreset(this.selectedMember, p.id);
      });
      this.presetRow.append(pBtn);
    }

    const detailBtn = this.createBtn('詳細', () => {
      this.callbacks.onOpenManager(
        this.chartKind === 'stats' ? 'roster' : 'prompt',
      );
    });

    toolsRow.append(resetBtn, this.presetRow, detailBtn);

    // 玉の出かた（5種ショット無料切替）
    const shotSection = document.createElement('div');
    shotSection.className = 'quick-dock-shot-section';
    const shotHead = document.createElement('div');
    shotHead.className = 'quick-dock-shot-head';
    shotHead.textContent = '玉の出かた（無料切替）';

    const shotGrid = document.createElement('div');
    shotGrid.className = 'quick-dock-shot-grid';
    const shotBtnMap = {} as Record<ShotPatternId, HTMLButtonElement>;
    for (const id of SHOT_PATTERN_IDS) {
      const btn = this.createBtn(SHORT_SHOT_LABELS[id], () => {
        this.callbacks.onSelectShotPattern(this.selectedMember, id);
      });
      shotBtnMap[id] = btn;
      shotGrid.append(btn);
    }
    this.shotBtns = shotBtnMap;

    this.shotDescEl = document.createElement('div');
    this.shotDescEl.className = 'quick-dock-shot-desc';

    // 作戦プロンプト ON/OFF クイック切替行
    this.promptRow = document.createElement('div');
    this.promptRow.className = 'quick-dock-prompt-row';

    shotSection.append(shotHead, shotGrid, this.shotDescEl, this.promptRow);

    this.root.append(
      header,
      switchRow,
      this.radar.element,
      radarHint,
      toolsRow,
      shotSection,
    );
    container.append(this.root);
    this.render();
  }

  private createBtn(label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'quick-dock-btn';
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private getMember(career: CareerState): MemberBuild {
    return this.selectedMember === 'w1' ? career.members[0] : career.members[1];
  }

  setState(open: boolean, visibleInScene: boolean): void {
    this.openFlag = open;
    this.visibleInScene = visibleInScene;
    this.root.classList.toggle(
      'quick-dock-hidden',
      !(this.openFlag && this.visibleInScene),
    );
    if (this.openFlag && this.visibleInScene) {
      this.render();
    }
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  render(): void {
    const career = this.callbacks.getCareer();
    const member = this.getMember(career);

    this.memberBtns.w1.classList.toggle(
      'quick-dock-btn-active',
      this.selectedMember === 'w1',
    );
    this.memberBtns.w2.classList.toggle(
      'quick-dock-btn-active',
      this.selectedMember === 'w2',
    );
    this.kindBtns.stats.classList.toggle(
      'quick-dock-btn-active',
      this.chartKind === 'stats',
    );
    this.kindBtns.intel.classList.toggle(
      'quick-dock-btn-active',
      this.chartKind === 'intel',
    );

    if (this.chartKind === 'stats') {
      const used = getUsedStatPoints(member);
      const remain = Math.max(0, member.statPointsCap - used);
      this.remainEl.textContent = `残 ${remain}/${member.statPointsCap} pt`;
      const axes: RadarAxis[] = STAT_KEYS.map((key) => ({
        key,
        label: SHORT_STAT_LABELS[key],
        value: member.stats[key],
        min: PROGRESSION_CONFIG.minStatLevel,
        max: PROGRESSION_CONFIG.maxStatLevel,
      }));
      this.radar.update(axes, remain);
      this.presetRow.classList.add('quick-dock-preset-hidden');
    } else {
      const used = getUsedIqPoints(member);
      const remain = Math.max(0, member.iqPointsCap - used);
      this.remainEl.textContent = `残 ${remain}/${member.iqPointsCap} IQ`;
      const axes: RadarAxis[] = INTEL_KEYS.map((key) => ({
        key,
        label: SHORT_INTEL_LABELS[key],
        value: member.intel[key],
        min: PROGRESSION_CONFIG.minIntelLevel,
        max: PROGRESSION_CONFIG.maxIntelLevel,
      }));
      this.radar.update(axes, remain);
      this.presetRow.classList.remove('quick-dock-preset-hidden');
    }

    for (const id of SHOT_PATTERN_IDS) {
      this.shotBtns[id].classList.toggle(
        'quick-dock-btn-active',
        member.shotPattern === id,
      );
    }
    this.shotDescEl.textContent = SHOT_PATTERNS[member.shotPattern].desc;

    this.promptRow.replaceChildren();
    const promptTag = document.createElement('span');
    promptTag.className = 'quick-dock-prompt-label';
    promptTag.textContent = '作戦:';
    this.promptRow.append(promptTag);

    for (let i = 0; i < member.promptSlots; i++) {
      const rule = member.prompts[i];
      if (!rule) continue;
      const btn = this.createBtn(
        `#${i + 1}:${rule.enabled ? 'ON' : 'OFF'}`,
        () => {
          this.callbacks.onUpdatePrompt(this.selectedMember, i, {
            enabled: !rule.enabled,
          });
        },
      );
      btn.classList.toggle('quick-dock-btn-active', rule.enabled);
      btn.title = `${PROMPT_CONDITION_LABELS[rule.when]} → ${PROMPT_ACTION_LABELS[rule.action]}`;
      this.promptRow.append(btn);
    }
  }
}
