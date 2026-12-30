import { GAME_CONFIG } from './config';
import { Player } from './Player';
import { Slime } from './Slime';
import { FireballProjectile, ImpactTeam, SlimeKind } from './types';

export interface SlimeBehaviorContext {
  player: Player;
  slimes: Slime[];
  curnocopiaPos?: { x: number; y: number };
  protectiveInstinctActive?: boolean;
  disorganizedTimer?: number;
  friendlySpeedMult?: number;
  setWallBarrier: (x: number, y: number, sourceSlimeId: string, radius: number) => void;
  setMoatPuddle: (x: number, y: number, sourceSlimeId: string) => void;
  spawnFireball: (projectile: FireballProjectile) => void;
  triggerImpact: (x: number, y: number, radius: number, strength: number, team: ImpactTeam, sourceSlimeId?: string) => void;
  notify: (message: string) => void;
}

export function resetFireballIdCounter(): void {
  // Fire Belle no longer shoots passive fireball projectiles.
}

export function onSlimeDeploy(slime: Slime, ctx: SlimeBehaviorContext): void {
  switch (slime.kind) {
    case SlimeKind.Wall: {
      // Rock Fellow wall form triggers on FAR throw (>=50% range); near stays slime form. Both trigger Impact.
      if (!slime.wasThrownNear) {
        slime.isWallForm = true;
        ctx.notify(`Rock Fellow became a ${slime.wallOrientation} wall (far throw ≥50%)!`);
      } else {
        slime.isWallForm = false;
        ctx.notify('Thrown near (<50%) — Rock Fellow stayed in slime form.');
      }
      break;
    }

    case SlimeKind.Moat: {
      if (slime.wasThrownNear) {
        slime.isPuddleForm = true;
        ctx.notify('Puddlio became a puddle (near throw <50%)!');
      } else {
        slime.isPuddleForm = false;
        ctx.notify('Thrown far (≥50%) — Puddlio stayed in slime form.');
      }
      break;
    }

    case SlimeKind.Fireball: {
      slime.abilityCooldown = 0.4;
      ctx.notify('Fire Belle deployed — pick up to charge, put down to explode!');
      break;
    }

    case SlimeKind.Flying: {
      ctx.notify('Brenard deployed — hold him to ignore collisions until timer runs out.');
      break;
    }

    case SlimeKind.BigBaga: {
      ctx.notify('Big Baga deployed — feed Watermelon for huge growth (Lime shrinks).');
      break;
    }

    case SlimeKind.CiceroIV: {
      slime.abilityCooldown = 0.8;
      ctx.notify('Julius IV deployed — following player.');
      break;
    }

    case SlimeKind.Pinky: {
      ctx.notify('Pinky deployed — throw at slimes to bounce & trigger Impact!');
      break;
    }

    case SlimeKind.Gray:
      break;
  }
}

export function updateFriendlySlime(dt: number, slime: Slime, ctx: SlimeBehaviorContext): void {
  if (slime.isEnemy || slime.carried || slime.inThrowArc || slime.isPinkyBouncing || slime.despawned || !slime.deployed) {
    return;
  }

  if (slime.isStunned) {
    slime.vx = 0;
    slime.vy = 0;
    return;
  }

  switch (slime.kind) {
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
    if (!s.isEnemy || s.despawned) continue;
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

function updateCiceroIV(dt: number, slime: Slime, ctx: SlimeBehaviorContext): void {
  const speedScale = ctx.friendlySpeedMult ?? 1;
  const followSpeed = slime.effectiveSpeed * speedScale;

  if ((ctx.disorganizedTimer ?? 0) > 0) {
    const angle = Math.sin(slime.x * 0.015 + slime.y * 0.015 + performance.now() * 0.002) * Math.PI;
    slime.vx = Math.cos(angle) * followSpeed * 0.85;
    slime.vy = Math.sin(angle) * followSpeed * 0.85;
    if (Math.abs(slime.vx) > 5) slime.facingLeft = slime.vx < 0;
    return;
  }

  if (slime.chargeTimer > 0) {
    slime.chargeTimer = Math.max(0, slime.chargeTimer - dt);
    const chargeSpeed = (GAME_CONFIG.ciceroChargeSpeed + slime.speedBonus * 26) * speedScale;
    slime.vx = slime.chargeDirX * chargeSpeed;
    slime.vy = slime.chargeDirY * chargeSpeed;
    if (Math.abs(slime.vx) > 5) slime.facingLeft = slime.vx < 0;
    if (slime.chargeTargetId) {
      const target = ctx.slimes.find((s) => s.id === slime.chargeTargetId && !s.despawned);
      if (target) {
        slime.chargeTargetX = target.x;
        slime.chargeTargetY = target.y;
      }
    }
    if (slime.chargeTimer === 0) {
      slime.chargeHitIds.clear();
      slime.chargeTargetId = null;
    }
    return;
  }

  if (slime.abilityCooldown <= 0) {
    const searchOriginX = ctx.protectiveInstinctActive && ctx.curnocopiaPos ? ctx.curnocopiaPos.x : slime.x;
    const searchOriginY = ctx.protectiveInstinctActive && ctx.curnocopiaPos ? ctx.curnocopiaPos.y : slime.y;
    const searchRange = ctx.protectiveInstinctActive ? GAME_CONFIG.ciceroDetectRange * 1.45 : GAME_CONFIG.ciceroDetectRange;
    const enemy = findNearestEnemy(searchOriginX, searchOriginY, searchRange, ctx.slimes);
    if (enemy) {
      const dx = enemy.x - slime.x;
      const dy = enemy.y - slime.y;
      const dist = Math.hypot(dx, dy) || 1;
      slime.chargeDirX = dx / dist;
      slime.chargeDirY = dy / dist;
      slime.chargeTargetId = enemy.id;
      slime.chargeTargetX = enemy.x;
      slime.chargeTargetY = enemy.y;
      slime.chargeTimer = GAME_CONFIG.ciceroChargeDuration;
      slime.chargeHitIds.clear();
      slime.abilityCooldown = GAME_CONFIG.ciceroChargeCooldown;
      const chargeSpeed = (GAME_CONFIG.ciceroChargeSpeed + slime.speedBonus * 26) * speedScale;
      slime.vx = slime.chargeDirX * chargeSpeed;
      slime.vy = slime.chargeDirY * chargeSpeed;
      if (Math.abs(slime.vx) > 5) slime.facingLeft = slime.vx < 0;
      return;
    }
  }

  const dx = ctx.player.x - slime.x;
  const dy = ctx.player.y - slime.y;
  const dist = Math.hypot(dx, dy);

  if (dist > GAME_CONFIG.ciceroFollowDistance) {
    slime.vx = (dx / dist) * followSpeed;
    slime.vy = (dy / dist) * followSpeed;
  } else if (dist > GAME_CONFIG.ciceroFollowStopDistance) {
    const factor =
      (dist - GAME_CONFIG.ciceroFollowStopDistance) /
      (GAME_CONFIG.ciceroFollowDistance - GAME_CONFIG.ciceroFollowStopDistance);
    slime.vx = (dx / dist) * followSpeed * factor;
    slime.vy = (dy / dist) * followSpeed * factor;
  } else {
    slime.vx = 0;
    slime.vy = 0;
  }
  if (Math.abs(slime.vx) > 5) {
    slime.facingLeft = slime.vx < 0;
  }
}
