import {
  PROGRESSION_CONFIG,
  SHOT_PATTERN_IDS,
  SHOT_PATTERNS,
  type ShotPatternId,
} from '../config/constants';
import {
  type CareerState,
  getUsedParamPoints,
  type MemberBuild,
  type MemberId,
  PARAM_KEYS,
  type ParamKey,
  PRESET_IDS,
  PRESET_LABELS,
  PROMPT_ACTION_LABELS,
  PROMPT_CONDITION_LABELS,
  type PresetId,
  type PromptRule,
} from '../core/progression';
import type { ManagerTab } from './managerPanel';
import { type RadarAxis, RadarChart, SHORT_PARAM_LABELS } from './radarChart';

export interface QuickTuneDockCallbacks {
  getCareer: () => CareerState;
  onAdjustParam: (memberId: MemberId, key: ParamKey, delta: number) => boolean;
  onResetParams: (memberId: MemberId) => boolean;
  onApplyPreset: (memberId: MemberId, preset: PresetId) => boolean;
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

interface ParamButtonCell {
  readonly valEl: HTMLElement;
  readonly decBtn: HTMLButtonElement;
  readonly incBtn: HTMLButtonElement;
}

/**
 * バトル画面右側に配置する一本化六角形調整ドック。
 * ドラッグ伸縮可能な六角形チャート＋6項目上げ下げボタン＋5種弾＋作戦ON/OFFをコンパクトに収める。
 */
export class QuickTuneDock {
  private readonly callbacks: QuickTuneDockCallbacks;
  private readonly root: HTMLElement;
  private readonly remainEl: HTMLElement;
  private readonly memberBtns: Record<MemberId, HTMLButtonElement>;
  private readonly radar: RadarChart;
  private readonly paramCells: Record<ParamKey, ParamButtonCell>;
  private readonly shotBtns: Record<ShotPatternId, HTMLButtonElement>;
  private readonly promptRow: HTMLElement;

  private openFlag = false;
  private visibleInScene = false;
  private selectedMember: MemberId = 'w1';

  constructor(container: HTMLElement, callbacks: QuickTuneDockCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('aside');
    this.root.className = 'quick-dock quick-dock-hidden';
    this.root.setAttribute('aria-label', 'クイック調整ドック');

    const stopPropagation = (e: Event) => e.stopPropagation();
    this.root.addEventListener('pointerdown', stopPropagation);
    this.root.addEventListener('mousedown', stopPropagation);
    this.root.addEventListener('wheel', stopPropagation);

    // ヘッダー
    const header = document.createElement('div');
    header.className = 'quick-dock-header';
    const title = document.createElement('span');
    title.className = 'quick-dock-title';
    title.textContent = 'ステータス調整';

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

    // メンバー切替＋プリセット＋リセット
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

    const presetGroup = document.createElement('div');
    presetGroup.className = 'quick-dock-pill-group';
    for (const p of PRESET_IDS) {
      presetGroup.append(
        this.createBtn(PRESET_LABELS[p], () => {
          this.callbacks.onApplyPreset(this.selectedMember, p);
        }),
      );
    }
    presetGroup.append(
      this.createBtn('0', () => {
        this.callbacks.onResetParams(this.selectedMember);
      }),
    );
    switchRow.append(memberGroup, presetGroup);

    // 六角形レーダーチャート
    this.radar = new RadarChart({
      size: 176,
      onAdjust: (key, delta) => {
        this.callbacks.onAdjustParam(
          this.selectedMember,
          key as ParamKey,
          delta,
        );
      },
    });

    // 6項目 上げ下げボタン（2列 x 3行）
    const paramGrid = document.createElement('div');
    paramGrid.className = 'quick-param-grid';
    const cellMap = {} as Record<ParamKey, ParamButtonCell>;

    for (const key of PARAM_KEYS) {
      const cell = document.createElement('div');
      cell.className = 'quick-param-cell';

      const nameEl = document.createElement('span');
      nameEl.className = 'quick-param-name';
      nameEl.textContent = SHORT_PARAM_LABELS[key];

      const valEl = document.createElement('span');
      valEl.className = 'quick-param-val';
      valEl.textContent = '0';

      const decBtn = this.createBtn('-', () => {
        this.callbacks.onAdjustParam(this.selectedMember, key, -1);
      });
      decBtn.classList.add('quick-param-step');
      decBtn.setAttribute('aria-label', `${SHORT_PARAM_LABELS[key]}を下げる`);

      const incBtn = this.createBtn('+', () => {
        this.callbacks.onAdjustParam(this.selectedMember, key, 1);
      });
      incBtn.classList.add('quick-param-step');
      incBtn.setAttribute('aria-label', `${SHORT_PARAM_LABELS[key]}を上げる`);

      cell.append(nameEl, valEl, decBtn, incBtn);
      paramGrid.append(cell);
      cellMap[key] = { valEl, decBtn, incBtn };
    }
    this.paramCells = cellMap;

    // 玉の出かた（5種ショット無料切替）
    const shotSection = document.createElement('div');
    shotSection.className = 'quick-dock-shot-section';
    const shotHead = document.createElement('div');
    shotHead.className = 'quick-dock-shot-head';
    const shotLabel = document.createElement('span');
    shotLabel.textContent = '玉の出かた';
    const detailBtn = this.createBtn('編成メニュー', () => {
      this.callbacks.onOpenManager('roster');
    });
    shotHead.append(shotLabel, detailBtn);

    const shotGrid = document.createElement('div');
    shotGrid.className = 'quick-dock-shot-grid';
    const shotBtnMap = {} as Record<ShotPatternId, HTMLButtonElement>;
    for (const id of SHOT_PATTERN_IDS) {
      const btn = this.createBtn(SHORT_SHOT_LABELS[id], () => {
        this.callbacks.onSelectShotPattern(this.selectedMember, id);
      });
      btn.title = SHOT_PATTERNS[id].desc;
      shotBtnMap[id] = btn;
      shotGrid.append(btn);
    }
    this.shotBtns = shotBtnMap;

    // 作戦プロンプト ON/OFF クイック切替行
    this.promptRow = document.createElement('div');
    this.promptRow.className = 'quick-dock-prompt-row';

    shotSection.append(shotHead, shotGrid, this.promptRow);

    this.root.append(
      header,
      switchRow,
      this.radar.element,
      paramGrid,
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

    const used = getUsedParamPoints(member);
    const remain = Math.max(0, member.pointsCap - used);
    this.remainEl.textContent = `残 ${remain}/${member.pointsCap} pt`;

    const axes: RadarAxis[] = PARAM_KEYS.map((key) => ({
      key,
      label: SHORT_PARAM_LABELS[key],
      value: member.params[key],
      min: PROGRESSION_CONFIG.minParamLevel,
      max: PROGRESSION_CONFIG.maxParamLevel,
    }));
    this.radar.update(axes, remain);

    for (const key of PARAM_KEYS) {
      const val = member.params[key];
      const cell = this.paramCells[key];
      cell.valEl.textContent = String(val);
      cell.decBtn.disabled = val <= PROGRESSION_CONFIG.minParamLevel;
      cell.incBtn.disabled =
        remain <= 0 || val >= PROGRESSION_CONFIG.maxParamLevel;
    }

    for (const id of SHOT_PATTERN_IDS) {
      this.shotBtns[id].classList.toggle(
        'quick-dock-btn-active',
        member.shotPattern === id,
      );
    }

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
