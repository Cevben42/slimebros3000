import { GAME_CONFIG } from './config';
import { Slime } from './Slime';
import { CircleBody, Vec2 } from './types';

// Candidate steering angle offsets (radians) tested symmetrically around desired pursuit heading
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

/**
 * Checks minimum clearance score along a ray of length `lookAhead` for a circular agent.
 * Returns 1.0 when completely clear, or a lower penalty value proportional to closeness.
 */
function scoreDirection(
  slime: Slime,
  dirX: number,
  dirY: number,
  obstacles: CircleBody[],
  lookAhead: number,
): number {
  let clearance = 1.0;
  const paddedRadius = slime.radius + 6;

  for (const obs of obstacles) {
    const relX = obs.x - slime.x;
    const relY = obs.y - slime.y;
    const combinedR = paddedRadius + obs.radius;

    // Quick bounding reject
    const maxCheck = lookAhead + combinedR;
    const distSq = relX * relX + relY * relY;
    if (distSq > maxCheck * maxCheck) continue;

    // Projection along candidate direction
    const proj = relX * dirX + relY * dirY;
    if (proj < -obs.radius * 0.25 || proj > lookAhead + obs.radius) continue;

    // Closest distance squared from obstacle center to forward ray segment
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

  // Discourage steering directly into outer map walls
  const probeX = slime.x + dirX * Math.min(lookAhead, slime.radius + 28);
  const probeY = slime.y + dirY * Math.min(lookAhead, slime.radius + 28);
  if (
    probeX < slime.radius ||
    probeX > GAME_CONFIG.worldWidth - slime.radius ||
    probeY < slime.radius ||
    probeY > GAME_CONFIG.worldHeight - slime.radius
  ) {
    clearance *= 0.25;
  }

  return clearance;
}

/**
 * Updates autonomous Gray Slime pursuit toward the Curnocopia with simple circular obstacle avoidance.
 */
export function updateEnemyAI(
  slimes: Slime[],
  curnocopiaPos: Vec2,
  solidObstacles: CircleBody[],
): void {
  const lookAhead = GAME_CONFIG.enemyAvoidanceLookAhead;

  for (const slime of slimes) {
    if (!slime.isEnemy) continue;

    if (slime.isStunned) {
      slime.vx = 0;
      slime.vy = 0;
      continue;
    }

    const toX = curnocopiaPos.x - slime.x;
    const toY = curnocopiaPos.y - slime.y;
    const dist = Math.hypot(toX, toY);

    if (dist < 4) {
      slime.vx = 0;
      slime.vy = 0;
      continue;
    }

    const baseAngle = Math.atan2(toY, toX);
    let bestAngle = baseAngle;
    let bestScore = -Infinity;

    // Slight deterministic handedness per slime prevents two enemies symmetrically dithering forever
    const preferSign = slime.id.charCodeAt(slime.id.length - 1) % 2 === 0 ? 1 : -1;

    for (const rawOffset of STEER_OFFSETS) {
      const offset = rawOffset * preferSign;
      const angle = baseAngle + offset;
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);

      const clearance = scoreDirection(slime, dirX, dirY, solidObstacles, lookAhead);
      const alignment = Math.cos(offset); // 1 straight toward Curnocopia
      const score = clearance * 2.2 + alignment * 0.9;

      if (score > bestScore) {
        bestScore = score;
        bestAngle = angle;
      }
    }

    slime.vx = Math.cos(bestAngle) * slime.baseSpeed;
    slime.vy = Math.sin(bestAngle) * slime.baseSpeed;
  }
}
