import { GAME_CONFIG } from './config';
import { WorldItem } from './Items';
import { Slime } from './Slime';
import { CircleBody, ItemKind, SlimeKind, SpriteKey } from './types';

export class Player implements CircleBody {
  readonly id = 'player';
  x: number;
  y: number;
  radius = GAME_CONFIG.playerRadius; // Hitbox radius
  hurtboxRadius = GAME_CONFIG.playerRadius + GAME_CONFIG.playerHurtboxPadding; // Hurtbox radius
  mass = GAME_CONFIG.playerMass;
  size = GAME_CONFIG.playerBaseSize; // Player default sprite size is 4

  getDrawSize(): number {
    return GAME_CONFIG.playerSpriteSize;
  }

  /** Pickup area radius = player size + 10% (drawSize * 0.5 * 1.1). */
  getPickupRadius(): number {
    return this.getDrawSize() * GAME_CONFIG.pickupRadiusMultiplier;
  }

  vx = 0;
  vy = 0;
  knockVx = 0;
  knockVy = 0;
  speedMultiplier = 1;

  // Environmental waterline & knock-up state
  inWater = false;
  zHeight = 0;
  vz = 0;
  geyserCooldown = 0;

  // Buffable player stats
  speedStatBonus = 0;
  stunReductionStacks = 0;
  stunBonusSeconds = 0;
  extraPaddingSeconds = 0;
  globalSpeedMult = 1;
  slipperyTimer = 0;
  private slipVx = 0;
  private slipVy = 0;
  stunTimer = 0;

  carriedItem: WorldItem | null = null;
  carriedSlime: Slime | null = null;
  carriedBrenard: Slime | null = null;

  // Holding an enemy slime triggers a 2s struggle timer before player is stunned
  enemyHoldTimer = 0;

  // Flying Slime flight timer
  flightTimer = 0;
  forcedDropGraceTimer = 0;

  // Walk cycle animation
  private walkAnimPhase = 0;
  facingLeft = false;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  get isStunned(): boolean {
    return this.stunTimer > 0;
  }

  get isKnockedUp(): boolean {
    return this.zHeight > 1;
  }

  get effectiveMoveSpeed(): number {
    return Math.max(
      GAME_CONFIG.minPlayerSpeed,
      GAME_CONFIG.playerSpeed + this.speedStatBonus * GAME_CONFIG.playerSpeedPerStat,
    );
  }

  get effectiveStunDuration(): number {
    return Math.max(
      GAME_CONFIG.minPlayerStunDuration,
      GAME_CONFIG.playerBaseStunDuration -
        this.stunReductionStacks * GAME_CONFIG.playerStunReductionPerStack -
        this.extraPaddingSeconds +
        this.stunBonusSeconds,
    );
  }

  getSpriteKey(): SpriteKey {
    if (this.isStunned) return 'playerStun';
    if (this.isCarrying) return 'playerHold';
    if (Math.hypot(this.vx, this.vy) > 12) {
      return Math.floor(this.walkAnimPhase) % 2 === 0 ? 'playerWalk1' : 'playerWalk2';
    }
    return 'playerIdle';
  }

  applyStun(duration?: number): void {
    if (this.stunTimer > 0) return; // Do not stack or refresh stun
    const applied =
      duration !== undefined
        ? Math.max(
            GAME_CONFIG.minPlayerStunDuration,
            duration -
              this.stunReductionStacks * GAME_CONFIG.playerStunReductionPerStack -
              this.extraPaddingSeconds +
              this.stunBonusSeconds,
          )
        : this.effectiveStunDuration;
    this.stunTimer = applied;
  }

  knockUp(velocity: number): void {
    if (this.isActivelyFlying) return;
    if (this.zHeight <= 2) {
      this.vz = Math.max(this.vz, velocity);
      this.vx = 0;
      this.vy = 0;
    }
  }

  get isCarrying(): boolean {
    return this.carriedItem !== null || this.carriedSlime !== null || this.carriedBrenard !== null;
  }

  get hasPrimaryCargo(): boolean {
    return this.carriedItem !== null || this.carriedSlime !== null;
  }

  get isHoldingCurnocopia(): boolean {
    return this.carriedItem?.kind === ItemKind.Curnocopia;
  }

  get isHoldingBrenard(): boolean {
    return this.carriedBrenard !== null;
  }

  /** Actively ignoring solid/water collisions (flying with Curnocopia OR holding Brenard). */
  get isActivelyFlying(): boolean {
    return (this.flightTimer > 0 && this.isHoldingCurnocopia) || this.isHoldingBrenard;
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
    if (this.carriedBrenard) return this.carriedBrenard.displayName;
    return null;
  }

  get holdingHint(): string | null {
    if (this.carriedItem) return this.carriedItem.shortHint;
    if (this.carriedSlime) return this.carriedSlime.shortHint;
    if (this.carriedBrenard) return this.carriedBrenard.shortHint;
    return null;
  }

  pickUpItem(item: WorldItem): boolean {
    if (this.hasPrimaryCargo || this.isStunned || !item.canBePickedUp()) return false;
    item.carried = true;
    this.carriedItem = item;
    this.syncCarriedPosition();
    return true;
  }

  pickUpSlime(slime: Slime): boolean {
    if (this.isStunned || !slime.canBePickedUp()) return false;
    if (slime.kind === SlimeKind.Flying) {
      if (this.carriedBrenard !== null) return false;
      slime.carried = true;
      slime.isPinkyBouncing = false;
      slime.isProjectile = false;
      slime.inThrowArc = false;
      slime.vx = 0;
      slime.vy = 0;
      slime.knockVx = 0;
      slime.knockVy = 0;
      this.carriedBrenard = slime;
      this.syncCarriedPosition();
      return true;
    }
    if (this.hasPrimaryCargo) return false;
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
      slime.throwToward(this.x, this.y, clampedX, clampedY, maxDist);
      return { slime };
    }

    if (this.carriedBrenard) {
      const brenard = this.carriedBrenard;
      this.carriedBrenard = null;
      brenard.throwToward(this.x, this.y, clampedX, clampedY, maxDist);
      return { slime: brenard };
    }

    return {};
  }

  releaseBrenardAtFeet(): Slime | null {
    if (!this.carriedBrenard) return null;
    const brenard = this.carriedBrenard;
    this.carriedBrenard = null;
    brenard.skipNextLandingImpact = true;
    brenard.throwToward(this.x, this.y, this.x, this.y, GAME_CONFIG.maxDropDistance);
    return brenard;
  }

  forceDropCurnocopia(
    pushDirX: number,
    pushDirY: number,
    worldWidth = GAME_CONFIG.worldWidth,
    worldHeight = GAME_CONFIG.worldHeight,
  ): WorldItem | null {
    if (!this.isHoldingCurnocopia || this.forcedDropGraceTimer > 0) {
      return null;
    }
    const item = this.carriedItem!;
    this.carriedItem = null;
    this.forcedDropGraceTimer = GAME_CONFIG.forcedDropGraceCooldown;

    const len = Math.hypot(pushDirX, pushDirY) || 1;
    const nx = (-pushDirY / len) * 0.45 + (pushDirX / len) * 0.89;
    const ny = (pushDirX / len) * 0.45 + (pushDirY / len) * 0.89;
    const dropDist = 86;
    const tx = Math.max(item.radius, Math.min(worldWidth - item.radius, this.x + nx * dropDist));
    const ty = Math.max(item.radius, Math.min(worldHeight - item.radius, this.y + ny * dropDist));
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
    if (this.geyserCooldown > 0) {
      this.geyserCooldown = Math.max(0, this.geyserCooldown - dt);
    }
    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
    }
    if (this.slipperyTimer > 0) {
      this.slipperyTimer = Math.max(0, this.slipperyTimer - dt);
    }
    if (this.flightTimer > 0) {
      const drainRate = this.isHoldingCurnocopia ? 1.0 : 0.35;
      this.flightTimer = Math.max(0, this.flightTimer - dt * drainRate);
    }

    // Vertical knock-up arc (stays at exact same X/Y)
    if (this.zHeight > 0 || this.vz > 0) {
      this.zHeight += this.vz * dt;
      this.vz -= GAME_CONFIG.knockUpGravity * dt;
      if (this.zHeight <= 0) {
        this.zHeight = 0;
        this.vz = 0;
      }
    }

    if (this.isStunned || this.isKnockedUp) {
      this.vx = 0;
      this.vy = 0;
      this.slipVx = 0;
      this.slipVy = 0;
    } else {
      const effectiveMult =
        (this.isActivelyFlying ? GAME_CONFIG.flyingSpeedMultiplier : this.speedMultiplier) *
        this.globalSpeedMult;
      const moveSpeed = this.effectiveMoveSpeed * effectiveMult;
      const targetVx = moveX * moveSpeed;
      const targetVy = moveY * moveSpeed;
      if (this.slipperyTimer > 0) {
        const lerp = Math.min(1, dt * 2.1);
        this.slipVx += (targetVx - this.slipVx) * lerp;
        this.slipVy += (targetVy - this.slipVy) * lerp;
        this.vx = this.slipVx;
        this.vy = this.slipVy;
      } else {
        this.vx = targetVx;
        this.vy = targetVy;
        this.slipVx = targetVx;
        this.slipVy = targetVy;
      }
      if (Math.abs(moveX) > 0.08) {
        this.facingLeft = moveX < 0;
      }
      if (Math.hypot(moveX, moveY) > 0.05) {
        this.walkAnimPhase += dt * 7.5;
      }
    }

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
    if (this.carriedBrenard) {
      this.carriedBrenard.x = this.x;
      this.carriedBrenard.y = this.y;
    }
  }
}
