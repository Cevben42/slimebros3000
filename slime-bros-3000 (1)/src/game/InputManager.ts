import { Vec2 } from './types';

export interface InputCallbacks {
  onPickUpPressed: () => void;
  onToggleAimPressed: () => void;
  onCancelAimPressed: () => void;
  onConfirmDesktopDrop: (screenX: number, screenY: number) => void;
  onStartMobileAim: () => void;
  onUpdateMobileAim: (nx: number, ny: number) => void;
  onReleaseMobileAim: () => void;
  onCancelMobileAim: () => void;
  isAiming: () => boolean;
}

/**
 * Combines desktop controls (WASD/Arrows, click/hold move toward cursor, Space, C, Escape)
 * and mobile virtual joystick hooks.
 */
export class InputManager {
  private canvas: HTMLCanvasElement;
  private callbacks: InputCallbacks;
  private keys = new Set<string>();

  // Desktop mouse state
  mouseScreen: Vec2 = { x: 0, y: 0 };
  hasMousePosition = false;
  private mouseMoveHeld = false;
  private activeCanvasPointerId: number | null = null;

  // Mobile movement joystick normalized vector (magnitude 0..1)
  private mobileMove: Vec2 = { x: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.bindEvents();
  }

  private getCanvasPoint(clientX: number, clientY: number): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) {
      this.keys.add(code);
      return;
    }

    this.keys.add(code);

    if (code === 'Space') {
      this.callbacks.onPickUpPressed();
    } else if (code === 'KeyC') {
      this.callbacks.onToggleAimPressed();
    } else if (code === 'Escape') {
      this.callbacks.onCancelAimPressed();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.mouseMoveHeld = false;
    this.activeCanvasPointerId = null;
    this.mobileMove.x = 0;
    this.mobileMove.y = 0;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    // Only handle primary button for mouse; allow single touch on open canvas if user taps map
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const pt = this.getCanvasPoint(e.clientX, e.clientY);
    this.mouseScreen = pt;
    this.hasMousePosition = true;

    if (this.callbacks.isAiming()) {
      this.callbacks.onConfirmDesktopDrop(pt.x, pt.y);
      return;
    }

    this.activeCanvasPointerId = e.pointerId;
    this.mouseMoveHeld = true;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic event capture errors
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const pt = this.getCanvasPoint(e.clientX, e.clientY);
    if (e.pointerType === 'mouse' || e.pointerId === this.activeCanvasPointerId) {
      this.mouseScreen = pt;
      this.hasMousePosition = true;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.activeCanvasPointerId) {
      this.mouseMoveHeld = false;
      this.activeCanvasPointerId = null;
      try {
        if (this.canvas.hasPointerCapture(e.pointerId)) {
          this.canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
  }

  clearHeldState(): void {
    this.keys.clear();
    this.mouseMoveHeld = false;
    this.activeCanvasPointerId = null;
    this.mobileMove.x = 0;
    this.mobileMove.y = 0;
  }

  /**
   * Returns normalized movement vector from mobile stick (priority), keyboard, or null when using cursor hold.
   */
  getDirectionalMove(): Vec2 {
    if (Math.hypot(this.mobileMove.x, this.mobileMove.y) > 0.04) {
      return { x: this.mobileMove.x, y: this.mobileMove.y };
    }

    let x = 0;
    let y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;

    const len = Math.hypot(x, y);
    if (len > 0) {
      return { x: x / len, y: y / len };
    }

    return { x: 0, y: 0 };
  }

  isPointerMoveActive(): boolean {
    return this.mouseMoveHeld && !this.callbacks.isAiming();
  }

  // Mobile virtual joystick API
  setMoveStick(nx: number, ny: number): void {
    const len = Math.hypot(nx, ny);
    if (len > 1) {
      this.mobileMove.x = nx / len;
      this.mobileMove.y = ny / len;
    } else {
      this.mobileMove.x = nx;
      this.mobileMove.y = ny;
    }
  }

  triggerPickup(): void {
    this.callbacks.onPickUpPressed();
  }

  startAimStick(): void {
    this.callbacks.onStartMobileAim();
  }

  updateAimStick(nx: number, ny: number): void {
    this.callbacks.onUpdateMobileAim(nx, ny);
  }

  releaseAimStick(): void {
    this.callbacks.onReleaseMobileAim();
  }

  cancelAimStick(): void {
    this.callbacks.onCancelMobileAim();
  }
}
