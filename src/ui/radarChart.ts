import type { ParamKey } from '../core/progression';

export const SHORT_PARAM_LABELS: Record<ParamKey, string> = {
  paint: '塗り',
  aim: '狙い',
  mobility: '足',
  ink: '節約',
  tactics: '判断',
  teamwork: '連携',
};

const VIEW_SIZE = 220;
const CENTER = VIEW_SIZE * 0.5;
const MAX_RADIUS = 56;
const LABEL_RADIUS = 72;

export interface RadarAxis {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
}

export interface RadarChartOptions {
  readonly size?: number;
  readonly readonly?: boolean;
  readonly hideLabels?: boolean;
  readonly onAdjust?: (key: string, delta: number) => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * ドラッグ／タップで各頂点を伸縮できる白黒モノクロ Canvas 多角形レーダーチャート。
 * CSS 変数（tokens.css）をランタイム取得して描画し、カラーコード直書きを行わない。
 */
export class RadarChart {
  readonly element: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly logicalSize: number;
  private readonly isReadonly: boolean;
  private readonly hideLabels: boolean;
  private readonly maxRadius: number;

  private readonly onAdjust?: (key: string, delta: number) => void;
  private axes: readonly RadarAxis[] = [];
  private remainingPoints = 0;
  private draggingAxisIdx: number | null = null;

  constructor(options: RadarChartOptions) {
    this.onAdjust = options.onAdjust;
    this.logicalSize = options.size ?? VIEW_SIZE;
    this.isReadonly = Boolean(options.readonly);
    this.hideLabels = Boolean(options.hideLabels);
    this.maxRadius = this.hideLabels ? 88 : MAX_RADIUS;

    this.element = document.createElement('div');
    this.element.className = 'radar-wrap';

    this.canvas = document.createElement('canvas');
    this.canvas.className = this.isReadonly
      ? 'radar-canvas radar-canvas-readonly'
      : 'radar-canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', '六角形パラメータチャート');
    this.canvas.style.maxWidth = `${this.logicalSize}px`;
    this.ctx = this.canvas.getContext('2d');

    this.element.append(this.canvas);

    if (!this.isReadonly) {
      this.canvas.addEventListener('pointerdown', (e) =>
        this.handlePointerDown(e),
      );
      this.canvas.addEventListener('pointermove', (e) =>
        this.handlePointerMove(e),
      );
      this.canvas.addEventListener('pointerup', (e) =>
        this.handlePointerEnd(e),
      );
      this.canvas.addEventListener('pointercancel', (e) =>
        this.handlePointerEnd(e),
      );
    }
  }

  update(axes: readonly RadarAxis[], remainingPoints: number): void {
    this.axes = axes;
    this.remainingPoints = Math.max(0, remainingPoints);
    this.draw();
  }

  private axisAngle(index: number, count: number): number {
    return -Math.PI * 0.5 + (index / count) * Math.PI * 2;
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelSize = Math.round(VIEW_SIZE * dpr);
    if (this.canvas.width !== pixelSize || this.canvas.height !== pixelSize) {
      this.canvas.width = pixelSize;
      this.canvas.height = pixelSize;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, VIEW_SIZE, VIEW_SIZE);

    const count = this.axes.length;
    if (count < 3) {
      ctx.restore();
      return;
    }

    const styles = getComputedStyle(document.documentElement);
    const tok = (name: string): string => styles.getPropertyValue(name).trim();
    const gridSubtle = tok('--color-border-subtle');
    const gridOuter = tok('--color-border');
    const polyFill = tok('--color-surface-active');
    const accent = tok('--color-accent');
    const surface = tok('--color-surface');
    const borderStrong = tok('--color-border-strong');
    const textColor = tok('--color-text');
    const fontMono = tok('--font-mono') || 'monospace';

    // 3 段階の同心六角形ガイド（33%, 66%, 100%）
    for (const level of [0.33, 0.66, 1.0]) {
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const angle = this.axisAngle(i, count);
        const r = this.maxRadius * level;
        const px = CENTER + Math.cos(angle) * r;
        const py = CENTER + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = level === 1.0 ? gridOuter : gridSubtle;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 放射軸線
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const angle = this.axisAngle(i, count);
      ctx.moveTo(CENTER, CENTER);
      ctx.lineTo(
        CENTER + Math.cos(angle) * this.maxRadius,
        CENTER + Math.sin(angle) * this.maxRadius,
      );
    }
    ctx.strokeStyle = gridSubtle;
    ctx.lineWidth = 1;
    ctx.stroke();

    // データ頂点計算
    const vertices: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < count; i++) {
      const axis = this.axes[i];
      if (!axis) continue;
      const span = Math.max(1, axis.max - axis.min);
      const rawRatio = clamp((axis.value - axis.min) / span, 0, 1);
      const radiusRatio = 0.1 + rawRatio * 0.9;
      const r = this.maxRadius * radiusRatio;
      const angle = this.axisAngle(i, count);
      vertices.push({
        x: CENTER + Math.cos(angle) * r,
        y: CENTER + Math.sin(angle) * r,
      });
    }

    // 塗りつぶし多角形
    if (vertices.length === count) {
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const v = vertices[i];
        if (!v) continue;
        if (i === 0) ctx.moveTo(v.x, v.y);
        else ctx.lineTo(v.x, v.y);
      }
      ctx.closePath();
      ctx.fillStyle = polyFill;
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // 頂点ハンドル＋外周ラベル
    ctx.font = `700 10.5px ${fontMono}`;
    ctx.textBaseline = 'middle';
    for (let i = 0; i < count; i++) {
      const axis = this.axes[i];
      const v = vertices[i];
      if (!axis || !v) continue;

      const isActive = this.draggingAxisIdx === i;
      const radius = this.isReadonly ? 2.8 : isActive ? 5.2 : 3.8;
      ctx.beginPath();
      ctx.arc(v.x, v.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = isActive ? accent : surface;
      ctx.fill();
      ctx.strokeStyle = isActive ? borderStrong : accent;
      ctx.lineWidth = this.isReadonly ? 1.5 : 2;
      ctx.stroke();

      ctx.fillStyle = textColor;
      if (!this.hideLabels) {
        const angle = this.axisAngle(i, count);
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const lx = CENTER + cos * LABEL_RADIUS;
        const ly = CENTER + sin * LABEL_RADIUS;
        if (Math.abs(cos) < 0.25) {
          ctx.textAlign = 'center';
        } else if (cos > 0) {
          ctx.textAlign = 'left';
        } else {
          ctx.textAlign = 'right';
        }
        ctx.fillText(`${axis.label}${axis.value}`, lx, ly);
      }
    }

    ctx.restore();
  }

  private clientToLogicalPoint(
    clientX: number,
    clientY: number,
  ): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * VIEW_SIZE,
      y: ((clientY - rect.top) / rect.height) * VIEW_SIZE,
    };
  }

  private findClosestAxisIndex(sx: number, sy: number): number | null {
    const count = this.axes.length;
    if (count < 3) return null;
    const dx = sx - CENTER;
    const dy = sy - CENTER;
    if (Math.hypot(dx, dy) < 6) return null;

    let bestIdx = 0;
    let bestDot = -Infinity;
    for (let i = 0; i < count; i++) {
      const angle = this.axisAngle(i, count);
      const dot = dx * Math.cos(angle) + dy * Math.sin(angle);
      if (dot > bestDot) {
        bestDot = dot;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private applyPointerToAxis(axisIdx: number, sx: number, sy: number): void {
    if (!this.onAdjust) return;
    const axis = this.axes[axisIdx];
    const count = this.axes.length;
    if (!axis || count < 3) return;

    const angle = this.axisAngle(axisIdx, count);
    const proj =
      (sx - CENTER) * Math.cos(angle) + (sy - CENTER) * Math.sin(angle);
    const rawRatio = clamp(proj / this.maxRadius, 0, 1);
    const normRatio = clamp((rawRatio - 0.1) / 0.9, 0, 1);
    const targetVal = Math.round(axis.min + normRatio * (axis.max - axis.min));
    const diff = targetVal - axis.value;
    if (diff === 0) return;

    const delta = diff > 0 ? Math.min(diff, this.remainingPoints) : diff;
    if (delta !== 0) {
      this.onAdjust(axis.key, delta);
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    e.stopPropagation();
    const pt = this.clientToLogicalPoint(e.clientX, e.clientY);
    if (!pt) return;
    const idx = this.findClosestAxisIndex(pt.x, pt.y);
    if (idx === null) return;

    this.draggingAxisIdx = idx;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    this.applyPointerToAxis(idx, pt.x, pt.y);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.draggingAxisIdx === null) return;
    e.stopPropagation();
    const pt = this.clientToLogicalPoint(e.clientX, e.clientY);
    if (!pt) return;
    this.applyPointerToAxis(this.draggingAxisIdx, pt.x, pt.y);
  }

  private handlePointerEnd(e: PointerEvent): void {
    if (this.draggingAxisIdx === null) return;
    e.stopPropagation();
    this.draggingAxisIdx = null;
    try {
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    this.draw();
  }
}
