import { GAME_CONFIG } from './config';
import { MapId, PlayableMapId, Vec2 } from './types';

export enum TerrainKind {
  Grass = 'grass', // green
  Water = 'water', // blue river / pool
  Ocean = 'ocean', // deep blue ocean (Islands map)
  HotSpring = 'hot_spring', // warm cyan-blue slowing pool (Geyser Land)
  Bridge = 'bridge', // brown wooden bridge
  Asphalt = 'asphalt', // gray geyser land
  Geyser = 'geyser', // white knock-up & stun vent
}

export interface TerrainMeta {
  kind: TerrainKind;
  label: string;
  baseColor: string;
  altColor: string;
  speedMultiplier: number;
  isWaterLike: boolean;
  isLand: boolean;
}

export const TERRAIN_META: Record<TerrainKind, TerrainMeta> = {
  [TerrainKind.Grass]: {
    kind: TerrainKind.Grass,
    label: 'Grass',
    baseColor: '#56a34c',
    altColor: '#4e9645',
    speedMultiplier: 1.0,
    isWaterLike: false,
    isLand: true,
  },
  [TerrainKind.Water]: {
    kind: TerrainKind.Water,
    label: 'River / Water',
    baseColor: '#2f7fd1',
    altColor: '#2972bf',
    speedMultiplier: 0.56,
    isWaterLike: true,
    isLand: false,
  },
  [TerrainKind.Ocean]: {
    kind: TerrainKind.Ocean,
    label: 'Ocean',
    baseColor: '#1d5fa7',
    altColor: '#185496',
    speedMultiplier: 0.52,
    isWaterLike: true,
    isLand: false,
  },
  [TerrainKind.HotSpring]: {
    kind: TerrainKind.HotSpring,
    label: 'Hot Spring',
    baseColor: '#38bdf8',
    altColor: '#2daee8',
    speedMultiplier: 0.58,
    isWaterLike: true,
    isLand: false,
  },
  [TerrainKind.Bridge]: {
    kind: TerrainKind.Bridge,
    label: 'Bridge',
    baseColor: '#915c36',
    altColor: '#7c4c2a',
    speedMultiplier: 1.0,
    isWaterLike: false,
    isLand: true,
  },
  [TerrainKind.Asphalt]: {
    kind: TerrainKind.Asphalt,
    label: 'Geyser Land',
    baseColor: '#6b727a',
    altColor: '#5f666e',
    speedMultiplier: 1.0,
    isWaterLike: false,
    isLand: true,
  },
  [TerrainKind.Geyser]: {
    kind: TerrainKind.Geyser,
    label: 'Geyser',
    baseColor: '#f3f6f8',
    altColor: '#dce6ed',
    speedMultiplier: 1.0,
    isWaterLike: false,
    isLand: false,
  },
};

export interface SwayingBlade {
  x: number;
  y: number;
  height: number;
  phase: number;
  shade: string;
}

export interface GeyserCenter {
  x: number;
  y: number;
  col: number;
  row: number;
  radius: number;
}

export interface TerrainGrid {
  mapId: PlayableMapId;
  isPractice: boolean;
  tileSize: number;
  cols: number;
  rows: number;
  worldWidth: number;
  worldHeight: number;
  tiles: TerrainKind[][];
  geyserCenters: GeyserCenter[];
  swayingBlades: SwayingBlade[];
}

export function isWaterLikeTerrain(kind: TerrainKind): boolean {
  return TERRAIN_META[kind].isWaterLike;
}

export function isLandTerrain(kind: TerrainKind): boolean {
  return TERRAIN_META[kind].isLand;
}

function seededRand(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates patterned tactical terrain maps:
 * - River: Meandering central blue river with slight branches across green grass (+ central bridge)
 * - Plains: Flat green grass with swaying wind-blown blades
 * - Islands: Big blue ocean with a big central island & smaller outer islands linked by brown bridges
 * - GeyserLand: Gray land with slowing hot springs & knock-up white geysers
 * - Practice (Slimiopedia): Compact 1024x768 grassy plains arena
 */
export function createTerrainGrid(
  mapId: PlayableMapId,
  isPractice = false,
  rng: () => number = Math.random,
): TerrainGrid {
  const tileSize = GAME_CONFIG.gridSize;
  const worldWidth = isPractice ? GAME_CONFIG.practiceWidth : GAME_CONFIG.worldWidth;
  const worldHeight = isPractice ? GAME_CONFIG.practiceHeight : GAME_CONFIG.worldHeight;
  const cols = Math.ceil(worldWidth / tileSize);
  const rows = Math.ceil(worldHeight / tileSize);

  const fillAll = (kind: TerrainKind): TerrainKind[][] => {
    const grid: TerrainKind[][] = [];
    for (let r = 0; r < rows; r++) {
      grid.push(new Array<TerrainKind>(cols).fill(kind));
    }
    return grid;
  };

  let tiles: TerrainKind[][];
  const geyserCenters: GeyserCenter[] = [];
  const swayingBlades: SwayingBlade[] = [];
  const bladeRng = seededRand(Math.floor(rng() * 1_000_000) + 17);

  const setTile = (c: number, r: number, kind: TerrainKind) => {
    if (r >= 0 && r < rows && c >= 0 && c < cols) {
      tiles[r][c] = kind;
    }
  };

  const paintEllipse = (cx: number, cy: number, rx: number, ry: number, kind: TerrainKind) => {
    const r0 = Math.max(0, Math.floor(cy - ry));
    const r1 = Math.min(rows - 1, Math.ceil(cy + ry));
    const c0 = Math.max(0, Math.floor(cx - rx));
    const c1 = Math.min(cols - 1, Math.ceil(cx + rx));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const dx = (c - cx) / rx;
        const dy = (r - cy) / ry;
        if (dx * dx + dy * dy <= 1.0) {
          tiles[r][c] = kind;
        }
      }
    }
  };

  const paintBridgeLine = (c0: number, r0: number, c1: number, r1: number, width = 2) => {
    const steps = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0)) * 2;
    const half = Math.floor(width / 2);
    for (let i = 0; i <= steps; i++) {
      const t = steps === 0 ? 0 : i / steps;
      const c = Math.round(c0 + (c1 - c0) * t);
      const r = Math.round(r0 + (r1 - r0) * t);
      for (let dr = -half; dr <= half; dr++) {
        for (let dc = -half; dc <= half; dc++) {
          const nc = c + dc;
          const nr = r + dr;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && width > 1) {
            // Keep bridges compact (~2 tiles thick)
            if (Math.abs(dc) === half && Math.abs(dr) === half) continue;
            if (isWaterLikeTerrain(tiles[nr][nc])) {
              tiles[nr][nc] = TerrainKind.Bridge;
            }
          }
        }
      }
    }
  };

  const midC = Math.floor(cols / 2);
  const midR = Math.floor(rows / 2);

  if (isPractice || mapId === MapId.Plains) {
    // Pure flat green grass with wind-swaying blades
    tiles = fillAll(TerrainKind.Grass);
    const bladeCount = isPractice ? 130 : 280;
    const shades = ['#3a7d34', '#2f6d2b', '#6dc05f', '#46903f'];
    for (let i = 0; i < bladeCount; i++) {
      swayingBlades.push({
        x: 20 + bladeRng() * (worldWidth - 40),
        y: 20 + bladeRng() * (worldHeight - 40),
        height: 10 + bladeRng() * 10,
        phase: bladeRng() * Math.PI * 2,
        shade: shades[Math.floor(bladeRng() * shades.length)],
      });
    }
  } else if (mapId === MapId.River) {
    // Blue river meandering across the middle with slight branches
    tiles = fillAll(TerrainKind.Grass);
    const phaseShift = rng() * Math.PI * 2;
    const riverOffsetAtRow = (r: number) =>
      Math.round(Math.sin(r * 0.32 + phaseShift) * 1.4);

    // Determine whether river flows vertically or horizontally (vertical default feels classic, slight variation)
    for (let r = 0; r < rows; r++) {
      const centerC = midC + riverOffsetAtRow(r);
      for (let dc = -1; dc <= 1; dc++) {
        setTile(centerC + dc, r, TerrainKind.Water);
      }
    }

    // Two slight side branches extending west & east off the middle river
    const branchRowA = 5 + Math.floor(rng() * 3);
    const branchRowB = rows - 7 - Math.floor(rng() * 3);
    const startA = midC + riverOffsetAtRow(branchRowA);
    const startB = midC + riverOffsetAtRow(branchRowB);
    const lenA = 5 + Math.floor(rng() * 4);
    const lenB = 5 + Math.floor(rng() * 4);

    for (let i = 0; i < lenA; i++) {
      const c = startA - i;
      const r = branchRowA + Math.round(Math.sin(i * 0.7) * 0.8);
      setTile(c, r, TerrainKind.Water);
      if (i < lenA - 2) setTile(c, r + 1, TerrainKind.Water);
    }
    for (let i = 0; i < lenB; i++) {
      const c = startB + i;
      const r = branchRowB + Math.round(Math.cos(i * 0.7) * 0.8);
      setTile(c, r, TerrainKind.Water);
      if (i < lenB - 2) setTile(c, r - 1, TerrainKind.Water);
    }

    // Keep the dead-center Curnocopia dry on a wide wooden bridge crossing
    const centerShift = riverOffsetAtRow(midR);
    for (let r = midR - 1; r <= midR + 1; r++) {
      for (let c = midC + centerShift - 2; c <= midC + centerShift + 2; c++) {
        if (r >= 0 && r < rows && c >= 0 && c < cols && tiles[r][c] === TerrainKind.Water) {
          tiles[r][c] = TerrainKind.Bridge;
        }
      }
    }
    // Make sure the exact center pad is bridge/dry
    setTile(midC - 1, midR - 1, TerrainKind.Bridge);
    setTile(midC, midR - 1, TerrainKind.Bridge);
    setTile(midC - 1, midR, TerrainKind.Bridge);
    setTile(midC, midR, TerrainKind.Bridge);

    // Scatter a few subtle grass blades on River banks
    for (let i = 0; i < 80; i++) {
      const bx = 24 + bladeRng() * (worldWidth - 48);
      const by = 24 + bladeRng() * (worldHeight - 48);
      const tc = Math.min(cols - 1, Math.floor(bx / tileSize));
      const tr = Math.min(rows - 1, Math.floor(by / tileSize));
      if (tiles[tr][tc] === TerrainKind.Grass) {
        swayingBlades.push({
          x: bx,
          y: by,
          height: 8 + bladeRng() * 6,
          phase: bladeRng() * Math.PI * 2,
          shade: '#3a7d34',
        });
      }
    }
  } else if (mapId === MapId.Islands) {
    // Big blue ocean with a big central island and smaller outer islands connected by brown bridges
    tiles = fillAll(TerrainKind.Ocean);

    // Big central island
    paintEllipse(midC - 0.5, midR - 0.5, 5.8, 4.4, TerrainKind.Grass);

    // Outer islands (4 corners + randomized offsets)
    const outerIslands: Array<{ c: number; r: number; rx: number; ry: number }> = [
      { c: 5 + Math.floor(rng() * 2), r: 4 + Math.floor(rng() * 2), rx: 3.1, ry: 2.5 },
      { c: cols - 6 - Math.floor(rng() * 2), r: 4 + Math.floor(rng() * 2), rx: 3.2, ry: 2.5 },
      { c: 5 + Math.floor(rng() * 2), r: rows - 5 - Math.floor(rng() * 2), rx: 3.2, ry: 2.6 },
      { c: cols - 6 - Math.floor(rng() * 2), r: rows - 5 - Math.floor(rng() * 2), rx: 3.1, ry: 2.5 },
    ];
    for (const isl of outerIslands) {
      paintEllipse(isl.c, isl.r, isl.rx, isl.ry, TerrainKind.Grass);
      paintBridgeLine(isl.c, isl.r, midC - 0.5, midR - 0.5, 2);
    }

    // Two extra ring bridges between left/right pairs
    paintBridgeLine(outerIslands[0].c, outerIslands[0].r, outerIslands[1].c, outerIslands[1].r, 2);
    paintBridgeLine(outerIslands[2].c, outerIslands[2].r, outerIslands[3].c, outerIslands[3].r, 2);

    // Ensure a few swaying tufts on island grass
    for (let i = 0; i < 65; i++) {
      const bx = 24 + bladeRng() * (worldWidth - 48);
      const by = 24 + bladeRng() * (worldHeight - 48);
      const tc = Math.min(cols - 1, Math.floor(bx / tileSize));
      const tr = Math.min(rows - 1, Math.floor(by / tileSize));
      if (tiles[tr][tc] === TerrainKind.Grass) {
        swayingBlades.push({
          x: bx,
          y: by,
          height: 8 + bladeRng() * 5,
          phase: bladeRng() * Math.PI * 2,
          shade: '#3a7d34',
        });
      }
    }
  } else {
    // GeyserLand: gray asphalt land with slowing hot springs & white knock-up/stun geysers
    tiles = fillAll(TerrainKind.Asphalt);

    // 4-5 hot spring pools scattered around (avoiding dead center Curnocopia)
    const poolCenters: Array<[number, number, number, number]> = [
      [7, 5, 2.3, 1.8],
      [cols - 8, 6, 2.5, 1.9],
      [6, rows - 6, 2.4, 1.9],
      [cols - 7, rows - 6, 2.2, 1.7],
      [midC, 3, 2.1, 1.4],
    ];
    for (const [pc, pr, rx, ry] of poolCenters) {
      paintEllipse(
        pc + (rng() - 0.5) * 1.6,
        pr + (rng() - 0.5) * 1.2,
        rx,
        ry,
        TerrainKind.HotSpring,
      );
    }

    // White geyser vents (knock entities UP and stun them)
    const candidateGeysers: Array<[number, number]> = [
      [3, 4],
      [11, 3],
      [20, 4],
      [28, 5],
      [4, 11],
      [27, 11],
      [10, 17],
      [21, 17],
      [3, 18],
      [28, 18],
      [midC - 4, midR + 1],
      [midC + 4, midR - 1],
    ];
    for (const [gc, gr] of candidateGeysers) {
      const c = Math.max(2, Math.min(cols - 3, gc + Math.round((rng() - 0.5) * 1.2)));
      const r = Math.max(2, Math.min(rows - 3, gr + Math.round((rng() - 0.5) * 1.2)));
      // Keep center Curnocopia clear
      if (Math.abs(c - midC) <= 2 && Math.abs(r - midR) <= 2) continue;
      if (tiles[r][c] === TerrainKind.Geyser) continue;
      tiles[r][c] = TerrainKind.Geyser;
      geyserCenters.push({
        col: c,
        row: r,
        x: c * tileSize + tileSize / 2,
        y: r * tileSize + tileSize / 2,
        radius: 26,
      });
    }
  }

  return {
    mapId: isPractice ? MapId.Plains : mapId,
    isPractice,
    tileSize,
    cols,
    rows,
    worldWidth,
    worldHeight,
    tiles,
    geyserCenters,
    swayingBlades,
  };
}

export function getTerrainAt(grid: TerrainGrid, worldX: number, worldY: number): TerrainKind {
  const c = Math.max(0, Math.min(grid.cols - 1, Math.floor(worldX / grid.tileSize)));
  const r = Math.max(0, Math.min(grid.rows - 1, Math.floor(worldY / grid.tileSize)));
  return grid.tiles[r][c];
}

export function findRandomLandPosition(
  grid: TerrainGrid,
  opts?: {
    margin?: number;
    avoid?: Vec2[];
    minAvoidDist?: number;
    rng?: () => number;
  },
): Vec2 {
  const margin = opts?.margin ?? 72;
  const avoid = opts?.avoid ?? [];
  const minDistSq = (opts?.minAvoidDist ?? 130) ** 2;
  const rng = opts?.rng ?? Math.random;

  for (let attempt = 0; attempt < 90; attempt++) {
    const x = margin + rng() * Math.max(32, grid.worldWidth - margin * 2);
    const y = margin + rng() * Math.max(32, grid.worldHeight - margin * 2);
    const kind = getTerrainAt(grid, x, y);
    if (!isLandTerrain(kind)) continue;

    let tooClose = false;
    for (const pt of avoid) {
      if ((x - pt.x) ** 2 + (y - pt.y) ** 2 < minDistSq) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) return { x, y };
  }

  // Fallback: pick any land tile center
  const landCoords: Vec2[] = [];
  for (let r = 1; r < grid.rows - 1; r++) {
    for (let c = 1; c < grid.cols - 1; c++) {
      if (isLandTerrain(grid.tiles[r][c])) {
        landCoords.push({ x: c * grid.tileSize + grid.tileSize / 2, y: r * grid.tileSize + grid.tileSize / 2 });
      }
    }
  }
  if (landCoords.length > 0) {
    return landCoords[Math.floor(rng() * landCoords.length)];
  }
  return { x: grid.worldWidth / 2, y: grid.worldHeight / 2 };
}

/**
 * Renders the biome terrain grid with animated ripples, swaying grass blades,
 * wooden bridge planks, hot springs, and bubbling white geysers.
 */
export function renderTerrainGrid(
  ctx: CanvasRenderingContext2D,
  grid: TerrainGrid,
  camX: number,
  camY: number,
  viewW: number,
  viewH: number,
  elapsedTime: number,
  showDebugGrid: boolean,
): void {
  const s = grid.tileSize;
  const cStart = Math.max(0, Math.floor(camX / s) - 1);
  const cEnd = Math.min(grid.cols - 1, Math.ceil((camX + viewW) / s) + 1);
  const rStart = Math.max(0, Math.floor(camY / s) - 1);
  const rEnd = Math.min(grid.rows - 1, Math.ceil((camY + viewH) / s) + 1);

  for (let r = rStart; r <= rEnd; r++) {
    for (let c = cStart; c <= cEnd; c++) {
      const kind = grid.tiles[r][c];
      const meta = TERRAIN_META[kind];
      const x = c * s;
      const y = r * s;
      const alt = (r + c) % 2 === 1;

      ctx.fillStyle = alt ? meta.altColor : meta.baseColor;
      ctx.fillRect(x, y, s, s);

      switch (kind) {
        case TerrainKind.Grass: {
          ctx.fillStyle = '#3f8339';
          const hash = (c * 31 + r * 17) % 5;
          if (hash === 0 || hash === 2) {
            ctx.fillRect(x + 14, y + 18, 3, 7);
            ctx.fillRect(x + 19, y + 16, 3, 9);
          } else if (hash === 1) {
            ctx.fillRect(x + 42, y + 36, 3, 8);
            ctx.fillRect(x + 47, y + 38, 3, 6);
          }
          break;
        }

        case TerrainKind.Water:
        case TerrainKind.Ocean: {
          const speed = kind === TerrainKind.Ocean ? 1.7 : 2.5;
          const phase = Math.sin(elapsedTime * speed + c * 0.9 + r * 0.7) * 5;
          ctx.fillStyle =
            kind === TerrainKind.Ocean
              ? 'rgba(191, 219, 254, 0.28)'
              : 'rgba(219, 238, 255, 0.36)';
          ctx.fillRect(x + 10 + phase, y + 18, 18, 3);
          ctx.fillRect(x + 30 - phase, y + 42, 20, 3);
          break;
        }

        case TerrainKind.HotSpring: {
          const phase = Math.sin(elapsedTime * 2.8 + c * 1.1 + r * 0.6) * 4;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
          ctx.beginPath();
          ctx.arc(x + 22 + phase, y + 24, 5, 0, Math.PI * 2);
          ctx.arc(x + 44 - phase, y + 42, 4, 0, Math.PI * 2);
          ctx.fill();
          break;
        }

        case TerrainKind.Bridge: {
          const waterLeft = c > 0 && isWaterLikeTerrain(grid.tiles[r][c - 1]);
          const waterRight = c < grid.cols - 1 && isWaterLikeTerrain(grid.tiles[r][c + 1]);
          const horizontalSpan = waterLeft || waterRight;

          ctx.fillStyle = '#5c3419';
          if (horizontalSpan) {
            ctx.fillRect(x, y, 5, s);
            ctx.fillRect(x + s - 5, y, 5, s);
            for (let py = 8; py < s; py += 16) {
              ctx.fillRect(x + 4, y + py, s - 8, 2);
            }
          } else {
            ctx.fillRect(x, y, s, 5);
            ctx.fillRect(x, y + s - 5, s, 5);
            for (let px = 8; px < s; px += 16) {
              ctx.fillRect(x + px, y + 4, 2, s - 8);
            }
          }
          break;
        }

        case TerrainKind.Asphalt: {
          ctx.fillStyle = '#545b62';
          ctx.fillRect(x + 10, y + 12, 6, 4);
          ctx.fillRect(x + 44, y + 46, 5, 4);
          ctx.fillStyle = '#808890';
          ctx.fillRect(x + 32, y + 20, 4, 3);
          break;
        }

        case TerrainKind.Geyser: {
          const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 4.4 + c * 1.1 + r * 0.8);
          ctx.fillStyle = '#cbd5e1';
          ctx.beginPath();
          ctx.arc(x + s / 2, y + s / 2, 24, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(x + s / 2, y + s / 2, 13 + pulse * 6, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = `rgba(224, 242, 254, ${0.45 + pulse * 0.5})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x + s / 2, y + s / 2, 18 + pulse * 10, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
      }

      if (showDebugGrid) {
        ctx.strokeStyle = 'rgba(24, 24, 27, 0.22)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, s, s);
      }
    }
  }

  // Wind-swaying grass blades (prominent on Plains & Practice arena)
  if (grid.swayingBlades.length > 0) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.5;
    for (const blade of grid.swayingBlades) {
      if (
        blade.x < camX - 24 ||
        blade.x > camX + viewW + 24 ||
        blade.y < camY - 24 ||
        blade.y > camY + viewH + 24
      ) {
        continue;
      }
      const sway = Math.sin(elapsedTime * 2.4 + blade.phase + blade.x * 0.015) * 6;
      ctx.strokeStyle = blade.shade;
      ctx.beginPath();
      ctx.moveTo(blade.x, blade.y);
      ctx.quadraticCurveTo(blade.x + sway * 0.45, blade.y - blade.height * 0.55, blade.x + sway, blade.y - blade.height);
      ctx.stroke();
    }
    ctx.restore();
  }
}
