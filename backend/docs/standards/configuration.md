# Configuration Standards

This document defines the configuration patterns for the Syntara project. All application settings use Pydantic Settings v2 with environment variable injection.

## Architecture

Source: `src/syntara/core/config/`. `Settings` inherits one `{Domain}Settings` class per domain.

## Settings Singleton

Read settings with `get_settings()` (cached); do not instantiate domain settings classes directly.

## Environment Variable Naming

| Python field | Environment variable |
|---|---|
| `db_host` | `APP_DB_HOST` |
| `openrouter_model` | `APP_OPENROUTER_MODEL` |
| `cache_port` | `APP_CACHE_PORT` |

**Convention:** Field names use `lowercase_with_underscores`. The `APP_` prefix is added automatically by Pydantic.

## Request and File Upload Limits

The API enforces request-body limits before request parsing. JSON and text bodies for `POST`, `PUT`, and `PATCH` requests default to 10 MiB and are configurable with `APP_API_MAX_REQUEST_BODY_MB` from 1 to 120 MiB. Multipart requests use `(APP_FILE_UPLOAD_MAX_SIZE_MB × APP_FILE_UPLOAD_MAX_FILES) + 1 MiB`, capped at 200 MiB. `APP_FILE_UPLOAD_MAX_SIZE_MB` must be between 1 and 500 MiB, and `APP_FILE_UPLOAD_MAX_FILES` must be between 1 and 100. Invalid upload-setting values prevent application startup; settings whose calculated multipart allowance exceeds 200 MiB emit a startup warning and remain capped.

| Environment variable | Default | Range | Purpose |
|---|---:|---:|---|
| `APP_API_MAX_REQUEST_BODY_MB` | `10` | `1-120 MiB` | JSON/text body limit for `POST`, `PUT`, and `PATCH` |
| `APP_FILE_UPLOAD_MAX_SIZE_MB` | `10` | `1-500 MiB` | Maximum size of each uploaded file |
| `APP_FILE_UPLOAD_MAX_FILES` | `10` | `1-100` | Maximum files per multipart request |

During upgrades, audit existing resource labels before deployment. Labels must use string keys and values, contain no more than 100 entries, keep keys at or below 253 characters and values at or below 256 characters, and remain within 64 KiB serialized size. Existing rows outside these limits can fail later updates and may fail response validation when read.

## Field Definition Patterns

### Basic Fields

```python
class MyFeatureSettings(BaseSettings):
    """MyFeature configuration settings.

    Note: This class should not be instantiated directly.
    Use Settings via get_settings().
    """

    feature_enabled: bool = Field(
        default=False,
        description="Enable the feature",
    )

    feature_timeout_seconds: int = Field(
        default=30,
        description="Timeout for feature operations",
        ge=1,
    )
```

### Secret Values

Use `SecretStr` for sensitive values to prevent accidental logging:

```python
from pydantic import SecretStr

class CacheSettings(BaseSettings):
    cache_password: SecretStr = Field(
        description="Cache server password — set via APP_CACHE_PASSWORD",
    )
```

Access the value explicitly:

```python
password = settings.cache_password.get_secret_value()
```

### Sensitive Settings with Path-Based Loading

For encryption keys and other high-value secrets, support loading from a file path as well as a direct env var. The file path takes precedence when both are set.

```python
class CredentialEncryptionSettings(BaseSettings):
    secret_encryption_key: SecretStr = Field(
        description="64-character hex string (32 bytes) for AES-256-GCM encryption.",
    )

    secret_encryption_key_path: str | None = Field(
        default=None,
        description="Path to a file containing the hex key. Takes precedence over direct value.",
    )

    @model_validator(mode="before")
    @classmethod
    def resolve_encryption_key_from_path(cls, data: dict[str, Any]) -> dict[str, Any]:
        path = data.get("secret_encryption_key_path")
        if path is None:
            return data
        key_file = Path(path)
        if not key_file.is_file():
            raise SafeValueError(f"... file does not exist: {path}")
        data["secret_encryption_key"] = key_file.read_text().strip()
        return data
```

**Rules for sensitive settings:**

- **No insecure defaults.** Encryption keys, signing keys, and auth tokens must be required fields with no default value. A startup failure is better than silent insecurity.
- **Reject known-bad values.** Validators must explicitly reject placeholder values (e.g., all-zeros keys) with an error message that includes generation instructions.
- **Support `_PATH` suffix.** Follow the existing pattern: `APP_SECRET_ENCRYPTION_KEY_PATH`, `APP_JWT_PRIVATE_KEY_PATH`, `APP_ADMIN_PASSWORD_PATH`. File-based loading avoids exposing secrets in process listings and environment dumps.
- **Defense-in-depth.** The consuming function (e.g., `key_from_string()`) should also reject insecure values, even though the validator already prevents them.

Generate keys for local development:

```bash
# Generates .secrets/encryption-key, JWT keys, admin password
make secrets-generate

# Or manually:
openssl rand -hex 32
python -c "import secrets; print(secrets.token_hex(32))"
```

### Computed Fields

Use `@computed_field` for values derived from other settings:

```python
from sqlalchemy.engine import URL

@computed_field  # type: ignore[prop-decorator]
@property
def database_url(self) -> URL:
    """Build database URL from components using URL.create().

    Returns a SQLAlchemy URL object which keeps credentials out of
    string representations, preventing accidental exposure in logs
    or error messages.
    """
    return URL.create(
        drivername="postgresql+asyncpg",
        username=self.db_user,
        password=self.db_password.get_secret_value(),
        host=self.db_host,
        port=self.db_port,
        database=self.db_name,
    )
```

`URL.create()` is preferred over string interpolation because SQLAlchemy's `URL` object redacts the password in its `__repr__` and `__str__` representations. If `APP_DATABASE_URL` override is needed, handle it separately via an environment variable check before calling `create_async_engine`.

### Cross-Field Validation

Use `@model_validator` for constraints across multiple fields:

```python
@model_validator(mode="after")
def validate_backoff_relationship(self) -> Self:
    """Validate that max_backoff >= initial_backoff."""
    if self.adapter_max_backoff_seconds < self.adapter_initial_backoff_seconds:
        msg = (
            f"adapter_max_backoff_seconds ({self.adapter_max_backoff_seconds}) "
            f"must be >= adapter_initial_backoff_seconds "
            f"({self.adapter_initial_backoff_seconds})"
        )
        raise SafeValueError(msg)
    return self
```

### Default Factories

Use `default_factory` for computed defaults:

```python
storage_dir: str = Field(
    default_factory=tempfile.gettempdir,
    description="Storage directory for uploads",
)
```

## Adding a New Setting

### Step 1: Create a Domain Settings Class

Create a new `BaseSettings` subclass in `src/syntara/core/config/base.py`:

```python
class MustGatherSettings(BaseSettings):
    """Must-gather operation configuration.

    Note: This class should not be instantiated directly.
    Use Settings via get_settings().
    """

    must_gather_namespace: str = Field(
        default="openshift-must-gather-operator",
        description="Kubernetes namespace for must-gather operations",
    )

    must_gather_service_account: str = Field(
        default="must-gather-admin",
        description="Default service account for must-gather jobs",
    )
```

### Step 2: Add to Settings Inheritance

```python
class Settings(
    # ... existing classes ...
    MustGatherSettings,
):
```

### Step 3: Add to `.env.example`

```bash
# Must-Gather Configuration
APP_MUST_GATHER_NAMESPACE=openshift-must-gather-operator
APP_MUST_GATHER_SERVICE_ACCOUNT=must-gather-admin
```

### Step 4: Write Tests

See the Testing section below.

## Field Naming Conventions

- Include units of measure: `timeout_seconds`, `max_size_mb`, `polling_interval_seconds`
- Use descriptive prefixes matching the domain: `cache_host`, `db_port`, `openrouter_model`
- Boolean fields: use positive names (`feature_enabled`, not `feature_disabled`)
- Numeric constraints: always specify `ge`, `le`, `gt`, or `lt` where applicable

## Testing Configuration

### Override Settings in Tests

Use the `override_settings` fixture:

```python
def test_something(override_settings):
    with override_settings(
        openrouter_model="test/model",
        server_port=9000,
    ):
        settings = get_settings()
        assert settings.server_port == 9000
```

### Direct Environment Variable Override

```python
def test_database_settings(monkeypatch):
    monkeypatch.setenv("APP_DB_USER", "testuser")
    monkeypatch.setenv("APP_DB_PASSWORD", "testpass")

    get_settings.cache_clear()
    settings = get_settings()

    assert settings.db_user == "testuser"
```

### Validation Tests

```python
def test_timeout_must_be_positive(monkeypatch):
    monkeypatch.setenv("APP_FEATURE_TIMEOUT_SECONDS", "0")

    get_settings.cache_clear()
    with pytest.raises(ValidationError, match="greater than or equal to 1"):
        get_settings()
```

## Constants Module

Source: `src/syntara/core/constants.py`. Put shared non-configurable values there and reference them instead of hardcoding the literal.

## Tooling vs Convention

**Convention only:**

- Domain settings class naming (`{Domain}Settings`)
- Field naming conventions (units of measure, descriptive prefixes)
- `.env.example` kept in sync with code
- Domain settings docstrings documenting purpose
- Constants centralized in `constants.py` (no tooling enforcement)

## Runtime Settings (Global Settings Framework)

Source: `src/syntara/settings/` (`catalog.py`, `store.py`, `models/`).

## Reference

| File | Purpose |
|---|---|
| `.env.example` | Template for all configuration variables |

Generated By: Claude Code (Claude Opus 4.6)
