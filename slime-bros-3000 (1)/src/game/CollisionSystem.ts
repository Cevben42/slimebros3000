import { GAME_CONFIG } from './config';
import { WorldItem } from './Items';
import { Player } from './Player';
import { Slime } from './Slime';
import { getTerrainAt, isWaterLikeTerrain, TERRAIN_META, TerrainGrid, TerrainKind } from './TerrainMap';
import {
  CircleBody,
  EnemyPersonality,
  FireallExplosion,
  FireballProjectile,
  ImpactTeam,
  ItemKind,
  MoatPuddle,
  SlimeKind,
  WallBarrier,
} from './types';

export interface CollisionWorld {
  terrain: TerrainGrid;
  player: Player;
  slimes: Slime[];
  items: WorldItem[];
  wallBarrier: WallBarrier | null;
  moatPuddle: MoatPuddle | null;
  fireballs: FireballProjectile[];
  explosions: FireallExplosion[];
  friendlyGrowthMult: number;
  enemyGrowthMult: number;
  onReaction: (slimeA: Slime, slimeB: Slime) => void;
  onFireballDetonate: (x: number, y: number, stunRadius: number, stunDuration: number) => void;
  onForcedDropCurnocopia: () => void;
  onCurnocopiaHit: (enemy: Slime) => void;
  onCurnocopiaHealed: (item: WorldItem, amount: number) => void;
  onFriendlySlimeShrunkByEnemy: (friendly: Slime, enemy: Slime) => void;
  onSlimeShrunkByLime: (slime: Slime, item: WorldItem) => void;
  onSlimeGrown: (slime: Slime, item: WorldItem, deltaRadius: number) => void;
  onKnockback: (x: number, y: number, radius: number, color: string) => void;
  onImpact: (
    x: number,
    y: number,
    radius: number,
    strength: number,
    team: ImpactTeam,
    sourceSlimeId?: string,
    sourceItemId?: string,
  ) => void;
}

/**
 * Centralized strictly-circular physics and collision resolver.
 * Tracks both hitbox (radius) and hurtbox (hurtboxRadius), water immersion (inWater),
 * and Geyser knock-up + stun triggers across all entities.
 */
export class CollisionSystem {
  private reactionCooldowns = new Map<string, number>();

  reset(): void {
    this.reactionCooldowns.clear();
  }

  private getHurtbox(body: CircleBody): number {
    return body.hurtboxRadius ?? body.radius;
  }

  applyEnvironmentModifiers(world: CollisionWorld): void {
    const { terrain, player, slimes, items, moatPuddle } = world;

    // Collect active puddle circles (Puddlio in puddle form using might*3 radius + legacy moatPuddle)
    const puddles: CircleBody[] = [];
    if (moatPuddle) puddles.push(moatPuddle);
    for (const s of slimes) {
      if (s.isPuddleForm && !s.carried && !s.despawned) {
        puddles.push({ id: s.id, x: s.x, y: s.y, radius: s.puddlioPuddleRadius });
      }
    }
    const isInAnyPuddle = (body: CircleBody, excludeId?: string): boolean => {
      for (const p of puddles) {
        if (excludeId && p.id === excludeId) continue;
        if (this.circlesOverlap(body, p)) return true;
      }
      return false;
    };

    // Player terrain speed, waterline, and geyser trigger
    const pKind = getTerrainAt(terrain, player.x, player.y);
    const playerTerrain = TERRAIN_META[pKind];
    const pInMoat = isInAnyPuddle(player);
    player.inWater = !player.isActivelyFlying && !player.isKnockedUp && (isWaterLikeTerrain(pKind) || pInMoat);
    player.speedMultiplier = player.isActivelyFlying ? 1 : playerTerrain.speedMultiplier;

    if (pInMoat && !player.isActivelyFlying) {
      player.speedMultiplier = Math.min(player.speedMultiplier, GAME_CONFIG.moatSpeedMultiplier);
    }

    if (
      pKind === TerrainKind.Geyser &&
      !player.isActivelyFlying &&
      player.geyserCooldown <= 0 &&
      !player.isKnockedUp
    ) {
      player.geyserCooldown = GAME_CONFIG.geyserCooldown;
      player.knockUp(GAME_CONFIG.geyserKnockUpVelocity);
      player.applyStun(GAME_CONFIG.geyserStunDuration);
      world.onKnockback(player.x, player.y, player.radius + 38, '#0ea5e9');
    }

    // Slimes terrain speed, waterline, and geyser trigger
    for (const slime of slimes) {
      if (slime.despawned) continue;
      slime.speedMultiplier = 1;
      slime.squeezingWall = false;
      slime.inWater = false;
      if (slime.carried || slime.inThrowArc || slime.isPinkyBouncing || slime.isPuddleForm) continue;

      const sKind = getTerrainAt(terrain, slime.x, slime.y);
      const tileMeta = TERRAIN_META[sKind];
      const sInMoat = isInAnyPuddle(slime, slime.id);
      slime.inWater = !slime.isKnockedUp && (isWaterLikeTerrain(sKind) || sInMoat);
      slime.speedMultiplier = tileMeta.speedMultiplier;

      if (sInMoat) {
        slime.speedMultiplier = Math.min(slime.speedMultiplier, GAME_CONFIG.moatSpeedMultiplier);
      }

      if (sKind === TerrainKind.Geyser && slime.geyserCooldown <= 0 && !slime.isKnockedUp) {
        slime.geyserCooldown = GAME_CONFIG.geyserCooldown;
        slime.knockUp(GAME_CONFIG.geyserKnockUpVelocity);
        slime.applyStun(GAME_CONFIG.geyserStunDuration);
        world.onKnockback(slime.x, slime.y, slime.radius + 38, '#0ea5e9');
      }
    }

    // World items (food, stones/walls, Curnocopia) waterline detection & geyser pop
    for (const item of items) {
      if (item.carried || item.consumed) {
        item.inWater = false;
        continue;
      }
      if (item.inFlight) {
        item.inWater = false;
        continue;
      }
      const iKind = getTerrainAt(terrain, item.x, item.y);
      const iInMoat = isInAnyPuddle(item);
      item.inWater = item.zHeight <= 1 && (isWaterLikeTerrain(iKind) || iInMoat);
      if (iKind === TerrainKind.Geyser && item.geyserCooldown <= 0 && item.zHeight <= 1) {
        item.geyserCooldown = GAME_CONFIG.geyserCooldown;
        item.knockUp(GAME_CONFIG.geyserKnockUpVelocity * 0.72);
      }
    }
  }

  resolve(dt: number, world: CollisionWorld): void {
    this.tickReactionCooldowns(dt);

    const { terrain, player, slimes, items, wallBarrier, fireballs, explosions } = world;
    const worldW = terrain.worldWidth;
    const worldH = terrain.worldHeight;
    const solidCircles: CircleBody[] = items.filter((item) => item.blocksMovement);

    // 1. Food items (Watermelon grows +2, Lime SHRINKS -1) vs. Slime (hurtbox check)
    this.resolveFoodItems(items, slimes, world);

    // 2. Passive Fire Belle fireballs vs. Enemy Slimes & Stones
    this.resolveFireballs(fireballs, slimes, solidCircles, wallBarrier, world);

    // 3. Fireall explosions are applied immediately via friendly triggerImpact scaled to stun area.
    void explosions;

    // 4. Slime vs. Slime
    this.resolveSlimeVsSlime(slimes, world);

    // 5. Player vs. Slime
    this.resolvePlayerVsSlimes(player, slimes, world);

    // 6. Enemies vs. Curnocopia
    this.resolveEnemiesVsCurnocopia(player, items, slimes, world);

    // 7. Entities vs. legacy Wall barrier & Rock Fellow oriented wall forms
    if (wallBarrier) {
      this.resolveWallBarrier(dt, player, slimes, wallBarrier);
    }
    for (const wallSlime of slimes) {
      if (!wallSlime.isWallForm || wallSlime.carried || wallSlime.despawned) continue;
      this.resolveOrientedWallSlime(dt, player, slimes, wallSlime, world);
    }

    // 8. Entities vs. movable Stones/Walls (bypassed by flying player / holding Brenard)
    if (!player.isActivelyFlying) {
      for (const stone of solidCircles) {
        this.pushOutFromStatic(player, stone, false, world);
      }
    }

    for (const slime of slimes) {
      if (slime.carried || slime.inThrowArc || slime.despawned || slime.isPuddleForm) continue;
      for (const stone of solidCircles) {
        this.pushOutFromStatic(slime, stone, slime.isPinkyBouncing, world);
      }
    }

    // 9. Clamp strictly within dynamic map boundaries
    this.clampToWorld(player, false, worldW, worldH, world);
    for (const slime of slimes) {
      if (slime.carried || slime.despawned) continue;
      this.clampToWorld(slime, slime.isPinkyBouncing, worldW, worldH, world);
    }
    for (const item of items) {
      if (item.carried) continue;
      this.clampToWorld(item, false, worldW, worldH, world);
    }

    player.syncCarriedPosition();
  }

  private tickReactionCooldowns(dt: number): void {
    for (const [key, remaining] of this.reactionCooldowns.entries()) {
      const next = remaining - dt;
      if (next <= 0) this.reactionCooldowns.delete(key);
      else this.reactionCooldowns.set(key, next);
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
      if (other.id === thrownSlime.id || other.carried || other.despawned) continue;
      if (this.hurtboxesOverlap(thrownSlime, other)) {
        this.tryTriggerReaction(thrownSlime, other, world);
      }
    }
  }

  private resolveFoodItems(items: WorldItem[], slimes: Slime[], world: CollisionWorld): void {
    const curno = items.find((i) => i.kind === ItemKind.Curnocopia && !i.consumed);

    for (const item of items) {
      if (!item.isFoodItem || item.consumed || item.carried) continue;

      // Food is eaten on contact by Curnocopia (Watermelon +15 HP, Lime +5 HP)
      if (curno && !curno.carried && this.hurtboxesOverlap(item, curno)) {
        item.consumed = true;
        item.inFlight = false;
        world.onCurnocopiaHealed(item, item.curnocopiaHealAmount);
        continue;
      }

      for (const slime of slimes) {
        if (slime.carried || slime.despawned) continue;

        if (this.hurtboxesOverlap(item, slime)) {
          if (item.isShrinkItem) {
            if (slime.kind === SlimeKind.BigBaga) {
              // Big Baga — Gluttony: gains +1 Might from BOTH Lime and Watermelon!
              const mult = world.friendlyGrowthMult;
              const delta = slime.applyGrowth(1, mult);
              item.consumed = true;
              item.inFlight = false;
              world.onSlimeGrown(slime, item, delta);
            } else {
              item.consumed = true;
              item.inFlight = false;
              world.onSlimeShrunkByLime(slime, item);
            }
          } else if (item.isGrowthItem) {
            const mult = slime.isEnemy ? world.enemyGrowthMult : world.friendlyGrowthMult;
            const delta = slime.applyGrowth(item.sizeGain, mult);
            item.consumed = true;
            item.inFlight = false;
            world.onSlimeGrown(slime, item, delta);
          }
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
    const { worldWidth, worldHeight } = world.terrain;
    for (const fb of fireballs) {
      if (!fb.alive) continue;

      let detonated = false;

      for (const slime of slimes) {
        if (!slime.isEnemy || slime.despawned) continue;
        if (this.hurtboxesOverlap(fb, slime)) {
          detonated = true;
          break;
        }
      }

      if (!detonated) {
        for (const stone of solidCircles) {
          if (this.circlesOverlap(fb, stone)) {
            detonated = true;
            break;
          }
        }
      }

      if (!detonated && wallBarrier && this.circlesOverlap(fb, wallBarrier)) {
        detonated = true;
      }

      if (
        !detonated &&
        (fb.traveled >= fb.maxDistance ||
          fb.x <= fb.radius ||
          fb.x >= worldWidth - fb.radius ||
          fb.y <= fb.radius ||
          fb.y >= worldHeight - fb.radius)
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
      if (!slime.isEnemy || slime.despawned) continue;
      const dist = Math.hypot(slime.x - cx, slime.y - cy);
      if (dist <= radius + this.getHurtbox(slime)) {
        slime.applyStun(duration);
      }
    }
  }

  private resolveSlimeVsSlime(slimes: Slime[], world: CollisionWorld): void {
    const count = slimes.length;
    for (let i = 0; i < count; i++) {
      const a = slimes[i];
      if (a.carried || a.despawned || a.isPuddleForm || a.isWallForm) continue;

      for (let j = i + 1; j < count; j++) {
        const b = slimes[j];
        if (b.carried || b.despawned || b.isPuddleForm || b.isWallForm) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const distSq = dx * dx + dy * dy;

        if (distSq >= minDist * minDist) continue;

        const dist = Math.sqrt(distSq);
        const nx = dist > 0.0001 ? dx / dist : 1;
        const ny = dist > 0.0001 ? dy / dist : 0;
        const overlap = minDist - dist;

        if (a.isProjectile && !a.isEnemy) {
          this.tryTriggerReaction(a, b, world);
        } else if (b.isProjectile && !b.isEnemy) {
          this.tryTriggerReaction(b, a, world);
        }

        if (a.inThrowArc || b.inThrowArc) continue;

        // Bigger sprite size pushes smaller sprite size on contact
        const sizeA = a.getDrawSize();
        const sizeB = b.getDrawSize();
        let ratioA = 0.5;
        let ratioB = 0.5;
        if (sizeA > sizeB + 1) {
          ratioA = 0;
          ratioB = 1;
        } else if (sizeB > sizeA + 1) {
          ratioA = 1;
          ratioB = 0;
        }
        a.x -= nx * overlap * ratioA;
        a.y -= ny * overlap * ratioA;
        b.x += nx * overlap * ratioB;
        b.y += ny * overlap * ratioB;

        if (a.isPinkyBouncing) {
          this.bouncePinkyOffNormal(a, -nx, -ny, world);
          const kb = b.isEnemy ? 245 : 145;
          b.applyKnockback(nx * kb, ny * kb);
        }
        if (b.isPinkyBouncing) {
          this.bouncePinkyOffNormal(b, nx, ny, world);
          const kb = a.isEnemy ? 245 : 145;
          a.applyKnockback(-nx * kb, -ny * kb);
        }

        if (a.isCharging && b.isEnemy && !a.chargeHitIds.has(b.id)) {
          a.chargeHitIds.add(b.id);
          b.hurtFlashTimer = 0.35;
          world.onImpact(a.x, a.y, a.getImpactRadius(), a.getImpactPushVelocity(), 'friendly', a.id);
          a.chargeTimer = Math.min(a.chargeTimer, 0.14);
        } else if (b.isCharging && a.isEnemy && !b.chargeHitIds.has(a.id)) {
          b.chargeHitIds.add(a.id);
          a.hurtFlashTimer = 0.35;
          world.onImpact(b.x, b.y, b.getImpactRadius(), b.getImpactPushVelocity(), 'friendly', b.id);
          b.chargeTimer = Math.min(b.chargeTimer, 0.14);
        }

        if (!a.isEnemy && b.isEnemy && a.knockbackBonus > 0 && a.bumpCooldown <= 0 && !a.isCharging) {
          const kb = 125 + a.knockbackBonus * 50;
          b.applyKnockback(nx * kb, ny * kb);
          a.bumpCooldown = 0.6;
          world.onKnockback(a.x, a.y, a.radius + b.radius + 24, '#2563eb');
        } else if (!b.isEnemy && a.isEnemy && b.knockbackBonus > 0 && b.bumpCooldown <= 0 && !b.isCharging) {
          const kb = 125 + b.knockbackBonus * 50;
          a.applyKnockback(-nx * kb, -ny * kb);
          b.bumpCooldown = 0.6;
          world.onKnockback(b.x, b.y, a.radius + b.radius + 24, '#2563eb');
        }

        if (a.isEnemy && !b.isEnemy && !a.isStunned && !a.isKnockedUp && b.shrinkCooldown <= 0) {
          b.shrinkCooldown = GAME_CONFIG.friendlyShrinkCooldown;
          b.applyKnockback(nx * a.effectiveKnockback * 0.58, ny * a.effectiveKnockback * 0.58);
          world.onKnockback(a.x, a.y, a.radius + b.radius + 26, '#ef4444');
          world.onFriendlySlimeShrunkByEnemy(b, a);
        } else if (b.isEnemy && !a.isEnemy && !b.isStunned && !b.isKnockedUp && a.shrinkCooldown <= 0) {
          a.shrinkCooldown = GAME_CONFIG.friendlyShrinkCooldown;
          a.applyKnockback(-nx * b.effectiveKnockback * 0.58, -ny * b.effectiveKnockback * 0.58);
          world.onKnockback(b.x, b.y, a.radius + b.radius + 26, '#ef4444');
          world.onFriendlySlimeShrunkByEnemy(a, b);
        }
      }
    }
  }

  private bouncePinkyOffNormal(
    pinky: Slime,
    nx: number,
    ny: number,
    world?: CollisionWorld,
  ): void {
    const speed = Math.hypot(pinky.knockVx, pinky.knockVy);
    const dot = pinky.knockVx * nx + pinky.knockVy * ny;
    if (dot < 0) {
      pinky.knockVx = (pinky.knockVx - 2 * dot * nx) * GAME_CONFIG.pinkyBounceSpeedRetention;
      pinky.knockVy = (pinky.knockVy - 2 * dot * ny) * GAME_CONFIG.pinkyBounceSpeedRetention;
    } else {
      const retained = Math.max(
        GAME_CONFIG.pinkyMinBounceSpeed * 1.2,
        speed * GAME_CONFIG.pinkyBounceSpeedRetention,
      );
      pinky.knockVx = nx * retained;
      pinky.knockVy = ny * retained;
    }
    pinky.pinkyBounceFlipX = pinky.knockVx < 0;
    pinky.pinkyBounceFlipY = pinky.knockVy < 0;
    pinky.bouncesRemaining -= 1;
    // Whenever Pinky bounces, trigger a friendly (green) Impact scaled by knockback stat!
    if (world) {
      world.onImpact(
        pinky.x,
        pinky.y,
        pinky.getImpactRadius(),
        pinky.getImpactPushVelocity(),
        'friendly',
        pinky.id,
      );
    }
  }

  private resolvePlayerVsSlimes(player: Player, slimes: Slime[], world: CollisionWorld): void {
    if (player.isActivelyFlying) return;

    for (const slime of slimes) {
      if (slime.carried || slime.inThrowArc || slime.despawned || slime.isPuddleForm || slime.isWallForm) continue;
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

      // Bigger sprite size pushes smaller sprite size on Player vs Slime contact
      const playerSize = player.getDrawSize();
      const slimeSize = slime.getDrawSize();
      let playerShare = 0.5;
      let slimeShare = 0.5;
      if (playerSize > slimeSize + 1) {
        playerShare = 0;
        slimeShare = 1;
      } else if (slimeSize > playerSize + 1) {
        playerShare = 1;
        slimeShare = 0;
      }

      if (slime.isEnemy) {
        player.x += nx * overlap * playerShare;
        player.y += ny * overlap * playerShare;
        slime.x -= nx * overlap * slimeShare;
        slime.y -= ny * overlap * slimeShare;

        if (!slime.isStunned && !slime.isKnockedUp && slime.bumpCooldown <= 0) {
          const pushForce = Math.max(170, slime.effectiveKnockback);
          if (playerSize > slimeSize + 1) {
            // Player is bigger: player pushes the smaller enemy away
            slime.applyKnockback(-nx * 190, -ny * 190);
          } else {
            player.applyKnockback(nx * pushForce, ny * pushForce);
            slime.applyKnockback(-nx * 80, -ny * 80);
          }
          slime.bumpCooldown = GAME_CONFIG.enemyContactBumpCooldown;
          world.onKnockback(slime.x, slime.y, slime.radius + player.radius + 32, '#ef4444');

          if (player.isHoldingCurnocopia && pushForce >= GAME_CONFIG.forcedDropImpulseThreshold) {
            const dropped = player.forceDropCurnocopia(
              nx,
              ny,
              world.terrain.worldWidth,
              world.terrain.worldHeight,
            );
            if (dropped) {
              world.onForcedDropCurnocopia();
            }
          }
        }
      } else {
        player.x += nx * overlap * playerShare;
        player.y += ny * overlap * playerShare;
        slime.x -= nx * overlap * slimeShare;
        slime.y -= ny * overlap * slimeShare;

        if (slime.isPinkyBouncing) {
          this.bouncePinkyOffNormal(slime, -nx, -ny, world);
        }
      }
    }
  }

  private resolveEnemiesVsCurnocopia(
    player: Player,
    items: WorldItem[],
    slimes: Slime[],
    world: CollisionWorld,
  ): void {
    const curno = items.find((i) => i.kind === ItemKind.Curnocopia);
    if (!curno || curno.carried || player.isActivelyFlying) return;

    for (const slime of slimes) {
      if (!slime.isEnemy || slime.despawned || slime.isStunned || slime.isKnockedUp || slime.bumpCooldown > 0) continue;
      const dx = slime.x - curno.x;
      const dy = slime.y - curno.y;
      const minDist = slime.radius + this.getHurtbox(curno);
      if (dx * dx + dy * dy <= minDist * minDist) {
        slime.bumpCooldown = GAME_CONFIG.curnocopiaDamageCooldown;
        world.onCurnocopiaHit(slime);
        const dist = Math.hypot(dx, dy) || 1;
        slime.applyKnockback((dx / dist) * 145, (dy / dist) * 145);
        world.onKnockback(curno.x, curno.y, curno.radius + slime.radius + 32, '#f59e0b');
      }
    }
  }

  private resolveWallBarrier(
    dt: number,
    player: Player,
    slimes: Slime[],
    barrier: WallBarrier,
  ): void {
    if (!player.isActivelyFlying) {
      this.pushOutFromStatic(player, barrier, false);
    }

    for (const slime of slimes) {
      if (slime.carried || slime.inThrowArc || slime.despawned) continue;

      const dx = slime.x - barrier.x;
      const dy = slime.y - barrier.y;
      const minDist = slime.radius + barrier.radius;
      const distSq = dx * dx + dy * dy;

      if (distSq >= minDist * minDist) continue;

      if (slime.isEnemy) {
        slime.squeezingWall = true;
        const dist = Math.sqrt(distSq);
        const nx = dist > 0.0001 ? dx / dist : 1;
        const ny = dist > 0.0001 ? dy / dist : 0;

        const knockIntoWall = -(slime.knockVx * nx + slime.knockVy * ny);
        if (knockIntoWall > 0) {
          slime.knockVx += nx * knockIntoWall;
          slime.knockVy += ny * knockIntoWall;
          slime.x += nx * knockIntoWall * dt;
          slime.y += ny * knockIntoWall * dt;
        }

        const desiredSpeedIntoWall = -(slime.vx * nx + slime.vy * ny);
        if (desiredSpeedIntoWall > 0) {
          const blockedAmount = Math.max(
            0,
            desiredSpeedIntoWall * slime.speedMultiplier - GAME_CONFIG.wallBarrierSqueezeSpeed,
          );
          slime.x += nx * blockedAmount * dt;
          slime.y += ny * blockedAmount * dt;
        } else if (dist > 0.001) {
          const drag = 1 - GAME_CONFIG.wallBarrierEnemyDrag;
          slime.x -= slime.vx * slime.speedMultiplier * drag * dt * 0.72;
          slime.y -= slime.vy * slime.speedMultiplier * drag * dt * 0.72;
        }
      } else {
        this.pushOutFromStatic(slime, barrier, slime.isPinkyBouncing);
      }
    }
  }

  /** Oriented horizontal/vertical barrier collision for Rock Fellow in wall form. */
  private resolveOrientedWallSlime(
    dt: number,
    player: Player,
    slimes: Slime[],
    wall: Slime,
    world: CollisionWorld,
  ): void {
    const barrierRadius = Math.max(GAME_CONFIG.wallBarrierRadius, wall.wallImpactSize * 8.5);
    const wallLen = Math.max(90, wall.wallImpactSize * 22);
    const halfLen = wallLen * 0.42;
    const halfThick = Math.max(16, barrierRadius * 0.34);

    const closestOnWall = (x: number, y: number): CircleBody => {
      if (wall.wallOrientation === 'vertical') {
        const cy = Math.max(wall.y - halfLen, Math.min(wall.y + halfLen, y));
        return { id: wall.id, x: wall.x, y: cy, radius: halfThick };
      }
      const cx = Math.max(wall.x - halfLen, Math.min(wall.x + halfLen, x));
      return { id: wall.id, x: cx, y: wall.y, radius: halfThick };
    };

    if (!player.isActivelyFlying) {
      this.pushOutFromStatic(player, closestOnWall(player.x, player.y), false, world);
    }

    for (const slime of slimes) {
      if (slime.id === wall.id || slime.carried || slime.inThrowArc || slime.despawned || slime.isPuddleForm || slime.isWallForm) {
        continue;
      }
      const seg = closestOnWall(slime.x, slime.y);
      const dx = slime.x - seg.x;
      const dy = slime.y - seg.y;
      const minDist = slime.radius + seg.radius;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist) continue;

      if (slime.isEnemy) {
        slime.squeezingWall = true;
        const dist = Math.sqrt(distSq);
        const nx = dist > 0.0001 ? dx / dist : 1;
        const ny = dist > 0.0001 ? dy / dist : 0;

        const knockIntoWall = -(slime.knockVx * nx + slime.knockVy * ny);
        if (knockIntoWall > 0) {
          slime.knockVx += nx * knockIntoWall;
          slime.knockVy += ny * knockIntoWall;
          slime.x += nx * knockIntoWall * dt;
          slime.y += ny * knockIntoWall * dt;
        }
        const desiredSpeedIntoWall = -(slime.vx * nx + slime.vy * ny);
        if (desiredSpeedIntoWall > 0) {
          const blockedAmount = Math.max(
            0,
            desiredSpeedIntoWall * slime.speedMultiplier - GAME_CONFIG.wallBarrierSqueezeSpeed,
          );
          slime.x += nx * blockedAmount * dt;
          slime.y += ny * blockedAmount * dt;
        } else if (dist > 0.001) {
          const drag = 1 - GAME_CONFIG.wallBarrierEnemyDrag;
          slime.x -= slime.vx * slime.speedMultiplier * drag * dt * 0.72;
          slime.y -= slime.vy * slime.speedMultiplier * drag * dt * 0.72;
        }
      } else {
        this.pushOutFromStatic(slime, seg, slime.isPinkyBouncing, world);
      }
    }
  }

  private pushOutFromStatic(
    body: CircleBody,
    obstacle: CircleBody,
    bouncePinky: boolean,
    world?: CollisionWorld,
  ): void {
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
      this.bouncePinkyOffNormal(body, nx, ny, world);
    }
  }

  private clampToWorld(
    body: CircleBody,
    bouncePinky: boolean,
    worldWidth: number,
    worldHeight: number,
    world?: CollisionWorld,
  ): void {
    const minX = body.radius;
    const maxX = worldWidth - body.radius;
    const minY = body.radius;
    const maxY = worldHeight - body.radius;

    if (body.x < minX) {
      body.x = minX;
      if (bouncePinky && body instanceof Slime) this.bouncePinkyOffNormal(body, 1, 0, world);
    } else if (body.x > maxX) {
      body.x = maxX;
      if (bouncePinky && body instanceof Slime) this.bouncePinkyOffNormal(body, -1, 0, world);
    }

    if (body.y < minY) {
      body.y = minY;
      if (bouncePinky && body instanceof Slime) this.bouncePinkyOffNormal(body, 0, 1, world);
    } else if (body.y > maxY) {
      body.y = maxY;
      if (bouncePinky && body instanceof Slime) this.bouncePinkyOffNormal(body, 0, -1, world);
    }
  }

  private circlesOverlap(a: CircleBody, b: CircleBody): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const r = a.radius + b.radius;
    return dx * dx + dy * dy < r * r;
  }

  private hurtboxesOverlap(a: CircleBody, b: CircleBody): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const r = this.getHurtbox(a) + this.getHurtbox(b);
    return dx * dx + dy * dy < r * r;
  }
}
