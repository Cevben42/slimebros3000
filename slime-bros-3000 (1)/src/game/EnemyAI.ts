import { GAME_CONFIG } from './config';
import { WorldItem } from './Items';
import { Player } from './Player';
import { Slime } from './Slime';
import { CircleBody, EnemyPersonality, Vec2 } from './types';

const STEER_OFFSETS = [
  0,
  0.32,
  -0.32,
  0.66,
  -0.66,
  1.05,
  -1.05,
  1.48,
  -1.48,
  1.95,
  -1.95,
];

function scoreDirection(
  slime: Slime,
  dirX: number,
  dirY: number,
  obstacles: CircleBody[],
  lookAhead: number,
  worldWidth: number,
  worldHeight: number,
): number {
  let clearance = 1.0;
  const paddedRadius = slime.radius + 6;

  for (const obs of obstacles) {
    const relX = obs.x - slime.x;
    const relY = obs.y - slime.y;
    const combinedR = paddedRadius + obs.radius;

    const maxCheck = lookAhead + combinedR;
    const distSq = relX * relX + relY * relY;
    if (distSq > maxCheck * maxCheck) continue;

    const proj = relX * dirX + relY * dirY;
    if (proj < -obs.radius * 0.25 || proj > lookAhead + obs.radius) continue;

    const clampedProj = Math.max(0, Math.min(lookAhead, proj));
    const closestX = relX - dirX * clampedProj;
    const closestY = relY - dirY * clampedProj;
    const perpDistSq = closestX * closestX + closestY * closestY;

    if (perpDistSq < combinedR * combinedR) {
      const ratio = Math.max(0, clampedProj / lookAhead);
      const hitScore = ratio * 0.65;
      if (hitScore < clearance) {
        clearance = hitScore;
      }
    }
  }

  const probeX = slime.x + dirX * Math.min(lookAhead, slime.radius + 28);
  const probeY = slime.y + dirY * Math.min(lookAhead, slime.radius + 28);
  if (
    probeX < slime.radius ||
    probeX > worldWidth - slime.radius ||
    probeY < slime.radius ||
    probeY > worldHeight - slime.radius
  ) {
    clearance *= 0.25;
  }

  return clearance;
}

export interface EnemyAIOptions {
  dt: number;
  slimes: Slime[];
  player: Player;
  items: WorldItem[];
  curnocopiaPos: Vec2;
  solidObstacles: CircleBody[];
  hungryMigrationActive: boolean;
  jumpFrequencyMult?: number;
  worldWidth?: number;
  worldHeight?: number;
}

/**
 * Updates autonomous Wild/Gray Slime AI with obstacle avoidance and personality behaviors.
 * When `hungryMigrationActive` is true, ALL enemies prioritize pursuing the Curnocopia.
 */
export function updateEnemyAI(opts: EnemyAIOptions): void {
  const { dt, slimes, player, items, curnocopiaPos, solidObstacles, hungryMigrationActive } = opts;
  const worldWidth = opts.worldWidth ?? GAME_CONFIG.worldWidth;
  const worldHeight = opts.worldHeight ?? GAME_CONFIG.worldHeight;
  const lookAhead = GAME_CONFIG.enemyAvoidanceLookAhead;

  for (const slime of slimes) {
    if (!slime.isEnemy || slime.despawned || slime.carried || slime.inThrowArc) continue;

    if (slime.isStunned || slime.isKnockedUp) {
      slime.vx = 0;
      slime.vy = 0;
      continue;
    }

    // Wild Slimes jump occasionally (landing triggers Impact)
    if (slime.jumpCooldown > 0) {
      slime.jumpCooldown -= dt;
    } else if (!slime.inThrowArc) {
      const freqMult = Math.max(0.25, opts.jumpFrequencyMult ?? 1);
      slime.jumpCooldown =
        (GAME_CONFIG.enemyJumpMinCooldown +
          Math.random() * (GAME_CONFIG.enemyJumpMaxCooldown - GAME_CONFIG.enemyJumpMinCooldown)) /
        freqMult;
      slime.isJumpingFromAI = true;
      slime.knockUp(GAME_CONFIG.enemyJumpVelocity);
      continue;
    }

    if (!hungryMigrationActive && slime.personality === EnemyPersonality.Lazy) {
      if (slime.lazyPauseTimer > 0) {
        slime.lazyPauseTimer = Math.max(0, slime.lazyPauseTimer - dt);
        slime.vx = 0;
        slime.vy = 0;
        continue;
      }
      slime.lazyMoveTimer -= dt;
      if (slime.lazyMoveTimer <= 0) {
        slime.lazyPauseTimer = 1.1;
        slime.lazyMoveTimer = 2.6;
        slime.vx = 0;
        slime.vy = 0;
        continue;
      }
    }

    let targetX = curnocopiaPos.x;
    let targetY = curnocopiaPos.y;
    let flee = false;

    if (!hungryMigrationActive) {
      if (slime.personality === EnemyPersonality.Hungry) {
        let bestDistSq = 360 * 360;
        for (const item of items) {
          if (!item.isGrowthItem || item.carried || item.consumed) continue;
          const dSq = (item.x - slime.x) ** 2 + (item.y - slime.y) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            targetX = item.x;
            targetY = item.y;
          }
        }
      } else if (slime.personality === EnemyPersonality.Hostile) {
        let bestDistSq = 310 * 310;
        let foundHostileTarget = false;
        const playerDistSq = (player.x - slime.x) ** 2 + (player.y - slime.y) ** 2;
        if (playerDistSq < bestDistSq) {
          bestDistSq = playerDistSq;
          targetX = player.x;
          targetY = player.y;
          foundHostileTarget = true;
        }
        for (const other of slimes) {
          if (other.isEnemy || other.carried || other.despawned) continue;
          const dSq = (other.x - slime.x) ** 2 + (other.y - slime.y) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            targetX = other.x;
            targetY = other.y;
            foundHostileTarget = true;
          }
        }
        if (!foundHostileTarget) {
          targetX = curnocopiaPos.x;
          targetY = curnocopiaPos.y;
        }
      } else if (slime.personality === EnemyPersonality.Coward) {
        let threatX = player.x;
        let threatY = player.y;
        let minThreatSq = (player.x - slime.x) ** 2 + (player.y - slime.y) ** 2;
        for (const other of slimes) {
          if (other.isEnemy || other.carried || other.despawned) continue;
          const dSq = (other.x - slime.x) ** 2 + (other.y - slime.y) ** 2;
          if (dSq < minThreatSq) {
            minThreatSq = dSq;
            threatX = other.x;
            threatY = other.y;
          }
        }
        if (minThreatSq < 190 * 190) {
          targetX = threatX;
          targetY = threatY;
          flee = true;
        }
      }
    }

    const toX = flee ? slime.x - targetX : targetX - slime.x;
    const toY = flee ? slime.y - targetY : targetY - slime.y;
    const dist = Math.hypot(toX, toY);

    if (dist < 4) {
      slime.vx = 0;
      slime.vy = 0;
      continue;
    }

    const baseAngle = Math.atan2(toY, toX);
    let bestAngle = baseAngle;
    let bestScore = -Infinity;
    const preferSign = slime.id.charCodeAt(slime.id.length - 1) % 2 === 0 ? 1 : -1;

    for (const rawOffset of STEER_OFFSETS) {
      const offset = rawOffset * preferSign;
      const angle = baseAngle + offset;
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);

      const clearance = scoreDirection(
        slime,
        dirX,
        dirY,
        solidObstacles,
        lookAhead,
        worldWidth,
        worldHeight,
      );
      const alignment = Math.cos(offset);
      const score = clearance * 2.2 + alignment * 0.9;

      if (score > bestScore) {
        bestScore = score;
        bestAngle = angle;
      }
    }

    const speed = slime.effectiveSpeed;
    slime.vx = Math.cos(bestAngle) * speed;
    slime.vy = Math.sin(bestAngle) * speed;
  }
}
