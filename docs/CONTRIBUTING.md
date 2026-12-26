# Contributing

Feel free to raise an issue or submit a pull request. We welcome contributions to the project.

## Code of Conduct

All contributors are expected to uphold our [Code of Conduct](./CODE_OF_CONDUCT.md).

## Getting Started

1. Review [REQUIREMENTS.md](../REQUIREMENTS.md) and [AGENTS.md](../AGENTS.md) for product scope, architecture boundaries, and coding conventions.
2. Install the pre-commit hooks managed by `prek`:

```sh
just install-git-hooks
```

## Making Changes

- Keep frontend (`frontend/`) and backend (`backend/`) responsibilities strictly separated — all Tauri IPC lives in `frontend/src/api/`.
- Any added or updated dependency or tool version (Cargo crates, npm packages, GitHub Actions, or `prek` hooks) must be at least **7 days old**.
- Before opening or updating a pull request, run the full local verification suite:

```sh
just check-all
```

## Pull Request Guidelines

- Follow the [Pull Request Template](../.github/PULL_REQUEST_TEMPLATE.md), including verification output and UI screenshots when changing the frontend.
- Use **Title Case** without conventional-commit prefixes for PR titles (for example, `Add Security Policy, Code of Conduct, and Contributing Guide`).
- Keep pull requests focused and small.

## Security Issues

Please do not report security vulnerabilities in public issues. Follow the instructions in our [Security Policy](./SECURITY.md) instead.
