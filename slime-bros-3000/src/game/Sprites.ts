import { SlimeKind, SpriteKey } from './types';

export const SPRITE_SHEET_URL = '/assets/aistudio/Slime_Bros_3000_ea95cdbd.png';

interface SpriteRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

// Exact 8x8-aligned bounding rectangles measured from the 512x512 transparent sprite sheet
const BASE_SPRITE_RECTS: Record<Exclude<SpriteKey, 'wallSlimeGray'>, SpriteRect> = {
  wallSlime: { sx: 0, sy: 32, sw: 128, sh: 96 },
  moatSlime: { sx: 128, sy: 16, sw: 120, sh: 104 },
  fireballSlime: { sx: 264, sy: 16, sw: 120, sh: 112 },
  flyingSlime: { sx: 384, sy: 8, sw: 128, sh: 88 },
  bigBaga: { sx: 24, sy: 128, sw: 208, sh: 128 },
  ciceroIV: { sx: 256, sy: 144, sw: 104, sh: 96 },
  pinky: { sx: 416, sy: 152, sw: 80, sh: 64 },
  graySlime: { sx: 16, sy: 288, sw: 96, sh: 96 },
  player: { sx: 152, sy: 288, sw: 88, sh: 96 },
  curnocopia: { sx: 264, sy: 272, sw: 104, sh: 96 },
  stone: { sx: 408, sy: 272, sw: 88, sh: 104 },
  sigil: { sx: 8, sy: 392, sw: 88, sh: 112 },
  cherries: { sx: 136, sy: 400, sw: 104, sh: 104 },
  fireball: { sx: 232, sy: 368, sw: 88, sh: 80 },
  lime: { sx: 336, sy: 400, sw: 56, sh: 48 },
  obstacle: { sx: 424, sy: 400, sw: 72, sh: 48 },
  moatPuddle: { sx: 272, sy: 464, sw: 168, sh: 40 },
};

export const SLIME_SPRITE_MAP: Record<SlimeKind, SpriteKey> = {
  [SlimeKind.Wall]: 'wallSlime',
  [SlimeKind.Moat]: 'moatSlime',
  [SlimeKind.Fireball]: 'fireballSlime',
  [SlimeKind.Flying]: 'flyingSlime',
  [SlimeKind.BigBaga]: 'bigBaga',
  [SlimeKind.CiceroIV]: 'ciceroIV',
  [SlimeKind.Pinky]: 'pinky',
  [SlimeKind.Gray]: 'graySlime',
};

export class SpriteAtlas {
  private sprites: Partial<Record<SpriteKey, HTMLCanvasElement>> = {};
  private loaded = false;

  load(): Promise<void> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.sliceSheet(img);
        this.loaded = true;
        resolve();
      };
      img.onerror = () => {
        this.loaded = false;
        resolve();
      };
      img.src = SPRITE_SHEET_URL;
    });
  }

  private sliceSheet(img: HTMLImageElement): void {
    const keys = Object.keys(BASE_SPRITE_RECTS) as Array<Exclude<SpriteKey, 'wallSlimeGray'>>;
    for (const key of keys) {
      const { sx, sy, sw, sh } = BASE_SPRITE_RECTS[key];
      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      this.sprites[key] = canvas;
    }

    // Create grayscale copy of Wall Slime for its deployed physical barrier
    const wall = this.sprites.wallSlime;
    if (wall) {
      const grayCanvas = document.createElement('canvas');
      grayCanvas.width = wall.width;
      grayCanvas.height = wall.height;
      const gctx = grayCanvas.getContext('2d');
      if (gctx) {
        gctx.imageSmoothingEnabled = false;
        gctx.drawImage(wall, 0, 0);
        const imageData = gctx.getImageData(0, 0, wall.width, wall.height);
        const d = imageData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] === 0) continue;
          const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
          // Slightly brighten & desaturate for immediate stone-copy distinction
          const v = lum < 35 ? lum : Math.min(215, Math.round(lum * 1.15 + 16));
          d[i] = v;
          d[i + 1] = v;
          d[i + 2] = v;
        }
        gctx.putImageData(imageData, 0, 0);
        this.sprites.wallSlimeGray = grayCanvas;
      }
    }
  }

  getDataUrl(key: SpriteKey): string | null {
    return this.sprites[key]?.toDataURL() ?? null;
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  /**
   * Draws a sprite centered at (cx, cy), preserving aspect ratio so its largest side matches `size`.
   * Falls back to a simple colored circle placeholder if the sprite has not loaded.
   */
  draw(
    ctx: CanvasRenderingContext2D,
    key: SpriteKey,
    cx: number,
    cy: number,
    size: number,
    fallbackColor: string,
    options?: {
      rotation?: number;
      alpha?: number;
      widthOverride?: number;
      heightOverride?: number;
    },
  ): void {
    const sprite = this.sprites[key];
    ctx.save();
    if (options?.alpha !== undefined) {
      ctx.globalAlpha = options.alpha;
    }
    ctx.translate(cx, cy);
    if (options?.rotation) {
      ctx.rotate(options.rotation);
    }
    if (sprite) {
      ctx.imageSmoothingEnabled = false;
      const scale = size / Math.max(sprite.width, sprite.height);
      const dw = options?.widthOverride ?? sprite.width * scale;
      const dh = options?.heightOverride ?? sprite.height * scale;
      ctx.drawImage(sprite, -dw / 2, -dh / 2, dw, dh);
    } else {
      ctx.fillStyle = fallbackColor;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
}

