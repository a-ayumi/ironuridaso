import type { UnitCommand } from '../core/battleAi';

export interface InputControllerOptions {
  /** ポインタ操作・Pointer Lock・右クリック抑止の対象となる描画キャンバス */
  canvas: HTMLElement;
  /** モバイル用タッチコントロールを差し込むコンテナ（HUD 下部領域） */
  touchContainer: HTMLElement;
  /** TPS カメラの現在 yaw（ラジアン）を取得するコールバック */
  getTpsYaw: () => number;
  /** TPS カメラの yaw を増減するコールバック（左旋回=正、右旋回=負） */
  addTpsYaw: (deltaYaw: number) => void;
  /** 現在手動プレイ中か判定するコールバック（Pointer Lock 起動条件） */
  isManualPlaying: () => boolean;
  /** Pointer Lock 状態変化時の通知コールバック */
  onPointerLockChange?: (locked: boolean) => void;
}

const TOUCH_PAD_MAX_RADIUS = 30;
const AIM_DISTANCE = 4.5;
const KEY_TURN_SPEED_RAD_PER_SEC = 2.4;
const TOUCH_TURN_SPEED_RAD_PER_SEC = 2.2;
const POINTER_LOCK_SENSITIVITY = 0.0032;
const DRAG_TURN_SENSITIVITY = 0.0065;
const MOUSE_HOVER_TURN_SENSITIVITY = 0.0022;

/**
 * 3D 背後 TPS カメラ基準の PC（WASD/矢印＋Pointer Lock / Q・E・右ドラッグ旋回＋発射/潜伏）
 * およびモバイル（左移動パッド＋右に左旋回/右旋回/発射/潜伏ボタン）入力を統合するコントローラ。
 */
export class InputController {
  private readonly canvas: HTMLElement;
  private readonly getTpsYaw: () => number;
  private readonly addTpsYaw: (deltaYaw: number) => void;
  private readonly isManualPlaying: () => boolean;
  private readonly onPointerLockChange?: (locked: boolean) => void;

  private readonly pressedKeys = new Set<string>();
  private mouseFire = false;
  private mouseSwim = false;
  private rightDragging = false;
  private lastPointerX: number | null = null;
  private pointerLocked = false;

  private touchMoveScreenX = 0;
  private touchMoveScreenY = 0;
  private touchPadPointerId: number | null = null;
  private touchTurnLeft = false;
  private touchTurnRight = false;
  private touchFire = false;
  private touchSwim = false;

  private readonly touchRoot: HTMLElement;
  private readonly touchPad: HTMLElement;
  private readonly touchKnob: HTMLElement;
  private readonly turnLeftBtn: HTMLButtonElement;
  private readonly turnRightBtn: HTMLButtonElement;
  private readonly fireBtn: HTMLButtonElement;
  private readonly swimBtn: HTMLButtonElement;

  private readonly handleKeyDown: (e: KeyboardEvent) => void;
  private readonly handleKeyUp: (e: KeyboardEvent) => void;
  private readonly handleWindowBlur: () => void;
  private readonly handlePointerLockChange: () => void;
  private readonly handleCanvasPointerDown: (e: PointerEvent) => void;
  private readonly handleWindowPointerMove: (e: PointerEvent) => void;
  private readonly handleWindowPointerUp: (e: PointerEvent) => void;
  private readonly handleCanvasContextMenu: (e: MouseEvent) => void;
  private readonly handlePadPointerDown: (e: PointerEvent) => void;
  private readonly handlePadPointerMove: (e: PointerEvent) => void;
  private readonly handlePadPointerUp: (e: PointerEvent) => void;
  private readonly handleTurnLeftDown: (e: PointerEvent) => void;
  private readonly handleTurnLeftUp: (e: PointerEvent) => void;
  private readonly handleTurnRightDown: (e: PointerEvent) => void;
  private readonly handleTurnRightUp: (e: PointerEvent) => void;
  private readonly handleFireDown: (e: PointerEvent) => void;
  private readonly handleFireUp: (e: PointerEvent) => void;
  private readonly handleSwimDown: (e: PointerEvent) => void;
  private readonly handleSwimUp: (e: PointerEvent) => void;

  constructor(options: InputControllerOptions) {
    this.canvas = options.canvas;
    this.getTpsYaw = options.getTpsYaw;
    this.addTpsYaw = options.addTpsYaw;
    this.isManualPlaying = options.isManualPlaying;
    this.onPointerLockChange = options.onPointerLockChange;

    this.touchRoot = document.createElement('div');
    this.touchRoot.className = 'touch-controls touch-controls-hidden';

    this.touchPad = document.createElement('div');
    this.touchPad.className = 'touch-pad';
    this.touchPad.setAttribute('aria-label', '移動パッド');

    const padRing = document.createElement('div');
    padRing.className = 'touch-pad-ring';
    this.touchKnob = document.createElement('div');
    this.touchKnob.className = 'touch-pad-knob';
    const padLabel = document.createElement('span');
    padLabel.className = 'touch-pad-label';
    padLabel.textContent = '移動';
    this.touchPad.append(padRing, this.touchKnob, padLabel);

    const actionsGrid = document.createElement('div');
    actionsGrid.className = 'touch-actions-grid';

    this.turnLeftBtn = document.createElement('button');
    this.turnLeftBtn.type = 'button';
    this.turnLeftBtn.className = 'touch-turn-btn';
    this.turnLeftBtn.textContent = '左旋回';

    this.turnRightBtn = document.createElement('button');
    this.turnRightBtn.type = 'button';
    this.turnRightBtn.className = 'touch-turn-btn';
    this.turnRightBtn.textContent = '右旋回';

    this.swimBtn = document.createElement('button');
    this.swimBtn.type = 'button';
    this.swimBtn.className = 'touch-action-btn';
    this.swimBtn.textContent = '潜伏';

    this.fireBtn = document.createElement('button');
    this.fireBtn.type = 'button';
    this.fireBtn.className = 'touch-action-btn touch-action-btn-primary';
    this.fireBtn.textContent = '発射';

    actionsGrid.append(
      this.turnLeftBtn,
      this.turnRightBtn,
      this.swimBtn,
      this.fireBtn,
    );
    this.touchRoot.append(this.touchPad, actionsGrid);
    options.touchContainer.appendChild(this.touchRoot);

    this.handleKeyDown = (e: KeyboardEvent) => {
      if (this.isControlKey(e.code)) {
        e.preventDefault();
      }
      this.pressedKeys.add(e.code);
    };

    this.handleKeyUp = (e: KeyboardEvent) => {
      this.pressedKeys.delete(e.code);
    };

    this.handleWindowBlur = () => {
      this.pressedKeys.clear();
      this.mouseFire = false;
      this.mouseSwim = false;
      this.rightDragging = false;
      this.lastPointerX = null;
      this.resetTouchState();
    };

    this.handlePointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      this.onPointerLockChange?.(this.pointerLocked);
    };

    this.handleCanvasPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        return;
      }
      this.lastPointerX = e.clientX;
      if (e.button === 0) {
        this.mouseFire = true;
        if (this.isManualPlaying() && !this.pointerLocked) {
          this.requestPointerLock();
        }
      } else if (e.button === 2) {
        this.mouseSwim = true;
        this.rightDragging = true;
      }
    };

    this.handleWindowPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !this.isManualPlaying()) {
        return;
      }
      if (this.pointerLocked) {
        const dx = e.movementX || 0;
        if (dx !== 0) {
          this.addTpsYaw(-dx * POINTER_LOCK_SENSITIVITY);
        }
        return;
      }
      if (this.lastPointerX !== null) {
        const dx = e.clientX - this.lastPointerX;
        if (this.rightDragging && dx !== 0) {
          this.addTpsYaw(-dx * DRAG_TURN_SENSITIVITY);
        } else if (
          e.target === this.canvas &&
          Math.abs(dx) > 0 &&
          Math.abs(dx) < 80
        ) {
          // 非ロック時もキャンバス上のマウス水平移動で軽く視点追従
          this.addTpsYaw(-dx * MOUSE_HOVER_TURN_SENSITIVITY);
        }
      }
      this.lastPointerX = e.clientX;
    };

    this.handleWindowPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        return;
      }
      if (e.button === 0) {
        this.mouseFire = false;
      } else if (e.button === 2) {
        this.mouseSwim = false;
        this.rightDragging = false;
      }
    };

    this.handleCanvasContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    this.handlePadPointerDown = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      this.touchPadPointerId = e.pointerId;
      if (this.touchPad.setPointerCapture) {
        try {
          this.touchPad.setPointerCapture(e.pointerId);
        } catch {
          // ポインタキャプチャ非対応環境は無視
        }
      }
      this.updateTouchPadFromClient(e.clientX, e.clientY);
    };

    this.handlePadPointerMove = (e: PointerEvent) => {
      if (this.touchPadPointerId !== e.pointerId) return;
      e.preventDefault();
      this.updateTouchPadFromClient(e.clientX, e.clientY);
    };

    this.handlePadPointerUp = (e: PointerEvent) => {
      if (this.touchPadPointerId !== e.pointerId) return;
      this.touchPadPointerId = null;
      this.touchMoveScreenX = 0;
      this.touchMoveScreenY = 0;
      this.touchKnob.style.transform = 'translate(0px, 0px)';
    };

    this.handleTurnLeftDown = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      this.touchTurnLeft = true;
      this.turnLeftBtn.classList.add('touch-action-btn-pressed');
    };

    this.handleTurnLeftUp = (e: PointerEvent) => {
      e.preventDefault();
      this.touchTurnLeft = false;
      this.turnLeftBtn.classList.remove('touch-action-btn-pressed');
    };

    this.handleTurnRightDown = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      this.touchTurnRight = true;
      this.turnRightBtn.classList.add('touch-action-btn-pressed');
    };

    this.handleTurnRightUp = (e: PointerEvent) => {
      e.preventDefault();
      this.touchTurnRight = false;
      this.turnRightBtn.classList.remove('touch-action-btn-pressed');
    };

    this.handleFireDown = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      this.touchFire = true;
      this.fireBtn.classList.add('touch-action-btn-pressed');
    };

    this.handleFireUp = (e: PointerEvent) => {
      e.preventDefault();
      this.touchFire = false;
      this.fireBtn.classList.remove('touch-action-btn-pressed');
    };

    this.handleSwimDown = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      this.touchSwim = true;
      this.swimBtn.classList.add('touch-action-btn-pressed');
    };

    this.handleSwimUp = (e: PointerEvent) => {
      e.preventDefault();
      this.touchSwim = false;
      this.swimBtn.classList.remove('touch-action-btn-pressed');
    };

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener(
      'pointerlockchange',
      this.handlePointerLockChange,
    );
    this.canvas.addEventListener('pointerdown', this.handleCanvasPointerDown);
    window.addEventListener('pointermove', this.handleWindowPointerMove, {
      passive: true,
    });
    window.addEventListener('pointerup', this.handleWindowPointerUp);
    this.canvas.addEventListener('contextmenu', this.handleCanvasContextMenu);

    this.touchPad.addEventListener('pointerdown', this.handlePadPointerDown);
    this.touchPad.addEventListener('pointermove', this.handlePadPointerMove);
    this.touchPad.addEventListener('pointerup', this.handlePadPointerUp);
    this.touchPad.addEventListener('pointercancel', this.handlePadPointerUp);

    this.turnLeftBtn.addEventListener('pointerdown', this.handleTurnLeftDown);
    this.turnLeftBtn.addEventListener('pointerup', this.handleTurnLeftUp);
    this.turnLeftBtn.addEventListener('pointercancel', this.handleTurnLeftUp);
    this.turnLeftBtn.addEventListener('pointerleave', this.handleTurnLeftUp);

    this.turnRightBtn.addEventListener('pointerdown', this.handleTurnRightDown);
    this.turnRightBtn.addEventListener('pointerup', this.handleTurnRightUp);
    this.turnRightBtn.addEventListener('pointercancel', this.handleTurnRightUp);
    this.turnRightBtn.addEventListener('pointerleave', this.handleTurnRightUp);

    this.fireBtn.addEventListener('pointerdown', this.handleFireDown);
    this.fireBtn.addEventListener('pointerup', this.handleFireUp);
    this.fireBtn.addEventListener('pointercancel', this.handleFireUp);
    this.fireBtn.addEventListener('pointerleave', this.handleFireUp);

    this.swimBtn.addEventListener('pointerdown', this.handleSwimDown);
    this.swimBtn.addEventListener('pointerup', this.handleSwimUp);
    this.swimBtn.addEventListener('pointercancel', this.handleSwimUp);
    this.swimBtn.addEventListener('pointerleave', this.handleSwimUp);
  }

  private isControlKey(code: string): boolean {
    return (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    );
  }

  requestPointerLock(): void {
    if (typeof this.canvas.requestPointerLock !== 'function') {
      return;
    }
    try {
      const maybePromise = this.canvas.requestPointerLock() as unknown;
      if (
        maybePromise &&
        typeof (maybePromise as Promise<void>).catch === 'function'
      ) {
        (maybePromise as Promise<void>).catch(() => {
          // 非対話・ヘッドレス環境などでの Pointer Lock 拒否は無視
        });
      }
    } catch {
      // 非対応ブラウザは無視
    }
  }

  exitPointerLock(): void {
    if (
      document.pointerLockElement === this.canvas &&
      typeof document.exitPointerLock === 'function'
    ) {
      try {
        document.exitPointerLock();
      } catch {
        // 無視
      }
    }
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  private updateTouchPadFromClient(clientX: number, clientY: number): void {
    const rect = this.touchPad.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, TOUCH_PAD_MAX_RADIUS);
    const nx = dist > 1e-4 ? dx / dist : 0;
    const ny = dist > 1e-4 ? dy / dist : 0;
    const ratio = clampedDist / TOUCH_PAD_MAX_RADIUS;

    this.touchMoveScreenX = nx * ratio;
    this.touchMoveScreenY = -ny * ratio;
    this.touchKnob.style.transform = `translate(${(nx * clampedDist).toFixed(1)}px, ${(ny * clampedDist).toFixed(1)}px)`;
  }

  private resetTouchState(): void {
    this.touchPadPointerId = null;
    this.touchMoveScreenX = 0;
    this.touchMoveScreenY = 0;
    this.touchTurnLeft = false;
    this.touchTurnRight = false;
    this.touchFire = false;
    this.touchSwim = false;
    this.touchKnob.style.transform = 'translate(0px, 0px)';
    this.turnLeftBtn.classList.remove('touch-action-btn-pressed');
    this.turnRightBtn.classList.remove('touch-action-btn-pressed');
    this.fireBtn.classList.remove('touch-action-btn-pressed');
    this.swimBtn.classList.remove('touch-action-btn-pressed');
  }

  setTouchVisible(visible: boolean): void {
    if (visible) {
      this.touchRoot.classList.remove('touch-controls-hidden');
    } else {
      this.touchRoot.classList.add('touch-controls-hidden');
      this.resetTouchState();
      if (this.pointerLocked) {
        this.exitPointerLock();
      }
    }
  }

  /**
   * Q/E キーやモバイル旋回ボタンによる連続旋回を毎フレーム反映する。
   */
  stepYaw(dt: number): void {
    if (dt <= 0 || !this.isManualPlaying()) {
      return;
    }
    let keyTurn = 0;
    if (this.pressedKeys.has('KeyQ')) keyTurn += 1;
    if (this.pressedKeys.has('KeyE')) keyTurn -= 1;
    if (keyTurn !== 0) {
      this.addTpsYaw(keyTurn * KEY_TURN_SPEED_RAD_PER_SEC * dt);
    }

    let touchTurn = 0;
    if (this.touchTurnLeft) touchTurn += 1;
    if (this.touchTurnRight) touchTurn -= 1;
    if (touchTurn !== 0) {
      this.addTpsYaw(touchTurn * TOUCH_TURN_SPEED_RAD_PER_SEC * dt);
    }
  }

  /**
   * 現在の TPS カメラ向き（tpsYaw）基準で移動・照準・発射・潜伏の UnitCommand を生成する。
   * Three.js Y-up 右手系で yaw=0 の正面=(0, +1) に合わせ、
   * forward = (sin(yaw), cos(yaw)), right = (-cos(yaw), sin(yaw)) として変換する。
   */
  getCommand(playerX: number, playerZ: number): UnitCommand {
    let localRight = 0;
    let localForward = 0;

    if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) {
      localRight += 1;
    }
    if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) {
      localRight -= 1;
    }
    if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) {
      localForward += 1;
    }
    if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) {
      localForward -= 1;
    }

    if (
      Math.abs(this.touchMoveScreenX) > 0.08 ||
      Math.abs(this.touchMoveScreenY) > 0.08
    ) {
      localRight = this.touchMoveScreenX;
      localForward = this.touchMoveScreenY;
    }

    const yaw = this.getTpsYaw();
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = -Math.cos(yaw);
    const rightZ = Math.sin(yaw);

    let moveX = fwdX * localForward + rightX * localRight;
    let moveZ = fwdZ * localForward + rightZ * localRight;
    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    const keySwim =
      this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight');
    const keyFire = this.pressedKeys.has('Space');
    const swim = keySwim || this.mouseSwim || this.touchSwim;
    const fire = !swim && (this.mouseFire || keyFire || this.touchFire);

    const aimX = playerX + fwdX * AIM_DISTANCE;
    const aimZ = playerZ + fwdZ * AIM_DISTANCE;

    return {
      moveX,
      moveZ,
      aimX,
      aimZ,
      fire,
      swim,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener(
      'pointerlockchange',
      this.handlePointerLockChange,
    );
    this.canvas.removeEventListener(
      'pointerdown',
      this.handleCanvasPointerDown,
    );
    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    this.canvas.removeEventListener(
      'contextmenu',
      this.handleCanvasContextMenu,
    );

    this.touchPad.removeEventListener('pointerdown', this.handlePadPointerDown);
    this.touchPad.removeEventListener('pointermove', this.handlePadPointerMove);
    this.touchPad.removeEventListener('pointerup', this.handlePadPointerUp);
    this.touchPad.removeEventListener('pointercancel', this.handlePadPointerUp);

    this.turnLeftBtn.removeEventListener(
      'pointerdown',
      this.handleTurnLeftDown,
    );
    this.turnLeftBtn.removeEventListener('pointerup', this.handleTurnLeftUp);
    this.turnLeftBtn.removeEventListener(
      'pointercancel',
      this.handleTurnLeftUp,
    );
    this.turnLeftBtn.removeEventListener('pointerleave', this.handleTurnLeftUp);

    this.turnRightBtn.removeEventListener(
      'pointerdown',
      this.handleTurnRightDown,
    );
    this.turnRightBtn.removeEventListener('pointerup', this.handleTurnRightUp);
    this.turnRightBtn.removeEventListener(
      'pointercancel',
      this.handleTurnRightUp,
    );
    this.turnRightBtn.removeEventListener(
      'pointerleave',
      this.handleTurnRightUp,
    );

    this.fireBtn.removeEventListener('pointerdown', this.handleFireDown);
    this.fireBtn.removeEventListener('pointerup', this.handleFireUp);
    this.fireBtn.removeEventListener('pointercancel', this.handleFireUp);
    this.fireBtn.removeEventListener('pointerleave', this.handleFireUp);

    this.swimBtn.removeEventListener('pointerdown', this.handleSwimDown);
    this.swimBtn.removeEventListener('pointerup', this.handleSwimUp);
    this.swimBtn.removeEventListener('pointercancel', this.handleSwimUp);
    this.swimBtn.removeEventListener('pointerleave', this.handleSwimUp);

    this.exitPointerLock();
    this.touchRoot.remove();
  }
}
