# Bonsai — Requirements Specification

> **Agent Instructions:** See [AGENTS.md](./AGENTS.md) for repository conventions, coding rules, architecture boundaries, supply-chain cooldown policies, testing standards, and the stacked PR workflow. Keep this document and `AGENTS.md` aligned whenever requirements or conventions change.

## 1. Product Overview & Platform Scope

- **App Name & Repo Root:** `bonsai` (Bonsai)
- **Purpose:** A cross-platform native desktop application that manages local Git repositories, safely cleans up merged/gone branches and clean linked worktrees, renders a GitKraken/GitLens-style interactive Git commit tree for active branches, displays optional `gh` PR status badges, and links branches to local Claude Code CLI and Gemini CLI sessions with live activity indicators and one-click terminal resumption.
- **Platform Scope (v1):** Native macOS and native Windows paths only. **WSL2 paths are explicitly out of scope for v1.**
- **No Docker:** Must run natively on macOS and Windows with zero container dependencies.

## 2. Tech Stack & Hard Constraints

| Layer                     | Technology & Constraints                                                                                                                                                                                                                                                                                                                                  |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Desktop Framework**     | Tauri v2 (native OS webview: WKWebView on macOS, WebView2 on Windows) with explicit least-privilege capabilities (only enable required plugins such as `tauri-plugin-dialog` for native folder picking)                                                                                                                                                   |
| **Backend**               | Rust with `tokio` async commands, `serde` / `serde_json`, SQLite (`rusqlite` or `sqlx`), and `dunce` (`dunce::canonicalize`) to avoid Windows `\\?\` verbatim path prefix issues                                                                                                                                                                          |
| **Git Engine**            | System `git` binary via `tokio::process::Command` (do **not** use `git2`/`libgit2`, so `.gitconfig`, SSH agent, credential helpers, and worktrees are respected). Always set `GIT_TERMINAL_PROMPT=0` on every spawned `git` process, and on Windows set `CREATE_NO_WINDOW` (`0x08000000`) via `CommandExt::creation_flags` so console windows never flash |
| **Frontend**              | React 19 + TypeScript (strict) + Vite 8 (Rolldown/Oxc) + Tailwind CSS v4 (prefer newer versions that satisfy the 7-day cooldown)                                                                                                                                                                                                                          |
| **UI Components**         | `shadcn/ui` (Base UI or Radix primitives + Tailwind CSS v4), TanStack Table, `react-resizable-panels`, `lucide-react`                                                                                                                                                                                                                                     |
| **Supply-Chain Cooldown** | Across the entire repository (GitHub Actions, `prek` hooks, Cargo crates, npm packages), all pinned/selected versions must be at least **7 days old**, enforced in pre-commit (`prek`) and `.github/dependabot.yml` (`cooldown: default-days: 7`)                                                                                                         |

### Strict TypeScript Configuration (`frontend/tsconfig.json`)

The following compiler options must be enabled:

- `strict: true`
- `noUncheckedIndexedAccess: true`
- `exactOptionalPropertyTypes: true`
- `noImplicitOverride: true`
- `noFallthroughCasesInSwitch: true`
- `noUnusedLocals: true`
- `noUnusedParameters: true`

### Frontend Linting & Formatting (Oxc Toolchain — No ESLint)

- **Oxlint** (`--type-aware` via `oxlint-tsgolint`): Configured in `frontend/oxlint.config.ts` with strict TypeScript, React, React Hooks, JSX a11y, and import rules — including `no-floating-promises` and `no-misused-promises` for async Tauri `invoke()` safety — run with `--deny-warnings`.
- **Oxfmt** (pinned exact version in `frontend/package.json`): Configured in `frontend/oxfmt.config.ts` for Prettier-compatible formatting, deterministic import sorting (`sortImports` with `groups`, `customGroups`, and `newlinesBetween`), Tailwind class sorting (`sortTailwindcss` configured for `["clsx", "cn"]`), and `package.json` sorting (`sortPackageJson`).

## 3. Architecture & Strict Frontend/Backend Separation

### Target Repository Layout

```text
bonsai/
├── AGENTS.md                        # Agent instructions, repo conventions, and workflow rules (linked to REQUIREMENTS.md)
├── REQUIREMENTS.md                  # Complete v1 requirements + v2 backlog (bidirectionally linked with AGENTS.md)
├── Justfile                         # Single entrypoint for all local & CI format/lint/test/mutation/security commands
├── .editorconfig
├── .pre-commit-config.yaml          # Managed via prek
├── docs/
│   └── diagrams/                    # Architecture & flow diagrams saved as editable *.drawio.png files
├── .github/
│   ├── PULL_REQUEST_TEMPLATE.md     # Standardized PR template (summary, diagrams, UI screenshots, verification)
│   ├── dependabot.yml               # Weekly grouped updates for github-actions, cargo (/backend), npm (/frontend)
│   ├── tool-configurations/         # Centralised configs (.markdownlint-cli2.jsonc, .yaml-lint.yml, trivy.yml, etc.)
│   └── workflows/
│       ├── actions.lock             # Verified via gh actions-lock
│       ├── code-checks.yml          # Runs all Rust, Frontend (Oxlint/Oxfmt), UI/E2E tests, Justfile, & security checks
│       ├── mutation-tests.yml       # Scheduled/manual cargo-mutants & StrykerJS mutation testing
│       ├── verify-actions-lock.yml
│       ├── pull-request-tasks.yml
│       └── release.yml              # Unsigned-first macOS + Windows installers via tauri-apps/tauri-action
├── frontend/                        # Pure React + TypeScript UI (no OS/FS assumptions)
│   ├── src/
│   │   ├── api/                     # Typed Tauri invoke() + event listener wrappers ONLY
│   │   ├── types/                   # Shared TypeScript interfaces mirroring Rust DTOs
│   │   ├── store/                   # Client UI state (selected repo, filters, modals)
│   │   ├── components/
│   │   │   ├── ui/                  # shadcn/ui components
│   │   │   ├── CommandPalette/      # Cmd+K / Ctrl+K quick jump to repos, branches, & searchable AI sessions
│   │   │   ├── RepoSidebar/         # Repo list (ask user for "after" screenshot before finalizing!), add/remove, refresh
│   │   │   ├── BranchTable/         # TanStack Table with Active/Merged/Gone/Stale filters, worktree & PR badges, bulk delete
│   │   │   ├── GitTree/             # GitKraken-style SVG commit graph & pinned branch/session/PR gutter
│   │   │   └── SessionBadge/        # Linked Claude/Gemini pills, live dot, preview popover, link picker, resume button
│   │   └── App.tsx
│   ├── e2e/                         # Playwright headless UI/user-flow tests (with mocked IPC fixtures)
│   ├── oxlint.config.ts
│   ├── oxfmt.config.ts
│   ├── stryker.config.json
│   ├── package.json
│   └── tsconfig.json
└── backend/                         # Tauri v2 Rust workspace (configured as src-tauri or mapped in tauri.conf.json)
    ├── src/
    │   ├── commands/                # Thin #[tauri::command] IPC handlers (never block main thread)
    │   ├── git/                     # Git CLI runner, branch/worktree/dirty classifier, deletion guards, log DAG parser
    │   ├── github/                  # Optional gh CLI PR status fetcher (graceful fallback if gh unavailable/unauthed)
    │   ├── sessions/                # Claude Code & Gemini CLI local session scanners, live-activity check, preview parser
    │   ├── terminal/                # Cross-platform macOS & Windows terminal launcher
    │   ├── db/                      # Local SQLite persistence (repos, branch↔session links, settings)
    │   ├── models/                  # Serde DTOs exposed across IPC
    │   └── lib.rs                   # Tauri builder, plugins, capabilities, file watchers
    ├── Cargo.toml
    └── tauri.conf.json
```

### Ownership Boundaries

- **Backend owns:** All filesystem access, `git`/`gh` CLI execution, parallel repository scanning, SQLite persistence, Claude/Gemini session file parsing, file watching, and native terminal launching.
- **Frontend owns:** Presentation, filtering/sorting, confirmation dialogs, `Cmd+K`/`Ctrl+K` palette, and SVG Git tree rendering. UI components must **never** call `@tauri-apps/api/core` directly — all IPC goes exclusively through `frontend/src/api/`.
- **Capabilities:** Configure Tauri v2 capabilities explicitly and minimally (only enable required plugins such as `tauri-plugin-dialog` for native folder picking).

## 4. Core Functional Requirements (v1)

### A. Multi-Repository Management

- Add local Git repositories via native OS folder picker, validated with `git rev-parse --show-toplevel` and normalized via `dunce::canonicalize`.
- Persist tracked repositories, default base branch (auto-detected from `refs/remotes/origin/HEAD`, falling back to `main`/`master`, user-overridable), and user settings (stale threshold in days, preferred terminal, `gh` PR badge toggle) in SQLite.
- Scan all tracked repositories concurrently using `tokio` tasks.
- Keep `git fetch --prune` strictly **manual / opt-in** (never automatic on app launch or file-watcher events).

### B. Branch Discovery, Worktree Safety & Merged-Branch Cleanup

- List all local branches with:
  - HEAD status (`isCurrent`)
  - Upstream tracking branch
  - Ahead/behind counts
  - Last commit hash, date, and subject
  - Associated worktree metadata
- **Merge & Activity Classification:**
  - `merged`: via `git branch --merged <base>`
  - `gone`: via `git for-each-ref` where `%(upstream:track)` is `[gone]` (catches squash-merged PRs)
  - `active`: all other local branches
  - `stale`: configurable badge (default 30+ days inactive)
- **Local Worktree Marking & Dirty-State Protection:**
  - Detect linked worktrees via `git worktree list --porcelain`.
  - Check uncommitted/untracked files via `git -C <worktree_path> status --porcelain` (`worktreeDirty` and `uncommittedCount`).
  - Render a neutral/teal `Worktree` badge for clean worktrees and a distinct amber/orange `Worktree` badge (with tooltip showing path and uncommitted file count) for dirty worktrees in both `BranchTable` and `GitTree`.
- **Deletion Flow & Hard Safety Guards:**
  - Support single and bulk deletion for `merged` and `gone` branches.
  - Default to safe `git branch -d`, with guarded force-delete (`-D`) opt-in via shadcn `AlertDialog`.
  - Allow deleting a clean linked worktree (`git worktree remove <path>`) alongside its `merged`/`gone` branch.
  - Strictly **block** removing any dirty worktree (or deleting its branch), the currently checked-out branch, or the base branch. Enforce these guards in **both** Rust and React.
- **1-Click Undo Toast:**
  - Capture each deleted branch's tip commit SHA before deletion and display a toast with an Undo button that restores it via `git branch <name> <sha>`.

### C. Optional `gh` PR Status Badges

- Controlled by a user setting (graceful no-op when `gh` is not installed or not authenticated).
- Run `gh pr list --json headRefName,number,state,url,reviewDecision` per repository.
- Display clickable PR status pills (e.g., `#142 Merged`, `#145 Approved`, `Draft`) in both `BranchTable` and the `GitTree` left gutter.

### D. GitKraken / GitLens-Style Active Git Tree Visualization (`GitTree`)

- Fetch commit graph data using:

```sh
git log --all --parents --date-order -n <limit> --format="%H%x1f%P%x1f%D%x1f%s%x1f%an%x1f%ar%x1f%at"
```

- Parse output into `CommitNode[]` in Rust.
- Render a GitKraken/GitLens-style commit graph featuring:
  - Pinned left gutter: Branch/Tag pills, clean/amber Worktree badges, Claude/Gemini session chips with live dot, and optional `gh` PR pills.
  - Multi-lane SVG Bezier commit rail with deterministic lane colors.
  - Compact commit columns (subject, author, relative date, short SHA) synchronized with `BranchTable`.

### E. Claude Code CLI & Gemini CLI Session Linking

- **Claude Code CLI:**
  - Scan `~/.claude/projects/<encoded-path>/<session-id>.jsonl` (`%USERPROFILE%\.claude\...` on Windows; respect `CLAUDE_CONFIG_DIR`).
  - Resume via `claude --resume <session-id>`.
- **Gemini CLI:**
  - Scan `~/.gemini/tmp/<project>/chats/session-*.jsonl` (and legacy `.json`; respect `GEMINI_CLI_HOME`) and/or run `gemini --list-sessions` in the repo/worktree directory.
  - Resume via `gemini --resume <session-uuid>`.
- **Worktree Auto-Matching, Live Dot & Preview:**
  - Auto-match sessions from a branch's dedicated worktree path.
  - Display a pulsing green `Live` dot if the `.jsonl` transcript was modified within ~60 seconds (or an active process is detected).
  - Extract the first prompt and last 2–3 messages for a hover/click preview popover.
  - Index session titles/prompts in `Cmd+K` / `Ctrl+K` `CommandPalette`.
- **Explicit SQLite Linking & 30-Day Expiry Guard:**
  - Store `branch ↔ session` links in SQLite.
  - Verify transcript existence on disk and display an `Expired` badge if pruned by default 30-day retention.
- **One-Click Resume in Terminal:**
  - Configurable preferred terminal:
    - macOS: Terminal.app, iTerm2, Ghostty, WezTerm, Warp
    - Windows: Windows Terminal (`wt.exe`), PowerShell, `cmd`
  - Strictly validate session IDs against `^[a-zA-Z0-9_-]+$` before invoking any shell or terminal.

### F. UI Shell, Navigation & UX

- IDE-style split panes via `react-resizable-panels` (`RepoSidebar`, `BranchTable`, `GitTree`).
- `Cmd+K` / `Ctrl+K` `CommandPalette` (via `shadcn/ui`) to jump directly to any repository, branch, or searchable linked AI session.
- Settings dialog for default base branch override, stale threshold in days, preferred terminal, and `gh` PR badge toggle.
- **UX Review Checkpoint (PR 7.2):** Before finalizing the `RepoSidebar` design, ask the user for their reference "after" screenshot of the left pane layout featuring repo icon + repo name.

## 5. IPC Contract (Minimum Commands & Events)

### Tauri Commands

| Command                      | Purpose                                                                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `health_check`               | Verify frontend-to-backend Tauri IPC connectivity                                                                                   |
| `add_repo`                   | Validate (`git rev-parse --show-toplevel`), normalize (`dunce::canonicalize`), and persist a local repository                       |
| `remove_repo`                | Remove a tracked repository from SQLite                                                                                             |
| `list_repos`                 | Return all tracked repositories and persisted metadata                                                                              |
| `scan_repo`                  | Inspect branches, classifications, worktrees, dirty status, and ahead/behind counts                                                 |
| `delete_branches`            | Safely delete `merged`/`gone` branches (`-d` default, guarded `-D` opt-in) and clean linked worktrees, enforcing hard safety guards |
| `restore_branch`             | Restore a deleted branch from its captured tip SHA (`git branch <name> <sha>`)                                                      |
| `get_git_tree`               | Run `git log --all --parents --date-order` and return parsed `CommitNode[]`                                                         |
| `get_pr_statuses`            | Fetch optional PR statuses via `gh pr list --json ...` with graceful fallback                                                       |
| `discover_sessions`          | Discover local Claude Code CLI and Gemini CLI sessions for a repo/worktree                                                          |
| `get_session_preview`        | Extract first prompt and last 2–3 messages from a session transcript                                                                |
| `link_session`               | Persist an explicit `branch ↔ session` link in SQLite                                                                               |
| `unlink_session`             | Remove an explicit `branch ↔ session` link from SQLite                                                                              |
| `resume_session_in_terminal` | Validate session ID against `^[a-zA-Z0-9_-]+$` and launch the preferred terminal to resume                                          |

### Events

| Event          | Trigger                                                                          |
| -------------- | -------------------------------------------------------------------------------- |
| `repo-updated` | Emitted when a background scan or file watcher detects branch or session changes |

## 6. Testing Pyramid, CI/CD & Release Requirements

### Testing Pyramid

- **Rust:** Unit tests + `proptest` property tests (denying `unwrap_used` in production Rust).
- **Frontend:** Vitest + React Testing Library user-flow tests + `fast-check` property tests for `GitTree` lane layout.
- **E2E:** Playwright headless UI/user-flow tests with mocked IPC fixtures (runnable locally via `just` and in `code-checks.yml`).
- **Mutation Testing:** `cargo-mutants` and StrykerJS (runnable via `just mutants` and scheduled/manual `.github/workflows/mutation-tests.yml`).

### Repository Hygiene & GitHub Actions

- Follow the repository hygiene and automation conventions from `JackPlowman/JackPlowman`.
- Capitalized root `Justfile` with commented section banners and paired `-check` / `-format` recipes (`format`/`format-check`, `rust-*`, `frontend-*`, `prettier-*`, `editorconfig-check`, `actionlint-check`, `zizmor-check` with `--persona=auditor`, `gitleaks-detect`, `prek-check`, `install-git-hooks`, `actions-lock*`, `check-all`, `mutants`, `update`).
- Git hooks managed via `prek` (`.pre-commit-config.yaml`).
- Centralized tool configs under `.github/tool-configurations/`.
- GitHub Actions workflows must SHA-pin every Action and Docker image with version comments, verify with `gh actions-lock --verify --no-narrow` (`verify-actions-lock.yml` + `actions.lock`), use least-privilege `permissions`, `persist-credentials: false`, `concurrency` with `cancel-in-progress: true`, and `FORCE_COLOR: 1`.
- Workflows required:
  - `code-checks.yml`: all `just` checks plus `actionlint`, `zizmor`, `editorconfig-checker`, `yamllint`, `markdownlint-cli2`, `linkspector`, `gitleaks`, `trufflehog`, `trivy`, `grype`, `prek`, and CodeQL.
  - `verify-actions-lock.yml` + `actions.lock`.
  - `pull-request-tasks.yml`.
  - `mutation-tests.yml`: scheduled/manual `cargo-mutants` & StrykerJS.
  - `release.yml`: unsigned-first macOS + Windows installers via `tauri-apps/tauri-action` with macOS `xattr -cr` docs and optional future signing hooks.
- `.github/dependabot.yml`: weekly grouped updates for `github-actions`, `cargo` (`/backend`), and `npm` (`/frontend`) with a 7-day cooldown.

## 7. v2 / Backlog (Out of Scope for v1 — Do Not Build in v1)

- One-click **New Branch + Worktree + AI Session** launcher.
- Optional local AI session transcript archive/cleanup checkbox when deleting a merged branch.
- Repository & local AI session `.jsonl` disk-usage summary badge.

## 8. Delivery Roadmap (`gh stack` Granular PR Plan)

Every PR follows `.github/PULL_REQUEST_TEMPLATE.md` with a clear summary and `just check-all` output (once `Justfile` lands in PR 3.1). Every UI PR in Phase 7 must include screenshots. Architecture and flow diagrams are saved under `docs/diagrams/` as editable `*.drawio.png` files and embedded in relevant PRs and `README.md`.

| Phase                                               | PR  | Scope                                                                                                                                                   |
| --------------------------------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 1 — Foundations**                           | 1.1 | `AGENTS.md` & `REQUIREMENTS.md` (bidirectionally linked, v1 + v2 backlog)                                                                               |
|                                                     | 1.2 | `.github/PULL_REQUEST_TEMPLATE.md`                                                                                                                      |
|                                                     | 1.3 | `README.md` & `docs/diagrams/system-architecture.drawio.png`                                                                                            |
| **Phase 2 — Repo Hygiene**                          | 2.1 | `.editorconfig` & `.github/tool-configurations/`                                                                                                        |
|                                                     | 2.2 | `.pre-commit-config.yaml` (`prek`)                                                                                                                      |
| **Phase 3 — Justfile, Base CI & Dependabot**        | 3.1 | Root `Justfile`                                                                                                                                         |
|                                                     | 3.2 | `code-checks.yml`, `verify-actions-lock.yml` & `actions.lock`                                                                                           |
|                                                     | 3.3 | `pull-request-tasks.yml`                                                                                                                                |
|                                                     | 3.4 | `.github/dependabot.yml` (`github-actions`, `cargo`, `npm`)                                                                                             |
| **Phase 4 — Backend Scaffold & Persistence**        | 4.1 | `backend/` Tauri v2 + Rust Hello World (`health_check`, strict Clippy, `dunce`, `just rust-*` in CI)                                                    |
|                                                     | 4.2 | SQLite DB & migrations                                                                                                                                  |
|                                                     | 4.3 | Multi-repo management commands (`add_repo`, `remove_repo`, `list_repos`)                                                                                |
| **Phase 5 — Backend Git Engine & `gh` PRs**         | 5.1 | Async Git CLI runner (`GIT_TERMINAL_PROMPT=0`, Windows `CREATE_NO_WINDOW`)                                                                              |
|                                                     | 5.2 | Worktree/dirty detection & branch classification + `docs/diagrams/branch-cleanup-flow.drawio.png` + `proptest`                                          |
|                                                     | 5.3 | `delete_branches` (safe `-d`, guarded `-D`, clean worktree removal, hard dirty-worktree guard) + `restore_branch` Undo + `proptest`                     |
|                                                     | 5.4 | `get_git_tree` DAG parser + `proptest`                                                                                                                  |
|                                                     | 5.5 | Optional `get_pr_statuses` via `gh` CLI                                                                                                                 |
| **Phase 6 — Backend AI Session Integration**        | 6.1 | Claude Code CLI scanner, preview & live-activity check                                                                                                  |
|                                                     | 6.2 | Gemini CLI scanner, preview & live-activity check                                                                                                       |
|                                                     | 6.3 | Worktree auto-matching, SQLite linking, 30-day expiry check + `docs/diagrams/ai-session-linking-flow.drawio.png`                                        |
|                                                     | 6.4 | Cross-platform native terminal launcher with strict session-ID sanitization + `proptest`                                                                |
|                                                     | 6.5 | File watcher emitting `repo-updated`                                                                                                                    |
| **Phase 7 — Frontend (UI screenshots on every PR)** | 7.1 | `frontend/` Vite 8 + React 19 + strict TS + Tailwind v4 + `shadcn/ui` + Oxlint + Oxfmt + Vitest/RTL/Playwright Hello World wired to `health_check` & CI |
|                                                     | 7.2 | Typed IPC client, `react-resizable-panels` shell & `RepoSidebar` (**ask user for "after" screenshot before finalizing**)                                |
|                                                     | 7.3 | `BranchTable` (TanStack Table, filters, clean/amber worktree badges, `gh` PR pills, RTL tests)                                                          |
|                                                     | 7.4 | Single/bulk branch & clean-worktree deletion with `AlertDialog`, dirty-worktree block, 1-click Undo toast & RTL tests                                   |
|                                                     | 7.5 | GitKraken-style `GitTree` + `fast-check` lane tests                                                                                                     |
|                                                     | 7.6 | `SessionBadge` (live green dot, `Expired` badge, preview popover, link picker, Resume in Terminal & RTL tests)                                          |
|                                                     | 7.7 | `Cmd+K` `CommandPalette`, settings dialog & Playwright E2E suite                                                                                        |
| **Phase 8 — Mutation Testing & Release**            | 8.1 | `cargo-mutants` + StrykerJS + `mutation-tests.yml`                                                                                                      |
|                                                     | 8.2 | `release.yml` (unsigned-first macOS & Windows installers) + `actions.lock` update + full verification                                                   |
