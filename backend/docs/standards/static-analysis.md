# Static Analysis

Three static analysis checks run in CI to catch dead code, import cycles, and orphan modules.

## Dead Code Detection (Vulture)

[Vulture](https://github.com/jendrikseipp/vulture) finds unused functions, classes, variables, and imports via AST analysis.

### Running Locally

```bash
make check-dead-code
```

### Handling Failures

1. **Real dead code**: remove it
2. **False positive from excluded directory**: add pattern to `exclude` in `[tool.vulture]`
3. **False positive from parameter name**: add to `ignore_names` in `[tool.vulture]`
4. **False positive from decorator**: add pattern to `ignore_decorators` in `[tool.vulture]`

### Known False Positive Patterns

| Pattern | Example | Why Vulture Flags It |
|---------|---------|---------------------|
| Alembic callback parameters | `reflected`, `compare_to` in `include_object()` | Required by Alembic API contract, not read in body |
| Protocol method parameters | `whence` in `Seekable.seek()` | Required by interface, implementations provide the value |
| `@fastapi_exception` imports | Exception classes in `error_handlers.py` | Imported for decorator side-effect registration |

### Limitation

Vulture checks whether individual symbols are referenced, but it cannot detect an entire module that is internally self-referencing yet never imported from outside. The orphan module check (below) covers that gap.

## Import Cycle Detection (pyan3)

[pyan3](https://github.com/Technologicat/pyan) detects circular import dependencies at the module level.

### Running Locally

```bash
make check-cycles
```

### Handling Failures

1. **Accidental cycle**: refactor to break the circular dependency (move shared types to a separate module, use TYPE_CHECKING imports, restructure `__init__.py` exports)
2. **Intentional structural pattern**: add the edge pair to `known_import_cycles.json` with a comment in the PR explaining why the cycle is by-design

### Known Cycle Patterns

Accepted cycles and their reasons are listed in `tools/ci/known_import_cycles.json`.

### Exception Handler Import Patterns

Two patterns exist in the codebase for wiring exceptions to error handlers:

| Pattern | How | Cycle? | Used By |
|---------|-----|--------|---------|
| **B** — string path | `@fastapi_exception(handler="syntara.X.error_handlers.handler_func")` | No | all domains |
| **C** — embedded | Handler functions defined in exceptions.py itself | No | authz |

Pattern B is the standard approach. String paths are resolved via `importlib` at registration time. See `src/syntara/core/exception_registry.py` line 59.

## Orphan Module Detection

Custom script that finds Python modules not imported by any other module in the codebase. Catches dead modules where all symbols reference each other internally (Vulture would miss these since all symbols appear "used").

### Running Locally

```bash
make check-orphans
```

### Handling Failures

1. **Genuinely dead module**: remove it
2. **New module using an existing pattern** (e.g., a new router): existing patterns like `syntara/*/router.py` already cover it — no allowlist change needed
3. **New discovery/registration pattern**: add a glob pattern to `known_orphan_modules.json` with a justification documenting the discovery mechanism. Every pattern must explain HOW the module is loaded at runtime
4. **False positive from package-style import**: modules imported via `from syntara.X import module_name` (not `from syntara.X.module_name import ...`) are invisible to the import scanner — add a specific pattern with the import mechanism documented

### Adding Allowlist Patterns

Each pattern in `known_orphan_modules.json` maps to a justification string. Before adding a new pattern:

1. **Verify the module is actually used** — grep for its function/class names across the entire repo, not just import paths. Checking import paths alone misses package-style imports (`from syntara.X import module_name`)
2. **Document the registration mechanism** — how does the module get loaded? (discovery scan, CLI entrypoint, `importlib`, package import, etc.)
3. **Prefer specific patterns over broad ones** — `syntara/files/validators.py` is better than `syntara/*/validators.py` unless the pattern genuinely applies to all domains
4. **Do not assume existing state is valid** — a module being in the repo does not mean it is used. Verify before allowlisting

## CI Integration

All three checks are pre-commit hooks, so `uv run pre-commit run --all-files` reproduces CI.
