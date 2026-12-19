# Agent Collaboration & Handoff Guide (`AGENTS.md`)

This repository supports **multi-agent orchestration across platforms** (e.g., **Astra** and **Neon** picking up cleanly from each other).

When independent game development tasks are available, use all available agent slots in parallel, assign each agent distinct file ownership, designate one release owner, and stay within the user's current usage budget.

## Mandatory Handoff Workflow (Every Session)

1. **Before starting work:**
   - Read [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md), [`CHANGELOG.md`](./CHANGELOG.md), and [`GAME_DESIGN.md`](./GAME_DESIGN.md) first (see also [`CLAUDE.md`](./CLAUDE.md)).
   - Run `git status` and `git pull` to ensure you have the latest handoff state.
2. **While building:**
   - Keep the game running cleanly at 60 FPS in desktop browsers.
   - Run `npm test` and `npm run build` before committing.
3. **Before finishing / pushing (REQUIRED):**
   - **Tick off & cross out** every completed feature or fixed bug in [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md) (`- [x] ~~Item~~`).
   - **Update [`GAME_DESIGN.md`](./GAME_DESIGN.md)** whenever visual, audio, animation, physics, game-feel, world-building, or performance items ship using `- [x] ~~Item~~ *(Implemented YYYY-MM-DD by <Agent/Provider> — `<short-commit>`: brief note)*` (never delete items), and cross-reference major design upgrades in [`CHANGELOG.md`](./CHANGELOG.md).
   - **Log the completion** in [`CHANGELOG.md`](./CHANGELOG.md) with the date, your agent name (`Astra` / `Neon` / etc.), commit hash, summary, files touched, and test/build verification.
   - Add any newly discovered bugs or follow-up feature ideas to [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md) so the next agent can pick them straight up.
