import { GAME_CONFIG, SLIME_CONFIGS } from './config';
import { SLIME_SPRITE_MAP } from './Sprites';
import { CircleBody, SlimeKind, SpriteKey } from './types';

let nextSlimeId = 1;

export class Slime implements CircleBody {
  readonly id: string;
  readonly kind: SlimeKind;
  readonly displayName: string;
  readonly isEnemy: boolean;
  readonly baseRadius: number;
  readonly maxRadius: number;
  readonly baseSpeed: number;
  readonly baseMass: number;
  readonly growthMultiplier: number;
  readonly fallbackColor: string;
  readonly shortHint: string;

  x: number;
  y: number;
  radius: number;
  mass: number;

  // Intended autonomous velocity (px/s)
  vx = 0;
  vy = 0;

  // External impulse velocity (knockback, bouncing projectile velocity)
  knockVx = 0;
  knockVy = 0;

  // Environmental modifier reset each frame by CollisionSystem
  speedMultiplier = 1;
  squeezingWall = false;

  stunTimer = 0;
  carried = false;
  deployed = false;
  pickupCooldown = 0;

  // Thrown projectile flags (triggers reactions on slime-vs-slime impact)
  isProjectile = false;
  inThrowArc = false;
  private startX = 0;
  private startY = 0;
  private targetX = 0;
  private targetY = 0;
  private totalDist = 0;
  private traveled = 0;
  visualHeight = 0;

  // Pinky continuous bouncing state
  isPinkyBouncing = false;
  bouncesRemaining = 0;
  flightTimeRemaining = 0;

  // Per-slime ability timers
  abilityCooldown = 0;
  bumpCooldown = 0;

  // Cicero IV charge state
  chargeTimer = 0;
  chargeDirX = 0;
  chargeDirY = 0;
  chargeHitIds = new Set<string>();

  // Track growth visually
  growthCount = 0;

  constructor(kind: SlimeKind, x: number, y: number, initiallyDeployed = false) {
    const cfg = SLIME_CONFIGS[kind];
    this.id = `slime_${nextSlimeId++}`;
    this.kind = kind;
    this.displayName = cfg.displayName;
    this.isEnemy = cfg.isEnemy;
    this.baseRadius = cfg.radius;
    this.maxRadius = cfg.maxRadius;
    this.baseSpeed = cfg.speed;
    this.baseMass = cfg.mass;
    this.growthMultiplier = cfg.growthMultiplier;
    this.fallbackColor = cfg.fallbackColor;
    this.shortHint = cfg.shortHint;

    this.x = x;
    this.y = y;
    this.radius = cfg.radius;
    this.mass = cfg.mass;
    this.deployed = initiallyDeployed;
  }

  static resetIdCounter(): void {
    nextSlimeId = 1;
  }

  get spriteKey(): SpriteKey {
    return SLIME_SPRITE_MAP[this.kind];
  }

  get isStunned(): boolean {
    return this.stunTimer > 0;
  }

  get isCharging(): boolean {
    return this.kind === SlimeKind.CiceroIV && this.chargeTimer > 0;
  }

  canBePickedUp(): boolean {
    return !this.isEnemy && !this.carried && !this.inThrowArc && this.pickupCooldown <= 0;
  }

  applyStun(duration: number): void {
    this.stunTimer = Math.max(this.stunTimer, duration);
    this.vx = 0;
    this.vy = 0;
    this.chargeTimer = 0;
  }

  applyKnockback(ivx: number, ivy: number): void {
    this.knockVx += ivx;
    this.knockVy += ivy;
  }

  applyGrowth(baseAmount: number): number {
    const before = this.radius;
    const gain = baseAmount * this.growthMultiplier;
    this.radius = Math.min(this.maxRadius, this.radius + gain);
    this.mass = this.baseMass * (this.radius / this.baseRadius);
    this.growthCount += 1;
    return this.radius - before;
  }

  throwToward(startX: number, startY: number, targetX: number, targetY: number): void {
    this.carried = false;
    this.x = startX;
    this.y = startY;
    this.vx = 0;
    this.vy = 0;
    this.knockVx = 0;
    this.knockVy = 0;
    this.chargeTimer = 0;
    this.pickupCooldown = GAME_CONFIG.pickupCooldownAfterDrop;

    const dx = targetX - startX;
    const dy = targetY - startY;
    const dist = Math.hypot(dx, dy);

    // Pinky launches as a sliding/bouncing projectile that ricochets repeatedly
    if (this.kind === SlimeKind.Pinky && dist >= 8) {
      const nx = dx / dist;
      const ny = dy / dist;
      this.isPinkyBouncing = true;
      this.inThrowArc = false;
      this.isProjectile = true;
      this.deployed = true;
      this.bouncesRemaining = GAME_CONFIG.pinkyMaxBounces;
      this.flightTimeRemaining = GAME_CONFIG.pinkyMaxFlightTime;
      this.knockVx = nx * GAME_CONFIG.pinkyThrowSpeed;
      this.knockVy = ny * GAME_CONFIG.pinkyThrowSpeed;
      this.visualHeight = 0;
      return;
    }

    this.isPinkyBouncing = false;
    this.startX = startX;
    this.startY = startY;
    this.targetX = targetX;
    this.targetY = targetY;
    this.totalDist = dist;
    this.traveled = 0;
    this.inThrowArc = true;
    this.isProjectile = dist >= 10;

    if (dist < 4) {
      this.x = targetX;
      this.y = targetY;
      this.totalDist = 0;
      this.visualHeight = 0;
      return;
    }

    const speed = GAME_CONFIG.slimeThrowSpeed;
    this.vx = (dx / dist) * speed;
    this.vy = (dy / dist) * speed;
  }

  /**
   * Advances timers and motion. Returns true when a standard throw arc finishes landing.
   */
  updateMotion(dt: number): boolean {
    if (this.pickupCooldown > 0) {
      this.pickupCooldown = Math.max(0, this.pickupCooldown - dt);
    }
    if (this.abilityCooldown > 0) {
      this.abilityCooldown = Math.max(0, this.abilityCooldown - dt);
    }
    if (this.bumpCooldown > 0) {
      this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
    }
    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
    }

    if (this.carried) {
      this.visualHeight = 0;
      return false;
    }

    // Standard arc throw for friendly slimes
    if (this.inThrowArc) {
      if (this.totalDist <= 0) {
        this.inThrowArc = false;
        this.isProjectile = false;
        this.deployed = true;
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
        this.inThrowArc = false;
        this.isProjectile = false;
        this.deployed = true;
        this.visualHeight = 0;
        return true;
      }

      const t = this.traveled / this.totalDist;
      this.x = this.startX + (this.targetX - this.startX) * t;
      this.y = this.startY + (this.targetY - this.startY) * t;
      this.visualHeight = Math.sin(t * Math.PI) * Math.min(44, this.totalDist * 0.24);
      return false;
    }

    // Pinky bouncing projectile kinematics
    if (this.isPinkyBouncing) {
      this.flightTimeRemaining -= dt;
      this.x += this.knockVx * dt;
      this.y += this.knockVy * dt;

      const decay = Math.exp(-GAME_CONFIG.pinkyGroundFriction * dt);
      this.knockVx *= decay;
      this.knockVy *= decay;

      const speed = Math.hypot(this.knockVx, this.knockVy);
      if (
        this.bouncesRemaining <= 0 ||
        this.flightTimeRemaining <= 0 ||
        speed < GAME_CONFIG.pinkyMinBounceSpeed
      ) {
        this.isPinkyBouncing = false;
        this.isProjectile = false;
        this.knockVx *= 0.25;
        this.knockVy *= 0.25;
      }
      this.visualHeight = 4;
      return false;
    }

    // Grounded movement + knockback impulse
    const moveScale = this.isStunned ? 0 : this.speedMultiplier;
    this.x += (this.vx * moveScale + this.knockVx) * dt;
    this.y += (this.vy * moveScale + this.knockVy) * dt;

    const damp = Math.exp(-GAME_CONFIG.slimeKnockbackDamping * dt);
    this.knockVx *= damp;
    this.knockVy *= damp;
    if (Math.abs(this.knockVx) < 1) this.knockVx = 0;
    if (Math.abs(this.knockVy) < 1) this.knockVy = 0;

    this.visualHeight = 0;
    return false;
  }
}
