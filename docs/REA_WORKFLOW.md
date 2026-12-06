# REA workflow for Hollowvale

## Purpose

Use [REA — Reverse Engineer Anything](https://github.com/morluto/rea) as a **developer-side research tool** to investigate game systems that Hollowvale may learn from. REA is not a browser feature, a game dependency, or an NPC runtime. It connects a local coding agent to analysis tools through MCP and can inspect authorized native binaries, JavaScript/Electron applications, .NET assemblies, Android apps, websites, and recorded activity.

Official setup instructions: https://rea.tools/get-started/

With Node.js installed, the official REA README currently documents:

```bash
npx rea-agents setup
```

Run setup from a trusted folder outside the project being analyzed, review the setup plan, approve only the integrations wanted, and restart the coding agent. Use only the official `morluto/rea` repository, `rea.tools`, or the `rea-agents` npm package. Native decompilation providers such as Ghidra, Hopper, or IDA are separate tools and require their own lawful licenses.

## Rules for this project

1. REA investigations happen on the developer's own machine, against software and files the developer owns or is authorized to inspect.
2. Do not bundle REA, MCP, a decompiler, or any target game's files into the shipped Hollowvale build.
3. Do not copy proprietary source code, assets, data tables, text, or extracted implementation. Record observed behaviour, evidence, uncertainty, and a clean-room design in Hollowvale's own code.
4. Do not treat a guessed algorithm as a recovered fact. Every finding must state the target version, analysis method, evidence, confidence, and limitations.
5. For commercial games, prefer official documentation, modding interfaces, public talks, and authorized local installations. Do not use cracked copies, bypass licensing, or defeat access controls.
6. A REA report is research input, not a requirement to reproduce the target exactly. Keep Hollowvale's own design, balance, art, and data.

## Investigation queue

Prioritize questions that produce a reusable mechanic specification:

- Citizen decision-making: how needs, jobs, danger, rest, social activity, and interruptions compete.
- Job execution: how a worker claims a task, travels, performs work, carries output, deposits it, and resumes.
- Pathfinding and congestion: access to doors, workstations, storage, roads, and narrow passages.
- Population and households: birth, child development, ageing, migration, housing capacity, and mortality.
- Production chains: input requirements, workstations, labour, output, storage, and bottlenecks.
- Food and resource logistics: stockpiles, hauling, markets, consumption, shortages, and trade.
- Settlement services: housing, health, education, safety, worship/culture, and public order.
- Research and knowledge: prerequisites, experimentation, specialists, records, teaching, and loss/preservation of knowledge.
- Simulation scale: individual citizens nearby versus aggregated populations at a distance.

## Required investigation record

For each target feature, create a report under `docs/research/rea/` containing:

- Target name and exact version/build.
- Legal/authorization basis and files or application inspected.
- Question being investigated.
- REA tools/providers and analysis steps used.
- Evidence references (function names, addresses, screenshots, traces, or official docs as applicable).
- Observed behaviour separated from inference.
- Confidence and unknowns.
- A clean-room Hollowvale design and tests that would validate it.
- Source/licence notes for any third-party material.

## First REA task

Investigate a **single citizen work cycle** in an authorized reference build: select a job, find a reachable resource/workstation, travel, perform work, carry output, find storage, deposit, satisfy needs, and choose the next task. Return a state diagram and edge cases; do not copy implementation code.

## Current status

REA has been identified and documented as the research workflow for Hollowvale. This repository change does **not** install REA on the developer machine, execute an MCP investigation, or claim that any commercial game's internals have been recovered. Those steps require the local authorized target and a configured REA-capable coding agent.
