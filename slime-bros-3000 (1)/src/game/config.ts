import { MapId, PlayableMapId, SlimeKind } from './types';

export interface SlimeConfig {
  kind: SlimeKind;
  displayName: string;
  isEnemy: boolean;
  baseSize: number;
  sizeGrowth: number; // Controls sprite visual scaling per Size change (0 = fixed sprite size!)
  baseSpriteSize: number; // Base drawn sprite dimension in px
  radius: number;
  hurtboxPadding: number;
  maxRadius: number;
  speed: number;
  mass: number;
  growthMultiplier: number;
  fallbackColor: string;
  badgeColor: string;
  shortHint: string;
}

export const MAP_OPTIONS: Array<{ id: MapId; label: string; description: string }> = [
  { id: MapId.Random, label: 'Random', description: 'Randomly picks River, Plains, Islands, or Geyser Land' },
  { id: MapId.River, label: 'River', description: 'Branching blue river across the middle slows entities' },
  { id: MapId.Plains, label: 'Plains', description: 'Flat green grass swaying in the wind' },
  { id: MapId.Islands, label: 'Islands', description: 'Central & outer islands linked by brown bridges over ocean' },
  { id: MapId.GeyserLand, label: 'Geyser Land', description: 'Gray land with slowing hot springs & knock-up geysers' },
];

export const PLAYABLE_MAPS: PlayableMapId[] = [
  MapId.River,
  MapId.Plains,
  MapId.Islands,
  MapId.GeyserLand,
];

export const GAME_CONFIG = {
  // Exact 32x22 tile grid of 64px tiles (standard arena)
  worldWidth: 2048,
  worldHeight: 1408,
  // Compact Slimiopedia practice arena (16x12 tiles)
  practiceWidth: 1024,
  practiceHeight: 768,
  gridSize: 64,

  // Lobby rules
  lobbyMaxPlayers: 6,
  lobbyWaitDurationSeconds: 30,

  // Timed arena spawns
  foodSpawnIntervalSeconds: 10, // Watermelon or Lime every ~10s at base
  wallSpawnIntervalSeconds: 20, // Pickupable construction wall every 20s

  // Geyser knock-up physics (shared z-height arc for all entities)
  knockUpGravity: 540,
  geyserKnockUpVelocity: 270,
  geyserStunDuration: 2.2,
  geyserCooldown: 2.6,

  // Debug circular hitbox/hurtbox styling
  hitboxFriendlyColor: '#2563eb',
  hitboxEnemyColor: '#dc2626',
  hurtboxColor: '#a855f7',
  hitboxDash: [6, 4] as [number, number],
  hurtboxDash: [2, 4] as [number, number],
  hitboxLineWidth: 2,

  // Size <-> radius & sprite dimension conversion (all sprites scaled 1.5x for clarity)
  // Player default Size 4 => 84px sprite; normal Size 1 => half of player (42px).
  playerBaseSize: 4,
  playerSpriteSize: 84,
  sizeOneSpriteSize: 42,
  spritePxPerSize: 14, // Exact: Size 1 = 42px, Size 4 = 84px
  radiusPerSize: 4.0,
  minVisualRadius: 12,
  maxSlimeSize: 10,
  maxMight: 10,
  bigBagaMaxMight: 30,

  // Global Impact mechanic (radius = size + 20%, push distance scales with Might)
  impactRadiusMultiplier: 0.6, // radius = drawSize * 0.5 * 1.2 (diameter = 1.2 * drawSize = size + 20%)
  // Pickup area around the player = size + 10% (radius = drawSize * 0.5 * 1.1)
  pickupRadiusMultiplier: 0.55,
  impactPushDistancePerStat: 56, // px pushed per Might point
  curnocopiaImpactPushDistance: 84,
  stoneImpactPushDistance: 68,
  impactStunDuration: 1.5,
  impactWallDamage: 1,
  impactRadiusExtra: 18,
  impactColor: '#ffffff', // Neutral impact color
  impactFriendlyColor: '#22c55e', // Friendly impact color (green)
  impactHostileColor: '#ef4444', // Hostile impact color (red)
  impactNeutralColor: '#ffffff', // Neutral impact color (white)
  defaultImpactStrength: 240,
  pinkyImpactStrength: 210,

  // Sky-drop summon animation
  summonDropDuration: 0.42,
  summonDropHeight: 210,

  // Base Gray Slime Stats: Might 1, Speed 3
  enemyBaseSize: 1,
  enemyBaseSpeedStat: 3,
  enemyBaseKnockbackStat: 1,
  enemySpeedPxPerStat: 28, // Speed 3 => 84 px/s
  enemyKnockbackPxPerStat: 65,
  enemyStatChancePerBuff: 0.25,
  enemyHoldMaxSeconds: 2.0,
  enemyJumpVelocity: 230,
  enemyJumpMinCooldown: 6.5,
  enemyJumpMaxCooldown: 13.0,

  // Wave-based enemy spawning
  waveIntervalSeconds: 30,
  waveBaseStartCount: 3,
  waveIncrementPerWave: 2,
  waveAnnouncementDuration: 3.6,
  spawnClearanceFromPlayer: 185,
  spawnClearanceFromFriendly: 110,
  spawnClearanceFromCurnocopia: 230,

  // Curnocopia health & enemy damage
  curnocopiaMaxHealth: 100,
  curnocopiaBaseDamagePerEnemy: 5,
  curnocopiaDamageCooldown: 1.4,
  curnocopiaDamagedThresholdRatio: 0.55,

  // Friendly slime population protection
  friendlyProtectedStunDuration: 5.0,
  friendlyShrinkCooldown: 1.35,

  // Player parameters
  playerRadius: 24,
  playerHurtboxPadding: 4,
  playerSpeed: 235,
  playerSpeedPerStat: 28,
  minPlayerSpeed: 105,
  playerMass: 1.0,
  playerKnockbackDamping: 7.5,
  playerBaseStunDuration: 2.0,
  playerStunReductionPerStack: 0.45,
  minPlayerStunDuration: 0.35,
  pickupRadius: 72,
  maxDropDistance: 220,
  maxThrowDistance: 270,
  pointerMoveStopDist: 10,

  // Throwing & drop speeds
  itemThrowSpeed: 540,
  slimeThrowSpeed: 560,
  pinkyThrowSpeed: 1080,
  pickupCooldownAfterDrop: 0.45,
  forcedDropImpulseThreshold: 145,
  forcedDropPushSpeed: 260,
  forcedDropCurnocopiaSpeed: 240,
  forcedDropGraceCooldown: 1.1,

  // Enemy contact
  enemyPushForce: 225,
  enemyContactBumpCooldown: 0.45,
  enemyAvoidanceLookAhead: 82,

  // Wall Slime barrier & ground Impact physics
  wallBarrierRadius: 50,
  wallBarrierSqueezeSpeed: 10,
  wallBarrierEnemyDrag: 0.08,
  wallImpactRadiusPadding: 34,
  wallImpactStrength: 260,
  curnocopiaImpactRadius: 112,
  curnocopiaImpactStrength: 280,
  stoneImpactRadius: 88,
  stoneImpactStrength: 220,

  // Moat Slime puddle
  moatPuddleRadius: 122,
  moatSpeedMultiplier: 0.34,

  // Fire Belle — Fireall (constant Size 1; charge = 5s + might * 2; radius grows with charge time)
  fireBelleBaseChargeSeconds: 5.0,
  fireBelleChargePerMight: 2.0,
  fireBelleMaxChargeSecondsPerSize: 5.0,
  fireBelleFormulaPxScale: 14,
  fireBelleRadiusPxPerSecond: 22,
  fireBelleFixedSpriteSize: 42, // Permanently half of player (Size 1 sprite size, 1.5x scale)
  fireBelleExplosionDuration: 0.55,
  fireBelleExplosionKnockback: 460,
  fireBelleExplosionStunDuration: 3.5,

  // Passive Fire Belle projectile (legacy constants kept for compatibility)
  fireballRange: 380,
  fireballCooldown: 2.2,
  fireballSpeed: 390,
  fireballRadius: 14,
  fireballStunRadius: 86,
  fireballStunDuration: 2.4,
  fireballMaxDistance: 460,
  stunPulseVisualDuration: 0.45,

  // Brenard (Flying Slime) flight time = 5 + might
  flyingDuration: 7.5,
  flyingTouchRefreshCooldown: 1.5,
  flyingSpeedMultiplier: 1.45,
  brenardBaseHoldSeconds: 5.0,
  brenardMaxHoldSeconds: 5.0,
  brenardRechargeRate: 0.8,

  // Cicero IV
  ciceroFollowDistance: 72,
  ciceroFollowStopDistance: 50,
  ciceroDetectRange: 310,
  ciceroChargeCooldown: 2.6,
  ciceroChargeSpeed: 470,
  ciceroChargeDuration: 0.55,
  ciceroKnockbackStrength: 360,
  friendlyKnockbackPerStat: 55,

  // Pinky projectile bouncing (bounces = floor(5 + might * 1.5), very fast)
  pinkyMaxBounces: 5,
  pinkyBounceSpeedRetention: 0.98,
  pinkyMinBounceSpeed: 180,
  pinkyGroundFriction: 0.14,
  pinkyMaxFlightTime: 6.0,

  // Standard drag
  slimeKnockbackDamping: 6.0,
  reactionPairCooldown: 0.4,

  // Item radii, non-slime wall HP, Curnocopia heals, and Might delta values
  curnocopiaRadius: 44,
  curnocopiaSpriteScale: 3.675, // 2.45 * 1.5
  watermelonCurnocopiaHeal: 15,
  limeCurnocopiaHeal: 5,
  foodCurnocopiaHeal: 10,
  wallMaxHealth: 5,
  sigilRadius: 21,
  stoneRadius: 28,
  limeRadius: 16,
  watermelonRadius: 21,
  limeSizeDelta: -1,
  watermelonSizeGain: 1,
};

export const SLIME_CONFIGS: Record<SlimeKind, SlimeConfig> = {
  [SlimeKind.Wall]: {
    kind: SlimeKind.Wall,
    displayName: 'Rock Fellow',
    isEnemy: false,
    baseSize: 3,
    sizeGrowth: 1.0,
    baseSpriteSize: 70,
    radius: 20,
    hurtboxPadding: 4,
    maxRadius: 64,
    speed: 0,
    mass: 1.8,
    growthMultiplier: 1.0,
    fallbackColor: '#a47551',
    badgeColor: '#92400e',
    shortHint: 'Throw FAR (≥50% range) to become a wall (Size = Might × 2); both throws trigger Impact',
  },
  [SlimeKind.Moat]: {
    kind: SlimeKind.Moat,
    displayName: 'Puddlio',
    isEnemy: false,
    baseSize: 3,
    sizeGrowth: 1.0,
    baseSpriteSize: 70,
    radius: 20,
    hurtboxPadding: 4,
    maxRadius: 62,
    speed: 0,
    mass: 1.2,
    growthMultiplier: 1.0,
    fallbackColor: '#4a8be0',
    badgeColor: '#2563eb',
    shortHint: 'Throw NEAR (<50% range) for puddle (Size = Might × 3, no impact)',
  },
  [SlimeKind.Fireball]: {
    kind: SlimeKind.Fireball,
    displayName: 'Fire Belle',
    isEnemy: false,
    baseSize: 3,
    sizeGrowth: 0, // Constant Size 1; Might still changes!
    baseSpriteSize: 42,
    radius: 12,
    hurtboxPadding: 4,
    maxRadius: 48,
    speed: 0,
    mass: 1.2,
    growthMultiplier: 1.0,
    fallbackColor: '#f59e0b',
    badgeColor: '#ea580c',
    shortHint: 'Constant Size 1 — charge 5s + Might×2; max charge stuns everything around you',
  },
  [SlimeKind.Flying]: {
    kind: SlimeKind.Flying,
    displayName: 'Brenard',
    isEnemy: false,
    baseSize: 3,
    sizeGrowth: 0.5, // Size = Might / 2 (min 1)
    baseSpriteSize: 49,
    radius: 14,
    hurtboxPadding: 4,
    maxRadius: 58,
    speed: 0,
    mass: 0.9,
    growthMultiplier: 1.0,
    fallbackColor: '#a855a8',
    badgeColor: '#7e22ce',
    shortHint: 'Flight = 5s + Might; Size = Might/2; fly faster & carry 1 extra item/slime',
  },
  [SlimeKind.BigBaga]: {
    kind: SlimeKind.BigBaga,
    displayName: 'Big Baga',
    isEnemy: false,
    baseSize: 5,
    sizeGrowth: 1.5, // Size = Might * 1.5
    baseSpriteSize: 133,
    radius: 34,
    hurtboxPadding: 6,
    maxRadius: 112,
    speed: 0,
    mass: 3.4,
    growthMultiplier: 1.0,
    fallbackColor: '#22c55e',
    badgeColor: '#15803d',
    shortHint: 'Gluttony — gains +1 Might from BOTH Watermelon and Lime (max 30 Might)',
  },
  [SlimeKind.CiceroIV]: {
    kind: SlimeKind.CiceroIV,
    displayName: 'Julius IV',
    isEnemy: false,
    baseSize: 3,
    sizeGrowth: 1.0,
    baseSpriteSize: 70,
    radius: 20,
    hurtboxPadding: 4,
    maxRadius: 60,
    speed: 190,
    mass: 1.35,
    growthMultiplier: 1.0,
    fallbackColor: '#b91c1c',
    badgeColor: '#991b1b',
    shortHint: 'Impact on pickup; dashes to nearby Gray Slimes with a red line',
  },
  [SlimeKind.Pinky]: {
    kind: SlimeKind.Pinky,
    displayName: 'Pinky',
    isEnemy: false,
    baseSize: 3,
    sizeGrowth: 0, // Constant Size 1; Might still changes!
    baseSpriteSize: 42,
    radius: 12,
    hurtboxPadding: 4,
    maxRadius: 46,
    speed: 0,
    mass: 0.85,
    growthMultiplier: 1.0,
    fallbackColor: '#ec4899',
    badgeColor: '#db2777',
    shortHint: 'Super fast ricochet (floor(5 + Might×1.5) bounces) triggering Impact each bounce',
  },
  [SlimeKind.Gray]: {
    kind: SlimeKind.Gray,
    displayName: 'Gray Slime',
    isEnemy: true,
    baseSize: 1,
    sizeGrowth: 1.0,
    baseSpriteSize: 42,
    radius: 12,
    hurtboxPadding: 4,
    maxRadius: 96,
    speed: GAME_CONFIG.enemyBaseSpeedStat * GAME_CONFIG.enemySpeedPxPerStat,
    mass: 1.15,
    growthMultiplier: 1.0,
    fallbackColor: '#52525b',
    badgeColor: '#3f3f46',
    shortHint: 'Gray Slime — base Might 1, Speed 3 (triggers neutral Impact when thrown)',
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

export const ALL_SLIME_KINDS: SlimeKind[] = [...FRIENDLY_SLIME_KINDS, SlimeKind.Gray];

export function resolveMapId(selected: MapId, rng: () => number = Math.random): PlayableMapId {
  if (selected !== MapId.Random) return selected;
  return PLAYABLE_MAPS[Math.floor(rng() * PLAYABLE_MAPS.length)];
}

export function getFireBelleMaxCharge(currentMight: number): number {
  return GAME_CONFIG.fireBelleBaseChargeSeconds + Math.max(1, currentMight) * GAME_CONFIG.fireBelleChargePerMight;
}

export function getFireBelleExplosionRadiusPx(baseImpactRadius: number, chargeDuration: number): number {
  return Math.max(baseImpactRadius, baseImpactRadius + Math.max(0, chargeDuration) * GAME_CONFIG.fireBelleRadiusPxPerSecond);
}

export function getFireBelleExplosionFormulaRadius(currentMight: number, chargeDuration: number): number {
  const base = Math.max(1, currentMight) * 0.5;
  return base + Math.max(0, chargeDuration) * 0.85;
}
