// Pixel Village Pack (CC0, by lazydev) — tile + icon loading.
// The pack lives in public/assets/pixel-village/ and is served
// relative to the page, so the paths work both locally and on
// GitHub Pages (no leading slash — the site sits under a subpath).
// Images load async; the world falls back to its procedural fill
// until a tile is ready, so the game never waits on art.

const BASE = 'assets/pixel-village/';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('failed to load ' + src));
    img.src = src;
  });
}

/** The ground/water tile sets, once loaded (null until then). */
export interface TileSet {
  /** Meadow/forest grass, 6 variants. */
  grass: HTMLImageElement[];
  /** Worn dirt, 4 variants. */
  dirt: HTMLImageElement[];
  /** Water, 3 animation frames (cycle by tick). */
  water: HTMLImageElement[];
  /** Dry-wastes autumn grass, 4 variants. */
  autumn: HTMLImageElement[];
}

let tiles: TileSet | null = null;
let tilesPromise: Promise<TileSet> | null = null;

/** Start loading the ground/water tiles (idempotent). Resolves
 * with the set; a single failed file rejects the whole set and
 * the world keeps its procedural fill. */
export function loadTiles(): Promise<TileSet> {
  if (tilesPromise) return tilesPromise;
  tilesPromise = (async () => {
    const [grass, dirt, water, autumn] = await Promise.all([
      Promise.all([0, 1, 2, 3, 4, 5].map((i) => loadImage(`${BASE}tiles/grass_${i}.png`))),
      Promise.all([0, 1, 2, 3].map((i) => loadImage(`${BASE}tiles/dirt_${i}.png`))),
      Promise.all([0, 1, 2].map((i) => loadImage(`${BASE}tiles/water_${i}.png`))),
      Promise.all([0, 1, 2, 3].map((i) => loadImage(`${BASE}tiles/grass_autumn_${i}.png`))),
    ]);
    tiles = { grass, dirt, water, autumn };
    return tiles;
  })();
  // A failed load must not poison later calls — retry next time.
  tilesPromise.catch(() => {
    tilesPromise = null;
  });
  return tilesPromise;
}

/** The loaded tile set, or null while it is still loading (or if
 * loading failed). The world uses its procedural fill then. */
export function tileImages(): TileSet | null {
  return tiles;
}

/** Item icon for a game item id, as a pack image path (relative).
 * Matches the pack's own art: the log pile is the wood, the blue
 * sapphire reads as a blueberry at icon size, the apple is the
 * golden apple, the leaf is the sapling, the bed and table are
 * the pack's own props, and the wooden wall is the plank texture. */
export const ITEM_ICON_SRC: Record<string, string> = {
  wood: `${BASE}decor/log_pile.png`,
  berry: `${BASE}icons-50/16px/gem-sapphire.png`,
  goldenApple: `${BASE}icons-50/16px/food-apple.png`,
  bed: `${BASE}props/bed.png`,
  sapling: `${BASE}icons-50/16px/herb-leaf.png`,
  craftingTable: `${BASE}props/table.png`,
  plank: `${BASE}tiles/wall_wood_0.png`,
};
