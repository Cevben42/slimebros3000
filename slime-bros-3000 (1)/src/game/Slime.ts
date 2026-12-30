import { GAME_CONFIG, SLIME_CONFIGS } from './config';
import { CircleBody, EnemyPersonality, SlimeKind, SpriteKey } from './types';

let nextSlimeId = 1;

export interface SlimeSpawnOptions {
  initiallyDeployed?: boolean;
  sizeOverride?: number;
  speedBonus?: number;
  knockbackBonus?: number;
  speedStatOverride?: number;
  knockbackStatOverride?: number;
  personality?: EnemyPersonality;
  isElite?: boolean;
  isColossal?: boolean;
}

export class Slime implements CircleBody {
  readonly id: string;
  readonly kind: SlimeKind;
  readonly displayName: string;
  readonly isEnemy: boolean;
  readonly baseRadius: number;
  readonly hurtboxPadding: number;
  readonly maxRadius: number;
  readonly baseSpeed: number;
  readonly baseMass: number;
  readonly growthMultiplier: number;
  readonly fallbackColor: string;
  readonly shortHint: string;

  // Primary gameplay stat: Might (also controls knockback). Max 10 (30 for Big Baga).
  // `size` property stays backed by Might for compatibility with existing checks.
  size: number;
  sizeGrowth: number; // Visual growth factor per unit of Might
  readonly baseSpriteSize: number;
  speedStat: number;
  knockbackStat: number;
  speedBonus: number;
  knockbackBonus: number;
  personality: EnemyPersonality;
  isElite: boolean;
  isColossal: boolean;
  waveStartMight: number; // Saved at wave start for Time Reversal event

  // Near vs far throw metadata (near = throw distance < 50% of max throw range)
  lastThrowRatio = 0;
  wasThrownNear = true;

  // Pinky bounce facing flags for flipping sprite based on bounce direction
  pinkyBounceFlipX = false;
  pinkyBounceFlipY = false;

  // Julius IV facing direction (flips sprite horizontally to match move direction)
  facingLeft = false;

  x: number;
  y: number;
  radius: number; // Hitbox radius
  hurtboxRadius: number; // Hurtbox radius
  mass: number;

  // Intended autonomous velocity (px/s)
  vx = 0;
  vy = 0;

  // External impulse velocity (knockback, bouncing projectile velocity)
  knockVx = 0;
  knockVy = 0;

  // Environmental flags reset each frame by CollisionSystem
  speedMultiplier = 1;
  squeezingWall = false;
  inWater = false;

  // Knock-up vertical physics (stays at same X/Y, sprite lifts, shadow stays below)
  zHeight = 0;
  vz = 0;
  geyserCooldown = 0;

  stunTimer = 0;
  hurtFlashTimer = 0;
  fireAnimTimer = 0;
  lazyPauseTimer = 0;
  lazyMoveTimer = 2.0;

  carried = false;
  deployed = false;
  despawned = false;
  pickupCooldown = 0;

  // Thrown projectile flags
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
  shrinkCooldown = 0;

  // Julius IV (Cicero IV) charge state
  chargeTimer = 0;
  chargeDirX = 0;
  chargeDirY = 0;
  chargeTargetId: string | null = null;
  chargeTargetX = 0;
  chargeTargetY = 0;
  chargeHitIds = new Set<string>();

  // Fire Belle — Fireall continuous hold charge (seconds) & charge saved on release
  fireBelleCharge = 0;
  pendingFireBelleCharge = 0;

  // Rock Fellow (Wall) & Puddlio (Moat) physical form states (the slime IS the wall/puddle)
  isWallForm = false;
  wallOrientation: 'horizontal' | 'vertical' = 'horizontal';
  isPuddleForm = false;

  // Brenard (Flying) carry stamina / idle recharge timer
  brenardTimer = GAME_CONFIG.brenardMaxHoldSeconds;

  // Wild/Enemy occasional jump state
  jumpCooldown =
    GAME_CONFIG.enemyJumpMinCooldown +
    Math.random() * (GAME_CONFIG.enemyJumpMaxCooldown - GAME_CONFIG.enemyJumpMinCooldown);
  isJumpingFromAI = false;
  landedFromJump = false;

  // Suppress landing impact when force-dropped on timer expiration
  skipNextLandingImpact = false;

  // Sky-drop summon animation
  summonDropTimer = GAME_CONFIG.summonDropDuration;

  growthCount = 0;

  constructor(kind: SlimeKind, x: number, y: number, opts?: SlimeSpawnOptions) {
    const cfg = SLIME_CONFIGS[kind];
    this.id = `slime_${nextSlimeId++}`;
    this.kind = kind;
    this.displayName = cfg.displayName;
    this.isEnemy = cfg.isEnemy;
    this.baseRadius = cfg.radius;
    this.hurtboxPadding = cfg.hurtboxPadding;
    this.maxRadius = cfg.maxRadius;
    this.baseSpeed = cfg.speed;
    this.baseMass = cfg.mass;
    this.growthMultiplier = cfg.growthMultiplier;
    this.fallbackColor = cfg.fallbackColor;
    this.shortHint = cfg.shortHint;

    this.size = Math.max(1, Math.min(this.maxMight, opts?.sizeOverride ?? cfg.baseSize));
    this.waveStartMight = this.size;
    this.sizeGrowth = cfg.sizeGrowth;
    this.baseSpriteSize = cfg.baseSpriteSize;
    this.speedBonus = opts?.speedBonus ?? 0;
    this.knockbackBonus = opts?.knockbackBonus ?? 0;
    this.speedStat = Math.max(
      1,
      opts?.speedStatOverride ??
        (cfg.isEnemy ? GAME_CONFIG.enemyBaseSpeedStat + this.speedBonus : 0),
    );
    this.knockbackStat = this.size;
    this.personality = opts?.personality ?? EnemyPersonality.Neutral;
    this.isElite = opts?.isElite ?? false;
    this.isColossal = opts?.isColossal ?? false;

    this.x = x;
    this.y = y;
    this.radius = cfg.radius;
    this.hurtboxRadius = cfg.radius + cfg.hurtboxPadding;
    this.mass = cfg.mass;
    this.deployed = opts?.initiallyDeployed ?? false;
    this.brenardTimer = this.brenardMaxHoldSeconds;
    this.syncRadiusFromSize();
  }

  get might(): number {
    return this.size;
  }

  set might(v: number) {
    this.setMight(v);
  }

  get maxMight(): number {
    return this.kind === SlimeKind.BigBaga ? GAME_CONFIG.bigBagaMaxMight : GAME_CONFIG.maxMight;
  }

  /** Logical visual Size derived from Might (separate from sprite pixel size). */
  get visualSize(): number {
    if (this.kind === SlimeKind.Fireball || this.kind === SlimeKind.Pinky) {
      return 1;
    }
    if (this.kind === SlimeKind.BigBaga) {
      return this.might * 1.5;
    }
    if (this.kind === SlimeKind.Flying) {
      return Math.max(1, this.might / 2);
    }
    if (this.kind === SlimeKind.Moat && this.isPuddleForm) {
      return this.might * 3;
    }
    if (this.kind === SlimeKind.Wall && this.isWallForm) {
      return this.might * 2;
    }
    return this.might;
  }

  get brenardMaxHoldSeconds(): number {
    return GAME_CONFIG.brenardBaseHoldSeconds + Math.max(1, this.might);
  }

  get puddlioPuddleRadius(): number {
    return Math.max(48, Math.max(1, this.might) * 3 * GAME_CONFIG.spritePxPerSize);
  }

  get wallImpactSize(): number {
    return Math.max(1, this.might) * 2;
  }

  get pinkyMaxBounces(): number {
    return Math.floor(GAME_CONFIG.pinkyMaxBounces + Math.max(1, this.might) * 1.5);
  }

  get isFireBelle(): boolean {
    return this.kind === SlimeKind.Fireball;
  }

  get isPinky(): boolean {
    return this.kind === SlimeKind.Pinky;
  }

  /** Fire Belle does NOT use the normal slime squish animation. */
  get usesSquishAnimation(): boolean {
    return !this.isFireBelle;
  }

  /**
   * Visual sprite pixel dimension derived from logical `visualSize`:
   * Player Size 4 = 84px; Size 1 = 42px (+14px per Size unit).
   * Fire Belle & Pinky stay constant Size 1 (42px).
   * Big Baga Size = Might * 1.5. Brenard Size = max(1, Might / 2).
   */
  getDrawSize(): number {
    if (this.kind === SlimeKind.Fireball || this.kind === SlimeKind.Pinky) {
      return GAME_CONFIG.sizeOneSpriteSize;
    }
    const visSize =
      this.kind === SlimeKind.BigBaga
        ? this.might * 1.5
        : this.kind === SlimeKind.Flying
          ? Math.max(1, this.might / 2)
          : this.might;
    const rawSize = GAME_CONFIG.sizeOneSpriteSize + (visSize - 1) * GAME_CONFIG.spritePxPerSize;
    const maxDraw = this.kind === SlimeKind.BigBaga ? 360 : this.isColossal ? 240 : 210;
    return Math.max(GAME_CONFIG.sizeOneSpriteSize, Math.min(maxDraw, rawSize));
  }

  /**
   * Impact radius = size + 20% (drawSize * 0.5 * 1.2).
   * Rock Fellow wall impact size is might * 2.
   */
  getImpactRadius(): number {
    if (this.kind === SlimeKind.Wall && this.isWallForm) {
      const wallDrawSize =
        GAME_CONFIG.sizeOneSpriteSize + (this.wallImpactSize - 1) * GAME_CONFIG.spritePxPerSize;
      return wallDrawSize * GAME_CONFIG.impactRadiusMultiplier;
    }
    return this.getDrawSize() * GAME_CONFIG.impactRadiusMultiplier;
  }

  /** Knockback is directly tied to Might (plus any legacy bonus). */
  getImpactPushVelocity(): number {
    const effectiveMight = Math.max(1, this.might + this.knockbackBonus);
    const distance = effectiveMight * GAME_CONFIG.impactPushDistancePerStat;
    return distance * GAME_CONFIG.slimeKnockbackDamping;
  }

  get summonHeight(): number {
    if (this.summonDropTimer <= 0 || this.carried) return 0;
    const t = Math.min(1, this.summonDropTimer / GAME_CONFIG.summonDropDuration);
    return t * t * GAME_CONFIG.summonDropHeight;
  }

  /** Fire Belle max charge duration = 5s + Might * 2. */
  get fireBelleMaxCharge(): number {
    return GAME_CONFIG.fireBelleBaseChargeSeconds + Math.max(1, this.might) * GAME_CONFIG.fireBelleChargePerMight;
  }

  static resetIdCounter(): void {
    nextSlimeId = 1;
  }

  get effectiveSpeed(): number {
    if (this.isEnemy) {
      const personalityMult =
        this.personality === EnemyPersonality.Lazy
          ? 0.65
          : this.personality === EnemyPersonality.Coward
            ? 1.15
            : this.personality === EnemyPersonality.Hostile
              ? 1.08
              : 1.0;
      return Math.max(24, this.speedStat * GAME_CONFIG.enemySpeedPxPerStat * personalityMult);
    }
    if (this.baseSpeed <= 0 && this.speedBonus <= 0) return 0;
    return Math.max(24, this.baseSpeed + this.speedBonus * 22);
  }

  get effectiveKnockback(): number {
    if (this.isEnemy) {
      // Base Knockback 1 => 225 px/s push; each additional stat adds enemyKnockbackPxPerStat
      return (
        GAME_CONFIG.enemyPushForce +
        (this.knockbackStat - GAME_CONFIG.enemyBaseKnockbackStat) * GAME_CONFIG.enemyKnockbackPxPerStat
      );
    }
    return GAME_CONFIG.ciceroKnockbackStrength + this.knockbackBonus * GAME_CONFIG.friendlyKnockbackPerStat;
  }

  get isKnockedUp(): boolean {
    return this.zHeight > 1;
  }

  getSpriteKey(elapsedTime: number): SpriteKey {
    const fastToggle = Math.floor(elapsedTime * 11) % 2 === 0;

    switch (this.kind) {
      case SlimeKind.Wall:
        // Rock Fellow: second non-wall sprite is pickup sprite; wall form uses barrier sprite
        if (this.carried) return 'wallHurt';
        if (this.isWallForm) return 'wallBarrier';
        return 'wallIdle';
      case SlimeKind.Moat:
        // Puddlio: second non-puddle sprite is pickup sprite; puddle form uses puddle sprite
        if (this.carried) return 'moatSad';
        if (this.isPuddleForm) return 'moatPuddle';
        return 'moatIdle';
      case SlimeKind.Fireball:
        return this.fireAnimTimer > 0 || this.isStunned ? 'fireballFire' : 'fireballIdle';
      case SlimeKind.Flying:
        // Brenard: second sprite is pickup sprite; neutral sprite does not fly
        return this.carried ? 'flyingSpin' : 'flyingIdle';
      case SlimeKind.BigBaga:
        // Big Baga: second sprite is pickup sprite
        return this.carried ? 'bigBagaAlt' : 'bigBagaIdle';
      case SlimeKind.CiceroIV:
        return this.isCharging || (fastToggle && Math.hypot(this.vx, this.vy) > 20)
          ? 'ciceroCharge'
          : 'ciceroIdle';
      case SlimeKind.Pinky:
        // Pinky: second & third sprites alternate during pickup bounce animation
        if (this.carried) {
          return Math.floor(elapsedTime * 7) % 2 === 0 ? 'pinkySplat' : 'pinkyFlyUp';
        }
        if (this.isStunned || this.hurtFlashTimer > 0) return 'pinkySplat';
        if (this.isPinkyBouncing) {
          return Math.abs(this.knockVx) > Math.abs(this.knockVy) ? 'pinkyFlySide' : 'pinkyFlyUp';
        }
        if (this.inThrowArc) {
          return Math.abs(this.vx) > Math.abs(this.vy) ? 'pinkyFlySide' : 'pinkyFlyUp';
        }
        return 'pinkyIdle';
      case SlimeKind.Gray:
        if (this.isStunned) return 'grayShock';
        if (this.personality === EnemyPersonality.Coward) return 'grayShock';
        if (this.personality === EnemyPersonality.Hungry) return 'grayTall';
        if (this.personality === EnemyPersonality.Lazy) return 'grayCalm';
        return 'grayAngry';
    }
  }

  get isStunned(): boolean {
    return this.stunTimer > 0;
  }

  get isCharging(): boolean {
    return this.kind === SlimeKind.CiceroIV && this.chargeTimer > 0;
  }

  canBePickedUp(): boolean {
    return (
      !this.carried &&
      !this.inThrowArc &&
      !this.despawned &&
      this.pickupCooldown <= 0
    );
  }

  syncRadiusFromSize(): void {
    const cfg = SLIME_CONFIGS[this.kind];
    const rawRadius =
      cfg.sizeGrowth <= 0
        ? cfg.radius
        : Math.round((this.getDrawSize() / 1.5) * 0.43);
    const maxCap = this.isColossal ? Math.max(cfg.maxRadius, 82) : cfg.maxRadius;
    this.radius = Math.max(GAME_CONFIG.minVisualRadius, Math.min(maxCap, rawRadius));
    this.hurtboxRadius = this.radius + this.hurtboxPadding;
    this.mass = Math.max(0.6, this.baseMass * (this.radius / this.baseRadius));
  }

  setSize(nextSize: number): void {
    this.setMight(nextSize);
  }

  setMight(nextMight: number): void {
    this.size = Math.max(0, Math.min(this.maxMight, nextMight));
    this.knockbackStat = this.size;
    if (this.size > 0) {
      this.syncRadiusFromSize();
      if (this.kind === SlimeKind.Flying && this.brenardTimer > this.brenardMaxHoldSeconds) {
        this.brenardTimer = this.brenardMaxHoldSeconds;
      }
    }
  }

  applyStun(duration: number): void {
    if (this.stunTimer > 0) return; // Do not stack or refresh stun
    this.stunTimer = duration;
    this.vx = 0;
    this.vy = 0;
    this.chargeTimer = 0;
  }

  applyKnockback(ivx: number, ivy: number): void {
    this.knockVx += ivx;
    this.knockVy += ivy;
  }

  knockUp(velocity: number): void {
    if (this.carried || this.inThrowArc) return;
    if (this.zHeight <= 2) {
      this.vz = Math.max(this.vz, velocity);
      this.vx = 0;
      this.vy = 0;
    }
  }

  applyGrowth(baseSizeGain: number, globalGrowthMult = 1): number {
    const beforeRadius = this.radius;
    const beforeSize = this.size;
    const gainSizes = Math.max(1, Math.round(baseSizeGain * this.growthMultiplier * globalGrowthMult));
    this.setSize(this.size + gainSizes);
    if (this.size > beforeSize) {
      this.growthCount += 1;
    }
    return this.radius - beforeRadius;
  }

  throwToward(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    maxAimDistance = GAME_CONFIG.maxDropDistance,
  ): void {
    this.carried = false;
    this.x = startX;
    this.y = startY;
    this.vx = 0;
    this.vy = 0;
    this.knockVx = 0;
    this.knockVy = 0;
    this.chargeTimer = 0;
    this.chargeTargetId = null;
    this.isWallForm = false;
    this.isPuddleForm = false;
    this.isJumpingFromAI = false;
    this.summonDropTimer = 0;
    if (this.isFireBelle) {
      this.pendingFireBelleCharge = this.fireBelleCharge;
    } else {
      this.pendingFireBelleCharge = 0;
    }
    this.fireBelleCharge = 0;
    this.zHeight = 0;
    this.vz = 0;
    this.pickupCooldown = GAME_CONFIG.pickupCooldownAfterDrop;

    const dx = targetX - startX;
    const dy = targetY - startY;
    const dist = Math.hypot(dx, dy);
    this.lastThrowRatio = maxAimDistance > 0 ? Math.min(1, dist / maxAimDistance) : 0;
    this.wasThrownNear = this.lastThrowRatio < 0.5;

    // Rock Fellow orients perpendicular to throw direction (left/right => vertical wall)
    if (this.kind === SlimeKind.Wall && dist >= 4) {
      this.wallOrientation = Math.abs(dx) >= Math.abs(dy) ? 'vertical' : 'horizontal';
    }

    if (this.kind === SlimeKind.Pinky && dist >= 8) {
      const nx = dx / dist;
      const ny = dy / dist;
      this.isPinkyBouncing = true;
      this.inThrowArc = false;
      this.isProjectile = true;
      this.deployed = true;
      this.bouncesRemaining = this.pinkyMaxBounces;
      this.flightTimeRemaining = GAME_CONFIG.pinkyMaxFlightTime;
      this.knockVx = nx * GAME_CONFIG.pinkyThrowSpeed;
      this.knockVy = ny * GAME_CONFIG.pinkyThrowSpeed;
      this.pinkyBounceFlipX = this.knockVx < 0;
      this.pinkyBounceFlipY = this.knockVy < 0;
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

  updateMotion(dt: number): boolean {
    this.landedFromJump = false;
    if (this.pickupCooldown > 0) this.pickupCooldown = Math.max(0, this.pickupCooldown - dt);
    if (this.abilityCooldown > 0) this.abilityCooldown = Math.max(0, this.abilityCooldown - dt);
    if (this.bumpCooldown > 0) this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
    if (this.shrinkCooldown > 0) this.shrinkCooldown = Math.max(0, this.shrinkCooldown - dt);
    if (this.geyserCooldown > 0) this.geyserCooldown = Math.max(0, this.geyserCooldown - dt);
    if (this.stunTimer > 0) this.stunTimer = Math.max(0, this.stunTimer - dt);
    if (this.hurtFlashTimer > 0) this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);
    if (this.fireAnimTimer > 0) this.fireAnimTimer = Math.max(0, this.fireAnimTimer - dt);
    if (this.summonDropTimer > 0) {
      this.summonDropTimer = this.carried ? 0 : Math.max(0, this.summonDropTimer - dt);
    }

    // Brenard carry countdown / idle recharge (5s + Might)
    if (this.kind === SlimeKind.Flying) {
      const maxHold = this.brenardMaxHoldSeconds;
      if (this.carried) {
        this.brenardTimer = Math.max(0, this.brenardTimer - dt);
      } else {
        this.brenardTimer = Math.min(
          maxHold,
          this.brenardTimer + dt * GAME_CONFIG.brenardRechargeRate,
        );
      }
    }

    if (this.carried) {
      this.visualHeight = 0;
      this.zHeight = 0;
      this.vz = 0;
      return false;
    }

    // Knock-up / jump vertical gravity arc (stays at exact same X/Y)
    if (this.zHeight > 0 || this.vz > 0) {
      this.zHeight += this.vz * dt;
      this.vz -= GAME_CONFIG.knockUpGravity * dt;
      if (this.zHeight <= 0) {
        this.zHeight = 0;
        this.vz = 0;
        if (this.isJumpingFromAI) {
          this.isJumpingFromAI = false;
          this.landedFromJump = true;
        }
      }
    }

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

    if (this.isPinkyBouncing) {
      this.flightTimeRemaining -= dt;
      this.x += this.knockVx * dt;
      this.y += this.knockVy * dt;

      if (Math.abs(this.knockVx) >= Math.abs(this.knockVy)) {
        if (Math.abs(this.knockVx) > 10) this.pinkyBounceFlipX = this.knockVx < 0;
      } else {
        if (Math.abs(this.knockVy) > 10) this.pinkyBounceFlipY = this.knockVy < 0;
      }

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

    const moveScale = this.isStunned || this.isKnockedUp ? 0 : this.speedMultiplier;
    if (this.kind === SlimeKind.CiceroIV && Math.abs(this.vx) > 5) {
      this.facingLeft = this.vx < 0;
    }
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
