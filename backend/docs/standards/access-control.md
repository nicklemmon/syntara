# Access Control

This document defines how API endpoints are secured in Syntara and how the compliance test suite enforces coverage.

## Access Control Layers

Syntara uses three layers, each enforced via FastAPI dependency injection:

| Layer | Mechanism | What it does |
|-------|-----------|-------------|
| **Authentication** | `get_current_user` / `get_token_payload` | Validates the JWT and identifies the caller. Does NOT restrict access — any valid token passes. |
| **Authorization (RBAC)** | `PermissionChecker` | Checks whether the user has permission to perform a specific action on a specific resource (e.g. `workflow:create`). Delegates to the Rego evaluator. |
| **Visibility filtering** | `VisibilityFilter` / `ProjectScopeFilter` | Filters list query results to only resources the user is allowed to see. Also delegates to the Rego evaluator. |

### How to protect a route

Add RBAC as a route dependency or handler parameter:

```python
# Route-level dependency (most common for single-resource endpoints)
@router.post(
    "/credentials",
    dependencies=[Depends(PermissionChecker("credential", "create", body_project_field="project_id"))],
)
async def create_credential(...): ...

# Handler parameter (for list endpoints that need the filter result)
@router.get("/credentials")
async def list_credentials(
    visibility: Annotated[VisibilityResult, Depends(VisibilityFilter("credential", "read"))],
): ...
```

### What does NOT count as access control

- `get_current_user` alone — proves identity but does not gate permissions
- `NO_PERMISSION` sentinel — marks a route as deliberately unprotected for the route scanner, but does not enforce anything

## Compliance Test Suite

`tests/unit/api/test_auth_compliance.py` automatically discovers all registered API endpoints and validates each has an RBAC dependency (`PermissionChecker`, `VisibilityFilter`, or `ProjectScopeFilter`).

### Tests

|------|---------------|

### Adding a new endpoint

1. Add `PermissionChecker` or `VisibilityFilter` — the test passes automatically
2. If RBAC is not applicable, add the route to `tests/unit/api/auth_exclusions.yml` under `authenticated` or `public` with a justification — this will be reviewed in the PR

## Key Source Files

Source: `src/syntara/auth/dependencies.py`, `src/syntara/authz/`, `src/syntara/core/syntara_router.py`.
