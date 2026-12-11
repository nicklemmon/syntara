# Redis Usage Standards

## Overview

Redis is the key/value store for the Syntara platform. It serves as a cache system for event streaming and multi-client synchronization (see decision-records.md, 2026-01-28).

Redis is NOT the primary data store. PostgreSQL is the source of truth for persistent data. Redis is used exclusively for:

- Event streaming via Redis Streams
- Temporary cache data with TTL-based expiration
- WebSocket event delivery coordination
- Settings L2 cache (shared across processes)
- Pub/Sub change notifications for runtime settings

## Client Architecture

Source: `src/syntara/core/cache/`.

## Connection Management

Source: `src/syntara/core/cache/base.py`. Prefer the async context manager; manage the lifecycle by hand only when you need fine-grained control.

## Configuration

Source: `CacheSettings` in `src/syntara/core/config/base.py`. `APP_CACHE_PASSWORD` has no default and must be set in every environment.

## Key Naming Conventions

Use function-based stream ID generation for consistency:

```python
def get_execution_stream_id(execution_id: UUID) -> str:
    """Get Redis stream ID for an execution."""
    return f"execution:{execution_id}:events"
```

Pattern: `{resource_type}:{resource_id}:{data_type}`

Examples:

- `execution:550e8400-e29b-41d4-a716-446655440000:events`
- `invocation:7c9e6679-7425-40de-944b-e07fc1f90ae7:events`

Do NOT use ad-hoc string formatting. Define and reuse ID generator functions.

## Stream Operations

Source: `StreamClient` in `src/syntara/core/cache/`.

## TTL Management

Streams expire after `cache_stream_ttl_seconds` of inactivity; every `publish()` resets the TTL.

## Data Serialization

`StreamClient` (`src/syntara/core/cache/stream.py`) JSON-encodes events and injects `event_id` on read; publish plain dicts.

## Error Handling

### Connection Errors

```python
from redis.exceptions import ConnectionError as RedisConnectionError

try:
    await client.publish(stream_id, data)
except RedisConnectionError:
    logger.exception("Redis connection failed")
    # Retry or fail gracefully
```

### Stream Not Found

```python
from redis.exceptions import ResponseError

try:
    info = await client.info(stream_id)
except ResponseError as e:
    if "no such key" in str(e).lower():
        # Stream doesn't exist
        pass
```

Use `info()` to check existence without raising exceptions.

## Testing with Redis

### Integration Tests

Use testcontainers for real Redis instance:

```python
import secrets

@pytest.fixture(scope="session")
def test_cache(worker_id: str):
    """Start Redis container for tests."""
    redis_image = os.getenv("REDIS_IMAGE", "public.ecr.aws/docker/library/redis:6")
    test_password = secrets.token_urlsafe(16)
    with RedisContainer(redis_image, password=test_password) as redis_container:
        # Patch settings
        yield
```

Pattern:

- Session-scoped Redis container
- Auto-cleanup on teardown
- Per-worker isolation for parallel tests
- Real Redis behavior (no mocks)

### Test Stream Cleanup

```python
@pytest_asyncio.fixture
async def stream_client_with_cleanup(redis_client, test_stream_id):
    """Create StreamClient with automatic cleanup."""
    client = StreamClient()
    yield client, test_stream_id
    await client.disconnect()
    await redis_client.delete(test_stream_id)
```

Always clean up test streams to prevent cross-test pollution.

### Unique Stream IDs

```python
@pytest_asyncio.fixture
async def test_stream_id() -> str:
    """Generate unique stream ID per test."""
    return f"test_stream_{uuid.uuid4()}"
```

Use unique IDs to avoid conflicts in parallel test execution.

## What Redis is NOT Used For

Redis is NOT:

- Primary data store (use PostgreSQL)
- Durable persistence layer (streams expire via TTL)
- Configuration storage (use environment variables)
- File storage (use filesystem or object storage)
- Task queue (use Temporal workflows)

Redis is ephemeral cache only. Plan for data loss after TTL expiration.

## Performance Considerations

Batch size, blocking timeout and the replay cap are `StreamClient` defaults; override them only when profiling shows a bottleneck.

## Backend Compatibility

Use only commands that Redis-compatible backends (KeyDB, Dragonfly, Valkey) share.
