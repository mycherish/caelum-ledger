# Caelum Ledger Agent Guide

## Product constraints
- Offline-first personal ledger. No account, backend, analytics, ads, tracking, or network API calls.
- Keep the MVP to ledger, record entry, statistics, and settings.
- All monetary values are integer fen (`number` safe integers); never use floating point as the stored amount.
- Dates are local calendar strings (`YYYY-MM-DD`), not UTC ISO timestamps.
- IndexedDB is the source of truth. Do not add cloud sync.

## Engineering constraints
- Vue 3 + TypeScript + Vite + Dexie. Avoid UI frameworks and unnecessary dependencies.
- Keep business rules in `src/domain`; persistence in `src/repositories`; file operations in `src/services`.
- Validate imported backup data before opening a write transaction.
- Preserve existing user data during schema upgrades. Never clear stores in migrations.
- Add tests for money/date/statistics/backup behavior.
- PWA shell must work offline after the first successful HTTPS load.

## Workflow
- Work in small phases. Run `npm test` and `npm run build` after meaningful changes.
- Before a commit, inspect `git status`, `git diff`, and `git diff --cached`.
- Do not commit secrets, local databases, build artifacts, or temporary files.
- Report changed files, tests, known limitations, and manual acceptance steps.
