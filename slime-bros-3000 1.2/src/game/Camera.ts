import { Vec2 } from './types';

export class Camera {
  x = 0;
  y = 0;
  viewportWidth = 800;
  viewportHeight = 600;
  readonly worldWidth: number;
  readonly worldHeight: number;

  constructor(worldWidth: number, worldHeight: number) {
    this.worldWidth = worldWidth;
    this.worldHeight = worldHeight;
  }

  resize(width: number, height: number): void {
    this.viewportWidth = Math.max(1, width);
    this.viewportHeight = Math.max(1, height);
    this.clamp();
  }

  centerOn(targetX: number, targetY: number, dt?: number): void {
    const desiredX = targetX - this.viewportWidth / 2;
    const desiredY = targetY - this.viewportHeight / 2;

    if (dt === undefined) {
      this.x = desiredX;
      this.y = desiredY;
    } else {
      const smoothing = 1 - Math.exp(-10 * dt);
      this.x += (desiredX - this.x) * smoothing;
      this.y += (desiredY - this.y) * smoothing;
    }

    this.clamp();
  }

  private clamp(): void {
    if (this.viewportWidth >= this.worldWidth) {
      this.x = -(this.viewportWidth - this.worldWidth) / 2;
    } else {
      this.x = Math.max(0, Math.min(this.worldWidth - this.viewportWidth, this.x));
    }

    if (this.viewportHeight >= this.worldHeight) {
      this.y = -(this.viewportHeight - this.worldHeight) / 2;
    } else {
      this.y = Math.max(0, Math.min(this.worldHeight - this.viewportHeight, this.y));
    }
  }

  screenToWorld(screenX: number, screenY: number): Vec2 {
    return {
      x: screenX + this.x,
      y: screenY + this.y,
    };
  }

  worldToScreen(worldX: number, worldY: number): Vec2 {
    return {
      x: worldX - this.x,
      y: worldY - this.y,
    };
  }
}
