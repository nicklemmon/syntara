# AI Agent Instructions (frontend)

ESLint, TypeScript and CI enforce most conventions; `npm run check` mirrors the CI checks. Never bypass a check (CI rejects new `eslint-disable`, `@ts-ignore`, `@ts-expect-error` and disabled axe rules). Run commands with `npm --prefix packages/syntara-ui ...` instead of `cd`.

## Skills (read when the trigger applies)

| Trigger                                                                | Skill                                                                                         |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Writing or reviewing components, hooks, pages                          | `.agents/skills/frontend-coding-standards/SKILL.md`                                           |
| Choosing PatternFly layout, CRUD, modal, label or empty-state patterns | `.agents/skills/frontend-patternfly-ux/SKILL.md`                                              |
| Writing unit/component tests                                           | `.agents/skills/frontend-testing-guidelines/SKILL.md`                                         |
| Writing or running Playwright E2E tests                                | `.agents/skills/frontend-playwright-e2e/SKILL.md`, `.agents/skills/frontend-run-e2e/SKILL.md` |
| Reviewing a PR, or self-review before reporting done                   | `.agents/skills/frontend-review-pr/SKILL.md`                                                  |
| Accessibility audit beyond axe                                         | `.agents/skills/frontend-a11y-audit/SKILL.md`                                                 |

## Judgment rules lint cannot check

- Data: typed clients from `src/client` with TanStack Query (`refetchInterval` for polling); no `as` casts on API responses; compare API values or `@syntara/contracts` enum constants, never display strings.
- States: errors render `SynErrorState` (raw error + `onRetry`); invalid IDs and not-found use `SynEmptyState*`; error copy tells the user what to do next and never shows raw backend detail.
- Forms: react-hook-form + Zod; edit modals `reset()` defaults when opened; cascading field resets go in `onChange`, not `useEffect`.
- Reuse before writing: `SynConfirmationDialog`, `useDialogState`, `useDeleteAction`, `useCursorPagination` + `FilterBar` for list pages, `DateCell`/`Timestamp` for dates, `useDocLink` for `SynPageHeader` docs links, `SynLabel`/`SynUserTag` over raw PF `Label`.
- React: derive values instead of syncing state in effects; call hooks unconditionally (wrap conditional use in a component); return cleanup from ref callbacks; `useOptimistic` for simple toggles; CSS modules over `style={{}}`; no mutable counters in `.map()`.
- Permissions: new routes set `requiredPermissions`/`routePermission` in `navigationItems.tsx`; write actions use a `use*Permissions` hook + `DisabledWithTooltip`; new endpoints and gated features get role-aware handlers in `packages/syntara-mock-api/src/handlers.ts`.
- Tests: each new component gets a `toHaveNoViolations()` check; each new `use*.ts` hook gets its own test file; E2E tests create and delete everything they use.
- Accessibility is part of every UI change: semantic PatternFly, labelled controls, keyboard operable, never color alone.
- Do not remove features, routes or UI unless asked; on conflicts keep both sides. Update docs that describe code you change.
- Feature flags: `useFeatureFlag` with a registered `FeatureFlag` in components, `context.featureFlags` in route guards. In tests, set `localStorage` instead of mocking the hook.

Architecture references live in `docs/` (start with `docs/architecture.md`, `docs/data-flow.md`, `docs/error-handling.md`, `docs/permissions-rbac.md`).
