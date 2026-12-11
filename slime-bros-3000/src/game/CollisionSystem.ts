import { GAME_CONFIG } from './config';
import { WorldItem } from './Items';
import { Player } from './Player';
import { Slime } from './Slime';
import {
  CircleBody,
  FireballProjectile,
  MoatPuddle,
  StaticObstacle,
  WallBarrier,
} from './types';

export interface CollisionWorld {
  player: Player;
  slimes: Slime[];
  items: WorldItem[];
  staticObstacles: StaticObstacle[];
  wallBarrier: WallBarrier | null;
  moatPuddle: MoatPuddle | null;
  fireballs: FireballProjectile[];
  onReaction: (slimeA: Slime, slimeB: Slime) => void;
  onFireballDetonate: (x: number, y: number, stunRadius: number, stunDuration: number) => void;
  onForcedDropCurnocopia: () => void;
  onSlimeGrown: (slime: Slime, item: WorldItem, deltaRadius: number) => void;
}

/**
 * Centralized strictly-circular physics and collision resolver.
 * No rectangular collision shapes are used anywhere in gameplay.
 */
export class CollisionSystem {
  private reactionCooldowns = new Map<string, number>();

  reset(): void {
    this.reactionCooldowns.clear();
  }

  /**
   * Apply area modifiers (Moat Slime puddle slowdown) before movement integration.
   */
  applyEnvironmentModifiers(world: CollisionWorld): void {
    const { player, slimes, moatPuddle } = world;

    player.speedMultiplier = 1;
    if (moatPuddle && !player.isActivelyFlying) {
      if (this.circlesOverlap(player, moatPuddle)) {
        player.speedMultiplier = GAME_CONFIG.moatSpeedMultiplier;
      }
    }

    for (const slime of slimes) {
      slime.speedMultiplier = 1;
      slime.squeezingWall = false;
      if (!moatPuddle || slime.carried || slime.inThrowArc || slime.isPinkyBouncing) continue;
      if (this.circlesOverlap(slime, moatPuddle)) {
        slime.speedMultiplier = GAME_CONFIG.moatSpeedMultiplier;
      }
    }
  }

  /**
   * Resolve all pairwise circular collisions, triggers, bounces, squeezes, and world clamping.
   */
  resolve(dt: number, world: CollisionWorld): void {
    this.tickReactionCooldowns(dt);

    const { player, slimes, items, staticObstacles, wallBarrier, fireballs } = world;

    const solidCircles: CircleBody[] = [
      ...staticObstacles,
      ...items.filter((item) => item.blocksMovement),
    ];

    // 1. Growth item (Lime / Cherries) vs. Slime
    this.resolveGrowthItems(items, slimes, world);

    // 2. Fireballs vs. Enemy Slimes & Static/Stone Obstacles
    this.resolveFireballs(fireballs, slimes, solidCircles, wallBarrier, world);

    // 3. Slime vs. Slime (physical separation, Pinky bouncing, Cicero IV charge knockback, reactions)
    this.resolveSlimeVsSlime(slimes, world);

    // 4. Player vs. Slime (separation, knockback push, forced Curnocopia drop — never deals damage)
    this.resolvePlayerVsSlimes(player, slimes, world);

    // 5. Entities vs. Wall Slime grayscale barrier (enemies squeeze through extremely slowly)
    if (wallBarrier) {
      this.resolveWallBarrier(dt, player, slimes, wallBarrier);
    }

    // 6. Entities vs. Stones and permanent map obstacles (bypassed by flying player carrying Curnocopia)
    if (!player.isActivelyFlying) {
      for (const obs of solidCircles) {
        this.pushOutFromStatic(player, obs, false);
      }
    }

    for (const slime of slimes) {
      if (slime.carried || slime.inThrowArc) continue;
      for (const obs of solidCircles) {
        this.pushOutFromStatic(slime, obs, slime.isPinkyBouncing);
      }
    }

    // 7. Clamp all entities strictly within finite world boundaries
    this.clampToWorld(player, false);
    for (const slime of slimes) {
      if (slime.carried) continue;
      this.clampToWorld(slime, slime.isPinkyBouncing);
    }
    for (const item of items) {
      if (item.carried) continue;
      this.clampToWorld(item, false);
    }

    player.syncCarriedPosition();
  }

  private tickReactionCooldowns(dt: number): void {
    for (const [key, remaining] of this.reactionCooldowns.entries()) {
      const next = remaining - dt;
      if (next <= 0) {
        this.reactionCooldowns.delete(key);
      } else {
        this.reactionCooldowns.set(key, next);
      }
    }
  }

  private tryTriggerReaction(a: Slime, b: Slime, world: CollisionWorld): void {
    const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
    if (this.reactionCooldowns.has(key)) return;
    this.reactionCooldowns.set(key, GAME_CONFIG.reactionPairCooldown);
    world.onReaction(a, b);
  }

  checkLandingReactions(thrownSlime: Slime, world: CollisionWorld): void {
    if (thrownSlime.isEnemy) return;
    for (const other of world.slimes) {
      if (other.id === thrownSlime.id || other.carried) continue;
      if (this.circlesOverlap(thrownSlime, other)) {
        this.tryTriggerReaction(thrownSlime, other, world);
      }
    }
  }

  private resolveGrowthItems(items: WorldItem[], slimes: Slime[], world: CollisionWorld): void {
    for (const item of items) {
      if (!item.isGrowthItem || item.consumed || item.carried || !item.activatedForFeeding) {
        continue;
      }
      for (const slime of slimes) {
        if (slime.carried) continue;
        if (this.circlesOverlap(item, slime)) {
          const delta = slime.applyGrowth(item.growthAmount);
          item.consumed = true;
          item.inFlight = false;
          world.onSlimeGrown(slime, item, delta);
          break;
        }
      }
    }
  }

  private resolveFireballs(
    fireballs: FireballProjectile[],
    slimes: Slime[],
    solidCircles: CircleBody[],
    wallBarrier: WallBarrier | null,
    world: CollisionWorld,
  ): void {
    for (const fb of fireballs) {
      if (!fb.alive) continue;

      let detonated = false;

      // Enemy hit
      for (const slime of slimes) {
        if (!slime.isEnemy) continue;
        if (this.circlesOverlap(fb, slime)) {
          detonated = true;
          break;
        }
      }

      // Stone / obstacle hit
      if (!detonated) {
        for (const obs of solidCircles) {
          if (this.circlesOverlap(fb, obs)) {
            detonated = true;
            break;
          }
        }
      }

      // Wall barrier hit
      if (!detonated && wallBarrier && this.circlesOverlap(fb, wallBarrier)) {
        detonated = true;
      }

      // Map edge or max range
      if (
        !detonated &&
        (fb.traveled >= fb.maxDistance ||
          fb.x <= fb.radius ||
          fb.x >= GAME_CONFIG.worldWidth - fb.radius ||
          fb.y <= fb.radius ||
          fb.y >= GAME_CONFIG.worldHeight - fb.radius)
      ) {
        detonated = true;
      }

      if (detonated) {
        fb.alive = false;
        this.applyStunAoE(fb.x, fb.y, fb.stunRadius, fb.stunDuration, slimes);
        world.onFireballDetonate(fb.x, fb.y, fb.stunRadius, fb.stunDuration);
      }
    }
  }

  private applyStunAoE(
    cx: number,
    cy: number,
    radius: number,
    duration: number,
    slimes: Slime[],
  ): void {
    for (const slime of slimes) {
      if (!slime.isEnemy) continue;
      const dist = Math.hypot(slime.x - cx, slime.y - cy);
      if (dist <= radius + slime.radius) {
        slime.applyStun(duration);
      }
    }
  }

  private resolveSlimeVsSlime(slimes: Slime[], world: CollisionWorld): void {
    const count = slimes.length;
    for (let i = 0; i < count; i++) {
      const a = slimes[i];
      if (a.carried) continue;

      for (let j = i + 1; j < count; j++) {
        const b = slimes[j];
        if (b.carried) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const distSq = dx * dx + dy * dy;

        if (distSq >= minDist * minDist) continue;

        const dist = Math.sqrt(distSq);
        const nx = dist > 0.0001 ? dx / dist : 1;
        const ny = dist > 0.0001 ? dy / dist : 0;
        const overlap = minDist - dist;

        // Friendly slime projectile reaction detection
        if (a.isProjectile && !a.isEnemy) {
          this.tryTriggerReaction(a, b, world);
        } else if (b.isProjectile && !b.isEnemy) {
          this.tryTriggerReaction(b, a, world);
        }

        // Standard arc-thrown slime passes overhead except for triggering the reaction
        if (a.inThrowArc || b.inThrowArc) {
          continue;
        }

        // Mass-weighted separation
        const totalMass = a.mass + b.mass;
        const ratioA = b.mass / totalMass;
        const ratioB = a.mass / totalMass;
        a.x -= nx * overlap * ratioA;
        a.y -= ny * overlap * ratioA;
        b.x += nx * overlap * ratioB;
        b.y += ny * overlap * ratioB;

        // Pinky projectile bounce physics (reflect away from impacted slime)
        if (a.isPinkyBouncing) {
          this.bouncePinkyOffNormal(a, -nx, -ny);
          b.applyKnockback(nx * 140, ny * 140);
        }
        if (b.isPinkyBouncing) {
          this.bouncePinkyOffNormal(b, nx, ny);
          a.applyKnockback(-nx * 140, -ny * 140);
        }

        // Cicero IV charge knockback against enemies
        if (a.isCharging && b.isEnemy && !a.chargeHitIds.has(b.id)) {
          a.chargeHitIds.add(b.id);
          b.applyKnockback(nx * GAME_CONFIG.ciceroKnockbackStrength, ny * GAME_CONFIG.ciceroKnockbackStrength);
          a.chargeTimer = Math.min(a.chargeTimer, 0.08);
        } else if (b.isCharging && a.isEnemy && !b.chargeHitIds.has(a.id)) {
          b.chargeHitIds.add(a.id);
          a.applyKnockback(-nx * GAME_CONFIG.ciceroKnockbackStrength, -ny * GAME_CONFIG.ciceroKnockbackStrength);
          b.chargeTimer = Math.min(b.chargeTimer, 0.08);
        }
      }
    }
  }

  private bouncePinkyOffNormal(pinky: Slime, nx: number, ny: number): void {
    const speed = Math.hypot(pinky.knockVx, pinky.knockVy);
    const dot = pinky.knockVx * nx + pinky.knockVy * ny;
    if (dot < 0) {
      pinky.knockVx = (pinky.knockVx - 2 * dot * nx) * GAME_CONFIG.pinkyBounceSpeedRetention;
      pinky.knockVy = (pinky.knockVy - 2 * dot * ny) * GAME_CONFIG.pinkyBounceSpeedRetention;
    } else {
      // Direct opposite rebound if overlapping from rest
      const retained = Math.max(GAME_CONFIG.pinkyMinBounceSpeed * 1.2, speed * GAME_CONFIG.pinkyBounceSpeedRetention);
      pinky.knockVx = nx * retained;
      pinky.knockVy = ny * retained;
    }
    pinky.bouncesRemaining -= 1;
  }

  private resolvePlayerVsSlimes(player: Player, slimes: Slime[], world: CollisionWorld): void {
    // Flying player carrying the Curnocopia glides smoothly over ground slimes
    if (player.isActivelyFlying) return;

    for (const slime of slimes) {
      if (slime.carried || slime.inThrowArc) continue;
      // Don't instantly bump player while the slime was just released
      if (!slime.isEnemy && slime.pickupCooldown > 0.2) continue;

      const dx = player.x - slime.x;
      const dy = player.y - slime.y;
      const minDist = player.radius + slime.radius;
      const distSq = dx * dx + dy * dy;

      if (distSq >= minDist * minDist) continue;

      const dist = Math.sqrt(distSq);
      const nx = dist > 0.0001 ? dx / dist : 1;
      const ny = dist > 0.0001 ? dy / dist : 0;
      const overlap = minDist - dist;

      if (slime.isEnemy) {
        // Push player strongly and separate both circles
        player.x += nx * overlap * 0.72;
        player.y += ny * overlap * 0.72;
        slime.x -= nx * overlap * 0.28;
        slime.y -= ny * overlap * 0.28;

        if (!slime.isStunned && slime.bumpCooldown <= 0) {
          const impulse = GAME_CONFIG.enemyPushForce * slime.speedMultiplier;
          const pushForce = Math.max(155, impulse);
          player.applyKnockback(nx * pushForce, ny * pushForce);
          slime.applyKnockback(-nx * 70, -ny * 70);
          slime.bumpCooldown = GAME_CONFIG.enemyContactBumpCooldown;

          // Strong enough enemy collision forces the player to drop the Curnocopia (no damage)
          if (player.isHoldingCurnocopia && pushForce >= GAME_CONFIG.forcedDropImpulseThreshold) {
            const dropped = player.forceDropCurnocopia(nx, ny);
            if (dropped) {
              world.onForcedDropCurnocopia();
            }
          }
        }
      } else {
        // Friendly slime gentle physical push separation
        const totalMass = player.mass + slime.mass;
        const playerShare = slime.mass / totalMass;
        const slimeShare = player.mass / totalMass;
        player.x += nx * overlap * playerShare;
        player.y += ny * overlap * playerShare;
        slime.x -= nx * overlap * slimeShare;
        slime.y -= ny * overlap * slimeShare;

        if (slime.isPinkyBouncing) {
          this.bouncePinkyOffNormal(slime, -nx, -ny);
        }
      }
    }
  }

  private resolveWallBarrier(
    dt: number,
    player: Player,
    slimes: Slime[],
    barrier: WallBarrier,
  ): void {
    // Player is blocked unless flying with the Curnocopia
    if (!player.isActivelyFlying) {
      this.pushOutFromStatic(player, barrier, false);
    }

    for (const slime of slimes) {
      if (slime.carried || slime.inThrowArc) continue;

      const dx = slime.x - barrier.x;
      const dy = slime.y - barrier.y;
      const minDist = slime.radius + barrier.radius;
      const distSq = dx * dx + dy * dy;

      if (distSq >= minDist * minDist) continue;

      if (slime.isEnemy) {
        // Enemy slimes are strongly obstructed, but can squeeze through extremely slowly
        slime.squeezingWall = true;
        const dist = Math.sqrt(distSq);
        const nx = dist > 0.0001 ? dx / dist : 1;
        const ny = dist > 0.0001 ? dy / dist : 0;

        // Cancel inward knockback so bumps do not tunnel enemies across the barrier
        const knockIntoWall = -(slime.knockVx * nx + slime.knockVy * ny);
        if (knockIntoWall > 0) {
          slime.knockVx += nx * knockIntoWall;
          slime.knockVy += ny * knockIntoWall;
          slime.x += nx * knockIntoWall * dt;
          slime.y += ny * knockIntoWall * dt;
        }

        // Cancel almost all normal penetration except a tiny squeeze-through allowance
        const desiredSpeedIntoWall = -(slime.vx * nx + slime.vy * ny);
        if (desiredSpeedIntoWall > 0) {
          const blockedAmount = Math.max(
            0,
            desiredSpeedIntoWall * slime.speedMultiplier - GAME_CONFIG.wallBarrierSqueezeSpeed,
          );
          slime.x += nx * blockedAmount * dt;
          slime.y += ny * blockedAmount * dt;
        } else if (dist > 0.001) {
          // Exiting the far side moves slowly until clear of the barrier
          const drag = 1 - GAME_CONFIG.wallBarrierEnemyDrag;
          slime.x -= slime.vx * slime.speedMultiplier * drag * dt * 0.72;
          slime.y -= slime.vy * slime.speedMultiplier * drag * dt * 0.72;
        }
      } else {
        this.pushOutFromStatic(slime, barrier, slime.isPinkyBouncing);
      }
    }
  }

  private pushOutFromStatic(body: CircleBody, obstacle: CircleBody, bouncePinky: boolean): void {
    const dx = body.x - obstacle.x;
    const dy = body.y - obstacle.y;
    const minDist = body.radius + obstacle.radius;
    const distSq = dx * dx + dy * dy;

    if (distSq >= minDist * minDist) return;

    const dist = Math.sqrt(distSq);
    const nx = dist > 0.0001 ? dx / dist : 1;
    const ny = dist > 0.0001 ? dy / dist : 0;
    const overlap = minDist - dist;

    body.x += nx * overlap;
    body.y += ny * overlap;

    if (bouncePinky && body instanceof Slime) {
      this.bouncePinkyOffNormal(body, nx, ny);
    }
  }

  private clampToWorld(body: CircleBody, bouncePinky: boolean): void {
    const minX = body.radius;
    const maxX = GAME_CONFIG.worldWidth - body.radius;
    const minY = body.radius;
    const maxY = GAME_CONFIG.worldHeight - body.radius;

    if (body.x < minX) {
      body.x = minX;
      if (bouncePinky && body instanceof Slime) {
        this.bouncePinkyOffNormal(body, 1, 0);
      }
    } else if (body.x > maxX) {
      body.x = maxX;
      if (bouncePinky && body instanceof Slime) {
        this.bouncePinkyOffNormal(body, -1, 0);
      }
    }

    if (body.y < minY) {
      body.y = minY;
      if (bouncePinky && body instanceof Slime) {
        this.bouncePinkyOffNormal(body, 0, 1);
      }
    } else if (body.y > maxY) {
      body.y = maxY;
      if (bouncePinky && body instanceof Slime) {
        this.bouncePinkyOffNormal(body, 0, -1);
      }
    }
  }

  private circlesOverlap(a: CircleBody, b: CircleBody): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const r = a.radius + b.radius;
    return dx * dx + dy * dy < r * r;
  }
}
