import type { QualityLevel } from '../config/constants';
import type { ActorAiState, SceneState } from '../core/stateMachine';
import type { WorldMetrics } from '../core/world';

const AI_STATE_LABEL: Record<ActorAiState, string> = {
  idle: '待機',
  forage: '探索中',
  roam: '巡回中',
  rest: '休憩中',
  stuck: '停止検知',
  recover: '復帰中',
};

const SCENE_STATE_LABEL: Record<SceneState, string> = {
  boot: '初期化',
  title: 'タイトル',
  playing: '稼働中',
  paused: '一時停止',
  gameover: '終了',
};

export interface HudCallbacks {
  onStart: () => void;
  onLoadSaved: () => void;
  onTogglePause: () => void;
  onToggleQuality: () => void;
  onSave: () => void;
  onReset: () => void;
}

/**
 * HTML文字列注入を使用せず DOM API のみで構築するコンパクト HUD。
 */
export class HudController {
  private readonly root: HTMLElement;
  private readonly timeVal: HTMLElement;
  private readonly collectedVal: HTMLElement;
  private readonly aiVal: HTMLElement;
  private readonly qualityBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly toastEl: HTMLElement;
  private readonly overlayEl: HTMLElement;
  private readonly overlayLoadBtn: HTMLButtonElement;
  private toastTimer: number | null = null;

  constructor(
    container: HTMLElement,
    callbacks: HudCallbacks,
    hasSaved: boolean,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'hud-root';

    const topbar = document.createElement('div');
    topbar.className = 'hud-topbar';

    const metrics = document.createElement('div');
    metrics.className = 'hud-metrics';

    const timeItem = this.createMetricItem('時間');
    this.timeVal = timeItem.valueEl;
    const collectedItem = this.createMetricItem('収集');
    this.collectedVal = collectedItem.valueEl;
    this.collectedVal.classList.add('hud-value-accent');
    const aiItem = this.createMetricItem('状態');
    this.aiVal = aiItem.valueEl;
    this.aiVal.classList.add('hud-value-ok');

    metrics.append(timeItem.wrap, collectedItem.wrap, aiItem.wrap);

    const controls = document.createElement('div');
    controls.className = 'hud-controls';

    this.pauseBtn = this.createButton(
      '一時停止',
      false,
      callbacks.onTogglePause,
    );
    this.qualityBtn = this.createButton(
      '画質: 高',
      false,
      callbacks.onToggleQuality,
    );
    const saveBtn = this.createButton('保存', false, callbacks.onSave);
    const resetBtn = this.createButton('初期化', false, callbacks.onReset);

    controls.append(this.pauseBtn, this.qualityBtn, saveBtn, resetBtn);
    topbar.append(metrics, controls);

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-status-toast';
    this.toastEl.textContent = '準備完了';

    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'hud-overlay';

    const card = document.createElement('div');
    card.className = 'hud-card';

    const title = document.createElement('h1');
    title.className = 'hud-card-title';
    title.textContent = '箱庭ジオラマ開発基盤';

    const desc = document.createElement('p');
    desc.className = 'hud-card-desc';
    desc.textContent =
      'Three.js + 決定論的コア + 自動検証ハーネス（Stage A 最小見本）';

    const cardActions = document.createElement('div');
    cardActions.className = 'hud-card-actions';

    const startBtn = this.createButton('はじめる', true, callbacks.onStart);
    this.overlayLoadBtn = this.createButton(
      '続きから',
      false,
      callbacks.onLoadSaved,
    );
    this.overlayLoadBtn.disabled = !hasSaved;

    cardActions.append(startBtn, this.overlayLoadBtn);
    card.append(title, desc, cardActions);
    this.overlayEl.append(card);

    this.root.append(topbar, this.toastEl, this.overlayEl);
    container.appendChild(this.root);
  }

  private createMetricItem(label: string) {
    const wrap = document.createElement('div');
    wrap.className = 'hud-metric';
    const labelEl = document.createElement('span');
    labelEl.className = 'hud-label';
    labelEl.textContent = label;
    const valueEl = document.createElement('span');
    valueEl.className = 'hud-value';
    valueEl.textContent = '-';
    wrap.append(labelEl, valueEl);
    return { wrap, valueEl };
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

  update(metrics: WorldMetrics): void {
    this.timeVal.textContent = `${metrics.elapsedSec.toFixed(1)}s`;
    this.collectedVal.textContent = String(metrics.collected);
    const sceneLabel = SCENE_STATE_LABEL[metrics.sceneState];
    const aiLabel = AI_STATE_LABEL[metrics.actorState];
    this.aiVal.textContent =
      metrics.sceneState === 'playing' ? aiLabel : `${sceneLabel}/${aiLabel}`;

    this.qualityBtn.textContent = this.formatQualityLabel(metrics.quality);
    this.pauseBtn.textContent =
      metrics.sceneState === 'paused' ? '再開' : '一時停止';

    if (metrics.sceneState === 'title') {
      this.overlayEl.classList.remove('hud-overlay-hidden');
    } else {
      this.overlayEl.classList.add('hud-overlay-hidden');
    }
  }

  setHasSaved(hasSaved: boolean): void {
    this.overlayLoadBtn.disabled = !hasSaved;
  }

  showToast(message: string): void {
    this.toastEl.textContent = message;
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.textContent = '稼働モニタ正常';
      this.toastTimer = null;
    }, 2600);
  }

  private formatQualityLabel(quality: QualityLevel): string {
    return quality === 'high' ? '画質: 高' : '画質: 低';
  }
}
