#!/usr/bin/env python3
"""Generate src/buildings.ts — building + object data for Hollowvale.

Buildings (10, from the Pixel Village Pack buildings/): each has a
footprint (w x h tiles), a sprite, and a wood/stone cost. Crafting
one gives a blueprint item; placing the blueprint puts the building
in the world, and its door leads to an interior instance.

Objects: craftable props/decor/furniture from the pack (props/,
decor/, home/, market/, extra/, storage/). Crafting one gives the
object as an item. Their placement and function get wired in later
— for now they are items you can hold.
"""
import json

BASE = 'assets/pixel-village/'

# id, display name, sprite file, footprint w, footprint h, wood, stone
BUILDINGS = [
    ('cottage', 'Cottage', 'cottage.png', 4, 3, 20, 5),
    ('cottage_1', 'Cottage I', 'cottage_1.png', 4, 3, 25, 5),
    ('cottage_2', 'Cottage II', 'cottage_2.png', 4, 3, 25, 10),
    ('belltower', 'Belltower', 'belltower.png', 3, 2, 30, 15),
    ('forge_shop', 'Forge', 'forge_shop.png', 5, 3, 30, 15),
    ('smelter', 'Smelter', 'smelter.png', 5, 3, 30, 20),
    ('storage', 'Storehouse', 'storage.png', 5, 3, 20, 10),
    ('inn', 'Inn', 'inn.png', 6, 4, 40, 20),
    ('tavern', 'Tavern', 'tavern.png', 5, 4, 35, 15),
    ('weapon_shop', 'Weapon Shop', 'weapon_shop.png', 4, 3, 30, 10),
]

# id, display name, pack subdir, sprite file, wood, stone
OBJECTS = [
    # props/
    ('anvil', 'Anvil', 'props', 'anvil.png', 5, 5),
    ('barrel', 'Barrel', 'props', 'barrel.png', 2, 0),
    ('board', 'Board', 'props', 'board.png', 2, 0),
    ('counter', 'Counter', 'props', 'counter.png', 4, 0),
    ('door', 'Door', 'props', 'door.png', 3, 0),
    ('fireplace', 'Fireplace', 'props', 'fireplace.png', 4, 4),
    ('furnace', 'Furnace', 'props', 'furnace.png', 5, 5),
    ('ladder_down', 'Ladder (Down)', 'props', 'ladder_down.png', 2, 0),
    ('ladder_up', 'Ladder (Up)', 'props', 'ladder_up.png', 2, 0),
    ('lamp', 'Lamp', 'props', 'lamp_on.png', 2, 0),
    ('mailbox', 'Mailbox', 'props', 'mailbox.png', 2, 0),
    ('rack', 'Rack', 'props', 'rack.png', 3, 0),
    ('rug', 'Rug', 'props', 'rug.png', 2, 0),
    ('rug_round', 'Round Rug', 'props', 'rug_round.png', 2, 0),
    ('table', 'Table', 'props', 'table.png', 3, 0),
    ('window', 'Window', 'props', 'window.png', 2, 0),
    ('scaffold', 'Scaffold', 'props', 'scaffold.png', 3, 0),
    ('plot_sign', 'Plot Sign', 'props', 'plot_sign.png', 2, 0),
    # decor/
    ('bench', 'Bench', 'decor', 'bench.png', 3, 0),
    ('cart', 'Cart', 'decor', 'cart.png', 4, 0),
    ('chopping_block', 'Chopping Block', 'decor', 'chopping_block.png', 2, 0),
    ('crate', 'Crate', 'decor', 'crate.png', 2, 0),
    ('crate_stack', 'Crate Stack', 'decor', 'crate_stack.png', 3, 0),
    ('fence_gate', 'Fence Gate', 'decor', 'fence_gate.png', 2, 0),
    ('fence_h', 'Fence', 'decor', 'fence_h.png', 1, 0),
    ('fence_post', 'Fence Post', 'decor', 'fence_post.png', 1, 0),
    ('hay_bale', 'Hay Bale', 'decor', 'hay_bale.png', 2, 0),
    ('log_pile', 'Log Pile', 'decor', 'log_pile.png', 2, 0),
    ('sack', 'Sack', 'decor', 'sack.png', 1, 0),
    ('signpost', 'Signpost', 'decor', 'signpost.png', 2, 0),
    ('stump', 'Stump', 'decor', 'stump.png', 1, 0),
    ('well', 'Well', 'decor', 'well.png', 4, 4),
    # home/
    ('bench_long', 'Long Bench', 'home', 'bench_long.png', 3, 0),
    ('curtain_window', 'Curtain Window', 'home', 'curtain_window.png', 2, 0),
    ('dining_table', 'Dining Table', 'home', 'dining_table.png', 4, 0),
    ('doormat', 'Doormat', 'home', 'doormat.png', 1, 0),
    ('dresser', 'Dresser', 'home', 'dresser.png', 4, 0),
    ('fireplace_small', 'Small Fireplace', 'home', 'fireplace_small.png', 3, 2),
    ('flower_vase', 'Flower Vase', 'home', 'flower_vase.png', 2, 0),
    ('guest_bed', 'Guest Bed', 'home', 'guest_bed.png', 4, 0),
    ('key_board', 'Key Board', 'home', 'key_board.png', 2, 0),
    ('nightstand', 'Nightstand', 'home', 'nightstand.png', 3, 0),
    ('painting_0', 'Painting', 'home', 'painting_0.png', 2, 0),
    ('painting_1', 'Painting II', 'home', 'painting_1.png', 2, 0),
    ('reception_desk', 'Reception Desk', 'home', 'reception_desk.png', 4, 0),
    ('rug_long', 'Long Rug', 'home', 'rug_long.png', 2, 0),
    ('shelf_kitchen', 'Kitchen Shelf', 'home', 'shelf_kitchen.png', 3, 0),
    ('washbasin', 'Washbasin', 'home', 'washbasin.png', 3, 2),
    # market/
    ('banner_forge', 'Forge Banner', 'market', 'banner_forge.png', 2, 0),
    ('bucket', 'Bucket', 'market', 'bucket.png', 2, 0),
    ('flower_box', 'Flower Box', 'market', 'flower_box.png', 2, 0),
    ('laundry_line', 'Laundry Line', 'market', 'laundry_line.png', 2, 0),
    ('market_stall', 'Market Stall', 'market', 'market_stall.png', 5, 0),
    ('notice_pillar', 'Notice Pillar', 'market', 'notice_pillar.png', 3, 0),
    ('watering_can', 'Watering Can', 'market', 'watering_can.png', 2, 0),
    # extra/ (interior furniture and workshop gear)
    ('armor_stand', 'Armor Stand', 'extra', 'armor_stand.png', 3, 0),
    ('bar_shelf', 'Bar Shelf', 'extra', 'bar_shelf.png', 3, 0),
    ('bellows', 'Bellows', 'extra', 'bellows.png', 2, 0),
    ('bookshelf', 'Bookshelf', 'extra', 'bookshelf.png', 4, 0),
    ('candle', 'Candle', 'extra', 'candle.png', 1, 0),
    ('chair_left', 'Chair', 'extra', 'chair_left.png', 2, 0),
    ('chair_right', 'Chair II', 'extra', 'chair_right.png', 2, 0),
    ('chandelier', 'Chandelier', 'extra', 'chandelier.png', 3, 0),
    ('coal_pile', 'Coal Pile', 'extra', 'coal_pile.png', 2, 2),
    ('cooking_pot', 'Cooking Pot', 'extra', 'cooking_pot.png', 2, 2),
    ('grindstone', 'Grindstone', 'extra', 'grindstone.png', 3, 3),
    ('ingot_stack', 'Ingot Stack', 'extra', 'ingot_stack.png', 0, 5),
    ('mug', 'Mug', 'extra', 'mug.png', 1, 0),
    ('ore_crate_copper', 'Copper Ore Crate', 'extra', 'ore_crate_copper.png', 3, 0),
    ('ore_crate_iron', 'Iron Ore Crate', 'extra', 'ore_crate_iron.png', 3, 0),
    ('ore_crate_silver', 'Silver Ore Crate', 'extra', 'ore_crate_silver.png', 3, 0),
    ('plate_food', 'Plate of Food', 'extra', 'plate_food.png', 1, 0),
    ('potted_plant', 'Potted Plant', 'extra', 'potted_plant.png', 2, 0),
    ('quench_tub', 'Quench Tub', 'extra', 'quench_tub.png', 3, 0),
    ('small_table', 'Small Table', 'extra', 'small_table.png', 3, 0),
    ('stool', 'Stool', 'extra', 'stool.png', 2, 0),
    ('stove', 'Stove', 'extra', 'stove.png', 4, 3),
    ('sword_stand', 'Sword Stand', 'extra', 'sword_stand.png', 3, 0),
    ('tool_rack', 'Tool Rack', 'extra', 'tool_rack.png', 3, 0),
    ('wall_clock', 'Wall Clock', 'extra', 'wall_clock.png', 3, 0),
    ('wardrobe', 'Wardrobe', 'extra', 'wardrobe.png', 4, 0),
    ('wine_barrel_rack', 'Wine Barrel Rack', 'extra', 'wine_barrel_rack.png', 3, 0),
    ('workbench', 'Workbench', 'extra', 'workbench.png', 4, 0),
    # storage/
    ('barrel_row', 'Barrel Row', 'storage', 'barrel_row.png', 3, 0),
    ('hay_loft_ladder', 'Loft Ladder', 'storage', 'hay_loft_ladder.png', 2, 0),
    ('lantern_hook', 'Lantern Hook', 'storage', 'lantern_hook.png', 2, 0),
    ('ledger_desk', 'Ledger Desk', 'storage', 'ledger_desk.png', 4, 0),
    ('sack_stack', 'Sack Stack', 'storage', 'sack_stack.png', 2, 0),
]

def ts_str(s):
    return json.dumps(s)

lines = []
lines.append('// Buildings and craftable objects — Pixel Village Pack (CC0, by lazydev).')
lines.append('// Generated by scripts/gen-buildings.py; edit that script, not this file,')
lines.append('// to change the lists. A building crafts into a blueprint item; placing')
lines.append('// the blueprint puts the building in the world, and its door leads to')
lines.append('// an interior instance. Objects craft into items you can hold — their')
lines.append('// placement and function get wired in later.')
lines.append('')
lines.append('export interface BuildingDef {')
lines.append('  id: string;')
lines.append('  name: string;')
lines.append('  /** Sprite path, relative to the page (day variant). */')
lines.append('  sprite: string;')
lines.append('  /** Footprint in tiles (w x h) — the ground the building covers. */')
lines.append('  w: number;')
lines.append('  h: number;')
lines.append('  /** What the blueprint costs to craft. */')
lines.append('  wood: number;')
lines.append('  stone: number;')
lines.append('}')
lines.append('')
lines.append('export interface BuildingObjectDef {')
lines.append('  id: string;')
lines.append('  name: string;')
lines.append('  /** Sprite path, relative to the page. */')
lines.append('  sprite: string;')
lines.append('  wood: number;')
lines.append('  stone: number;')
lines.append('}')
lines.append('')
lines.append('export const BUILDINGS: BuildingDef[] = [')
for (bid, name, f, w, h, wood, stone) in BUILDINGS:
    lines.append(f'  {{ id: {ts_str(bid)}, name: {ts_str(name)}, sprite: {ts_str(BASE + "buildings/" + f)}, w: {w}, h: {h}, wood: {wood}, stone: {stone} }},')
lines.append('];')
lines.append('')
lines.append('export const BUILDING_OBJECTS: BuildingObjectDef[] = [')
for (oid, name, sub, f, wood, stone) in OBJECTS:
    lines.append(f'  {{ id: {ts_str(oid)}, name: {ts_str(name)}, sprite: {ts_str(BASE + sub + "/" + f)}, wood: {wood}, stone: {stone} }},')
lines.append('];')
lines.append('')
lines.append('/** The blueprint item id for a building (what crafting it gives you). */')
lines.append('export function blueprintId(buildingId: string): string {')
lines.append('  return `${buildingId}Blueprint`;')
lines.append('}')
lines.append('')
lines.append('/** Is this item id a building blueprint? */')
lines.append('export function isBlueprintId(id: string | undefined): boolean {')
lines.append('  return !!id && id.endsWith(\'Blueprint\') && BUILDINGS.some((b) => blueprintId(b.id) === id);')
lines.append('}')
lines.append('')
lines.append('/** The building a blueprint id belongs to, or null. */')
lines.append('export function buildingForBlueprint(blueprint: string): BuildingDef | null {')
lines.append('  return BUILDINGS.find((b) => blueprintId(b.id) === blueprint) ?? null;')
lines.append('}')
lines.append('')
lines.append('/** A building by id, or null. */')
lines.append('export function buildingById(id: string): BuildingDef | null {')
lines.append('  return BUILDINGS.find((b) => b.id === id) ?? null;')
lines.append('}')
lines.append('')

out = '\n'.join(lines)
with open('src/buildings.ts', 'w') as f:
    f.write(out)
print(f'wrote src/buildings.ts: {len(BUILDINGS)} buildings, {len(OBJECTS)} objects')
