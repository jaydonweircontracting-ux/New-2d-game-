# Hollowvale — living-world and citizen simulation specification

## Goal

Build a persistent 2D world in which people are individuals with needs, relationships, skills, memories, jobs, and ambitions. They should make decisions, gather resources, build, raise families, learn, discover technologies, and form settlements without the player directing every action.

Use **Songs of Syx as a systems-design reference**, not as code or content to copy. The intended result is Hollowvale's own lightweight, deterministic, 2D simulation.

## Repository audit (current main branch)

The project already has a useful foundation:

- `src/tick.ts`: a fixed 600 ms logic tick, with rendering separated from simulation. This should remain the authoritative clock for the playable world.
- `src/world.ts`: seeded chunk generation, biome-aware ground, ocean/rivers/tributaries, resource state, foot-worn paths and permanent roads, plus sapling/tree growth.
- `src/animals.ts` and `src/main.ts`: animal definitions, temperaments, drops, wandering/fleeing/chasing, and spawning.
- `src/main.ts`: Eve and family/child records; hunger, thirst, energy, sleep, seeking water/food/rest, work targets, carrying, tools, farming tasks, partnerships, generations, and settlement journeys.
- `src/main.ts`: settlement tiers, household-founded settlements, roads/trade journeys, storage, buildings and production ingredients.
- `src/simulation.ts` + `src/simView.ts`: a separate long-run civilization prototype with named notable people, traits, towns, population, food, births/deaths, discoveries, technology, archives, wars, plagues, a recurring wildfire, and a chronicle.

### Main architectural problem to solve

These features currently live in several different models. The playable world has a 600 ms tick, while the Long Run prototype advances years on its own interval and models most residents as an abstract population count. The playable world also has a small bespoke family/NPC model, while `Npc` is currently a logbook/contact record rather than the full simulation citizen.

Do not add a second unrelated NPC implementation or a second competing world clock. Create one shared simulation domain and migrate existing behaviour into it gradually. Keep the Long Run view as a presentation/scenario mode over the same simulation rules, not as a separate set of population rules.

## Design principles

1. **Individuals first, aggregates for scale.** Every nearby and important citizen has a stable identity and state. Distant residents can be represented by household/settlement cohorts until the player approaches.
2. **Tick-driven and deterministic.** All world decisions use the authoritative simulation tick and seeded random streams. Rendering never changes world state.
3. **Actions, not random wandering.** Every citizen has a current goal, a plan with steps, a target, a reason, and a way to recover when interrupted.
4. **Needs create behaviour.** Hunger, thirst, sleep, warmth, shelter, safety, health, social connection, belonging, and purpose influence decisions.
5. **Resources must physically flow.** Workers gather or craft inputs, carry goods, deposit them in reachable storage, and consume or trade from stocks. No free resource creation.
6. **Buildings have functions.** A building provides a workplace, home, storage, service, or defence only when its access, staffing, inputs, capacity, and condition allow it.
7. **Knowledge is earned and retained.** Discoveries need prerequisites, people, materials, experimentation, and records. Technologies can spread, stagnate, or be lost if knowledge and infrastructure disappear.
8. **World ecology drives the economy.** Climate, seasons, soil, water, plants, animals, and disasters affect food, materials, travel, health, and settlement locations.
9. **Emergence over scripted milestones.** Events should arise from simulation state. Scripted scenarios may exist as optional stories/tests, but should not be the core world logic.

## Core systems to build

### 1. Citizen identity and life

A citizen should have:

- Stable ID; first and family names; age/life stage; gender; home/household/settlement.
- Parent, child, partner, sibling, friend, and employer links.
- Health, injuries, illness, hunger, thirst, fatigue, warmth, safety, mood, morale, and social needs.
- Personality traits (for example curiosity, courage, caution, sociability, ambition, patience, generosity) and learned skills.
- Current job, workplace, schedule, current goal/action, target, path, carried inventory, equipment, and home.
- Knowledge, beliefs/customs, important memories, opinions, reputation, and a short personal history.

Use data-driven definitions and versioned save records. Avoid storing transient render state as authoritative citizen state.

### 2. Citizen AI and daily routine

Use a priority/utility planner with interruptible action plans. A sensible decision order is:

1. Immediate life threat (fire, attack, drowning, severe illness).
2. Critical needs (food, water, warmth, sleep, shelter).
3. Assigned job or urgent household duty.
4. Childcare and family/social commitments.
5. Personal goals, learning, leisure, worship/culture, exploration.
6. Idle behaviour and local wandering.

The planner must explain its current choice (for debug and thought bubbles), avoid switching goals every tick, and use cooldowns/hysteresis. Plans should be explicit states such as `selectGoal → reserveTarget → pathfind → travel → perform → carry → deposit → recover`. If a target disappears, a route closes, a building burns, or the citizen becomes hungry, safely cancel/replan.

### 3. Jobs, skills, and production

Create a job board and workplace model rather than hard-coded per-NPC work flags.

Initial job families:

- Foraging and farming: gather berries/mushrooms, sow, tend, harvest, mill, bake.
- Forestry and materials: forester, woodcutter, stone gatherer, miner, charcoal burner.
- Animal work: hunter, fisher, herder, butcher, tanner.
- Construction and maintenance: builder, hauler, repairer, road worker.
- Crafting: carpenter, potter, smith, toolmaker, tailor.
- Community: cook, trader, healer, teacher, guard, researcher, scribe.

Each job defines skill, tools, workplace, input materials, output materials, work duration, storage destination, and staffing slots. Skills improve from practice; quality and speed should depend on skill, tools, health, and working conditions. Workers reserve a task so two citizens do not consume the same resource or workstation.

Production must be a chain. Example: logs → planks/charcoal → tools/building parts; ore + fuel → metal → tools/weapons; grain → flour → bread. A shortage at any stage should visibly affect downstream production.

### 4. Needs, homes, and services

- Homes have beds, capacity, warmth, safety, condition, and household ownership/occupancy.
- Food and water are consumed from reachable sources or storage; food has type, nutrition, freshness, and spoilage.
- Citizens seek sleep at night or when exhausted, shelter during dangerous weather, warmth in cold seasons, and medical help when injured/sick.
- Services (well, kitchen, market, bath, clinic, school, meeting place) need access, capacity, supplies, and workers.
- Poor living conditions, shortages, disease, overcrowding, and insecurity reduce health/mood and can cause migration or death.

### 5. Families and population

- Households form from adult relationships and available housing.
- Births require compatible adults, health, food, shelter, and household capacity; pregnancy/childcare take time and resources.
- Children have life stages, needs, learning, family ties, and inherited appearance/personality tendencies. They mature into adults and choose or train for work.
- Citizens age, become ill, die, leave, migrate, and found new households/settlements.
- Population growth must be limited by food, housing, jobs, services, and environmental carrying capacity, not by an arbitrary fixed cap alone.

### 6. Stockpiles, hauling, markets, and trade

- Storage has categories, capacity, access, ownership, and reserved quantities.
- Haulers move resources from source to stockpile/workplace; workers should not magically deposit goods across the map.
- Markets distribute goods to households and services. Prices/availability respond to local supply and demand.
- Settlements exchange surplus and shortages along reachable roads/rivers/sea routes. Travel time, danger, transport capacity, and season matter.
- Keep inventories auditable: produced, consumed, spoiled, lost, traded, and reserved quantities must balance.

### 7. Settlement and governance

Settlements grow from actual households, jobs, buildings, resources, and services. Population totals are derived from citizens/cohorts, not a separate number that can drift away from them.

Later systems:

- Local leadership, laws, taxes, public works, land claims, factions, reputation, crime, justice, and unrest.
- Culture, language, customs, religion/belief, festivals, education, and social class.
- Diplomacy, alliances, migration pressure, conflict, raiding, armies, and warfare.
- Multiple settlements with distinct specializations and resource dependencies.

### 8. Learning, research, books, and history

- A discovery is an unlockable capability with prerequisites: observed problem, curiosity/skill, materials, tools, time, and successful experimentation.
- Examples: fire control, pottery, farming, weaving, copper working, iron smelting, boats, navigation, writing, mathematics, printing, engines, gunpowder and later technologies. Do not jump eras automatically; each step needs a functioning supply chain and knowledge transfer.
- Knowledge belongs to people and institutions. Teaching, apprenticeships, trade, migration, and books spread it. Death, war, isolation, and destruction of archives can lose rare knowledge.
- Scribes create dated records of births, deaths, weather, disasters, discoveries, laws, migrations, trade, and conflicts. Libraries/archives preserve books; citizens can read, copy, teach from, and add to them.
- A world chronicle is generated from actual events and named participants, not invented narration detached from simulation.

### 9. Ecology, climate, and disasters

Connect the current world systems to the population simulation:

- Seasons and local climate change temperature, rainfall, snow, growing seasons, water availability, and animal behaviour.
- Soil fertility and water access affect crop yield; overharvesting and deforestation change local resources.
- Plants grow, spread, seed, die, and recover. Forests regenerate according to climate, soil, species, and disturbance.
- Wildlife has habitat, food, breeding, migration, predation, and population limits.
- Disasters (drought, flood, wildfire, storms, disease, volcanic events where supported by terrain) alter the world and force citizens to react, relocate, rebuild, and record what happened.

### 10. Performance and world scale

- Simulate visible/nearby citizens as individual actors with full pathfinding and action plans.
- Simulate distant citizens as household or settlement cohorts with aggregate needs, jobs, births, deaths, production, and migration.
- Promote cohorts to individual citizens when they enter the active region; aggregate them again when safely distant. Preserve IDs, family continuity, inventory totals, and history through promotion/demotion.
- Use chunk activation, deterministic schedules, cached path costs, bounded AI updates, and separate render interpolation.
- Save seed, tick, citizen/cohort state, reservations, inventories, buildings, roads, knowledge, events, and versioned migration data.

## Implementation order

### Phase 0 — architecture and test harness

- Map existing Eve/kid/settlement/trade/farming/animal logic to the shared domain.
- Define canonical citizen, household, job, workplace, stockpile, building, technology, and event schemas.
- Add deterministic seeded RNG streams per subsystem; remove simulation-critical `Math.random()` calls.
- Add save migration tests and a headless simulation test runner.
- Keep the 600 ms tick as the single playable-world authority; convert Long Run from its own timer into a speed-controlled view over simulation ticks/years.

### Phase 1 — believable individual NPCs

- Convert Eve and family members to the shared Citizen model without losing their current behaviour or saves.
- Add stable IDs, needs, personality, relationships, schedules, thought/debug reason, and interruption-safe action plans.
- Add basic daily routines: wake, eat, drink, work, socialize, return home, sleep.
- Add pathfinding, target reservation, stuck recovery, and deterministic movement.
- Acceptance: at least 10 citizens live for multiple in-game days without getting stuck, starving despite reachable food, or repeatedly changing goals.

### Phase 2 — real jobs and economy

- Add job definitions, workplaces, staffing, skills, tool requirements, work duration, task reservations, carrying and stockpiles.
- Implement gatherer, farmer, forester, hunter, hauler, builder, cook, and crafter.
- Add food production/consumption accounting and spoilage.
- Acceptance: a small settlement can produce food, gather wood/stone, store supplies, build a home, and keep workers alive without player handouts.

### Phase 3 — households and growth

- Add housing capacity, family formation, births, childcare, aging, education/apprenticeship, death, migration, and settlement founding.
- Derive settlement population from citizens and cohorts.
- Acceptance: a settlement grows or declines for understandable resource/housing reasons, and family relationships persist after save/load.

### Phase 4 — knowledge and institutions

- Add books, scribes, archives, schools/apprenticeships, research projects, discoveries, technology dependencies, and knowledge loss/spread.
- Acceptance: citizens discover and preserve a useful technology only when its materials, skills, time, and records exist.

### Phase 5 — regional civilization

- Add markets, trade routes, specialized settlements, governance, culture, diplomacy, conflict, and defensive forces.
- Acceptance: two settlements develop different strengths and exchange goods; shortages or blocked routes produce visible consequences.

### Phase 6 — world ecology and history

- Deepen seasons, soil, plant/forest succession, animal populations, climate, disasters, recovery, and world-changing events.
- Acceptance: a multi-year simulation produces a readable chronicle and measurable ecological/economic changes from the same deterministic seed.

## Required automated tests

- Same seed + same tick sequence = identical world, citizens, inventories, discoveries, and chronicle.
- Different seeds = materially different terrain, watercourses, vegetation, resources, and settlement outcomes.
- No inventory duplication or negative stockpiles across gather/craft/haul/eat/trade.
- No two workers hold the same exclusive task or resource reservation.
- A hungry citizen with reachable food chooses food over optional work; an endangered citizen abandons work.
- Citizens can reach valid homes, workplaces, water, food, and storage; blocked routes trigger replanning.
- Births, aging, relationships, and deaths remain consistent through save/load.
- Cohort ↔ individual promotion/demotion conserves population, resources, family records, and event history.
- Destroying an archive can remove the only copy of a technology; surviving books/teachers can preserve or spread it.
- Disaster impacts depend on location, season, exposure, preparation, and evacuation behaviour.
- Rendering at different frame rates does not change simulation outcomes.

## Explicit non-goals for the first playable milestone

- Do not build a full city-management UI before the underlying simulation works.
- Do not spawn hundreds of fully simulated NPCs immediately.
- Do not make all technologies instantly available or use a fixed scripted tech timeline.
- Do not replace the existing 2D world with 3D, fake height layers, or decorative square terrain.
- Do not add a second NPC engine alongside the existing family logic.
- Do not copy Songs of Syx source code, assets, names, or proprietary data.

## Reference notes

The supplied Songs of Syx archive includes a modding guide and a source-name inventory with distinct areas for humanoid AI, consumption, home, idle behaviour, danger/health, services, animals/spawning, race/population, needs, stockpiles, trade, weather, and events. These are useful subsystem boundaries, not permission to copy implementation. The archive is a third-party repack; do not run its executables or treat it as an authorized reverse-engineering target. Use an official, lawfully obtained reference build and REA only where the developer is authorized to inspect it.

Official REA project: https://github.com/morluto/rea
