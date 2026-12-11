# AI Agent Instructions

Monorepo: Python/FastAPI backend (`backend/`), React/PatternFly frontend (`frontend/`). Agent config policy (no hooks; what may live in `.claude/`): [.github/AI_AGENT_POLICY.md](.github/AI_AGENT_POLICY.md).

- Run `make install` once per clone or worktree before any check or test; `make help` lists the rest.
- Backend API schema changes: run `make gen-contracts` and commit the regenerated frontend types in the same PR.
