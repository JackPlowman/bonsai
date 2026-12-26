# Bonsai

A cross-platform native desktop application (macOS and Windows) for managing local Git repositories, safely cleaning up merged branches and clean worktrees, visualizing active branches in a GitKraken-style commit tree, showing optional `gh` PR status badges, and linking branches to local Claude Code CLI and Gemini CLI sessions with live activity indicators and one-click terminal resumption.

## Key Features (v1)

- **Multi-Repository Management:** Add local Git repositories via native OS folder picker (validated with `git rev-parse --show-toplevel` and normalized via `dunce::canonicalize`), scan repos concurrently with `tokio`, and keep `git fetch --prune` strictly manual/opt-in.
- **Branch Discovery & Safe Cleanup:** Classify local branches as `active`, `merged`, or `gone` (catching squash-merged PRs) with a configurable `stale` badge. Detect clean and dirty linked worktrees (`worktreeDirty` + `uncommittedCount`), block deleting dirty worktrees, the checked-out branch, or the base branch in both Rust and React, default to `git branch -d` with guarded `-D` opt-in, and provide a **1-click Undo toast** that restores deleted branches from their tip SHA.
- **Optional `gh` PR Status Badges:** When enabled, run `gh pr list` per repository and display clickable PR status pills (graceful no-op if `gh` is missing or unauthenticated).
- **Interactive Git Commit Tree (`GitTree`):** Render a GitKraken/GitLens-style commit graph with a pinned left gutter (branch/tag pills, clean/amber worktree badges, Claude/Gemini session chips with live dot, and optional PR pills) plus a multi-lane SVG Bezier commit rail.
- **Claude Code CLI & Gemini CLI Session Linking:** Discover local transcripts (`~/.claude/projects/...` and `~/.gemini/tmp/...`), auto-match worktrees, show a pulsing green `Live` dot (~60s activity) or `Expired` badge (30-day retention check), preview first prompt and latest messages, persist explicit `branch ↔ session` links in SQLite, and resume in your preferred native terminal with strict session-ID validation (`^[a-zA-Z0-9_-]+$`).
- **Quick Navigation:** `Cmd+K` / `Ctrl+K` command palette to jump to any repository, branch, or indexed AI session, inside an IDE-style `react-resizable-panels` shell.

## Architecture

Bonsai enforces a strict separation between the Tauri v2 Rust backend (`backend/`) and the React/TypeScript frontend (`frontend/`). All frontend-to-backend IPC goes exclusively through `frontend/src/api/` — UI components never import `@tauri-apps/api/core` directly.

![Bonsai System Architecture](./docs/diagrams/system-architecture.drawio.png)

> All diagrams under `docs/diagrams/` are saved as editable `*.drawio.png` files — open them directly in [draw.io / diagrams.net](https://app.diagrams.net/) to modify the embedded XML source.

### Branch Cleanup & Worktree Safety Flow

![Bonsai Branch Cleanup Flow](./docs/diagrams/branch-cleanup-flow.drawio.png)

### AI Session Discovery, Linking & Resume Flow

![Bonsai AI Session Linking Flow](./docs/diagrams/ai-session-linking-flow.drawio.png)

## Tech Stack

- **Desktop Shell:** Tauri v2 (WKWebView on macOS, WebView2 on Windows) with least-privilege capabilities
- **Backend (`backend/`):** Rust, `tokio`, `serde` / `serde_json`, SQLite (`rusqlite` or `sqlx`), `dunce`, system `git` binary (`GIT_TERMINAL_PROMPT=0`, Windows `CREATE_NO_WINDOW`) — no `git2`/`libgit2`
- **Frontend (`frontend/`):** React 19, TypeScript (strict), Vite 8 (Rolldown/Oxc), Tailwind CSS v4, `shadcn/ui`, TanStack Table, `react-resizable-panels`, `lucide-react`
- **Linting & Formatting:** Oxlint (`--type-aware` via `oxlint-tsgolint`, `--deny-warnings`) & Oxfmt (pinned exact version) — no ESLint
- **Testing:** Rust unit + `proptest`, Vitest + React Testing Library + `fast-check`, Playwright E2E, `cargo-mutants` + StrykerJS

## Platform Support

- **Supported (v1):** Native macOS and native Windows paths only.
- **Out of Scope (v1):** WSL2 paths and Docker/container dependencies.

### macOS Unsigned Builds

Until code signing is configured, unsigned macOS builds may trigger Gatekeeper warnings. Clear the quarantine attribute after moving `Bonsai.app` to `/Applications`:

```sh
xattr -cr /Applications/Bonsai.app
```

## Development & Verification

Bonsai uses a capitalized root `Justfile` and `prek` for local checks and Git hooks (introduced in Phases 2–3):

```sh
# Install pre-commit hooks managed by prek
just install-git-hooks

# Run all formatting, linting, type-checking, test, and security checks
just check-all

# Run mutation testing (cargo-mutants & StrykerJS)
just mutants
```

All dependency and tool versions across the repository follow a **7-day supply-chain cooldown**.

## Documentation

- [REQUIREMENTS.md](./REQUIREMENTS.md) — Complete v1 requirements specification, IPC contract, v2 backlog, and Phase 1–8 PR roadmap
- [AGENTS.md](./AGENTS.md) — Architecture boundaries, Rust/TypeScript conventions, security rules, and `gh stack` workflow instructions
- [CONTRIBUTING.md](./docs/CONTRIBUTING.md) — Contribution guidelines, local verification workflow, and PR conventions
- [CODE_OF_CONDUCT.md](./docs/CODE_OF_CONDUCT.md) — Contributor Covenant Code of Conduct
- [SECURITY.md](./docs/SECURITY.md) — Security policy and vulnerability reporting
- [LICENSE](./LICENSE) — MIT License
