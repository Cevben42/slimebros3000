import { GAME_CONFIG } from './config';
import { WorldItem } from './Items';
import { Slime } from './Slime';
import { CircleBody, ItemKind, SlimeKind } from './types';

export class Player implements CircleBody {
  readonly id = 'player';
  x: number;
  y: number;
  radius = GAME_CONFIG.playerRadius;
  mass = GAME_CONFIG.playerMass;

  vx = 0;
  vy = 0;
  knockVx = 0;
  knockVy = 0;
  speedMultiplier = 1;

  carriedItem: WorldItem | null = null;
  carriedSlime: Slime | null = null;

  // Flying Slime buff timer
  flightTimer = 0;
  forcedDropGraceTimer = 0;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  get isCarrying(): boolean {
    return this.carriedItem !== null || this.carriedSlime !== null;
  }

  get isHoldingCurnocopia(): boolean {
    return this.carriedItem?.kind === ItemKind.Curnocopia;
  }

  /**
   * Flying Slime allows bypassing obstacles while carrying the Curnocopia.
   */
  get isActivelyFlying(): boolean {
    return this.flightTimer > 0 && this.isHoldingCurnocopia;
  }

  get maxAimDistance(): number {
    if (this.carriedSlime && this.carriedSlime.kind === SlimeKind.Pinky) {
      return GAME_CONFIG.maxThrowDistance;
    }
    return GAME_CONFIG.maxDropDistance;
  }

  get holdingLabel(): string | null {
    if (this.carriedItem) return this.carriedItem.displayName;
    if (this.carriedSlime) return this.carriedSlime.displayName;
    return null;
  }

  get holdingHint(): string | null {
    if (this.carriedItem) return this.carriedItem.shortHint;
    if (this.carriedSlime) return this.carriedSlime.shortHint;
    return null;
  }

  pickUpItem(item: WorldItem): boolean {
    if (this.isCarrying || !item.canBePickedUp()) return false;
    item.carried = true;
    this.carriedItem = item;
    this.syncCarriedPosition();
    return true;
  }

  pickUpSlime(slime: Slime): boolean {
    if (this.isCarrying || !slime.canBePickedUp()) return false;
    slime.carried = true;
    slime.isPinkyBouncing = false;
    slime.isProjectile = false;
    slime.inThrowArc = false;
    slime.vx = 0;
    slime.vy = 0;
    slime.knockVx = 0;
    slime.knockVy = 0;
    this.carriedSlime = slime;
    this.syncCarriedPosition();
    return true;
  }

  releaseCarriedTo(targetX: number, targetY: number): { item?: WorldItem; slime?: Slime } {
    // Strictly clamp release distance to allowed radius
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const dist = Math.hypot(dx, dy);
    const maxDist = this.maxAimDistance;
    let clampedX = targetX;
    let clampedY = targetY;
    if (dist > maxDist && dist > 0.001) {
      clampedX = this.x + (dx / dist) * maxDist;
      clampedY = this.y + (dy / dist) * maxDist;
    }

    if (this.carriedItem) {
      const item = this.carriedItem;
      this.carriedItem = null;
      item.launchTo(this.x, this.y, clampedX, clampedY, GAME_CONFIG.itemThrowSpeed);
      return { item };
    }

    if (this.carriedSlime) {
      const slime = this.carriedSlime;
      this.carriedSlime = null;
      slime.throwToward(this.x, this.y, clampedX, clampedY);
      return { slime };
    }

    return {};
  }

  forceDropCurnocopia(pushDirX: number, pushDirY: number): WorldItem | null {
    if (!this.isHoldingCurnocopia || this.forcedDropGraceTimer > 0) {
      return null;
    }
    const item = this.carriedItem!;
    this.carriedItem = null;
    this.forcedDropGraceTimer = GAME_CONFIG.forcedDropGraceCooldown;

    const len = Math.hypot(pushDirX, pushDirY) || 1;
    // Toss Curnocopia slightly perpendicular/away so player visibly drops it
    const nx = -pushDirY / len * 0.45 + (pushDirX / len) * 0.89;
    const ny = pushDirX / len * 0.45 + (pushDirY / len) * 0.89;
    const dropDist = 86;
    const tx = Math.max(item.radius, Math.min(GAME_CONFIG.worldWidth - item.radius, this.x + nx * dropDist));
    const ty = Math.max(item.radius, Math.min(GAME_CONFIG.worldHeight - item.radius, this.y + ny * dropDist));
    item.launchTo(this.x, this.y, tx, ty, GAME_CONFIG.forcedDropCurnocopiaSpeed);
    item.pickupCooldown = 0.75;
    return item;
  }

  activateFlight(): void {
    this.flightTimer = GAME_CONFIG.flyingDuration;
  }

  applyKnockback(ivx: number, ivy: number): void {
    this.knockVx += ivx;
    this.knockVy += ivy;
  }

  update(dt: number, moveX: number, moveY: number): void {
    if (this.forcedDropGraceTimer > 0) {
      this.forcedDropGraceTimer = Math.max(0, this.forcedDropGraceTimer - dt);
    }
    if (this.flightTimer > 0) {
      // Count down flight duration while flying with Curnocopia (slower drain while armed)
      const drainRate = this.isHoldingCurnocopia ? 1.0 : 0.35;
      this.flightTimer = Math.max(0, this.flightTimer - dt * drainRate);
    }

    const effectiveMult = this.isActivelyFlying ? 1.15 : this.speedMultiplier;
    this.vx = moveX * GAME_CONFIG.playerSpeed * effectiveMult;
    this.vy = moveY * GAME_CONFIG.playerSpeed * effectiveMult;

    this.x += (this.vx + this.knockVx) * dt;
    this.y += (this.vy + this.knockVy) * dt;

    const damp = Math.exp(-GAME_CONFIG.playerKnockbackDamping * dt);
    this.knockVx *= damp;
    this.knockVy *= damp;
    if (Math.abs(this.knockVx) < 1) this.knockVx = 0;
    if (Math.abs(this.knockVy) < 1) this.knockVy = 0;

    this.syncCarriedPosition();
  }

  syncCarriedPosition(): void {
    if (this.carriedItem) {
      this.carriedItem.x = this.x;
      this.carriedItem.y = this.y;
    }
    if (this.carriedSlime) {
      this.carriedSlime.x = this.x;
      this.carriedSlime.y = this.y;
    }
  }
}
