# Dependency Management Standards

This document defines dependency management standards for the Syntara Python monorepo.

## Package Manager

Use `uv` exclusively for all dependency management operations. Do not use `pip`, `poetry`, or other package managers.

## File Roles

`pyproject.toml` is edited by hand; `uv.lock`, `requirements.txt` and `requirements-build.txt` are generated (`uv lock`, `make sync-requirements`) and never edited manually.

## Version Pinning Strategy

Choose the appropriate constraint pattern based on the library's maturity and stability:

### Stable, Mature Libraries (minimum version only)

For libraries with strong semver guarantees and stable APIs:

```
"asyncpg>=0.30.0"
"redis>=7.1.0"
"pydantic>=2.0.0"
"alembic>=1.12.0"
```

**When to use**: well-established libraries (1.0+) with a track record of semver compliance.

### Libraries with Known Breaking Changes (upper bound)

For libraries that have a history of breaking changes in minor versions:

```
"fastapi>=0.104.0,<0.122"
"sqlalchemy[asyncio]>=2.0.0,<2.0.45"
"ruff>=0.1.0,<0.14.4"
"mypy>=1.6.0,<1.19"
```

**When to use**: libraries that introduce API changes or deprecations frequently.

### Pre-1.0 Libraries (strict minor version control)

For libraries under active development without semver guarantees:

```
"sqlmodel>=0.0.14,<0.0.28"
"langchain-mcp-adapters>=0.1.0,<0.2.0"
"pymupdf>=1.26.6,<1.27.0"
```

**When to use**: all libraries with major version 0.x, where minor version bumps may break compatibility.

### Development Dependencies

Apply the same patterns to dependencies in `[project.optional-dependencies.dev]`. Treat linters, type checkers, and test frameworks with the same care as production dependencies.

## Adding a New Dependency

1. Add the dependency to `pyproject.toml` with appropriate version constraint:
   ```toml
   [project.dependencies]
   "new-library>=1.2.0,<2.0.0"
   ```

2. Update uv.lock:
   ```bash
   uv sync --extra dev
   ```

3. Update requirements.txt:
   ```bash
   make sync-requirements
   ```

4. Commit all three files together:
   - pyproject.toml
   - uv.lock
   - requirements.txt

Never commit only pyproject.toml or only uv.lock. All three files must be synchronized.

## Removing a Dependency

1. Remove the dependency from `pyproject.toml`

2. Update uv.lock:
   ```bash
   uv sync --extra dev
   ```

3. Update requirements.txt:
   ```bash
   make sync-requirements
   ```

4. Commit all three files together

5. Search for imports and references:
   ```bash
   grep -r "import removed_library" src/ tests/
   ```

## Updating Dependencies

### Automated Updates (Renovate)

MintMaker (Renovate) automatically creates PRs for dependency updates:

- Schedule: before 6am on Monday (weekly)
- Strategy: `in-range-only` (only updates within declared version ranges)
- Grouping:
  - **Minor/patch** updates grouped into a single PR (`python dependencies (minor)`)
  - **Major** updates grouped into a separate PR (`python dependencies (major)`)
- Auto-merge: **disabled** - all PRs require manual review and approval
- `requirements.txt` is **not** managed by Renovate directly (it is a generated file). The `konflux-requirements-sync.yml` GitHub Action auto-syncs it when `uv.lock` changes in MintMaker PRs.

Review Renovate PRs for:
- Breaking changes in release notes
- Test failures in CI
- Performance regressions
- **Snyk SCA vulnerability findings** (see Vulnerability Scanning below)

### Manual Updates

To update a specific dependency:

1. Modify the version constraint in pyproject.toml (if needed)

2. Run:
   ```bash
   uv sync --extra dev --upgrade-package <package-name>
   make sync-requirements
   ```

3. Commit pyproject.toml, uv.lock, and requirements.txt together

To update all dependencies within constraints:

```bash
uv sync --extra dev --upgrade
make sync-requirements
```

## Python Version Policy

Supported Python versions: `>=3.12,<3.15`

CI matrix tests on:
- Python 3.12
- Python 3.13
- Python 3.14

When adding a new Python version:
1. Update `requires-python` in pyproject.toml
2. Add version to CI matrix in `.github/workflows/ci.yml`
3. Add classifier to `[project.classifiers]`

## Vulnerability Scanning

### Snyk Security Scanning

Snyk runs in CI (`.github/workflows/`); vulnerabilities already on the base branch do not block a PR.

### Manual Review Policy

All dependency update PRs require manual review and approval before merge:

**Review checklist:**
- Verify no HIGH or CRITICAL vulnerabilities detected by Snyk SCA
- Review breaking changes in release notes
- Confirm all CI checks pass
- Assess security advisory details if vulnerabilities are present

**Security-first approach:**
Auto-merge is disabled to ensure human review of all dependency changes and prevent potential malware/attack risks.

### Responding to Vulnerability Alerts

When Snyk (SAST or SCA) detects a HIGH/CRITICAL vulnerability:

1. **Review the finding**: understand the impact, affected code/dependency, and severity
2. **Check for available fix**:
   - **SAST**: Review remediation guidance in the finding details
   - **SCA**: Determine if a patched dependency version exists
3. **Assess applicability**: confirm if the vulnerability affects your code paths
4. **Remediation options:**
   - Fix the code or update to a patched version (preferred)
   - Apply a workaround if no patch is available
   - Request an exception if it's a false positive (see below)
5. **Document decision**: add comment to PR explaining the chosen approach

For MEDIUM/LOW severity findings:
- Review during normal PR review process
- Plan remediation during next dependency update cycle

### Handling False Positives

If a SAST or SCA finding is a false positive:

**For SAST (code vulnerabilities):**
1. **Verify it's genuinely a false positive** — confirm the code path cannot be exploited
2. **Comment on the PR** with:
   - Rule ID (e.g., `SNYK-CODE-0001`)
   - File and line number
   - Technical justification for why it's a false positive
3. **Request maintainer review** — a maintainer with Snyk organization access will review the justification and mark it as ignored in the Snyk dashboard if approved

**For SCA (dependency vulnerabilities):**
1. **Document why the vulnerability doesn't apply**:
   - CVE ID
   - Package name and version
   - Reason (unused code path, sandboxed environment, etc.)
   - Remediation timeline if a fix is expected soon
2. **Request maintainer review** — a maintainer will review the justification and mark it as ignored in the Snyk dashboard if approved

**Important:** False positive exceptions are tracked in the Snyk dashboard, not in code comments. This allows centralized management and prevents exceptions from becoming stale as code evolves.

## Enforcement

### Pre-commit Hook

The `sync-requirements` pre-commit hook automatically runs when `uv.lock` or `pyproject.toml` changes:

```yaml
- id: sync-requirements
  name: sync requirements.txt with uv.lock
  entry: make
  args: [sync-requirements]
  language: system
  pass_filenames: false
  files: ^(uv\.lock|pyproject\.toml|requirements\.txt)$
```

### CI Checks

The requirements sync workflow fails if requirements.txt is out of sync:

```yaml
- name: Check requirements.txt sync
  run: make sync-requirements
```

If CI fails on requirements sync:
1. Run `make sync-requirements` locally
2. Commit the updated requirements.txt
3. Push the commit

## Common Pitfalls

### Forgetting to Sync requirements.txt

**Wrong**:
```bash
uv sync --extra dev
git add pyproject.toml uv.lock
git commit -m "Add new dependency"
```

**Correct**:
```bash
uv sync --extra dev
make sync-requirements
git add pyproject.toml uv.lock requirements.txt
git commit -m "Add new dependency"
```

The pre-commit hook will catch this, but it's better to sync proactively.

### Using Overly Broad Constraints

**Wrong**:
```toml
"pydantic>=2.0.0"  # for a pre-1.0 library
```

**Correct**:
```toml
"sqlmodel>=0.0.14,<0.0.28"  # strict minor control for 0.x
```

### Manually Editing uv.lock or requirements.txt

Never edit these files manually. Always regenerate them:

- uv.lock: `uv sync --extra dev`
- requirements.txt: `make sync-requirements`

## Tooling vs Convention

**Convention only:**

- Version constraint strategy (minimum-only vs upper-bounded vs strict minor)
- Committing all three files together (pyproject.toml, uv.lock, requirements.txt)
- Dependency review for Renovate PRs
- Python version policy updates

## Reference

| File | Purpose |
|---|---|
| `pyproject.toml` | Dependency constraints and version ranges |
| `uv.lock` | Pinned versions with cryptographic hashes |
| `requirements.txt` | Exported dependencies for build compatibility |
| `requirements-build.txt` | Build-time dependencies (manually curated) |
| `.pre-commit-config.yaml` | `sync-requirements` hook definition |
| `.github/workflows/ci.yml` | CI requirements sync check |
| `Makefile` | `sync-requirements` target |

**External:**

- [uv documentation](https://docs.astral.sh/uv/)
- [Semantic Versioning](https://semver.org/)
- [PEP 621 - Storing project metadata in pyproject.toml](https://peps.python.org/pep-0621/)

Generated By: Claude Code (Claude Opus 4.6)
