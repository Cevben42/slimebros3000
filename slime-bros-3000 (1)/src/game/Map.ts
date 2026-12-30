import { WorldItem } from './Items';
import { Slime } from './Slime';
import { createTerrainGrid, findRandomLandPosition, TerrainGrid } from './TerrainMap';
import { ItemKind, MapId, PlayableMapId, SlimeKind, SpawnPoint } from './types';

export interface GeneratedMap {
  width: number;
  height: number;
  terrain: TerrainGrid;
  curnocopiaPos: { x: number; y: number };
  playerSpawn: { x: number; y: number };
  spawnPoints: SpawnPoint[];
  items: WorldItem[];
  slimes: Slime[];
}

/**
 * Generates a patterned arena map:
 * - Curnocopia ALWAYS spawns dead center.
 * - Player spawns at a RANDOM valid dry position away from center.
 */
export function createMatchMap(mapId: PlayableMapId): GeneratedMap {
  WorldItem.resetIdCounter();
  Slime.resetIdCounter();

  const terrain = createTerrainGrid(mapId, false);
  const width = terrain.worldWidth;
  const height = terrain.worldHeight;
  const curnocopiaPos = { x: width / 2, y: height / 2 };

  const playerSpawn = findRandomLandPosition(terrain, {
    margin: 96,
    avoid: [curnocopiaPos],
    minAvoidDist: 200,
  });

  const curnocopia = new WorldItem(ItemKind.Curnocopia, curnocopiaPos.x, curnocopiaPos.y);

  const spawnPoints: SpawnPoint[] = [
    { x: curnocopiaPos.x, y: curnocopiaPos.y, label: 'Curnocopia Center', kind: 'curnocopia' },
    { x: playerSpawn.x, y: playerSpawn.y, label: 'Player Spawn', kind: 'player' },
  ];

  return {
    width,
    height,
    terrain,
    curnocopiaPos,
    playerSpawn,
    spawnPoints,
    items: [curnocopia],
    slimes: [],
  };
}

/**
 * Generates the compact grassy Plains practice arena for Slimiopedia.
 * Places the chosen slime in the middle alongside practice Watermelon, Lime, Stone, and a dummy Gray Slime.
 */
export function createPracticeMap(slimeKind: SlimeKind): GeneratedMap {
  WorldItem.resetIdCounter();
  Slime.resetIdCounter();

  const terrain = createTerrainGrid(MapId.Plains, true);
  const width = terrain.worldWidth;
  const height = terrain.worldHeight;
  const center = { x: width / 2, y: height / 2 };
  const playerSpawn = { x: center.x - 150, y: center.y + 40 };

  const items: WorldItem[] = [
    new WorldItem(ItemKind.Curnocopia, center.x + 210, center.y - 120),
    new WorldItem(ItemKind.Watermelon, center.x - 60, center.y + 125),
    new WorldItem(ItemKind.Lime, center.x + 20, center.y + 125),
    new WorldItem(ItemKind.Stone, center.x - 210, center.y - 110),
  ];

  const practiceSlime = new Slime(slimeKind, center.x, center.y, {
    initiallyDeployed: slimeKind === SlimeKind.CiceroIV || slimeKind === SlimeKind.Gray,
  });

  const slimes: Slime[] = [practiceSlime];
  if (slimeKind !== SlimeKind.Gray) {
    slimes.push(new Slime(SlimeKind.Gray, center.x + 190, center.y + 85, { initiallyDeployed: true }));
  }

  return {
    width,
    height,
    terrain,
    curnocopiaPos: { x: center.x + 210, y: center.y - 120 },
    playerSpawn,
    spawnPoints: [
      { x: playerSpawn.x, y: playerSpawn.y, label: 'Practice Start', kind: 'player' },
      { x: center.x, y: center.y, label: 'Practice Slime', kind: 'curnocopia' },
    ],
    items,
    slimes,
  };
}
