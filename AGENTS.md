# Agent Collaboration & Handoff Guide (`AGENTS.md`)

This repository supports **multi-agent orchestration across platforms** (e.g., **Astra** and **Neon** picking up cleanly from each other).

## Mandatory Handoff Workflow (Every Session)

1. **Before starting work:**
   - Read [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md) and [`CHANGELOG.md`](./CHANGELOG.md) first.
   - Run `git status` and `git pull` to ensure you have the latest handoff state.
2. **While building:**
   - Keep the game running cleanly at 60 FPS in desktop browsers.
   - Run `npm test` and `npm run build` before committing.
3. **Before finishing / pushing (REQUIRED):**
   - **Tick off & cross out** every completed feature or fixed bug in [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md) (`- [x] ~~Item~~`).
   - **Log the completion** in [`CHANGELOG.md`](./CHANGELOG.md) with the date, your agent name (`Astra` / `Neon` / etc.), commit hash, summary, files touched, and test/build verification.
   - Add any newly discovered bugs or follow-up feature ideas to [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md) so the next agent can pick them straight up.
