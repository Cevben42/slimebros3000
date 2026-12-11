import { GAME_CONFIG } from './config';
import { Player } from './Player';
import { Slime } from './Slime';
import { FireballProjectile, SlimeKind } from './types';

let nextFireballId = 1;

export interface SlimeBehaviorContext {
  player: Player;
  slimes: Slime[];
  setWallBarrier: (x: number, y: number, sourceSlimeId: string, radius: number) => void;
  setMoatPuddle: (x: number, y: number, sourceSlimeId: string) => void;
  spawnFireball: (projectile: FireballProjectile) => void;
  notify: (message: string) => void;
}

export function resetFireballIdCounter(): void {
  nextFireballId = 1;
}

/**
 * Invoked when a friendly slime is dropped or thrown and finishes deploying into the world.
 */
export function onSlimeDeploy(slime: Slime, ctx: SlimeBehaviorContext): void {
  switch (slime.kind) {
    case SlimeKind.Wall: {
      // Spawn one grayscale copy acting as a physical barrier (replaces previous barrier)
      const barrierRadius = Math.max(GAME_CONFIG.wallBarrierRadius, slime.radius + 10);
      ctx.setWallBarrier(slime.x, slime.y, slime.id, barrierRadius);
      // Nudge the living Wall Slime gently aside so both are easy to see and interact with
      const offsetAngle = Math.atan2(ctx.player.y - slime.y, ctx.player.x - slime.x);
      const sep = barrierRadius + slime.radius + 4;
      slime.x += Math.cos(offsetAngle) * sep;
      slime.y += Math.sin(offsetAngle) * sep;
      ctx.notify('Wall Slime created a grayscale barrier copy.');
      break;
    }

    case SlimeKind.Moat: {
      ctx.setMoatPuddle(slime.x, slime.y, slime.id);
      ctx.notify('Moat Slime created a slowing puddle.');
      break;
    }

    case SlimeKind.Fireball: {
      slime.abilityCooldown = 0.4;
      ctx.notify('Fireball Slime deployed — watching for enemy slimes.');
      break;
    }

    case SlimeKind.Flying: {
      ctx.player.activateFlight();
      slime.abilityCooldown = GAME_CONFIG.flyingTouchRefreshCooldown;
      ctx.notify(
        ctx.player.isHoldingCurnocopia
          ? `Flying active for ${GAME_CONFIG.flyingDuration.toFixed(1)}s!`
          : `Flight buff ready (${GAME_CONFIG.flyingDuration.toFixed(1)}s) — pick up Curnocopia to fly over obstacles.`,
      );
      break;
    }

    case SlimeKind.BigBaga: {
      ctx.notify('Big Baga deployed — feed Lime or Cherries for huge growth.');
      break;
    }

    case SlimeKind.CiceroIV: {
      slime.abilityCooldown = 0.8;
      ctx.notify('Cicero IV deployed — following player.');
      break;
    }

    case SlimeKind.Pinky: {
      ctx.notify('Pinky deployed — throw at slimes to bounce!');
      break;
    }

    case SlimeKind.Gray:
      break;
  }
}

/**
 * Per-frame behavior tick for deployed friendly slimes.
 * Gray Slime enemy AI is handled separately in EnemyAI.ts.
 */
export function updateFriendlySlime(dt: number, slime: Slime, ctx: SlimeBehaviorContext): void {
  if (slime.isEnemy || slime.carried || slime.inThrowArc || slime.isPinkyBouncing || !slime.deployed) {
    return;
  }

  if (slime.isStunned) {
    slime.vx = 0;
    slime.vy = 0;
    return;
  }

  switch (slime.kind) {
    case SlimeKind.Fireball:
      updateFireballSlime(slime, ctx);
      break;
    case SlimeKind.Flying:
      updateFlyingSlime(slime, ctx);
      break;
    case SlimeKind.CiceroIV:
      updateCiceroIV(dt, slime, ctx);
      break;
    default:
      slime.vx = 0;
      slime.vy = 0;
      break;
  }
}

function findNearestEnemy(fromX: number, fromY: number, maxRange: number, slimes: Slime[]): Slime | null {
  let closest: Slime | null = null;
  let bestDistSq = maxRange * maxRange;
  for (const s of slimes) {
    if (!s.isEnemy) continue;
    const dx = s.x - fromX;
    const dy = s.y - fromY;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      closest = s;
    }
  }
  return closest;
}

function updateFireballSlime(slime: Slime, ctx: SlimeBehaviorContext): void {
  slime.vx = 0;
  slime.vy = 0;
  if (slime.abilityCooldown > 0) return;

  const target = findNearestEnemy(slime.x, slime.y, GAME_CONFIG.fireballRange, ctx.slimes);
  if (!target) return;

  const dx = target.x - slime.x;
  const dy = target.y - slime.y;
  const dist = Math.hypot(dx, dy) || 1;

  ctx.spawnFireball({
    id: `fb_${nextFireballId++}`,
    x: slime.x + (dx / dist) * (slime.radius + GAME_CONFIG.fireballRadius + 2),
    y: slime.y + (dy / dist) * (slime.radius + GAME_CONFIG.fireballRadius + 2),
    radius: GAME_CONFIG.fireballRadius,
    vx: (dx / dist) * GAME_CONFIG.fireballSpeed,
    vy: (dy / dist) * GAME_CONFIG.fireballSpeed,
    traveled: 0,
    maxDistance: GAME_CONFIG.fireballMaxDistance,
    stunRadius: GAME_CONFIG.fireballStunRadius,
    stunDuration: GAME_CONFIG.fireballStunDuration,
    sourceSlimeId: slime.id,
    alive: true,
  });

  slime.abilityCooldown = GAME_CONFIG.fireballCooldown;
}

function updateFlyingSlime(slime: Slime, ctx: SlimeBehaviorContext): void {
  slime.vx = 0;
  slime.vy = 0;
  // Also refresh/activate flight when the player walks next to a deployed Flying Slime while carrying Curnocopia
  if (!ctx.player.isHoldingCurnocopia || slime.abilityCooldown > 0) return;

  const dist = Math.hypot(ctx.player.x - slime.x, ctx.player.y - slime.y);
  if (dist <= ctx.player.radius + slime.radius + 18) {
    ctx.player.activateFlight();
    slime.abilityCooldown = GAME_CONFIG.flyingTouchRefreshCooldown;
    ctx.notify(`Flying Slime lifted you for ${GAME_CONFIG.flyingDuration.toFixed(1)}s!`);
  }
}

function updateCiceroIV(dt: number, slime: Slime, ctx: SlimeBehaviorContext): void {
  // Continue active charge
  if (slime.chargeTimer > 0) {
    slime.chargeTimer = Math.max(0, slime.chargeTimer - dt);
    slime.vx = slime.chargeDirX * GAME_CONFIG.ciceroChargeSpeed;
    slime.vy = slime.chargeDirY * GAME_CONFIG.ciceroChargeSpeed;
    if (slime.chargeTimer === 0) {
      slime.chargeHitIds.clear();
    }
    return;
  }

  // Initiate charge if cooldown ready and an enemy is nearby
  if (slime.abilityCooldown <= 0) {
    const enemy = findNearestEnemy(slime.x, slime.y, GAME_CONFIG.ciceroDetectRange, ctx.slimes);
    if (enemy) {
      const dx = enemy.x - slime.x;
      const dy = enemy.y - slime.y;
      const dist = Math.hypot(dx, dy) || 1;
      slime.chargeDirX = dx / dist;
      slime.chargeDirY = dy / dist;
      slime.chargeTimer = GAME_CONFIG.ciceroChargeDuration;
      slime.chargeHitIds.clear();
      slime.abilityCooldown = GAME_CONFIG.ciceroChargeCooldown;
      slime.vx = slime.chargeDirX * GAME_CONFIG.ciceroChargeSpeed;
      slime.vy = slime.chargeDirY * GAME_CONFIG.ciceroChargeSpeed;
      return;
    }
  }

  // Default behavior: actively follow the player
  const dx = ctx.player.x - slime.x;
  const dy = ctx.player.y - slime.y;
  const dist = Math.hypot(dx, dy);

  if (dist > GAME_CONFIG.ciceroFollowDistance) {
    const nx = dx / dist;
    const ny = dy / dist;
    slime.vx = nx * slime.baseSpeed;
    slime.vy = ny * slime.baseSpeed;
  } else if (dist > GAME_CONFIG.ciceroFollowStopDistance) {
    const factor =
      (dist - GAME_CONFIG.ciceroFollowStopDistance) /
      (GAME_CONFIG.ciceroFollowDistance - GAME_CONFIG.ciceroFollowStopDistance);
    slime.vx = (dx / dist) * slime.baseSpeed * factor;
    slime.vy = (dy / dist) * slime.baseSpeed * factor;
  } else {
    slime.vx = 0;
    slime.vy = 0;
  }
}
