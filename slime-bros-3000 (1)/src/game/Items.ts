import { GAME_CONFIG, SLIME_CONFIGS } from './config';
import { CircleBody, ItemKind, SlimeKind, SpriteKey } from './types';

let nextItemId = 1;

export class WorldItem implements CircleBody {
  readonly id: string;
  readonly kind: ItemKind;
  readonly sigilSlimeKind?: SlimeKind;

  x: number;
  y: number;
  radius: number;
  hurtboxRadius: number;

  carried = false;
  inFlight = false;
  consumed = false;
  pickupCooldown = 0;

  // Non-slime wall (ItemKind.Stone) durability
  maxHealth = 0;
  health = 0;

  // Curnocopia Miracle bonus scale multiplier
  sizeScaleBonus = 1;

  // Environmental waterline flag (renders white squiggly line underneath)
  inWater = false;

  // Knock-up vertical arc (stays at same X/Y)
  zHeight = 0;
  vz = 0;
  geyserCooldown = 0;

  // Player-dropped/thrown food activates for feeding any slime
  activatedForFeeding = false;

  vx = 0;
  vy = 0;
  private startX = 0;
  private startY = 0;
  private targetX = 0;
  private targetY = 0;
  private totalDist = 0;
  private traveled = 0;
  visualHeight = 0;

  // Sky-drop summon animation
  summonDropTimer = GAME_CONFIG.summonDropDuration;

  constructor(kind: ItemKind, x: number, y: number, sigilSlimeKind?: SlimeKind) {
    this.id = `item_${nextItemId++}`;
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.sigilSlimeKind = sigilSlimeKind;
    this.radius = WorldItem.defaultRadius(kind);
    this.hurtboxRadius = this.radius + 4;
    if (kind === ItemKind.Stone) {
      this.maxHealth = GAME_CONFIG.wallMaxHealth;
      this.health = GAME_CONFIG.wallMaxHealth;
    }
  }

  static resetIdCounter(): void {
    nextItemId = 1;
  }

  private static defaultRadius(kind: ItemKind): number {
    switch (kind) {
      case ItemKind.Curnocopia:
        return GAME_CONFIG.curnocopiaRadius;
      case ItemKind.Sigil:
        return GAME_CONFIG.sigilRadius;
      case ItemKind.Lime:
        return GAME_CONFIG.limeRadius;
      case ItemKind.Watermelon:
        return GAME_CONFIG.watermelonRadius;
      case ItemKind.Stone:
        return GAME_CONFIG.stoneRadius;
    }
  }

  getSpriteKey(curnocopiaHealthRatio = 1): SpriteKey {
    switch (this.kind) {
      case ItemKind.Curnocopia:
        return curnocopiaHealthRatio <= GAME_CONFIG.curnocopiaDamagedThresholdRatio
          ? 'curnocopiaDamaged'
          : 'curnocopiaFull';
      case ItemKind.Sigil:
        return 'sigil';
      case ItemKind.Lime:
        return 'lime';
      case ItemKind.Watermelon:
        return 'watermelon';
      case ItemKind.Stone:
        return 'stone';
    }
  }

  /** Unified visual sprite size (1.5x scale for clarity) used on ground and while held. */
  getDrawSize(): number {
    if (this.kind === ItemKind.Curnocopia) {
      return this.radius * GAME_CONFIG.curnocopiaSpriteScale * this.sizeScaleBonus;
    }
    return this.radius * 2.15 * 1.5;
  }

  /** Impact radius is size + 20% (radius = drawSize * 0.5 * 1.2). */
  getImpactRadius(): number {
    return this.getDrawSize() * GAME_CONFIG.impactRadiusMultiplier;
  }

  get summonHeight(): number {
    if (this.summonDropTimer <= 0 || this.carried) return 0;
    const t = Math.min(1, this.summonDropTimer / GAME_CONFIG.summonDropDuration);
    return t * t * GAME_CONFIG.summonDropHeight;
  }

  get fallbackColor(): string {
    switch (this.kind) {
      case ItemKind.Curnocopia:
        return '#b45309';
      case ItemKind.Sigil:
        return '#fde047';
      case ItemKind.Lime:
        return '#84cc16';
      case ItemKind.Watermelon:
        return '#16a34a';
      case ItemKind.Stone:
        return '#78716c';
    }
  }

  get displayName(): string {
    switch (this.kind) {
      case ItemKind.Curnocopia:
        return 'Curnocopia';
      case ItemKind.Sigil: {
        const slimeName = this.sigilSlimeKind
          ? SLIME_CONFIGS[this.sigilSlimeKind].displayName
          : 'Slime';
        return `${slimeName} Sigil`;
      }
      case ItemKind.Lime:
        return 'Lime';
      case ItemKind.Watermelon:
        return 'Watermelon';
      case ItemKind.Stone:
        return 'Wall Block';
    }
  }

  get shortHint(): string {
    switch (this.kind) {
      case ItemKind.Curnocopia:
        return 'Objective — protect its HP; enemies pursue you while carrying it';
      case ItemKind.Sigil:
        return 'Aim and drop to summon this friendly slime';
      case ItemKind.Lime:
        return `Shrink slime (-1 Might, +1 for Big Baga) or heal Curnocopia (+${GAME_CONFIG.limeCurnocopiaHeal} HP)`;
      case ItemKind.Watermelon:
        return `Grow slime (+1 Might) or heal Curnocopia (+${GAME_CONFIG.watermelonCurnocopiaHeal} HP)`;
      case ItemKind.Stone:
        return `${this.health}/${this.maxHealth} HP — blocks movement & breaks after Impact hits`;
    }
  }

  get curnocopiaHealAmount(): number {
    if (this.kind === ItemKind.Watermelon) return GAME_CONFIG.watermelonCurnocopiaHeal;
    if (this.kind === ItemKind.Lime) return GAME_CONFIG.limeCurnocopiaHeal;
    return 0;
  }

  takeWallDamage(amount: number): boolean {
    if (this.kind !== ItemKind.Stone || this.consumed) return false;
    this.health = Math.max(0, this.health - amount);
    if (this.health <= 0) {
      this.consumed = true;
      return true;
    }
    return false;
  }

  get badgeColor(): string | null {
    if (this.kind === ItemKind.Sigil && this.sigilSlimeKind) {
      return SLIME_CONFIGS[this.sigilSlimeKind].badgeColor;
    }
    return null;
  }

  get blocksMovement(): boolean {
    return this.kind === ItemKind.Stone && !this.carried && !this.inFlight && !this.consumed;
  }

  get isGrowthItem(): boolean {
    return this.kind === ItemKind.Watermelon;
  }

  get isShrinkItem(): boolean {
    return this.kind === ItemKind.Lime;
  }

  get isFoodItem(): boolean {
    return this.kind === ItemKind.Watermelon || this.kind === ItemKind.Lime;
  }

  get sizeGain(): number {
    if (this.kind === ItemKind.Watermelon) return GAME_CONFIG.watermelonSizeGain;
    return 0;
  }

  get shrinkAmount(): number {
    if (this.kind === ItemKind.Lime) return Math.abs(GAME_CONFIG.limeSizeDelta);
    return 0;
  }

  canBePickedUp(): boolean {
    return !this.carried && !this.inFlight && !this.consumed && this.pickupCooldown <= 0;
  }

  knockUp(velocity: number): void {
    if (this.carried || this.inFlight) return;
    if (this.zHeight <= 2) {
      this.vz = Math.max(this.vz, velocity);
    }
  }

  launchTo(startX: number, startY: number, targetX: number, targetY: number, speed: number): void {
    this.carried = false;
    this.x = startX;
    this.y = startY;
    this.startX = startX;
    this.startY = startY;
    this.targetX = targetX;
    this.targetY = targetY;
    this.pickupCooldown = GAME_CONFIG.pickupCooldownAfterDrop;
    this.zHeight = 0;
    this.vz = 0;

    if (this.isFoodItem) {
      this.activatedForFeeding = true;
    }

    const dx = targetX - startX;
    const dy = targetY - startY;
    const dist = Math.hypot(dx, dy);
    this.totalDist = dist;
    this.traveled = 0;

    if (dist < 4) {
      this.x = targetX;
      this.y = targetY;
      this.inFlight = true;
      this.totalDist = 0;
      this.vx = 0;
      this.vy = 0;
      this.visualHeight = 0;
      return;
    }

    this.inFlight = true;
    this.vx = (dx / dist) * speed;
    this.vy = (dy / dist) * speed;
  }

  update(dt: number): boolean {
    if (this.pickupCooldown > 0) {
      this.pickupCooldown = Math.max(0, this.pickupCooldown - dt);
    }
    if (this.geyserCooldown > 0) {
      this.geyserCooldown = Math.max(0, this.geyserCooldown - dt);
    }
    if (this.summonDropTimer > 0) {
      this.summonDropTimer = this.carried ? 0 : Math.max(0, this.summonDropTimer - dt);
    }

    // Vertical knock-up arc (keeps X/Y fixed)
    if (this.zHeight > 0 || this.vz > 0) {
      this.zHeight += this.vz * dt;
      this.vz -= GAME_CONFIG.knockUpGravity * dt;
      if (this.zHeight <= 0) {
        this.zHeight = 0;
        this.vz = 0;
      }
    }

    if (!this.inFlight) {
      this.visualHeight = 0;
      return false;
    }

    if (this.totalDist <= 0) {
      this.inFlight = false;
      this.visualHeight = 0;
      return true;
    }

    const step = Math.hypot(this.vx, this.vy) * dt;
    this.traveled += step;

    if (this.traveled >= this.totalDist) {
      this.x = this.targetX;
      this.y = this.targetY;
      this.vx = 0;
      this.vy = 0;
      this.inFlight = false;
      this.visualHeight = 0;
      return true;
    }

    const t = this.traveled / this.totalDist;
    this.x = this.startX + (this.targetX - this.startX) * t;
    this.y = this.startY + (this.targetY - this.startY) * t;
    this.visualHeight = Math.sin(t * Math.PI) * Math.min(40, this.totalDist * 0.22);
    return false;
  }
}
