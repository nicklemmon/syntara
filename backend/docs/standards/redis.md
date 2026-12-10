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

All streams have automatic TTL-based expiration:

- Default: 24 hours (`cache_stream_ttl_seconds`)
- TTL is reset on each `publish()`
- Streams expire after inactivity period
- No manual TTL management required

For workflows/executions:

- Publish events as they occur
- TTL resets with each event
- Active streams persist indefinitely
- Completed streams expire after 24h of inactivity

## Data Serialization

StreamClient handles serialization automatically:

- Input: Python dict
- Storage: JSON-encoded string in `data` field
- Output: Deserialized dict with `event_id` injected

Never manually serialize/deserialize. Trust the abstraction.

Event structure:

```python
# Published data
{"user_id": "123", "action": "login"}

# Retrieved data (event_id added automatically)
{"user_id": "123", "action": "login", "event_id": "1704103200000-0"}
```

The `event_id` field enables client-side resumption from last processed event.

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

`BaseRedisClient` and its subclasses wrap network errors as `RedisConnectionError`.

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

### Malformed Events

Malformed events (invalid JSON) are logged and skipped during iteration. StreamClient logs via structlog but does not raise exceptions.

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

### Batch Reading

StreamClient uses batching internally:

- `count=100` events per `XREAD` call (default)
- `block_ms=1000` blocking timeout (default)
- Automatically aggregates batches for iteration

Override only if profiling shows bottlenecks:

```python
async for event in client.events(stream_id, count=500, block_ms=5000):
    process(event)
```

### Concurrent Access

Redis Streams support multiple concurrent readers and writers:

- Multiple publishers to same stream: safe
- Multiple readers on same stream: safe
- Each reader sees all events independently
- No coordination required

### Replay Limits

Replay is capped at 1000 events internally to prevent memory exhaustion:

```python
async for event in client.events(stream_id, replay=5000):
    # Only replays last 1000 events (capped internally)
    pass
```

For large replays, use pagination with `start_id`.

## Backend Compatibility

StreamClient is abstracted to support Redis-compatible backends:

- Redis
- KeyDB
- Dragonfly
- Valkey

Implementation uses `redis-py` async client. No backend-specific features are used.

## Tooling vs Convention

**Convention only:**

- Key naming pattern (`{resource_type}:{resource_id}:{data_type}`)
- Using `StreamClient` abstraction over direct redis-py (not enforced)
- Function-based stream ID generation
- Test stream cleanup patterns
- Replay cap of 1000 events (internal implementation detail)

Generated By: Claude Code (Claude Opus 4.6)
