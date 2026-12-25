# Bonsai — AI Agent Instructions

> **Source of Truth:** Always read [REQUIREMENTS.md](./REQUIREMENTS.md) before designing, implementing, or reviewing any feature. `REQUIREMENTS.md` and `AGENTS.md` are bidirectionally linked — update both when requirements, constraints, or conventions change. Never build items listed under **v2 / Backlog** in `REQUIREMENTS.md` during v1 delivery.

## 1. Architecture & Boundary Rules

Bonsai enforces strict separation between the Tauri v2 Rust backend and the React/TypeScript frontend:

- **`backend/` (Rust / Tauri v2):** Owns all filesystem access, `git`/`gh` CLI execution, parallel repository scanning, SQLite persistence, Claude Code & Gemini CLI session file parsing, file watching, and native terminal launching.
- **`frontend/` (React 19 / TypeScript):** Pure presentation UI with zero OS or filesystem assumptions. Owns layout, filtering/sorting, confirmation dialogs, `Cmd+K`/`Ctrl+K` `CommandPalette`, and SVG Git tree rendering.
- **IPC Boundary:** All frontend-to-backend IPC (`invoke()` calls and event listeners) must live exclusively in `frontend/src/api/`. UI components must **never** import `@tauri-apps/api/core` directly.
- **Tauri Capabilities:** Keep capabilities explicit and least-privilege — only enable plugins actually required (such as `tauri-plugin-dialog` for native folder picking).
- **Platform Scope (v1):** Native macOS and native Windows paths only. Do **not** add WSL2 path support or Docker/container dependencies.

## 2. Backend (Rust) Conventions

- **No `unwrap()` in Production:** Deny `clippy::unwrap_used` across production Rust code. Handle errors explicitly and return structured serializable errors across IPC. (Tests may use `.unwrap()` where appropriate.)
- **Async Only on IPC:** Never block Tauri's main thread. Run filesystem I/O, SQLite work, and subprocesses asynchronously via `tokio`.
- **Windows Path Normalization:** Normalize repository and worktree paths using `dunce::canonicalize` so Windows `\\?\` verbatim prefixes never leak into UI display, Git commands, or SQLite records.
- **System `git` Binary Only:** Always shell out to the user's installed `git` binary via `tokio::process::Command` — do **not** add `git2`/`libgit2`.
  - Always set `GIT_TERMINAL_PROMPT=0` on every spawned `git` process.
  - On Windows, set `CREATE_NO_WINDOW` (`0x08000000`) via `CommandExt::creation_flags` so console windows never flash.
  - Never run `git fetch --prune` automatically on app launch or file-watcher events; keep fetching strictly manual/opt-in.
- **Hard Deletion Safety Guards:** Enforce guards in Rust (in addition to React):
  - Block deleting any dirty worktree or a branch attached to a dirty worktree.
  - Block deleting the currently checked-out branch (`isCurrent`).
  - Block deleting the repository's base branch.
  - Default to safe `git branch -d`; require explicit opt-in for force-delete (`-D`).
- **Session-ID Sanitization:** Strictly validate Claude Code and Gemini CLI session IDs against `^[a-zA-Z0-9_-]+$` before passing them to any shell or terminal launcher.
- **Graceful `gh` Fallback:** Treat `gh` CLI as optional; return cleanly without failing repo scans when `gh` is missing or unauthenticated.

## 3. Frontend (TypeScript / React) Conventions

- **Stack:** React 19, TypeScript (strict), Vite 8 (Rolldown/Oxc), Tailwind CSS v4, `shadcn/ui` (Base UI or Radix primitives), TanStack Table, `react-resizable-panels`, and `lucide-react`.
- **Strict TypeScript (`frontend/tsconfig.json`):** Keep all of these enabled:
  - `strict: true`
  - `noUncheckedIndexedAccess: true`
  - `exactOptionalPropertyTypes: true`
  - `noImplicitOverride: true`
  - `noFallthroughCasesInSwitch: true`
  - `noUnusedLocals: true`
  - `noUnusedParameters: true`
- **Oxc Toolchain (No ESLint):**
  - Use **Oxlint** (`--type-aware` via `oxlint-tsgolint`) configured in `frontend/oxlint.config.ts` with strict TypeScript, React, React Hooks, JSX a11y, and import rules (including `no-floating-promises` and `no-misused-promises` for async Tauri `invoke()` safety) run with `--deny-warnings`.
  - Use **Oxfmt** (exact pinned version in `frontend/package.json`) configured in `frontend/oxfmt.config.ts` with `sortImports` (`groups`, `customGroups`, `newlinesBetween`), `sortTailwindcss` (`["clsx", "cn"]`), and `sortPackageJson`.
  - Do **not** introduce ESLint or conflicting formatters for frontend TypeScript/React code.
- **Safety & Undo in UI:** Mirror all deletion safety guards (dirty worktree, checked-out branch, base branch) in the UI, require guarded confirmation via `shadcn/ui` `AlertDialog` for `-D`, and capture the tip SHA so deleted branches offer a 1-click Undo toast.

## 4. Dependency & Supply-Chain Policy (7-Day Cooldown)

Every dependency and tool version added or updated across the repository (GitHub Actions, `prek` hooks, Cargo crates, npm packages) **must be at least 7 days old**:

- Enforce `cooldown: default-days: 7` in `.github/dependabot.yml`.
- Pass `--cooldown-days 7` when updating hooks with `prek update --freeze --cooldown-days 7`.
- Prefer the newest version that satisfies the 7-day age requirement.

## 5. Repository Hygiene, `Justfile` & CI Conventions

Follow the conventions from `JackPlowman/JackPlowman`:

- **Root `Justfile` (capitalized):** Use commented `# ---` section banners and paired `*-check` / `*-format` recipes covering:
  - `format` / `format-check`
  - `rust-format` / `rust-format-check` / `rust-lint` / `rust-test` / `rust-mutants`
  - `frontend-format` / `frontend-format-check` / `frontend-lint` / `frontend-typecheck` / `frontend-test` / `frontend-e2e` / `frontend-mutants`
  - `prettier-*`
  - `editorconfig-check`
  - `actionlint-check`
  - `zizmor-check` (using `--persona=auditor`)
  - `gitleaks-detect`
  - `prek-check`
  - `install-git-hooks`
  - `actions-lock*`
  - `check-all`
  - `mutants`
  - `update`
- **Pre-commit (`prek`):** Manage `.pre-commit-config.yaml` with `prek`, pinning hook revisions by SHA (`# frozen: <tag>`).
- **Centralized Tool Configs:** Store linter/scanner configuration files under `.github/tool-configurations/`.
- **GitHub Actions Security & Determinism:**
  - SHA-pin every Action and Docker image with version comments.
  - Maintain `.github/workflows/actions.lock` and verify with `gh actions-lock --verify --no-narrow` (`verify-actions-lock.yml`).
  - Use least-privilege `permissions`, `persist-credentials: false`, `concurrency` with `cancel-in-progress: true`, and `FORCE_COLOR: 1`.
  - Keep `release.yml` unsigned-first (`tauri-apps/tauri-action`) with macOS `xattr -cr` documentation and optional future signing hooks.
- **Line Endings:** Use LF (`\n`) line endings with a single trailing newline across text files.

## 6. Testing Pyramid & Verification

- **Rust:** Unit tests + `proptest` property tests (for Git parsing, worktree/branch classification, deletion guards, DAG parsing, and session-ID sanitization).
- **Frontend:** Vitest + React Testing Library user-flow tests + `fast-check` property tests for `GitTree` lane layout.
- **E2E:** Playwright headless UI/user-flow tests using mocked IPC fixtures.
- **Mutation Testing:** `cargo-mutants` and StrykerJS (runnable via `just mutants` and `.github/workflows/mutation-tests.yml`).
- **Pre-PR Verification:** Once `Justfile` lands in PR 3.1, always run `just check-all` before opening or updating a PR and include its output in the PR description.

## 7. Stacked PR Workflow (`gh stack`), Diagrams & Review Checkpoints

- Follow the granular Phase 1–8 PR roadmap in [REQUIREMENTS.md](./REQUIREMENTS.md) using `gh stack` (`gh stack init`, `gh stack add`, `gh stack submit`, `gh stack sync`). Keep each PR narrowly scoped to its single milestone.
- Follow `.github/PULL_REQUEST_TEMPLATE.md` on every PR (summary of changes, relevant diagrams, UI screenshots when applicable, and verification output).
- **UI Screenshots:** Every UI PR in Phase 7 must include screenshots.
- **Mandatory UX Checkpoint (PR 7.2):** Ask the user for their reference "after" screenshot of `RepoSidebar` (featuring repo icon + repo name) before finalizing the sidebar layout.
- **Architecture & Flow Diagrams:** Save editable `*.drawio.png` diagrams under `docs/diagrams/` (`system-architecture.drawio.png`, `branch-cleanup-flow.drawio.png`, `ai-session-linking-flow.drawio.png`) and embed them in relevant PR descriptions and `README.md`.
