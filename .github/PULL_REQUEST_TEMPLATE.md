# Pull Request

<!-- Use Title Case with no prefix (e.g., "Add Pull Request Template", not "docs: add PR template"). -->

## Summary

<!-- Describe what was added or changed and which Phase / PR milestone it implements. -->

-

## Diagrams

<!-- Embed relevant editable diagrams from docs/diagrams/*.drawio.png, or write N/A. -->

N/A

## UI Screenshots

<!-- Required for every UI PR in Phase 7. Write N/A for non-UI PRs. -->

N/A

## Verification

<!-- Include relevant verification output (e.g., `just check-all` output once Justfile is added in PR 3.1). -->

```text
Paste verification output here
```

## Checklist

- [ ] PR title uses Title Case with no conventional-commit prefix
- [ ] Strict frontend/backend separation and IPC boundary (`frontend/src/api/`) respected
- [ ] Any added or updated dependency/tool version is at least 7 days old
- [ ] Tests added/updated and passing
- [ ] `AGENTS.md` and `REQUIREMENTS.md` updated if requirements or conventions changed
- [ ] No items from the v2 / Backlog section were implemented
