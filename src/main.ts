// Hollowvale v1 — blank world: green grass + player sprite + tick clock.
// Game loop: requestAnimationFrame ONLY draws. All logic advances on the
// 600ms tick clock (see tick.ts). While a direction is held the player
// steps exactly 1 tile per tick; the sprite glides between tiles.

import { TickClock } from './tick';
import { World, TILE, CHUNK_TILES, SPAWN } from './world';
import { Input, type Dir } from './input';

interface Vec {
  x: number;
  y: number;
}

/** RuneScape run speed: tiles stepped per 600ms tick. */
const RUN_TILES_PER_TICK = 2;
/** Zoom limits and per-tap step (x1.25). */
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 5;
const ZOOM_STEP = 1.25;
/** Minimap: a 32x32-tile window around the player at 4px per tile. */
const MINIMAP_TILES = 32;
const MINIMAP_SCALE = 4;
const MINIMAP_PX = 128;
/** World map: px per tile (default 5 = 64 tiles across the 320px
 * canvas), per-tap zoom step (x1.5), and the clamp range. */
const MAP_SCALE_DEFAULT = 5;
const MAP_SCALE_MIN = 1;
const MAP_SCALE_MAX = 16;
const MAP_ZOOM_STEP = 1.5;

/** Character stats — assigned in the creator from 15 points, all
 * starting at 0. No system reads them yet; shown as-is. */
type Stats = { str: number; dex: number; con: number; int: number; wis: number; luck: number };

/** Stat points a new character gets to assign in the creator. */
const CREATOR_POINTS = 15;

/** Ticks between regrowth passes (60 ticks = 36 real seconds). A
 * lightly worn tile fades in a couple of minutes; full dirt takes
 * ~6 minutes, a max-worn tile ~30. */
const WEAR_DECAY_TICKS = 60;

/** Save format (localStorage `hollowvale-save-v1`). Versioned so an
 * old save can be recognised and ignored rather than misread. */
interface SaveData {
  version: 1;
  seed: number;
  tick: number;
  player: {
    name: string;
    tile: Vec;
    facing: Dir;
    level: number;
    xp: number;
    hp: number;
    maxHp: number;
    stats: Stats;
    pointsLeft: number;
    skills: { name: string; level: number; xp: number }[];
    items: string[];
    equipment: Record<string, string | null>;
    runMode: boolean;
    showMinimap: boolean;
    showReadout: boolean;
  };
  wear: [string, number][];
  chunks: string[];
  npcs: { id: string; met: boolean; favor: number }[];
}

const SAVE_KEY = 'hollowvale-save-v1';

/** Read the save from localStorage, or null (none / unreadable). */
function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as SaveData;
    if (data.version !== 1 || typeof data.seed !== 'number' || !data.player) return null;
    return data;
  } catch {
    return null;
  }
}

/** A random world seed for a new game. */
function randomSeed(): number {
  return Math.floor(Math.random() * 2147483647);
}

/** People of the valley. Each has a home tile near spawn (the exact
 * tile is the nearest walkable one, so a tree or boulder never sits
 * on them), a greeting, and something they tell you. Meeting someone
 * adds them to the logbook; talking to them raises their favor. */
interface NpcDef {
  id: string;
  name: string;
  title: string;
  greeting: string;
  detail: string;
  tunic: string;
  hair: string;
  home: Vec;
}
const NPC_DEFS: NpcDef[] = [
  {
    id: 'mira', name: 'Mira', title: 'Herbalist',
    greeting: 'Oh! A traveller. Mind the thorns — the good herbs grow where the thorns are.',
    detail: 'Mira gathers moonpetal by the river at dawn. She says the white flowers only open before the sun is high.',
    tunic: '#7a9e4b', hair: '#5a3a1a', home: { x: 42, y: 24 },
  },
  {
    id: 'bram', name: 'Bram', title: 'Old Fisher',
    greeting: "The river's the only honest thing left. It never lies about where it's going.",
    detail: 'Bram has fished the river for forty years. He swears the biggest trout hide under the northern bank, where the water runs deep.',
    tunic: '#4b7a9e', hair: '#c0c0c0', home: { x: 20, y: 40 },
  },
  {
    id: 'tessa', name: 'Tessa', title: 'Wandering Merchant',
    greeting: 'Traveller! Fine wares, fair prices — I walk the whole valley, so I see everything.',
    detail: 'Tessa walks the valley road every week. She says the old stones south of here mark a path nobody uses any more.',
    tunic: '#9e4b7a', hair: '#1a1a1a', home: { x: 44, y: 40 },
  },
  {
    id: 'olin', name: 'Olin', title: 'Stonecutter',
    greeting: "Stone remembers. You can build a house from it, or a wall — the stone doesn't care which.",
    detail: 'Olin cuts stone from the boulders east of the valley. He says the grey rock there is the hardest in the whole valley.',
    tunic: '#8a7a5a', hair: '#3a2a1a', home: { x: 24, y: 22 },
  },
];

/** Favor when you first meet someone: neutral, 5 of 10. Talking
 * raises it by 1, up to 10. */
const NPC_FAVOR_START = 5;
const NPC_FAVOR_MAX = 10;

interface Npc extends NpcDef {
  tile: Vec;
  met: boolean;
  favor: number;
}

class Game {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private readout: HTMLElement;
  private world = new World();
  private input = new Input();
  private clock = new TickClock();

  /** Current tile the player logically occupies. */
  private tile: Vec = { ...SPAWN };
  /** Tile the player occupied before the current step (render interpolation). May be fractional mid-glide. */
  private prevTile: Vec = { ...SPAWN };
  /** Tile coords (fractional) of the player as last rendered. A step
   * anchors its glide here, so turning or reversing mid-glide keeps
   * the sprite moving from where it visibly is instead of snapping
   * back to a tile (up to a full tile in one frame — the flash). */
  private lastRenderTile: Vec = { ...SPAWN };
  /** Facing direction (for the sprite's eyes). */
  private facing: Dir = { x: 0, y: 1 };
  /** True while the player stepped on the most recent tick. */
  private steppedThisTick = false;
  /** Camera zoom (1 = one world pixel per CSS pixel). Buttons step x1.25. */
  private zoom = 1;
  /** Character: name, health and experience. Nothing in the blank
   * world damages the player or grants XP yet — the bars show real
   * state (full HP, 0 XP) and the methods below are what future
   * systems (combat, gathering, skills) will call. Walking and
   * clicking never grant XP. */
  private name = 'Adventurer';
  private hp = 100;
  private maxHp = 100;
  private xp = 0;
  private level = 1;

  /** Character stats — assigned in the creator from 15 points, all
   * starting at 0. No system reads them yet; shown as-is. */
  private stats: Stats = { str: 0, dex: 0, con: 0, int: 0, wis: 0, luck: 0 };
  /** Stat points still unspent (from the creator's 15). */
  private pointsLeft = CREATOR_POINTS;
  /** Bag contents — empty: no items exist in the world yet. */
  private items: string[] = [];
  /** Equipment slots — all empty. */
  private equipment: Record<string, string | null> = {
    head: null, body: null, legs: null, feet: null,
    weapon: null, shield: null, amulet: null, ring: null,
  };
  /** Skills — all level 1, 0 XP. Nothing trains them yet. */
  private skills: { name: string; level: number; xp: number }[] = [
    { name: 'Attack', level: 1, xp: 0 },
    { name: 'Strength', level: 1, xp: 0 },
    { name: 'Defence', level: 1, xp: 0 },
    { name: 'Magic', level: 1, xp: 0 },
    { name: 'Mining', level: 1, xp: 0 },
    { name: 'Woodcutting', level: 1, xp: 0 },
    { name: 'Fishing', level: 1, xp: 0 },
    { name: 'Cooking', level: 1, xp: 0 },
  ];
  /** Which menu tab is open (bag / equipment / skills / stats / logbook). */
  private menuTab: 'bag' | 'equipment' | 'skills' | 'stats' | 'logbook' = 'bag';
  /** People of the valley (placed near their home tile at boot). */
  private npcs: Npc[] = [];

  /** XP needed to go from `level` to `level + 1`. */
  private static xpForLevel(level: number): number {
    return 100 * level;
  }

  /** Set the character name (empty falls back to Adventurer). */
  private setName(name: string): void {
    this.name = name.trim() || 'Adventurer';
    this.updateHud();
  }

  /** Grant XP from a real action. Levels up as thresholds are passed. */
  private gainXp(n: number): void {
    if (n <= 0) return;
    this.xp += n;
    while (this.xp >= Game.xpForLevel(this.level)) {
      this.xp -= Game.xpForLevel(this.level);
      this.level += 1;
    }
    this.updateHud();
  }

  /** Take damage (future combat). Clamped at 0. */
  private damage(n: number): void {
    this.hp = Math.max(0, this.hp - n);
    this.updateHud();
  }

  /** Heal (future systems). Clamped at max HP. */
  private heal(n: number): void {
    this.hp = Math.min(this.maxHp, this.hp + n);
    this.updateHud();
  }

  /** Place the valley's people near their home tiles: the nearest
   * walkable tile (not water, tree or boulder, not spawn, not another
   * NPC's tile), searching outward in rings. A continued save restores
   * who you met and their favor. */
  private placeNpcs(saved?: { id: string; met: boolean; favor: number }[]): void {
    const taken = new Set<string>([`${SPAWN.x},${SPAWN.y}`]);
    this.npcs = NPC_DEFS.map((def) => {
      let tile = { ...def.home };
      const walkable = (x: number, y: number) =>
        !World.isWater(x, y) && !World.isTree(x, y) && !World.isBoulder(x, y) && !taken.has(`${x},${y}`);
      if (!walkable(tile.x, tile.y)) {
        outer: for (let r = 1; r <= 10; r++) {
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
              if (walkable(def.home.x + dx, def.home.y + dy)) {
                tile = { x: def.home.x + dx, y: def.home.y + dy };
                break outer;
              }
            }
          }
        }
      }
      taken.add(`${tile.x},${tile.y}`);
      const s = saved?.find((x) => x.id === def.id);
      return { ...def, tile, met: s?.met ?? false, favor: s?.favor ?? NPC_FAVOR_START };
    });
  }

  /** The NPC standing on tile (x, y), if any. */
  private npcAt(x: number, y: number): Npc | undefined {
    return this.npcs.find((n) => n.tile.x === x && n.tile.y === y);
  }

  /** Meeting: stepping within 1 tile of someone adds them to the
   * logbook (and says so, briefly). */
  private checkMeetings(): void {
    for (const n of this.npcs) {
      if (n.met) continue;
      if (Math.max(Math.abs(n.tile.x - this.tile.x), Math.abs(n.tile.y - this.tile.y)) <= 1) {
        n.met = true;
        this.showToast(`You met ${n.name} the ${n.title}`);
      }
    }
  }

  /** Talk to an NPC (tap them, or the probe hook). You must be within
   * 2 tiles. Talking raises their favor by 1 (up to 10) and opens
   * their dialogue. Returns false when you are too far away. */
  talkTo(id: string): boolean {
    const n = this.npcs.find((x) => x.id === id);
    if (!n) return false;
    if (Math.max(Math.abs(n.tile.x - this.tile.x), Math.abs(n.tile.y - this.tile.y)) > 2) {
      this.showToast(`Move closer to talk to ${n.name}.`);
      return false;
    }
    if (!n.met) n.met = true;
    n.favor = Math.min(NPC_FAVOR_MAX, n.favor + 1);
    this.openNpcDialogue(n);
    return true;
  }

  /** Show a brief message at the top of the screen. */
  private showToast(msg: string): void {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    window.clearTimeout((toast as unknown as { _t?: number })._t);
    (toast as unknown as { _t?: number })._t = window.setTimeout(() => {
      toast.hidden = true;
    }, 3000);
  }

  /** Fill + show the NPC dialogue panel. */
  private openNpcDialogue(n: Npc): void {
    const setText = (id: string, text: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('npc-name', `${n.name} · ${n.title}`);
    setText('npc-greeting', n.greeting);
    setText('npc-detail', n.detail);
    setText('npc-favor-text', `Favor ${n.favor}/${NPC_FAVOR_MAX}`);
    const fill = document.getElementById('npc-favor-fill') as HTMLElement | null;
    if (fill) fill.style.width = `${(n.favor / NPC_FAVOR_MAX) * 100}%`;
    this.showOverlayPanel('npc');
  }

  /** Draw one NPC: a blocky figure in their colours, front view, with
   * their name above. */
  private drawNpc(ctx: CanvasRenderingContext2D, n: Npc): void {
    const cx = (n.tile.x + 0.5) * TILE;
    const cy = (n.tile.y + 0.5) * TILE;
    // Shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 12, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Legs.
    ctx.fillStyle = '#3a2a1a';
    ctx.fillRect(cx - 7, cy + 6, 5, 6);
    ctx.fillRect(cx + 2, cy + 6, 5, 6);
    // Body — their tunic.
    ctx.fillStyle = n.tunic;
    ctx.fillRect(cx - 8, cy - 4, 16, 11);
    // Belt.
    ctx.fillStyle = '#7a5a2a';
    ctx.fillRect(cx - 8, cy + 3, 16, 2);
    // Arms.
    ctx.fillStyle = '#e8b98a';
    ctx.fillRect(cx - 11, cy - 3, 3, 9);
    ctx.fillRect(cx + 8, cy - 3, 3, 9);
    // Head + hair.
    ctx.fillStyle = '#e8b98a';
    ctx.fillRect(cx - 7, cy - 15, 14, 11);
    ctx.fillStyle = n.hair;
    ctx.fillRect(cx - 7, cy - 16, 14, 4);
    ctx.fillRect(cx - 7, cy - 12, 2, 5);
    ctx.fillRect(cx + 5, cy - 12, 2, 5);
    // Eyes + mouth.
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(cx - 4, cy - 11, 2, 3);
    ctx.fillRect(cx + 2, cy - 11, 2, 3);
    ctx.fillRect(cx - 2, cy - 6, 4, 1);
    // Name above.
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillText(n.name, cx + 1, cy - 19);
    ctx.fillStyle = '#fff';
    ctx.fillText(n.name, cx, cy - 20);
  }

  /** Show one overlay panel (menu / options / world map / NPC dialogue),
   * hiding the others. Opening the menu re-renders its tabs; opening
   * the map centres it on the player at the default zoom. */
  private showOverlayPanel(panel: 'menu' | 'options' | 'worldmap' | 'npc'): void {
    const overlay = document.getElementById('overlay');
    const menuPanel = document.getElementById('menu-panel');
    const optionsPanel = document.getElementById('options-panel');
    const worldmapPanel = document.getElementById('worldmap-panel');
    const npcPanel = document.getElementById('npc-panel');
    if (!overlay || !menuPanel || !optionsPanel || !worldmapPanel || !npcPanel) return;
    overlay.hidden = false;
    menuPanel.hidden = panel !== 'menu';
    optionsPanel.hidden = panel !== 'options';
    worldmapPanel.hidden = panel !== 'worldmap';
    npcPanel.hidden = panel !== 'npc';
    if (panel === 'menu') this.renderMenuTab();
    // The map always opens centred on the player at the default
    // zoom, showing the discovered land around you.
    if (panel === 'worldmap') {
      this.mapCenter = { ...this.tile };
      this.mapScale = MAP_SCALE_DEFAULT;
      this.renderWorldMap();
    }
  }

  /** Hide every overlay panel (back to the world). */
  private hideOverlayPanel(): void {
    const overlay = document.getElementById('overlay');
    if (overlay) overlay.hidden = true;
  }

  /** Save the game to localStorage (seed, character, position, dirt
   * paths, explored chunks, tick, NPCs met + favor). Returns false if
   * it could not be written (e.g. storage full or blocked). */
  save(): boolean {
    const data: SaveData = {
      version: 1,
      seed: World.seed,
      tick: this.clock.tick,
      player: {
        name: this.name,
        tile: { ...this.tile },
        facing: { ...this.facing },
        level: this.level,
        xp: this.xp,
        hp: this.hp,
        maxHp: this.maxHp,
        stats: { ...this.stats },
        pointsLeft: this.pointsLeft,
        skills: this.skills.map((s) => ({ ...s })),
        items: [...this.items],
        equipment: { ...this.equipment },
        runMode: this.runMode,
        showMinimap: this.showMinimap,
        showReadout: this.showReadout,
      },
      wear: this.world.wearEntries(),
      chunks: this.world.chunkKeys(),
      npcs: this.npcs.map((n) => ({ id: n.id, met: n.met, favor: n.favor })),
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  /** Refresh the HUD bars from current state. */
  private updateHud(): void {
    const nameEl = document.getElementById('hud-name-text');
    const levelEl = document.getElementById('hud-level');
    const hpFill = document.getElementById('hp-fill') as HTMLElement | null;
    const hpText = document.getElementById('hp-text');
    const xpFill = document.getElementById('xp-fill') as HTMLElement | null;
    const xpText = document.getElementById('xp-text');
    if (nameEl) nameEl.textContent = this.name;
    if (levelEl) levelEl.textContent = `Lv ${this.level}`;
    if (hpFill) hpFill.style.width = `${(this.hp / this.maxHp) * 100}%`;
    if (hpText) hpText.textContent = `${this.hp}/${this.maxHp}`;
    const need = Game.xpForLevel(this.level);
    if (xpFill) xpFill.style.width = `${(this.xp / need) * 100}%`;
    if (xpText) xpText.textContent = `${this.xp}/${need} XP`;
  }

  /** Render the four menu tabs from real state. Nothing here is faked:
   * the bag is empty, the equipment slots are empty, the skills are all
   * level 1 with 0 XP, and the stats are base 10 — until the world
   * gives the player something to gain or wear. */
  private renderMenuTab(): void {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const set = (tab: string, html: string) => {
      const el = document.querySelector(`#menu-tab-content > div[data-content="${tab}"]`);
      if (el) el.innerHTML = html;
    };
    // Bag.
    set('bag', this.items.length === 0
      ? '<div class="tab-note">Your bag is empty.<br>0 items</div>'
      : this.items.map((it) => `<div class="tab-row"><span>${esc(it)}</span></div>`).join('')
        + `<div class="tab-note">${this.items.length} item${this.items.length === 1 ? '' : 's'}</div>`);
    // Equipment.
    const slotLabel: Record<string, string> = {
      head: 'Head', body: 'Body', legs: 'Legs', feet: 'Feet',
      weapon: 'Weapon', shield: 'Shield', amulet: 'Amulet', ring: 'Ring',
    };
    set('equipment', Object.entries(this.equipment).map(([slot, item]) =>
      `<div class="tab-row"><span>${slotLabel[slot] ?? slot}</span><span>${item ? esc(item) : '<span class="muted">Empty</span>'}</span></div>`,
    ).join(''));
    // Skills.
    set('skills', this.skills.map((s) => {
      const need = Game.xpForLevel(s.level);
      const pct = Math.min(100, (s.xp / need) * 100);
      return `<div class="tab-row"><span>${s.name}</span><span class="skill-right">Lv ${s.level}<span class="mini-bar"><span class="fill" style="width: ${pct}%"></span></span><span class="muted">${s.xp}/${need} XP</span></span></div>`;
    }).join('') + '<div class="tab-note">Nothing trains skills yet — they only rise from real actions.</div>');
    // Stats.
    const statLabel: Record<string, string> = {
      str: 'Strength', dex: 'Dexterity', con: 'Constitution',
      int: 'Intelligence', wis: 'Wisdom', luck: 'Luck',
    };
    set('stats', Object.entries(this.stats).map(([key, val]) =>
      `<div class="tab-row"><span>${statLabel[key] ?? key}</span><span>${val}</span></div>`,
    ).join('') + `<div class="tab-note">${this.pointsLeft} point${this.pointsLeft === 1 ? '' : 's'} left to spend.<br>Stats don't change anything yet.</div>`);
    // Logbook.
    set('logbook', this.npcs.filter((n) => n.met).length === 0
      ? '<div class="tab-note">No one met yet.<br>Explore the valley and talk to the people you find.</div>'
      : this.npcs.filter((n) => n.met).map((n) => {
          const pct = (n.favor / NPC_FAVOR_MAX) * 100;
          return `<div class="log-entry"><div class="tab-row"><span>${esc(n.name)} <span class="muted">· ${esc(n.title)}</span></span><span class="skill-right">Favor ${n.favor}/${NPC_FAVOR_MAX}<span class="mini-bar"><span class="fill" style="width: ${pct}%"></span></span></span></div><div class="log-detail">${esc(n.detail)}</div></div>`;
        }).join(''));
  }

  /** Run (2 tiles/tick) vs walk (1 tile/tick). Default run. */
  private runMode = true;
  /** Options toggles. */
  private showMinimap = true;
  private showReadout = true;
  /** Minimap: the DOM canvas + its context + the pre-rendered grass. */
  private minimap: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;
  private minimapGrass: HTMLCanvasElement;
  /** The world map canvas (inside the worldmap panel). */
  private worldmapCanvas: HTMLCanvasElement;
  /** World map view: the tile at the canvas centre + px per tile.
   * Dragging pans the centre; the +/− buttons change the scale.
   * Reset to the player + default scale every time the map opens. */
  private mapCenter: Vec = { ...SPAWN };
  private mapScale = MAP_SCALE_DEFAULT;
  /** Tile coords of the minimap window's top-left (Infinity = not drawn yet). */
  private minimapOrigin = { x: Infinity, y: Infinity };
  /** Current camera view in world pixels (for the minimap viewport rect). */
  private viewRect = { x: 0, y: 0, w: 0, h: 0 };

  private viewW = 0;
  private viewH = 0;
  private dpr = 1;

  /** Options a new game boots with: the world seed, and either a
   * fresh character (name/stats) or a save to continue from. */
  constructor(opts: { seed: number; name?: string; stats?: Stats; pointsLeft?: number; save?: SaveData }) {
    World.setSeed(opts.seed);
    const save = opts.save;
    if (save) {
      // Continue: restore the saved character and world state.
      const p = save.player;
      this.name = p.name;
      this.tile = { ...p.tile };
      this.prevTile = { ...p.tile };
      this.lastRenderTile = { ...p.tile };
      this.facing = { ...p.facing };
      this.level = p.level;
      this.xp = p.xp;
      this.hp = p.hp;
      this.maxHp = p.maxHp;
      this.stats = { ...p.stats };
      this.pointsLeft = p.pointsLeft;
      this.skills = p.skills.map((s) => ({ ...s }));
      this.items = [...p.items];
      this.equipment = { ...p.equipment };
      this.runMode = p.runMode;
      this.showMinimap = p.showMinimap;
      this.showReadout = p.showReadout;
      this.clock.tick = save.tick;
      this.world.setWear(save.wear);
      this.world.restoreChunks(save.chunks);
      this.mapCenter = { ...p.tile };
    } else {
      if (opts.name) this.name = opts.name;
      if (opts.stats) this.stats = { ...opts.stats };
      if (typeof opts.pointsLeft === 'number') this.pointsLeft = opts.pointsLeft;
    }
    const canvas = document.getElementById('game') as HTMLCanvasElement | null;
    const readout = document.getElementById('tick-readout');
    const minimap = document.getElementById('minimap') as HTMLCanvasElement | null;
    const worldmap = document.getElementById('worldmap-canvas') as HTMLCanvasElement | null;
    if (!canvas || !readout || !minimap || !worldmap) throw new Error('missing game DOM');
    const ctx = canvas.getContext('2d');
    const minimapCtx = minimap.getContext('2d');
    if (!ctx || !minimapCtx) throw new Error('no 2d context');
    this.canvas = canvas;
    this.ctx = ctx;
    this.readout = readout;
    this.minimap = minimap;
    this.minimapCtx = minimapCtx;
    this.minimapGrass = this.buildMinimapGrass();
    this.worldmapCanvas = worldmap;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.updateReadout();
    this.updateHud();
    // Place the valley's people (restoring who you met + favor on Continue).
    this.placeNpcs(save?.npcs);
    this.wireControls();

    // A fresh direction press steps at once: fire a tick immediately
    // instead of waiting up to 600ms for the next tick boundary.
    // Holding still steps on the 600ms tick cadence.
    this.input.onPress = () => {
      this.clock.fireNow(() => this.onTick());
    };

    (window as unknown as { __hv: unknown }).__hv = {
      tick: () => this.clock.tick,
      cycle: () => this.clock.cycle,
      alpha: () => this.clock.alpha,
      tile: () => ({ ...this.tile }),
      facing: () => ({ ...this.facing }),
      pixel: () => this.playerPixel(),
      zoom: () => this.zoom,
      setZoom: (z: number) => this.setZoom(z),
      speed: () => (this.runMode ? RUN_TILES_PER_TICK : 1),
      runMode: () => this.runMode,
      chunkCount: () => this.world.chunkCount,
      hasChunk: (cx: number, cy: number) => this.world.hasChunk(cx, cy),
      isWater: (x: number, y: number) => World.isWater(x, y),
      isOcean: (x: number, y: number) => World.isOcean(x, y),
      isTree: (x: number, y: number) => World.isTree(x, y),
      isPine: (x: number, y: number) => World.isPine(x, y),
      isBush: (x: number, y: number) => World.isBush(x, y),
      isTuft: (x: number, y: number) => World.isTuft(x, y),
      isBoulder: (x: number, y: number) => World.isBoulder(x, y),
      isRock: (x: number, y: number) => World.isRock(x, y),
      isFlower: (x: number, y: number) => World.isFlower(x, y),
      flowerColor: (x: number, y: number) => World.flowerColor(x, y),
      wearAt: (x: number, y: number) => this.world.wearAt(x, y),
      decayWear: () => this.world.decayWear(),
      npcs: () => this.npcs.map((n) => ({ id: n.id, name: n.name, title: n.title, tile: { ...n.tile }, met: n.met, favor: n.favor })),
      talkTo: (id: string) => this.talkTo(id),
      logbook: () => this.npcs.filter((n) => n.met).map((n) => ({ id: n.id, name: n.name, title: n.title, favor: n.favor, detail: n.detail })),
      mapView: () => ({ scale: this.mapScale, centerX: this.mapCenter.x, centerY: this.mapCenter.y }),
      name: () => this.name,
      hp: () => this.hp,
      maxHp: () => this.maxHp,
      xp: () => this.xp,
      level: () => this.level,
      stats: () => ({ ...this.stats }),
      pointsLeft: () => this.pointsLeft,
      seed: () => World.seed,
      save: () => this.save(),
      bag: () => [...this.items],
      equipment: () => ({ ...this.equipment }),
      skills: () => this.skills.map((s) => ({ ...s })),
      menuTab: () => this.menuTab,
      setName: (n: string) => this.setName(n),
      gainXp: (n: number) => this.gainXp(n),
      damage: (n: number) => this.damage(n),
      heal: (n: number) => this.heal(n),
      teleport: (x: number, y: number) => {
        if (Math.abs(x) > 1000000 || Math.abs(y) > 1000000) return false;
        this.world.ensureTile(x, y);
        this.tile = { x, y };
        this.prevTile = { x, y };
        return true;
      },
    };

    requestAnimationFrame((t) => this.frame(t));
  }

  /** Wire the zoom, menu and options buttons + the overlay panels. */
  private wireControls(): void {
    // Zoom buttons (+ / -): tap steps the zoom x1.25, clamped 0.25x..5x.
    document.querySelectorAll<HTMLButtonElement>('#zoom button[data-zoom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setZoom(this.zoom * (btn.dataset.zoom === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP));
      });
    });

    const overlay = document.getElementById('overlay') as HTMLElement | null;
    const menuPanel = document.getElementById('menu-panel') as HTMLElement | null;
    const optionsPanel = document.getElementById('options-panel') as HTMLElement | null;
    const worldmapPanel = document.getElementById('worldmap-panel') as HTMLElement | null;
    const npcPanel = document.getElementById('npc-panel') as HTMLElement | null;
    if (!overlay || !menuPanel || !optionsPanel || !worldmapPanel || !npcPanel) return;
    const showOverlay = (panel: 'menu' | 'options' | 'worldmap' | 'npc') => this.showOverlayPanel(panel);
    const hideOverlay = () => {
      overlay.hidden = true;
    };
    // Menu tabs (Bag / Equipment / Skills / Stats / Logbook) switch the
    // content inside the menu panel.
    document.querySelectorAll<HTMLButtonElement>('#menu-tabs button[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.menuTab = btn.dataset.tab as 'bag' | 'equipment' | 'skills' | 'stats' | 'logbook';
        document.querySelectorAll<HTMLButtonElement>('#menu-tabs button').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        document.querySelectorAll<HTMLElement>('#menu-tab-content > div').forEach((d) => {
          d.hidden = d.getAttribute('data-content') !== this.menuTab;
        });
        this.renderMenuTab();
      });
    });
    // Tapping the health UI (HUD) opens the menu — the HUD is the menu
    // button now; there is no separate menu button on screen.
    document.getElementById('hud')?.addEventListener('click', () => {
      showOverlay('menu');
    });
    // The small button under the minimap opens the world map.
    document.getElementById('worldmap-btn')?.addEventListener('click', () => {
      showOverlay('worldmap');
    });
    document.getElementById('worldmap-close')?.addEventListener('click', hideOverlay);
    // World map zoom: +/− step the scale x1.5, clamped 1..16 px/tile.
    const zoomMap = (dir: 1 | -1) => {
      this.mapScale = Math.min(
        MAP_SCALE_MAX,
        Math.max(MAP_SCALE_MIN, this.mapScale * (dir > 0 ? MAP_ZOOM_STEP : 1 / MAP_ZOOM_STEP)),
      );
      this.renderWorldMap();
    };
    document.getElementById('map-zoom-in')?.addEventListener('click', () => zoomMap(1));
    document.getElementById('map-zoom-out')?.addEventListener('click', () => zoomMap(-1));
    // World map scroll: drag the canvas to pan. Dragging right pulls
    // the map right, so the view moves left (centre tile decreases).
    let drag: { startX: number; startY: number; center: Vec } | null = null;
    this.worldmapCanvas.addEventListener('pointerdown', (e) => {
      drag = { startX: e.clientX, startY: e.clientY, center: { ...this.mapCenter } };
      try {
        this.worldmapCanvas.setPointerCapture(e.pointerId);
      } catch {
        /* pointer capture is best-effort */
      }
    });
    this.worldmapCanvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.mapCenter = {
        x: drag.center.x - (e.clientX - drag.startX) / this.mapScale,
        y: drag.center.y - (e.clientY - drag.startY) / this.mapScale,
      };
      this.renderWorldMap();
    });
    const endDrag = () => {
      drag = null;
    };
    this.worldmapCanvas.addEventListener('pointerup', endDrag);
    this.worldmapCanvas.addEventListener('pointercancel', endDrag);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) hideOverlay();
    });
    document.getElementById('menu-resume')?.addEventListener('click', hideOverlay);
    document.getElementById('menu-options')?.addEventListener('click', () => showOverlay('options'));
    document.getElementById('opt-back')?.addEventListener('click', () => showOverlay('menu'));
    document.getElementById('npc-close')?.addEventListener('click', hideOverlay);
    // Tapping the world talks to whoever is standing there: convert
    // the tap's screen point back to a world tile (inverse of the
    // render transform) and talk to the NPC on that tile, if any.
    this.canvas.addEventListener('click', (e) => {
      const p = this.playerPixel();
      const visW = this.viewW / this.zoom;
      const visH = this.viewH / this.zoom;
      const camX = p.x - visW / 2;
      const camY = p.y - visH / 2;
      const wx = camX + e.clientX / this.zoom;
      const wy = camY + e.clientY / this.zoom;
      const n = this.npcAt(Math.floor(wx / TILE), Math.floor(wy / TILE));
      if (n) this.talkTo(n.id);
    });

    // Options toggles — every one wires to real state and updates its label.
    const nameInput = document.getElementById('opt-name') as HTMLInputElement | null;
    if (nameInput) nameInput.value = this.name;
    nameInput?.addEventListener('input', () => {
      this.setName(nameInput.value);
    });
    const speedBtn = document.getElementById('opt-speed') as HTMLButtonElement | null;
    const syncToggles = () => {
      if (speedBtn) speedBtn.textContent = this.runMode ? 'Movement: Run (2/tick)' : 'Movement: Walk (1/tick)';
      if (minimapBtn) minimapBtn.textContent = this.showMinimap ? 'Minimap: On' : 'Minimap: Off';
      if (readoutBtn) readoutBtn.textContent = this.showReadout ? 'Tick readout: On' : 'Tick readout: Off';
      this.minimap.style.display = this.showMinimap ? '' : 'none';
      this.readout.style.display = this.showReadout ? '' : 'none';
    };
    speedBtn?.addEventListener('click', () => {
      this.runMode = !this.runMode;
      syncToggles();
    });
    const minimapBtn = document.getElementById('opt-minimap') as HTMLButtonElement | null;
    minimapBtn?.addEventListener('click', () => {
      this.showMinimap = !this.showMinimap;
      syncToggles();
    });
    const readoutBtn = document.getElementById('opt-readout') as HTMLButtonElement | null;
    readoutBtn?.addEventListener('click', () => {
      this.showReadout = !this.showReadout;
      syncToggles();
    });
    // Reflect a continued save's settings on the toggle labels.
    syncToggles();
    // Save Game — writes the save; the note confirms it (or says it failed).
    const saveBtn = document.getElementById('opt-save') as HTMLButtonElement | null;
    const saveStatus = document.getElementById('save-status');
    saveBtn?.addEventListener('click', () => {
      const ok = this.save();
      if (saveStatus) {
        saveStatus.hidden = false;
        saveStatus.textContent = ok ? 'Saved ✓' : 'Could not save — storage unavailable.';
        window.setTimeout(() => {
          saveStatus.hidden = true;
        }, 2000);
      }
    });
  }

  /** Blank offscreen canvas for the minimap grass; drawMinimap paints
   * the current 32x32-tile window into it whenever the window moves. */
  private buildMinimapGrass(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = MINIMAP_PX;
    c.height = MINIMAP_PX;
    return c;
  }

  /** Draw the minimap: a 32x32-tile window centred on the player, with
   * the viewport rect and the player dot. The grass is re-rendered only
   * when the window's tile origin moves. */
  private drawMinimap(): void {
    if (!this.showMinimap) return;
    const x0 = this.tile.x - MINIMAP_TILES / 2;
    const y0 = this.tile.y - MINIMAP_TILES / 2;
    if (x0 !== this.minimapOrigin.x || y0 !== this.minimapOrigin.y) {
      this.minimapOrigin = { x: x0, y: y0 };
      const g = this.minimapGrass.getContext('2d');
      if (g) {
        for (let ty = y0; ty < y0 + MINIMAP_TILES; ty++) {
          for (let tx = x0; tx < x0 + MINIMAP_TILES; tx++) {
            if (World.isWater(tx, ty)) {
              g.fillStyle = '#2a5aaa';
            } else if (World.isTree(tx, ty)) {
              // Forests read as dark patches on the minimap.
              g.fillStyle = 'hsl(122, 45%, 26%)';
            } else if (World.isBoulder(tx, ty)) {
              g.fillStyle = 'hsl(0, 0%, 45%)';
            } else if (World.isRock(tx, ty)) {
              g.fillStyle = 'hsl(0, 0%, 60%)';
            } else if (World.isBush(tx, ty)) {
              g.fillStyle = 'hsl(115, 42%, 32%)';
            } else if (World.isFlower(tx, ty)) {
              g.fillStyle = World.flowerColor(tx, ty);
            } else {
              // Grass blended toward dirt where foot traffic wore it.
              g.fillStyle = World.landColor(tx, ty, this.world.wearFraction(tx, ty));
            }
            g.fillRect((tx - x0) * MINIMAP_SCALE, (ty - y0) * MINIMAP_SCALE, MINIMAP_SCALE, MINIMAP_SCALE);
          }
        }
      }
    }
    const g = this.minimapCtx;
    g.clearRect(0, 0, MINIMAP_PX, MINIMAP_PX);
    g.drawImage(this.minimapGrass, 0, 0);
    // Viewport rectangle (what the main view shows right now).
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    g.lineWidth = 1;
    g.strokeRect(
      (this.viewRect.x / TILE - x0) * MINIMAP_SCALE,
      (this.viewRect.y / TILE - y0) * MINIMAP_SCALE,
      (this.viewRect.w / TILE) * MINIMAP_SCALE,
      (this.viewRect.h / TILE) * MINIMAP_SCALE,
    );
    // Player dot (interpolated position, so it glides while stepping).
    const p = this.playerPixel();
    const cx = (p.x / TILE - x0) * MINIMAP_SCALE;
    const cy = (p.y / TILE - y0) * MINIMAP_SCALE;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(cx, cy, 3, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    g.stroke();
  }

  /** Paint the world map: every generated chunk as grass (unexplored
   * holes inside the extent stay dark), the spawn point in gold, and
   * the player as a white dot. Re-rendered fresh on every open, so it
   * always shows the world as it is now. */
  private renderWorldMap(): void {
    const canvas = this.worldmapCanvas;
    const g = canvas.getContext('2d');
    if (!g) return;
    const S = canvas.width; // 320
    // Fog of discovery: anything you have not found is black. Only
    // generated chunks (land you have seen or walked on) draw terrain.
    g.fillStyle = '#000000';
    g.fillRect(0, 0, S, S);
    const scale = this.mapScale;
    const cx = this.mapCenter.x;
    const cy = this.mapCenter.y;
    // Visible tile range, centred on mapCenter.
    const half = S / 2 / scale;
    const x0 = Math.floor(cx - half);
    const x1 = Math.ceil(cx + half);
    const y0 = Math.floor(cy - half);
    const y1 = Math.ceil(cy + half);
    // Map a tile coordinate to canvas pixels.
    const toPx = (tx: number, ty: number) => ({
      x: (tx - cx) * scale + S / 2,
      y: (ty - cy) * scale + S / 2,
    });
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const { cx: ccx, cy: ccy } = World.chunkFor(tx, ty);
        if (!this.world.hasChunk(ccx, ccy)) continue;
        if (World.isWater(tx, ty)) {
          g.fillStyle = '#2a5aaa';
        } else if (World.isTree(tx, ty)) {
          // Forests read as dark patches on the world map.
          g.fillStyle = 'hsl(122, 45%, 26%)';
        } else if (World.isBoulder(tx, ty)) {
          g.fillStyle = 'hsl(0, 0%, 45%)';
        } else if (World.isRock(tx, ty)) {
          g.fillStyle = 'hsl(0, 0%, 60%)';
        } else if (World.isBush(tx, ty)) {
          g.fillStyle = 'hsl(115, 42%, 32%)';
        } else if (World.isFlower(tx, ty)) {
          g.fillStyle = World.flowerColor(tx, ty);
        } else {
          // Grass blended toward dirt where foot traffic wore it.
          g.fillStyle = World.landColor(tx, ty, this.world.wearFraction(tx, ty));
        }
        const p = toPx(tx, ty);
        // +0.5 overlap so fractional tile sizes leave no dark seams.
        g.fillRect(p.x, p.y, scale + 0.5, scale + 0.5);
      }
    }
    // Spawn marker (gold) under the player dot.
    const s = toPx(SPAWN.x + 0.5, SPAWN.y + 0.5);
    g.fillStyle = '#e8b923';
    g.beginPath();
    g.arc(s.x, s.y, Math.max(2.5, scale * 0.3), 0, Math.PI * 2);
    g.fill();
    // Player dot (white, interpolated position).
    const p = this.playerPixel();
    const d = toPx(p.x / TILE, p.y / TILE);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(d.x, d.y, Math.max(3, scale * 0.4), 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    g.stroke();
    const note = document.getElementById('worldmap-note');
    if (note) note.textContent = `Seed ${World.seed} · Explored ${this.world.chunkCount} chunks · tile (${this.tile.x}, ${this.tile.y})`;
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // iOS Safari changes innerHeight when the toolbar shows/hides;
    // resetting the canvas backing store blanks a frame (a flash),
    // so only resize when the dimensions actually changed.
    if (w === this.viewW && h === this.viewH) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);
  }

  /** Camera zoom, clamped to the allowed range. Returns the applied zoom. */
  private setZoom(z: number): number {
    this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
    return this.zoom;
  }

  /** ONE tick of logic: step in the held direction (running: 2 tiles/tick). */
  private onTick(): void {
    const dir = this.input.dir;
    this.steppedThisTick = false;
    if (dir) {
      // Face the direction you're trying to walk, even if the step is blocked.
      this.facing = dir;
      // Run speed: 2 tiles per 600ms tick (walk: 1). There is no
      // border any more: stepping somewhere new generates its chunk.
      // A sanity bound keeps coordinates in float-safe range.
      let moved = false;
      const tiles = this.runMode ? RUN_TILES_PER_TICK : 1;
      for (let s = 0; s < tiles; s++) {
        const nx = this.tile.x + dir.x;
        const ny = this.tile.y + dir.y;
        if (Math.abs(nx) > 1000000 || Math.abs(ny) > 1000000) break;
        // All water blocks movement — the ocean is deep, and rivers
        // are real barriers now (no swimming, no bridges or fords
        // yet). Stepping into a water tile breaks the step loop, so
        // the player stops at the last land tile.
        if (World.isWater(nx, ny)) break;
        // Trees and boulders block too (bushes, rocks, flowers and
        // grass tufts do not).
        if (World.isTree(nx, ny)) break;
        if (World.isBoulder(nx, ny)) break;
        // People block too — you walk up to them, not through them.
        if (this.npcAt(nx, ny)) break;
        this.world.ensureTile(nx, ny);
        this.tile = { x: nx, y: ny };
        // Foot traffic: every tile stepped on wears toward dirt.
        // (Inside the loop, so run speed wears both tiles of a
        // 2-tile step, not just the landing tile.)
        this.world.addWear(nx, ny);
        moved = true;
      }
      if (moved) {
        // Anchor the new glide at the position the player was last
        // rendered at. When a press fires a tick mid-glide, that is
        // the fractional mid-glide position — the sprite keeps moving
        // from there instead of snapping to the logical tile. When a
        // scheduled tick fires, the last render was at alpha ~1, so
        // this is the tile, exactly as before.
        this.prevTile = { ...this.lastRenderTile };
        // Record the new logical tile, so a second tick firing in the
        // same update (after a stall) anchors there instead of back
        // at the pre-burst render position. The next frame's render
        // overwrites this with the interpolated position anyway.
        this.lastRenderTile = { ...this.tile };
        this.steppedThisTick = true;
      }
    }
    // No step this tick: pin the render anchor to the logical tile.
    // Without this, playerPixel() keeps interpolating prevTile -> tile
    // while alpha cycles 0..1 each tick, so the sprite snaps back to
    // the previous tile at every tick boundary and flashes in place
    // instead of standing still.
    if (!this.steppedThisTick) this.prevTile = { ...this.tile };
    // Regrowth: every 60 ticks (36s) each worn tile loses one pass of
    // wear, so a path nobody walks slowly turns back to grass.
    if (this.clock.tick % WEAR_DECAY_TICKS === 0) this.world.decayWear();
    // Meeting: stepping within 1 tile of someone adds them to the logbook.
    this.checkMeetings();
    // Readout updates every tick so the tick number never goes stale
    // while the player stands still or is blocked at an edge.
    this.updateReadout();
  }

  private updateReadout(): void {
    // Area title + coords only. The tick counter is hidden by design;
    // the 600ms tick clock (and its 0-3 cycle) still drives all logic.
    this.readout.textContent =
      `HOLLOWVALE · tile (${this.tile.x}, ${this.tile.y})`;
  }

  private frame(now: number): void {
    this.clock.update(now, () => this.onTick());
    this.render();
    requestAnimationFrame((t) => this.frame(t));
  }

  /** Interpolated pixel position of the player (tile centres). */
  private playerPixel(): Vec {
    const a = this.clock.alpha;
    const cx = (this.prevTile.x + (this.tile.x - this.prevTile.x) * a + 0.5) * TILE;
    const cy = (this.prevTile.y + (this.tile.y - this.prevTile.y) * a + 0.5) * TILE;
    return { x: cx, y: cy };
  }

  private render(): void {
    const ctx = this.ctx;

    const p = this.playerPixel();
    // playerPixel() is the tile CENTRE ((tile + 0.5) * TILE), so
    // subtract the half-tile to get the fractional tile coordinate.
    this.lastRenderTile = { x: p.x / TILE - 0.5, y: p.y / TILE - 0.5 };
    // Visible world size at the current zoom (world pixels).
    const visW = this.viewW / this.zoom;
    const visH = this.viewH / this.zoom;
    // Camera follows the player. No world edge to clamp to: the world
    // generates new chunks as you walk.
    const camX = p.x - visW / 2;
    const camY = p.y - visH / 2;
    this.viewRect = { x: camX, y: camY, w: visW, h: visH };

    // World-space transform: everything below draws in world pixels.
    ctx.setTransform(this.dpr * this.zoom, 0, 0, this.dpr * this.zoom, -camX * this.dpr * this.zoom, -camY * this.dpr * this.zoom);
    ctx.fillStyle = '#2c5a24';
    ctx.fillRect(camX, camY, visW, visH);
    this.world.draw(ctx, camX, camY, visW, visH);

    // The valley's people (only the ones on screen).
    for (const n of this.npcs) {
      const nx = (n.tile.x + 0.5) * TILE;
      const ny = (n.tile.y + 0.5) * TILE;
      if (nx < camX - TILE || nx > camX + visW + TILE || ny < camY - TILE || ny > camY + visH + TILE) continue;
      this.drawNpc(ctx, n);
    }

    // Run bob: a small hop mid-step while the sprite glides.
    const bob = this.steppedThisTick ? -Math.sin(this.clock.alpha * Math.PI) * 3 : 0;
    this.drawPlayer(ctx, p.x, p.y + bob);

    this.drawMinimap();
  }

  /** Original blocky character, drawn from canvas rects. ~24×28px.
   * The sprite turns to face the last walked direction:
   * - down: front view — face, two eyes, mouth;
   * - up: back view — hair covers the whole head, no face;
   * - left/right: profile — hair covers the back half, one eye, and
   *   only the near arm shows. The body is narrower in profile. */
  private drawPlayer(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    const f = this.facing;
    const side = f.x !== 0; // left/right profile
    const back = f.y === -1; // facing away from the viewer
    // Shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 12, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Legs (dark boots).
    ctx.fillStyle = '#3a2a1a';
    ctx.fillRect(cx - 7, cy + 6, 5, 6);
    ctx.fillRect(cx + 2, cy + 6, 5, 6);
    // Body — blue tunic (narrower in profile).
    const half = side ? 6 : 8;
    ctx.fillStyle = '#2f6fb2';
    ctx.fillRect(cx - half, cy - 4, half * 2, 11);
    // Belt.
    ctx.fillStyle = '#7a5a2a';
    ctx.fillRect(cx - half, cy + 3, half * 2, 2);
    // Arms — skin. Both in front/back views; only the near arm in profile.
    ctx.fillStyle = '#e8b98a';
    if (!side || f.x === -1) ctx.fillRect(cx - half - 3, cy - 3, 3, 9);
    if (!side || f.x === 1) ctx.fillRect(cx + half, cy - 3, 3, 9);
    // Head — skin.
    ctx.fillStyle = '#e8b98a';
    ctx.fillRect(cx - 7, cy - 15, 14, 11);
    // Hair.
    ctx.fillStyle = '#5a3a1a';
    if (back) {
      // Back of the head: hair covers the whole head, no face.
      ctx.fillRect(cx - 7, cy - 16, 14, 12);
    } else if (side) {
      // Profile: cap on top + hair over the back half of the head.
      ctx.fillRect(cx - 7, cy - 16, 14, 4);
      if (f.x === 1) ctx.fillRect(cx - 7, cy - 12, 7, 7);
      else ctx.fillRect(cx, cy - 12, 7, 7);
    } else {
      // Front: cap on top + side tufts.
      ctx.fillRect(cx - 7, cy - 16, 14, 4);
      ctx.fillRect(cx - 7, cy - 12, 2, 5);
      ctx.fillRect(cx + 5, cy - 12, 2, 5);
    }
    // Face.
    ctx.fillStyle = '#1a1a1a';
    if (!back && !side) {
      // Front: two eyes + mouth.
      ctx.fillRect(cx - 4, cy - 11, 2, 3);
      ctx.fillRect(cx + 2, cy - 11, 2, 3);
      ctx.fillRect(cx - 2, cy - 6, 4, 1);
    } else if (side) {
      // Profile: one eye on the facing side.
      const ex = f.x === 1 ? cx + 2 : cx - 4;
      ctx.fillRect(ex, cy - 11, 2, 3);
    }
    // Back view has no face.
  }
}

/** Boot the game world with the given seed + character, and show the
 * game UI (hiding the start menu / creator). */
function bootGame(opts: { seed: number; name?: string; stats?: Stats; pointsLeft?: number; save?: SaveData }): void {
  new Game(opts);
  document.body.classList.add('playing');
}

/** The start menu + character creator (shown on load, unless the
 * game is booted straight in by ?testmode=1). */
function setupStartMenu(): void {
  const startMenu = document.getElementById('start-menu');
  const creator = document.getElementById('creator');
  const newBtn = document.getElementById('start-new') as HTMLButtonElement | null;
  const continueBtn = document.getElementById('start-continue') as HTMLButtonElement | null;
  if (!startMenu || !creator || !newBtn || !continueBtn) return;

  // Continue is only available when a save exists; label it with
  // the saved character so the player knows what they are resuming.
  const save = loadSave();
  if (save) {
    continueBtn.disabled = false;
    continueBtn.textContent = `Continue — ${save.player.name} (Lv ${save.player.level})`;
  } else {
    continueBtn.disabled = true;
    continueBtn.textContent = 'Continue';
  }

  // Creator state: 15 points, all stats at 0.
  const creatorStats: Stats = { str: 0, dex: 0, con: 0, int: 0, wis: 0, luck: 0 };
  let creatorPointsLeft = CREATOR_POINTS;
  const statLabel: Record<keyof Stats, string> = {
    str: 'Strength', dex: 'Dexterity', con: 'Constitution',
    int: 'Intelligence', wis: 'Wisdom', luck: 'Luck',
  };
  const pointsEl = document.getElementById('creator-points');
  const syncCreator = () => {
    if (pointsEl) pointsEl.textContent = `Points left: ${creatorPointsLeft}`;
    (Object.keys(creatorStats) as (keyof Stats)[]).forEach((key) => {
      const valEl = document.querySelector(`#creator-stats .stat-row[data-stat="${key}"] .stat-val`);
      if (valEl) valEl.textContent = String(creatorStats[key]);
      const inc = document.querySelector(`#creator-stats .stat-row[data-stat="${key}"] button[data-inc]`) as HTMLButtonElement | null;
      const dec = document.querySelector(`#creator-stats .stat-row[data-stat="${key}"] button[data-dec]`) as HTMLButtonElement | null;
      if (inc) inc.disabled = creatorPointsLeft <= 0;
      if (dec) dec.disabled = creatorStats[key] <= 0;
    });
  };
  document.querySelectorAll('#creator-stats .stat-row').forEach((row) => {
    const key = (row as HTMLElement).dataset.stat as keyof Stats;
    row.querySelector('button[data-inc]')?.addEventListener('click', () => {
      if (creatorPointsLeft <= 0) return;
      creatorStats[key] += 1;
      creatorPointsLeft -= 1;
      syncCreator();
    });
    row.querySelector('button[data-dec]')?.addEventListener('click', () => {
      if (creatorStats[key] <= 0) return;
      creatorStats[key] -= 1;
      creatorPointsLeft += 1;
      syncCreator();
    });
  });

  // World seed: a fresh random one each time the creator opens; the
  // player can re-roll it or type their own.
  const seedInput = document.getElementById('creator-seed') as HTMLInputElement | null;
  const rerollSeed = () => {
    if (seedInput) seedInput.value = String(randomSeed());
  };
  document.getElementById('creator-reroll')?.addEventListener('click', rerollSeed);

  const showCreator = () => {
    startMenu.hidden = true;
    creator.hidden = false;
    rerollSeed();
    syncCreator();
  };
  const showStart = () => {
    creator.hidden = true;
    startMenu.hidden = false;
  };
  newBtn.addEventListener('click', showCreator);
  continueBtn.addEventListener('click', () => {
    const s = loadSave();
    if (!s) return;
    bootGame({ seed: s.seed, save: s });
  });
  document.getElementById('creator-back')?.addEventListener('click', showStart);
  document.getElementById('creator-begin')?.addEventListener('click', () => {
    const nameInput = document.getElementById('creator-name') as HTMLInputElement | null;
    const name = (nameInput?.value ?? '').trim() || 'Adventurer';
    const seedRaw = Number(seedInput?.value);
    const seed = Number.isFinite(seedRaw) ? seedRaw : randomSeed();
    bootGame({ seed, name, stats: { ...creatorStats }, pointsLeft: creatorPointsLeft });
  });
}

// Boot: ?testmode=1 skips the menu and drops straight into the world
// with a fixed seed (seed 0 = the original layout) and a default
// character — that is the probe path, so every existing probe keeps
// working unchanged. A human player gets the start menu instead.
const params = new URLSearchParams(window.location.search);
if (params.get('testmode') === '1') {
  const seedRaw = Number(params.get('seed') ?? 0);
  bootGame({ seed: Number.isFinite(seedRaw) ? seedRaw : 0 });
} else {
  setupStartMenu();
}
