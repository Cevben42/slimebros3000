import { SlimeKind } from './types';

export interface SlimeConfig {
  kind: SlimeKind;
  displayName: string;
  isEnemy: boolean;
  radius: number;
  maxRadius: number;
  speed: number;
  mass: number;
  growthMultiplier: number;
  fallbackColor: string;
  badgeColor: string;
  shortHint: string;
}

export const GAME_CONFIG = {
  // Finite world bounds
  worldWidth: 2000,
  worldHeight: 1400,
  gridSize: 64,

  // Debug circular hitbox styling (always visible per spec)
  hitboxFriendlyColor: '#2563eb',
  hitboxEnemyColor: '#dc2626',
  hitboxDash: [6, 4] as [number, number],
  hitboxLineWidth: 2,

  // Player parameters
  playerRadius: 24,
  playerSpeed: 235,
  playerMass: 1.0,
  playerKnockbackDamping: 7.5,
  pickupRadius: 72,
  maxDropDistance: 220,
  maxThrowDistance: 270,
  pointerMoveStopDist: 10,

  // Throwing & drop speeds
  itemThrowSpeed: 540,
  slimeThrowSpeed: 560,
  pinkyThrowSpeed: 640,
  pickupCooldownAfterDrop: 0.45,
  forcedDropImpulseThreshold: 145,
  forcedDropPushSpeed: 260,
  forcedDropCurnocopiaSpeed: 240,
  forcedDropGraceCooldown: 1.1,

  // Enemy slime behavior
  enemyPushForce: 290,
  enemyContactBumpCooldown: 0.45,
  enemyMaxCount: 7,
  enemyAvoidanceLookAhead: 82,

  // Wall Slime barrier
  wallBarrierRadius: 42,
  wallBarrierSqueezeSpeed: 10, // extremely slow squeeze-through for enemies
  wallBarrierEnemyDrag: 0.08,

  // Moat Slime puddle
  moatPuddleRadius: 118,
  moatSpeedMultiplier: 0.34,

  // Fireball Slime
  fireballRange: 380,
  fireballCooldown: 2.2,
  fireballSpeed: 390,
  fireballRadius: 14,
  fireballStunRadius: 86,
  fireballStunDuration: 2.4,
  fireballMaxDistance: 460,
  stunPulseVisualDuration: 0.45,

  // Flying Slime
  flyingDuration: 7.5,
  flyingTouchRefreshCooldown: 1.5,

  // Cicero IV
  ciceroFollowDistance: 72,
  ciceroFollowStopDistance: 50,
  ciceroDetectRange: 300,
  ciceroChargeCooldown: 2.6,
  ciceroChargeSpeed: 470,
  ciceroChargeDuration: 0.55,
  ciceroKnockbackStrength: 360,
  ciceroChargeHitCooldown: 0.5,

  // Pinky projectile bouncing
  pinkyMaxBounces: 10,
  pinkyBounceSpeedRetention: 0.96,
  pinkyMinBounceSpeed: 150,
  pinkyGroundFriction: 0.22,
  pinkyMaxFlightTime: 4.5,

  // Standard slime ground drag & knockback decay
  slimeKnockbackDamping: 6.0,
  reactionPairCooldown: 0.4,

  // Item radii and growth values
  curnocopiaRadius: 24,
  sigilRadius: 21,
  stoneRadius: 28,
  obstacleRadius: 34,
  limeRadius: 16,
  cherriesRadius: 18,
  limeGrowthBase: 6,
  cherriesGrowthBase: 12,
};

export const SLIME_CONFIGS: Record<SlimeKind, SlimeConfig> = {
  [SlimeKind.Wall]: {
    kind: SlimeKind.Wall,
    displayName: 'Wall Slime',
    isEnemy: false,
    radius: 26,
    maxRadius: 56,
    speed: 0,
    mass: 1.8,
    growthMultiplier: 1.0,
    fallbackColor: '#6d7b87',
    badgeColor: '#475569',
    shortHint: 'Drop to spawn 1 grayscale barrier copy (replaces previous)',
  },
  [SlimeKind.Moat]: {
    kind: SlimeKind.Moat,
    displayName: 'Moat Slime',
    isEnemy: false,
    radius: 25,
    maxRadius: 54,
    speed: 0,
    mass: 1.2,
    growthMultiplier: 1.0,
    fallbackColor: '#4a8be0',
    badgeColor: '#2563eb',
    shortHint: 'Drop to create 1 slowing puddle (replaces previous)',
  },
  [SlimeKind.Fireball]: {
    kind: SlimeKind.Fireball,
    displayName: 'Fireball Slime',
    isEnemy: false,
    radius: 25,
    maxRadius: 54,
    speed: 0,
    mass: 1.2,
    growthMultiplier: 1.0,
    fallbackColor: '#cc0e18',
    badgeColor: '#b91c1c',
    shortHint: 'Shoots AoE stun fireballs at nearby enemies (no damage)',
  },
  [SlimeKind.Flying]: {
    kind: SlimeKind.Flying,
    displayName: 'Flying Slime',
    isEnemy: false,
    radius: 23,
    maxRadius: 48,
    speed: 0,
    mass: 0.9,
    growthMultiplier: 1.0,
    fallbackColor: '#6dc0ec',
    badgeColor: '#0284c7',
    shortHint: 'Drop or touch with Curnocopia to fly over obstacles',
  },
  [SlimeKind.BigBaga]: {
    kind: SlimeKind.BigBaga,
    displayName: 'Big Baga',
    isEnemy: false,
    radius: 36,
    maxRadius: 118,
    speed: 0,
    mass: 3.4,
    growthMultiplier: 2.6,
    fallbackColor: '#6f4c32',
    badgeColor: '#78350f',
    shortHint: 'Massive hitbox growth ratio — feed Lime or Cherries',
  },
  [SlimeKind.CiceroIV]: {
    kind: SlimeKind.CiceroIV,
    displayName: 'Cicero IV',
    isEnemy: false,
    radius: 24,
    maxRadius: 52,
    speed: 190,
    mass: 1.35,
    growthMultiplier: 1.0,
    fallbackColor: '#b86852',
    badgeColor: '#9a3412',
    shortHint: 'Follows you and charges nearby enemies with knockback',
  },
  [SlimeKind.Pinky]: {
    kind: SlimeKind.Pinky,
    displayName: 'Pinky',
    isEnemy: false,
    radius: 19,
    maxRadius: 42,
    speed: 0,
    mass: 0.85,
    growthMultiplier: 1.0,
    fallbackColor: '#f51ee6',
    badgeColor: '#c026d3',
    shortHint: 'Throw as a bouncing projectile between slimes',
  },
  [SlimeKind.Gray]: {
    kind: SlimeKind.Gray,
    displayName: 'Gray Slime',
    isEnemy: true,
    radius: 23,
    maxRadius: 52,
    speed: 96,
    mass: 1.15,
    growthMultiplier: 1.0,
    fallbackColor: '#8d8f86',
    badgeColor: '#52525b',
    shortHint: 'Enemy — pursues Curnocopia and pushes player',
  },
};

export const FRIENDLY_SLIME_KINDS: SlimeKind[] = [
  SlimeKind.Wall,
  SlimeKind.Moat,
  SlimeKind.Fireball,
  SlimeKind.Flying,
  SlimeKind.BigBaga,
  SlimeKind.CiceroIV,
  SlimeKind.Pinky,
];
