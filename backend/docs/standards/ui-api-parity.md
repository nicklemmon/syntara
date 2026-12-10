# UI-API Parity Standards

Standards for maintaining functional parity between the backend REST API and the frontend UI.

## Overview

Syntara ensures UI-API parity by design: the frontend communicates exclusively through typed API clients generated from the backend's OpenAPI spec. Every UI capability has a corresponding REST endpoint — if the UI can do it, the API can do it. This document codifies the conventions that maintain that property as the codebase evolves.

## Typed API Clients

All frontend API calls MUST use the typed `openapi-fetch` / `openapi-react-query` clients in `frontend/packages/syntara-ui/src/client.tsx` and `frontend/packages/syntara-ui/src/routes/access/accessClient.ts`. Direct use of `fetch()`, `XMLHttpRequest`, or `axios` is prohibited.

**Why:** Typed clients ensure the frontend can only call endpoints that exist in the OpenAPI spec. Raw HTTP calls bypass type safety and can hit undocumented or non-existent endpoints, silently breaking UI-API parity.

**Client pattern:**

```typescript
import createFetchClient from 'openapi-fetch'
import createClient from 'openapi-react-query'
import type { WorkflowAPI } from '@syntara/contracts'

const workflowFetchClient = createFetchClient<WorkflowAPI.paths>({ baseUrl: '/api/v1/' })
workflowFetchClient.use(authMiddleware)
export const workflowClient = createClient(workflowFetchClient)
```

|-----------|-------|----------|

## Contract Generation

The backend OpenAPI spec is the single source of truth. Frontend TypeScript types are **generated**, never hand-written.

```bash
# From repository root
make gen-contracts

# From frontend/ directory
npm run gen
```

The `gen:local` script runs `openapi-typescript` concurrently for each domain spec, then runs `npm run format` (Prettier) on the frontend workspace. Regenerate any time a backend OpenAPI sub-spec changes.

For details on the backend spec workflow (sub-specs, bundling, drift detection), see [OpenAPI Spec Management](openapi-spec-management.md).

## Full-Stack PR Workflow

In the monorepo, backend spec changes and frontend contract updates land in **one PR**. There is no separate "companion PR" — all changes ship together.

**Steps:**

1. Edit the relevant backend domain sub-spec under `backend/src/syntara/schemas/`
2. Run `make api-spec-bundle` to regenerate the bundled spec (`backend/src/syntara/schemas/openapi.yaml`)
3. Run `make gen-contracts` to regenerate TypeScript types
4. Update frontend code to use the new/changed types
5. Include all changes (sub-spec + bundled spec + contracts + UI code) in one PR

## Exception Mechanism

Two exception markers can be added to the PR description for cases where the standard workflow does not apply:

### Skipping contract regeneration

```
no-contract-regen: <justification>
```

Use when a spec change has no impact on generated types — for example, updating endpoint descriptions, adding examples, or changing metadata. Minimum 10 characters of justification required. The legacy alias `no-ui-pr:` is also accepted.

**Severity:** Informational (does not block merge). CI still posts a notice acknowledging the exception.

### Breaking changes and versioning

Breaking changes and the `info.version` increment gate are governed by [OpenAPI Spec Management](openapi-spec-management.md#breaking-change-policy) — that is the single source of truth for the gate codes, the version-increment rules, and the `breaking-change-approved` override. In short: breaking changes are blocked in place, and every meaningful spec change must increment `info.version` by the correct segment.

**Severity:** Blocking via the pre-commit hook `backend-check-openapi-breaking` and the `openapi-breaking-changes` CI job.

## WebSocket Scope

WebSocket endpoints (`/ws/`) are for **server-initiated, read-only streaming** only:

- Execution event streams
- LLM token streams
- Real-time status updates

All CRUD operations use the REST API (`/api/v1/`). WebSocket is **not** a mutation path — the REST API is the complete interface for all create, read, update, and delete operations.

For WebSocket implementation standards (connection lifecycle, message formats, AsyncAPI specs), see [WebSocket Standards](websocket.md).

## Drift Detection

`make api-spec-drift-all` reproduces the drift checks locally.

## Quick Reference

| Rule | Enforced By | Exception |
|------|-------------|-----------|
| Use typed API clients only | ESLint `syntara/no-raw-http-calls` | `eslint-disable-next-line` with justification |
| Regenerate contracts when spec changes | CI warning + weekly drift check | `no-contract-regen: <justification>` in PR description |
| Breaking changes blocked in place | Pre-commit + `openapi-breaking-changes` CI job | `breaking-change-approved` label (privileged), or route to a new major version at a new path |
| Every spec change updates `info.version` | Pre-commit + `openapi-breaking-changes` CI job | N/A — a version update is always required |
| WebSocket is read-only streaming | Convention (see [WebSocket Standards](websocket.md)) | N/A — REST is the complete CRUD interface |
| Backend + frontend changes in one PR | CI warning if contracts stale | `no-contract-regen: <justification>` for spec-only changes |

## Key File Locations

Source: `backend/src/syntara/schemas/`, `backend/scripts/openapi/`.
