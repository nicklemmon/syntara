# Service Architecture Standards

This document defines the service layer patterns for the Syntara project — how services are structured, how they integrate with FastAPI, and how background workers operate.

## BaseService

Source: `src/syntara/core/services/base.py`. Services inherit `BaseService` and use `list_resources()` for collection endpoints instead of custom pagination.

## Extension Protocols

Services customize behavior by implementing `@runtime_checkable` Protocol mixins defined in `src/syntara/core/services/extensions.py`:

### EnrichQueryMixin

Customize SQL queries before execution (add eager loading, joins, etc.):

```python
class WorkflowService(BaseService, EnrichQueryMixin):
    def enrich(self, query):
        return query.options(selectinload(Workflow.versions))
```

### ConvertResourceMixin

Transform database models into response objects:

```python
class WorkflowService(BaseService, ConvertResourceMixin):
    def convert_resource(self, resource):
        return WorkflowRead.model_validate(resource)
```

### PostProcessingMixin

Async post-processing after query, before response (e.g., sync status from external services):

```python
class ExecutionService(BaseService, PostProcessingMixin):
    async def post_process(self, resources):
        await self._sync_temporal_statuses(resources)
```

Default implementations (`DefaultEnrichQueryMixin`, `DefaultConvertResourceMixin`, `DefaultPostProcessingMixin`) are no-ops. Services that don't implement a protocol get the default behavior automatically.

## Dependency Injection

### Provider Functions

Each domain router defines a provider function for its service:

```python
def get_workflow_service(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> WorkflowService:
    return WorkflowService(db, current_user)
```

### Usage in Endpoints

Services are injected via `Annotated` with `Depends()`:

```python
@router.get("")
async def list_workflows(
    service: Annotated[WorkflowService, Depends(get_workflow_service)],
    params: Annotated[WorkflowListParams, Depends()],
) -> WorkflowListResponse:
    return await service.list(...)
```

This pattern centralizes service creation and ensures every endpoint gets a fresh service instance with the correct session and user.

## Application Lifecycle

Source: the lifespan and middleware stack in `src/syntara/api/main.py`.

## Periodic Workers

Background tasks use `PeriodicWorker` from `src/syntara/core/workers/periodic.py`.

### Pattern

```python
worker = PeriodicWorker(
    name="my-worker",
    interval_seconds=300,
    session_factory=AsyncSessionLocal,
    callback=my_async_work_function,
    cleanup_callback=my_cleanup_function,  # optional
    coordinate=True,                       # default
)
worker.start()       # launches asyncio background task
await worker.stop()  # cancels task, runs cleanup
```

### Cross-Instance Coordination

When `coordinate=True` (default), the worker acquires a PostgreSQL transaction-level advisory lock (`pg_try_advisory_xact_lock`) before each cycle. This ensures only one application process runs the callback per cycle across all replicas.

Set `coordinate=False` for tasks that must run in every process (e.g., per-process connection cleanup).

### Lifecycle

- `start()` is idempotent — calling it multiple times is safe
- `stop()` cancels the background task and runs the optional cleanup callback
- Cycle errors are logged but do not stop the worker
- Cancellation during backoff sleep is handled gracefully

### Active Workers

Find current workers with `grep -rn "PeriodicWorker(" src/syntara`.

## Tooling vs Convention

**Convention only:**

- Inheriting from `BaseService` for all services
- Provider function pattern (`get_{domain}_service()`)
- Extension mixin usage (EnrichQuery, ConvertResource, PostProcessing)
- Middleware registration order
- Worker lifecycle (start in lifespan entry, stop in finally)
