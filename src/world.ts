// World — an unbounded field of empty green chunks.
// There is no border: walking past the edge of generated terrain
// generates the next chunk (16x16 tiles of grass, nothing else).
// Every tile's look is a deterministic hash of its coordinates, so the
// same tile looks the same on every load, in any direction — including
// negative coordinates west and north of spawn.

export const TILE = 32;

/** Tiles per chunk edge. */
export const CHUNK_TILES = 16;

/** Where the player starts. Trees never grow within 5 tiles of it. */
export const SPAWN = { x: 32, y: 32 };
/** No tree within this many tiles of spawn (Chebyshev distance). */
const TREE_CLEAR_RADIUS = 5;

/** Foot traffic: passes over one tile before it is fully dirt. */
export const DIRT_WEAR_FULL = 10;

export interface Chunk {
  cx: number;
  cy: number;
}

export class World {
  /** World seed: 0 is the original layout; any other seed re-rolls
   * the grass pattern, the coast's wobble, the rivers' winding and
   * all vegetation (trees, bushes, tufts) — the same seed always
   * makes the same world. */
  static seed = 0;

  /** Set the seed before the world is drawn. */
  static setSeed(s: number): void {
    World.seed = Math.floor(Math.abs(s)) % 2147483647;
  }

  /** 0..2π phase derived from the seed (0 when the seed is 0, so the
   * original world is reproduced exactly). */
  private static seedPhase(): number {
    return ((World.seed % 1000) / 1000) * Math.PI * 2;
  }

  /** Generated chunks, keyed "cx,cy". */
  private chunks = new Map<string, Chunk>();
  /** Foot traffic: passes over each tile, keyed "tx,ty". Walking the
   * same tiles wears the grass into a dirt path (see landColor). */
  private wear = new Map<string, number>();

  /** Chunk keys (for saving the explored area / fog of discovery). */
  chunkKeys(): string[] {
    return [...this.chunks.keys()];
  }

  /** Re-generate the given chunks (restoring the explored area). */
  restoreChunks(keys: string[]): void {
    for (const k of keys) {
      const [cx, cy] = k.split(',').map(Number);
      if (Number.isFinite(cx) && Number.isFinite(cy)) this.ensureChunk(cx, cy);
    }
  }

  /** Foot-traffic entries (for saving dirt paths). */
  wearEntries(): [string, number][] {
    return [...this.wear.entries()];
  }

  /** Restore foot traffic (dirt paths) from a save. */
  setWear(entries: [string, number][]): void {
    this.wear.clear();
    for (const [k, v] of entries) {
      if (typeof k === 'string' && typeof v === 'number' && v > 0) this.wear.set(k, Math.min(v, 50));
    }
  }

  /** Passes the player has made over tile (tx, ty). */
  wearAt(tx: number, ty: number): number {
    return this.wear.get(tx + ',' + ty) ?? 0;
  }

  /** Record one pass over tile (tx, ty). Capped so values stay small. */
  addWear(tx: number, ty: number): void {
    const k = tx + ',' + ty;
    this.wear.set(k, Math.min((this.wear.get(k) ?? 0) + 1, 50));
  }

  /** Regrowth: every worn tile loses one pass of wear. A path nobody
   * walks slowly turns back to grass — lightly worn tiles fade in a
   * couple of minutes, a fully worn path in ~10, a max-worn tile in
   * ~30. Entries that reach 0 are dropped. */
  decayWear(): void {
    for (const [k, v] of this.wear) {
      if (v <= 1) this.wear.delete(k);
      else this.wear.set(k, v - 1);
    }
  }

  /** 0..1: how far tile (tx, ty) has worn from grass toward dirt. */
  wearFraction(tx: number, ty: number): number {
    return Math.min(this.wearAt(tx, ty) / DIRT_WEAR_FULL, 1);
  }

  /** Land colour for a tile: grass green blended toward dirt brown
   * as foot traffic wears it (hue 108 -> 30, sat 46 -> 40), keeping
   * the per-tile lightness whisper so a path is not flat. */
  static landColor(tx: number, ty: number, wearF: number): string {
    const v = World.hash(tx, ty);
    const light = 42 + Math.floor(v * 8) - 4 + Math.round(2 * wearF); // 38..46, +2 dirt
    if (wearF <= 0) return `hsl(108, 46%, ${light}%)`;
    const hue = Math.round(108 - 78 * wearF);
    const sat = Math.round(46 - 6 * wearF);
    return `hsl(${hue}, ${sat}%, ${light}%)`;
  }

  /** Chunk coords containing tile (tx, ty). Floor division, so negative tiles work. */
  static chunkFor(tx: number, ty: number): { cx: number; cy: number } {
    return { cx: Math.floor(tx / CHUNK_TILES), cy: Math.floor(ty / CHUNK_TILES) };
  }

  /** Generate the chunk at (cx, cy) if it does not exist yet. */
  ensureChunk(cx: number, cy: number): Chunk {
    const key = cx + ',' + cy;
    let c = this.chunks.get(key);
    if (!c) {
      c = { cx, cy };
      this.chunks.set(key, c);
    }
    return c;
  }

  /** Generate the chunk containing tile (tx, ty). */
  ensureTile(tx: number, ty: number): Chunk {
    const { cx, cy } = World.chunkFor(tx, ty);
    return this.ensureChunk(cx, cy);
  }

  hasChunk(cx: number, cy: number): boolean {
    return this.chunks.has(cx + ',' + cy);
  }

  get chunkCount(): number {
    return this.chunks.size;
  }

  /** Min/max generated chunk coords, or null before anything generates.
   * The world map fits its view to this extent. */
  get chunkBounds(): { minCx: number; maxCx: number; minCy: number; maxCy: number } | null {
    if (this.chunks.size === 0) return null;
    let minCx = Infinity;
    let maxCx = -Infinity;
    let minCy = Infinity;
    let maxCy = -Infinity;
    for (const c of this.chunks.values()) {
      if (c.cx < minCx) minCx = c.cx;
      if (c.cx > maxCx) maxCx = c.cx;
      if (c.cy < minCy) minCy = c.cy;
      if (c.cy > maxCy) maxCy = c.cy;
    }
    return { minCx, maxCx, minCy, maxCy };
  }

  /** Deterministic 0..1 hash for a tile — same tile, same variation, every load. */
  static hash(tx: number, ty: number): number {
    // The seed mixes in, so a new seed re-rolls every hash-based
    // pattern (grass, trees, bushes, tufts). Seed 0 adds nothing,
    // so the original world is reproduced exactly.
    let h = (tx * 374761393 + ty * 668265263 + World.seed * 1013904223) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) % 1000) / 1000;
  }

  /**
   * The ocean's western coastline: tiles west of this x (at latitude
   * ty) are ocean. A wavy coast around x = -12, so from spawn (32,32)
   * the sea is ~38 tiles west.
   */
  static coastX(ty: number): number {
    const ph = World.seedPhase();
    return -12 + 8 * Math.sin(ty * 0.05 + ph) + 4 * Math.sin(ty * 0.13 + 1.7 + ph);
  }

  /** Deep water: the ocean west of the coast. Blocks movement (no swimming yet). */
  static isOcean(tx: number, ty: number): boolean {
    return tx < World.coastX(ty);
  }

  /**
   * Rivers run east-west, one every 64 tiles of latitude, winding
   * toward the ocean. Deep enough to block: you cannot walk across
   * (no bridges or fords yet) — they are real barriers, and the wide
   * 64-tile bands between them are open land.
   */
  static isRiver(tx: number, ty: number): boolean {
    const k0 = Math.round(ty / 64);
    const ph = World.seedPhase();
    for (let k = k0 - 1; k <= k0 + 1; k++) {
      const center = 64 * k + 6 * Math.sin(tx * 0.045 + k * 2.1 + ph) + 3 * Math.sin(tx * 0.11 + k * 1.3 + ph);
      if (Math.abs(ty - center) < 1.2) return true;
    }
    return false;
  }

  /** Any water: ocean or river. */
  static isWater(tx: number, ty: number): boolean {
    return World.isOcean(tx, ty) || World.isRiver(tx, ty);
  }

  /**
   * Vegetation, placed deterministically by hashing offset coords so
   * each kind rolls independently of the grass lightness hash.
   * Trees (~2% of land) block movement; bushes (~4%) and grass
   * tufts (~15%) are walkable scenery. Nothing grows on water, and
   * no tree grows within 5 tiles of spawn.
   */
  static isTree(tx: number, ty: number): boolean {
    if (World.isWater(tx, ty)) return false;
    if (Math.abs(tx - SPAWN.x) <= TREE_CLEAR_RADIUS && Math.abs(ty - SPAWN.y) <= TREE_CLEAR_RADIUS) return false;
    return World.hash(tx + 733, ty + 911) < 0.02;
  }

  static isBush(tx: number, ty: number): boolean {
    if (World.isWater(tx, ty) || World.isTree(tx, ty)) return false;
    return World.hash(tx + 1499, ty + 733) < 0.04;
  }

  static isTuft(tx: number, ty: number): boolean {
    if (World.isWater(tx, ty) || World.isTree(tx, ty) || World.isBush(tx, ty)) return false;
    return World.hash(tx + 2111, ty + 1709) < 0.15;
  }

  /** Boulders (~1% of land) block movement, like trees. Small rocks
   * (~2%) are walkable scenery. Wild flowers (~5%) are walkable too.
   * Nothing sits on water or on a tree, and no boulder grows within
   * 5 tiles of spawn (so you never start stuck). */
  static isBoulder(tx: number, ty: number): boolean {
    if (World.isWater(tx, ty) || World.isTree(tx, ty)) return false;
    if (Math.abs(tx - SPAWN.x) <= TREE_CLEAR_RADIUS && Math.abs(ty - SPAWN.y) <= TREE_CLEAR_RADIUS) return false;
    return World.hash(tx + 2909, ty + 1709) < 0.01;
  }

  static isRock(tx: number, ty: number): boolean {
    if (World.isWater(tx, ty) || World.isTree(tx, ty) || World.isBoulder(tx, ty)) return false;
    return World.hash(tx + 3301, ty + 2801) < 0.02;
  }

  static isFlower(tx: number, ty: number): boolean {
    if (World.isWater(tx, ty) || World.isTree(tx, ty) || World.isBush(tx, ty) || World.isTuft(tx, ty) || World.isBoulder(tx, ty) || World.isRock(tx, ty)) return false;
    return World.hash(tx + 4201, ty + 3901) < 0.05;
  }

  /** A flower's colour, picked by hash: red, yellow, white or purple. */
  static flowerColor(tx: number, ty: number): string {
    const v = World.hash(tx + 5101, ty + 4701);
    if (v < 0.25) return 'hsl(0, 70%, 55%)';
    if (v < 0.5) return 'hsl(50, 90%, 55%)';
    if (v < 0.75) return 'hsl(0, 0%, 92%)';
    return 'hsl(280, 60%, 62%)';
  }

  /** ~40% of trees are pines (a triangular evergreen); the rest are
   * round leafy trees. */
  static isPine(tx: number, ty: number): boolean {
    return World.hash(tx + 4001, ty + 3001) < 0.4;
  }

  /** Draw every visible grass tile. Speckles are individual fillRect dots. */
  draw(ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number): void {
    const x0 = Math.floor(camX / TILE);
    const y0 = Math.floor(camY / TILE);
    const x1 = Math.floor((camX + viewW) / TILE);
    const y1 = Math.floor((camY + viewH) / TILE);

    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        // Generate the chunk this tile belongs to as it comes into view.
        this.ensureTile(tx, ty);
        // World coordinates: the render transform already applies the
        // camera + zoom, so do NOT subtract camX/camY here. Subtracting
        // them too (the v4 zoom bug) applied the camera twice and
        // shifted the terrain off-screen, leaving flat background fill
        // across most of the view. camX/camY are only for culling above.
        const px = tx * TILE;
        const py = ty * TILE;
        const v = World.hash(tx, ty);
        if (World.isWater(tx, ty)) {
          // Water: blue with a ±3% lightness whisper, no grass speckles.
          const light = 46 + Math.floor(v * 6) - 3; // 43..49
          ctx.fillStyle = `hsl(212, 62%, ${light}%)`;
          ctx.fillRect(px, py, TILE, TILE);
          continue;
        }
        // Base grass with a ±4% lightness whisper, blended toward
        // dirt brown where foot traffic has worn the tile.
        const wearF = this.wearFraction(tx, ty);
        ctx.fillStyle = World.landColor(tx, ty, wearF);
        ctx.fillRect(px, py, TILE, TILE);
        // One or two darker blades of grass on some tiles — they
        // thin out as the dirt takes over (gone past half-worn).
        if (v > 0.72 && wearF < 0.5) {
          ctx.fillStyle = 'rgba(0, 60, 0, 0.18)';
          const ox = Math.floor(World.hash(tx + 1000, ty) * 26) + 2;
          const oy = Math.floor(World.hash(tx, ty + 1000) * 26) + 2;
          ctx.fillRect(px + ox, py + oy, 2, 3);
          ctx.fillRect(px + ((ox + 9) % 28), py + ((oy + 13) % 28), 2, 3);
        }
        // Vegetation on top of the ground. A tree is a trunk with a
        // canopy — a round leafy crown, or a pine's stacked triangles
        // — not a shrub: the trunk reads at the bottom of the tile
        // and the canopy sits above it. Boulders are big grey rocks,
        // small rocks are pebbles, flowers are a stem + coloured head.
        if (World.isTree(tx, ty)) {
          // Trunk (brown, at the bottom centre of the tile).
          ctx.fillStyle = 'hsl(25, 55%, 28%)';
          ctx.fillRect(px + 14, py + 20, 4, 10);
          if (World.isPine(tx, ty)) {
            // Pine: three stacked triangles, dark green, widest at the bottom.
            ctx.fillStyle = 'hsl(130, 45%, 24%)';
            ctx.beginPath();
            ctx.moveTo(px + 16, py + 1);
            ctx.lineTo(px + 24, py + 14);
            ctx.lineTo(px + 8, py + 14);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = 'hsl(130, 48%, 28%)';
            ctx.beginPath();
            ctx.moveTo(px + 16, py + 7);
            ctx.lineTo(px + 26, py + 21);
            ctx.lineTo(px + 6, py + 21);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = 'hsl(130, 50%, 32%)';
            ctx.beginPath();
            ctx.moveTo(px + 16, py + 13);
            ctx.lineTo(px + 25, py + 25);
            ctx.lineTo(px + 7, py + 25);
            ctx.closePath();
            ctx.fill();
          } else {
            // Leafy tree: a cluster of round canopy circles above the trunk.
            ctx.fillStyle = 'hsl(122, 45%, 24%)';
            ctx.beginPath();
            ctx.arc(px + 16, py + 11, 12, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'hsl(122, 48%, 30%)';
            ctx.beginPath();
            ctx.arc(px + 9, py + 16, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(px + 23, py + 16, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'hsl(122, 55%, 38%)';
            ctx.beginPath();
            ctx.arc(px + 13, py + 8, 6, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (World.isBoulder(tx, ty)) {
          // Boulder: a big grey rounded rock with a lighter top.
          ctx.fillStyle = 'hsl(0, 0%, 42%)';
          ctx.beginPath();
          ctx.arc(px + 16, py + 17, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'hsl(0, 0%, 58%)';
          ctx.beginPath();
          ctx.arc(px + 12, py + 13, 7, 0, Math.PI * 2);
          ctx.fill();
        } else if (World.isRock(tx, ty)) {
          // Small rocks: a few grey pebbles.
          ctx.fillStyle = 'hsl(0, 0%, 55%)';
          ctx.beginPath();
          ctx.arc(px + 12, py + 20, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(px + 20, py + 22, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'hsl(0, 0%, 65%)';
          ctx.beginPath();
          ctx.arc(px + 17, py + 16, 3, 0, Math.PI * 2);
          ctx.fill();
        } else if (World.isBush(tx, ty)) {
          ctx.fillStyle = 'hsl(115, 42%, 30%)';
          ctx.beginPath();
          ctx.arc(px + 16, py + 18, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'hsl(115, 48%, 38%)';
          ctx.beginPath();
          ctx.arc(px + 14, py + 16, 5, 0, Math.PI * 2);
          ctx.fill();
        } else if (World.isFlower(tx, ty)) {
          // Wild flower: a short stem and a coloured head.
          const bx = px + 10 + Math.floor(World.hash(tx + 600, ty) * 12);
          const by = py + 14 + Math.floor(World.hash(tx, ty + 600) * 8);
          ctx.strokeStyle = 'hsl(120, 45%, 30%)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(bx, by + 7);
          ctx.lineTo(bx, by);
          ctx.stroke();
          ctx.fillStyle = World.flowerColor(tx, ty);
          ctx.beginPath();
          ctx.arc(bx, by - 2, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'hsl(50, 90%, 60%)';
          ctx.beginPath();
          ctx.arc(bx, by - 2, 1, 0, Math.PI * 2);
          ctx.fill();
        } else if (World.isTuft(tx, ty)) {
          ctx.strokeStyle = 'hsl(95, 55%, 48%)';
          ctx.lineWidth = 1.5;
          const bx = px + 8 + Math.floor(World.hash(tx + 300, ty) * 14);
          const by = py + 12 + Math.floor(World.hash(tx, ty + 300) * 10);
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx - 2, by - 7);
          ctx.moveTo(bx + 3, by);
          ctx.lineTo(bx + 3, by - 8);
          ctx.moveTo(bx + 6, by);
          ctx.lineTo(bx + 8, by - 6);
          ctx.stroke();
        }
      }
    }
  }
}
