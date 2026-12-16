# Claude & Multi-Agent Project Instructions (`CLAUDE.md`)

This repository (**MAYDAY: PACIFIC** / `Catalina-Rescue`) uses a shared cross-agent handoff and design ledger so **Claude**, **Astra**, **Neon**, **Codex**, **Gemini**, and human contributors can pick up seamlessly from one another.

## Mandatory Pre-Work Reading (Every Session)

Before reading or editing code, **read these files first**:

1. [`AGENTS.md`](./AGENTS.md) — Multi-agent handoff workflow and verification requirements.
2. [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md) — Active backlog of open features, priorities, and known bugs.
3. [`CHANGELOG.md`](./CHANGELOG.md) — Central log of completed milestones, commits, and verification status.
4. [`GAME_DESIGN.md`](./GAME_DESIGN.md) — Complete 17-category, 345-item visual, audio, animation, VFX/physics, game-feel, world-building, and performance design prompt checklist.

## Required Completion & Verification Steps

- Run `git status` and `git pull` before starting work.
- Keep the game running cleanly at **60+ FPS** in desktop browsers.
- Run `npm test` and `npm run build` before committing.
- **Before finishing / pushing:**
  - Tick off & cross out (`- [x] ~~Item~~`) every completed feature or fixed bug in [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md).
  - Tick off & cross out (`- [x] ~~Item~~ *(Implemented YYYY-MM-DD by <Agent/Provider> — `<short-commit>`: brief note)*`) any implemented visual, audio, animation, physics, game-feel, world-building, or performance items in [`GAME_DESIGN.md`](./GAME_DESIGN.md) without ever deleting items.
  - Append a dated entry to [`CHANGELOG.md`](./CHANGELOG.md) with agent name, commit hash, summary, files touched, and test/build verification.
