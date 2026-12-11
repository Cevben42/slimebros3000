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

  carried = false;
  inFlight = false;
  consumed = false;
  pickupCooldown = 0;

  // Fruit only feeds slimes after player picks it up and drops/throws it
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

  constructor(kind: ItemKind, x: number, y: number, sigilSlimeKind?: SlimeKind) {
    this.id = `item_${nextItemId++}`;
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.sigilSlimeKind = sigilSlimeKind;
    this.radius = WorldItem.defaultRadius(kind);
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
      case ItemKind.Cherries:
        return GAME_CONFIG.cherriesRadius;
      case ItemKind.Stone:
        return GAME_CONFIG.stoneRadius;
    }
  }

  get spriteKey(): SpriteKey {
    switch (this.kind) {
      case ItemKind.Curnocopia:
        return 'curnocopia';
      case ItemKind.Sigil:
        return 'sigil';
      case ItemKind.Lime:
        return 'lime';
      case ItemKind.Cherries:
        return 'cherries';
      case ItemKind.Stone:
        return 'stone';
    }
  }

  get fallbackColor(): string {
    switch (this.kind) {
      case ItemKind.Curnocopia:
        return '#b45309';
      case ItemKind.Sigil:
        return '#fde047';
      case ItemKind.Lime:
        return '#4d7c0f';
      case ItemKind.Cherries:
        return '#dc2626';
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
      case ItemKind.Cherries:
        return 'Cherries';
      case ItemKind.Stone:
        return 'Stone';
    }
  }

  get shortHint(): string {
    switch (this.kind) {
      case ItemKind.Curnocopia:
        return 'Objective — enemies pursue you while carrying it';
      case ItemKind.Sigil:
        return 'Aim and drop to summon this friendly slime';
      case ItemKind.Lime:
        return `Throw onto a slime to grow (+${GAME_CONFIG.limeGrowthBase} base radius)`;
      case ItemKind.Cherries:
        return `Throw onto a slime to grow (+${GAME_CONFIG.cherriesGrowthBase} base radius)`;
      case ItemKind.Stone:
        return 'Blocks movement — aim and drop to reposition';
    }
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
    return this.kind === ItemKind.Lime || this.kind === ItemKind.Cherries;
  }

  get growthAmount(): number {
    if (this.kind === ItemKind.Lime) return GAME_CONFIG.limeGrowthBase;
    if (this.kind === ItemKind.Cherries) return GAME_CONFIG.cherriesGrowthBase;
    return 0;
  }

  canBePickedUp(): boolean {
    return !this.carried && !this.inFlight && !this.consumed && this.pickupCooldown <= 0;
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

    if (this.isGrowthItem) {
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

  /**
   * Advances flight arc and timers. Returns true on the exact frame the item lands.
   */
  update(dt: number): boolean {
    if (this.pickupCooldown > 0) {
      this.pickupCooldown = Math.max(0, this.pickupCooldown - dt);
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
