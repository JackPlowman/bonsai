set windows-shell := ["powershell.exe", "-NoLogo", "-Command"]

# ------------------------------------------------------------------------------
# Justfile
# ------------------------------------------------------------------------------

# Format Justfile
format:
    just --fmt --unstable

# Check Justfile formatting
format-check:
    just --fmt --check --unstable

# ------------------------------------------------------------------------------
# Rust (Backend)
# ------------------------------------------------------------------------------

# Format Rust backend code
rust-format:
    cargo fmt --manifest-path backend/Cargo.toml

# Check Rust backend formatting
rust-format-check:
    cargo fmt --manifest-path backend/Cargo.toml -- --check

# Lint Rust backend code with Clippy
rust-lint:
    cargo clippy --manifest-path backend/Cargo.toml --all-targets -- -D warnings

# Run Rust backend unit and property tests
rust-test:
    cargo test --manifest-path backend/Cargo.toml

# Run Rust mutation tests with cargo-mutants
rust-mutants:
    cargo mutants --manifest-path backend/Cargo.toml

# ------------------------------------------------------------------------------
# Frontend (React / TypeScript / Oxc)
# ------------------------------------------------------------------------------

# Format frontend code with Oxfmt
frontend-format:
    npm --prefix frontend run format

# Check frontend formatting with Oxfmt
frontend-format-check:
    npm --prefix frontend run format:check

# Lint frontend code with Oxlint (--type-aware --deny-warnings)
frontend-lint:
    npm --prefix frontend run lint

# Type-check frontend code with strict TypeScript
frontend-typecheck:
    npm --prefix frontend run typecheck

# Run frontend unit and property tests (Vitest + RTL + fast-check)
frontend-test:
    npm --prefix frontend run test

# Run frontend headless Playwright E2E tests
frontend-e2e:
    npm --prefix frontend run test:e2e

# Run frontend mutation tests with StrykerJS
frontend-mutants:
    npm --prefix frontend run mutants

# ------------------------------------------------------------------------------
# Prettier
# ------------------------------------------------------------------------------

# Check all non-frontend files with prettier
prettier-check:
    prettier . --check

# Format all non-frontend files with prettier
prettier-format:
    prettier . --write

# ------------------------------------------------------------------------------
# EditorConfig
# ------------------------------------------------------------------------------

# Check files format with EditorConfig
editorconfig-check:
    editorconfig-checker

# ------------------------------------------------------------------------------
# Actionlint
# ------------------------------------------------------------------------------

# Run actionlint checks
actionlint-check:
    actionlint

# ------------------------------------------------------------------------------
# Zizmor
# ------------------------------------------------------------------------------

# Run zizmor security checks on GitHub Actions
zizmor-check:
    uvx zizmor . --persona=auditor

# ------------------------------------------------------------------------------
# Gitleaks
# ------------------------------------------------------------------------------

# Run gitleaks secret detection
gitleaks-detect:
    gitleaks detect --source .

# ------------------------------------------------------------------------------
# Prek & Git Hooks
# ------------------------------------------------------------------------------

# Validate prek pre-commit configuration
prek-check:
    prek validate-config .pre-commit-config.yaml

# Install git hooks using prek
install-git-hooks:
    prek install

# Update prek hooks respecting the 7-day cooldown policy
prek-update:
    just prek-update-hooks

# Update pinned prek hook revisions with 7-day cooldown
prek-update-hooks:
    prek update --freeze --cooldown-days 7

# ------------------------------------------------------------------------------
# Actions Lock
# ------------------------------------------------------------------------------

# Generate the GitHub Actions dependency lockfile
actions-lock:
    gh actions-lock --no-narrow

# Verify the workflow dependency lockfile against GitHub
actions-lock-check:
    gh actions-lock --verify --no-narrow

# Refresh workflow dependency pins
actions-lock-update:
    gh actions-lock --relock --no-narrow

# ------------------------------------------------------------------------------
# Aggregate Checks & Maintenance
# ------------------------------------------------------------------------------

# Run all active checks for the current repository state
check-all: format-check prettier-check editorconfig-check prek-check actionlint-check zizmor-check actions-lock-check gitleaks-detect rust-format-check rust-lint rust-test frontend-format-check frontend-lint frontend-typecheck frontend-test frontend-e2e

# Run Rust and frontend mutation tests
mutants: rust-mutants frontend-mutants

# Update workflow pins and prek hooks
update: actions-lock-update prek-update
