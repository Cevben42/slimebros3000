import { FRIENDLY_SLIME_KINDS, GAME_CONFIG } from './config';
import { WorldItem } from './Items';
import { Slime } from './Slime';
import { ItemKind, SlimeKind, SpawnPoint, StaticObstacle } from './types';

export interface GeneratedMap {
  width: number;
  height: number;
  playerSpawn: { x: number; y: number };
  curnocopiaSpawn: { x: number; y: number };
  spawnPoints: SpawnPoint[];
  staticObstacles: StaticObstacle[];
  items: WorldItem[];
  slimes: Slime[];
}

export function createPrototypeMap(): GeneratedMap {
  WorldItem.resetIdCounter();
  Slime.resetIdCounter();

  const width = GAME_CONFIG.worldWidth;
  const height = GAME_CONFIG.worldHeight;
  const cx = width / 2;
  const cy = height / 2;

  const playerSpawn = { x: cx, y: cy + 92 };
  const curnocopiaSpawn = { x: cx, y: cy };

  const enemySpawns: Array<{ x: number; y: number; label: string }> = [
    { x: 210, y: 210, label: 'Enemy Spawn NW' },
    { x: width - 210, y: 210, label: 'Enemy Spawn NE' },
    { x: 210, y: height - 210, label: 'Enemy Spawn SW' },
    { x: width - 210, y: height - 210, label: 'Enemy Spawn SE' },
  ];

  const spawnPoints: SpawnPoint[] = [
    { x: playerSpawn.x, y: playerSpawn.y, label: 'Player Spawn', kind: 'player' },
    { x: curnocopiaSpawn.x, y: curnocopiaSpawn.y, label: 'Curnocopia', kind: 'curnocopia' },
    ...enemySpawns.map((s) => ({ ...s, kind: 'enemy' as const })),
  ];

  const staticObstacles: StaticObstacle[] = [];
  const addObstacle = (x: number, y: number, radius = GAME_CONFIG.obstacleRadius) => {
    staticObstacles.push({
      id: `obs_${staticObstacles.length + 1}`,
      x,
      y,
      radius,
      label: 'Obstacle',
    });
  };

  // Symmetrical circular pillar obstacles around the arena for avoidance and flight testing
  const obstacleCoords: Array<[number, number, number?]> = [
    [cx - 330, cy - 230, 38],
    [cx - 330, cy - 150, 34],
    [cx + 330, cy - 230, 38],
    [cx + 330, cy - 150, 34],
    [cx - 330, cy + 230, 38],
    [cx - 330, cy + 150, 34],
    [cx + 330, cy + 230, 38],
    [cx + 330, cy + 150, 34],
    [cx - 610, cy, 42],
    [cx + 610, cy, 42],
    [cx, cy - 410, 42],
    [cx, cy + 410, 42],
    [470, 350, 36],
    [width - 470, 350, 36],
    [470, height - 350, 36],
    [width - 470, height - 350, 36],
  ];
  for (const [ox, oy, or] of obstacleCoords) {
    addObstacle(ox, oy, or);
  }

  const items: WorldItem[] = [];

  // Objective flag: Curnocopia
  items.push(new WorldItem(ItemKind.Curnocopia, curnocopiaSpawn.x, curnocopiaSpawn.y));

  // Place all 7 friendly slime Sigils in a neat readable arc above/around the central spawn
  const sigilSpacing = 98;
  const startX = cx - ((FRIENDLY_SLIME_KINDS.length - 1) * sigilSpacing) / 2;
  FRIENDLY_SLIME_KINDS.forEach((kind, index) => {
    items.push(new WorldItem(ItemKind.Sigil, startX + index * sigilSpacing, cy - 125, kind));
  });

  // Growth consumables: Limes and Cherries flanking the courtyard
  const fruitPositions: Array<[ItemKind, number, number]> = [
    [ItemKind.Lime, cx - 220, cy + 40],
    [ItemKind.Lime, cx - 220, cy + 115],
    [ItemKind.Cherries, cx - 150, cy + 175],
    [ItemKind.Cherries, cx - 75, cy + 210],
    [ItemKind.Lime, cx + 220, cy + 40],
    [ItemKind.Lime, cx + 220, cy + 115],
    [ItemKind.Cherries, cx + 150, cy + 175],
    [ItemKind.Cherries, cx + 75, cy + 210],
    // Extra distant fruits near flanks
    [ItemKind.Cherries, cx, cy - 285],
    [ItemKind.Lime, cx - 470, cy],
    [ItemKind.Lime, cx + 470, cy],
  ];
  for (const [kind, fx, fy] of fruitPositions) {
    items.push(new WorldItem(kind, fx, fy));
  }

  // Pickable/repositionable Stones
  const stonePositions: Array<[number, number]> = [
    [cx - 120, cy - 25],
    [cx + 120, cy - 25],
    [cx - 280, cy - 30],
    [cx + 280, cy - 30],
    [cx, cy - 210],
    [cx - 190, cy + 290],
    [cx + 190, cy + 290],
    [cx - 470, cy - 170],
    [cx + 470, cy - 170],
    [cx - 470, cy + 170],
    [cx + 470, cy + 170],
  ];
  for (const [sx, sy] of stonePositions) {
    items.push(new WorldItem(ItemKind.Stone, sx, sy));
  }

  // Initial enemy Gray Slimes spawned at corner spawn pads
  const slimes: Slime[] = [
    new Slime(SlimeKind.Gray, enemySpawns[0].x, enemySpawns[0].y, true),
    new Slime(SlimeKind.Gray, enemySpawns[1].x, enemySpawns[1].y, true),
    new Slime(SlimeKind.Gray, enemySpawns[2].x, enemySpawns[2].y, true),
    new Slime(SlimeKind.Gray, enemySpawns[3].x, enemySpawns[3].y, true),
  ];

  return {
    width,
    height,
    playerSpawn,
    curnocopiaSpawn,
    spawnPoints,
    staticObstacles,
    items,
    slimes,
  };
}
