# AI Agent Instructions

Monorepo: Python/FastAPI backend (`backend/`), React/PatternFly frontend (`frontend/`). Component rules: [backend/AGENTS.md](backend/AGENTS.md), [frontend/AGENTS.md](frontend/AGENTS.md). Agent config policy (no hooks; what may live in `.claude/`): [.github/AI_AGENT_POLICY.md](.github/AI_AGENT_POLICY.md).

- Run `make install` once per clone or worktree before any check or test; `make help` lists the rest.
- Backend API schema changes: run `make gen-contracts` and commit the regenerated frontend types in the same PR.
- Commit subjects and PR titles use Conventional Commits (`type(scope): description`); CI's PR Metadata check enforces it.
- No Jira keys or URLs in code, comments, tests, or docs (CI's Jira References check scans added lines). Explain the reason in plain language instead, and put the plain key in the PR description (`Related to PROJ-123`).
