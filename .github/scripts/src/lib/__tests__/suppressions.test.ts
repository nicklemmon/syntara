import { describe, expect, it } from 'vitest'

import { findSuppressionsInDiff } from '../suppressions.js'

/** Builds a one-hunk unified diff that adds the given lines to `path`. */
function diffAdding(path: string, lines: string[]): string {
  return [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    `@@ -1,0 +1,${lines.length} @@`,
    ...lines.map((line) => `+${line}`),
  ].join('\n')
}

describe('findSuppressionsInDiff', () => {
  it('flags eslint, TypeScript, and axe suppressions added to frontend source', () => {
    const diff = diffAdding('frontend/packages/syntara-ui/src/App.tsx', [
      '// eslint-disable-next-line no-console',
      '/* eslint-disable */',
      '// @ts-ignore',
      '// @ts-expect-error -- legacy',
      "rules: { 'color-contrast': { enabled: false } }",
      'const fine = true',
    ])

    expect(findSuppressionsInDiff(diff).map(({ line, suppressions }) => [line, suppressions])).toEqual([
      [1, ['eslint-disable']],
      [2, ['eslint-disable']],
      [3, ['@ts-ignore']],
      [4, ['@ts-expect-error']],
      [5, ['disabled axe rule']],
    ])
  })

  it('checks E2E specs and other workspace packages', () => {
    const diff = [
      diffAdding('frontend/packages/syntara-ui/e2e/flows.spec.ts', ['// eslint-disable-line']),
      diffAdding('frontend/packages/syntara-mock-api/src/handlers.ts', ['// @ts-nocheck']),
    ].join('\n')

    expect(findSuppressionsInDiff(diff).map(({ path }) => path)).toEqual([
      'frontend/packages/syntara-ui/e2e/flows.spec.ts',
      'frontend/packages/syntara-mock-api/src/handlers.ts',
    ])
  })

  it('does not confuse TanStack Query enabled flags with axe rules', () => {
    const diff = diffAdding('frontend/packages/syntara-ui/src/useThing.ts', [
      'useQuery({ queryKey, enabled: false })',
      'const options = { enabled: false }',
    ])

    expect(findSuppressionsInDiff(diff)).toEqual([])
  })

  it('ignores docs, config files, and the backend', () => {
    const diff = [
      diffAdding('frontend/packages/syntara-ui/eslint.config.js', ['// eslint-disable-next-line']),
      diffAdding('.agents/skills/frontend-review-pr/SKILL.md', ['Never add eslint-disable']),
      diffAdding('backend/src/syntara/main.py', ['x = 1  # type: ignore']),
    ].join('\n')

    expect(findSuppressionsInDiff(diff)).toEqual([])
  })
})
