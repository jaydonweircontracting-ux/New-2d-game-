// Animals (Pixel Village Pack critters + monsters, CC0 by lazydev).
// Every animal is one data row: what it is, how tough it is, how
// it reacts to you, and what it drops. The Game owns the live
// animals; this file is only the table and the pure helpers.

export type AnimalKind =
  | 'chicken' | 'frog' | 'sparrow' | 'cat' | 'dog'
  | 'wolf' | 'slime' | 'bat';

/** How an animal reacts to you (and to Eve and the kids).
 * passive = flees when you get close. neutral = ignores you
 * until you hit it, then it flees. aggressive = chases you and
 * attacks when it gets next to you. */
export type Temperament = 'passive' | 'neutral' | 'aggressive';

export interface AnimalDef {
  kind: AnimalKind;
  name: string;
  /** Hit points. A bare hand does 2, an axe 5, a sword 6. */
  hp: number;
  /** Damage per hit when it attacks (0 = it never attacks). */
  damage: number;
  temperament: Temperament;
  /** Ticks per step: 1 = every tick, 2 = every other tick. */
  stepEvery: number;
  /** A passive animal starts fleeing inside this many tiles. */
  fleeRadius: number;
  /** An aggressive animal starts chasing inside this many tiles. */
  aggroRadius: number;
  /** What it drops when it dies (material or food). */
  drops: { id: string; count: number }[];
  /** Sprite frames, relative to assets/pixel-village/. */
  idle: string[];
  walk: string[];
  /** Draw height in world pixels. */
  size: number;
}

export const ANIMAL_DEFS: Record<AnimalKind, AnimalDef> = {
  chicken: {
    kind: 'chicken', name: 'Chicken', hp: 3, damage: 0, temperament: 'passive',
    stepEvery: 1, fleeRadius: 2, aggroRadius: 0,
    drops: [{ id: 'rawChicken', count: 1 }, { id: 'feather', count: 1 }],
    idle: ['critters/chicken_idle_0.png', 'critters/chicken_idle_1.png'],
    walk: ['critters/chicken_walk_0.png', 'critters/chicken_walk_1.png', 'critters/chicken_walk_2.png', 'critters/chicken_walk_3.png'],
    size: 24,
  },
  frog: {
    kind: 'frog', name: 'Frog', hp: 2, damage: 0, temperament: 'passive',
    stepEvery: 1, fleeRadius: 2, aggroRadius: 0,
    drops: [{ id: 'frogLeg', count: 1 }],
    idle: ['critters/frog_0.png', 'critters/frog_1.png'],
    walk: ['critters/frog_0.png', 'critters/frog_1.png'],
    size: 16,
  },
  sparrow: {
    kind: 'sparrow', name: 'Sparrow', hp: 2, damage: 0, temperament: 'passive',
    stepEvery: 1, fleeRadius: 4, aggroRadius: 0,
    drops: [{ id: 'feather', count: 1 }],
    idle: ['critters/sparrow_idle_0.png', 'critters/sparrow_idle_1.png'],
    walk: ['critters/sparrow_walk_0.png', 'critters/sparrow_walk_1.png', 'critters/sparrow_walk_2.png', 'critters/sparrow_walk_3.png'],
    size: 16,
  },
  cat: {
    kind: 'cat', name: 'Cat', hp: 5, damage: 0, temperament: 'passive',
    stepEvery: 1, fleeRadius: 3, aggroRadius: 0,
    drops: [{ id: 'string', count: 1 }],
    idle: ['critters/cat_idle_0.png', 'critters/cat_idle_1.png'],
    walk: ['critters/cat_walk_0.png', 'critters/cat_walk_1.png', 'critters/cat_walk_2.png', 'critters/cat_walk_3.png'],
    size: 24,
  },
  dog: {
    kind: 'dog', name: 'Dog', hp: 10, damage: 0, temperament: 'neutral',
    stepEvery: 1, fleeRadius: 0, aggroRadius: 0,
    drops: [{ id: 'leather', count: 1 }],
    idle: ['critters/dog_idle_0.png', 'critters/dog_idle_1.png'],
    walk: ['critters/dog_walk_0.png', 'critters/dog_walk_1.png', 'critters/dog_walk_2.png', 'critters/dog_walk_3.png'],
    size: 28,
  },
  wolf: {
    kind: 'wolf', name: 'Wolf', hp: 20, damage: 5, temperament: 'aggressive',
    stepEvery: 1, fleeRadius: 0, aggroRadius: 5,
    drops: [{ id: 'wolfPelt', count: 1 }, { id: 'rawMeat', count: 1 }],
    idle: ['monsters/wolf_idle_0.png', 'monsters/wolf_idle_1.png'],
    walk: ['monsters/wolf_idle_0.png', 'monsters/wolf_idle_1.png'],
    size: 30,
  },
  slime: {
    kind: 'slime', name: 'Slime', hp: 8, damage: 3, temperament: 'aggressive',
    stepEvery: 2, fleeRadius: 0, aggroRadius: 4,
    drops: [{ id: 'slimeGel', count: 2 }],
    idle: ['monsters/slime_idle_0.png', 'monsters/slime_idle_1.png'],
    walk: ['monsters/slime_idle_0.png', 'monsters/slime_idle_1.png'],
    size: 28,
  },
  bat: {
    kind: 'bat', name: 'Bat', hp: 5, damage: 2, temperament: 'aggressive',
    stepEvery: 1, fleeRadius: 0, aggroRadius: 4,
    drops: [{ id: 'batWing', count: 1 }],
    idle: ['monsters/bat_idle_0.png', 'monsters/bat_idle_1.png'],
    walk: ['monsters/bat_idle_0.png', 'monsters/bat_idle_1.png'],
    size: 28,
  },
};

/** Every animal kind, for spawning and for the spawn table. */
export const ANIMAL_KINDS: AnimalKind[] = [
  'chicken', 'frog', 'sparrow', 'cat', 'dog', 'wolf', 'slime', 'bat',
];

/** What a fresh world starts with: a few animals near home and a
 * few out in the wild. Spawned on pathable grass near the family
 * centre (or, for the wolf and slime, further out). */
export const ANIMAL_START: { kind: AnimalKind; count: number; maxDist: number }[] = [
  { kind: 'chicken', count: 2, maxDist: 10 },
  { kind: 'frog', count: 1, maxDist: 14 },
  { kind: 'sparrow', count: 1, maxDist: 10 },
  { kind: 'cat', count: 1, maxDist: 8 },
  { kind: 'dog', count: 1, maxDist: 8 },
  { kind: 'wolf', count: 1, maxDist: 40 },
  { kind: 'slime', count: 2, maxDist: 25 },
  { kind: 'bat', count: 1, maxDist: 20 },
];

/** The world never holds more than this many animals at once. */
export const ANIMAL_CAP = 14;

/** One new animal wanders in about this often (ticks) while the
 * world is below the cap — the wild restocks itself. */
export const ANIMAL_RESPAWN_EVERY = 240;

/** Chebyshev distance (tiles). */
export function cheb(ax: number, ay: number, bx: number, by: number): number {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}
