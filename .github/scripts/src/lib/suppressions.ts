import { parseAddedLines, type AddedLine } from './jira.js'

/** Frontend source files where new lint, type, or axe suppressions are rejected. */
export const SUPPRESSION_CHECKED_PATHS: readonly RegExp[] = [
  /^frontend\/packages\/[^/]+\/(?:src|e2e)\/.*\.(?:[cm]?[jt]sx?)$/,
]

/** Comment directives and axe options that switch a check off instead of fixing the code. */
export const SUPPRESSION_PATTERNS: readonly { name: string; pattern: RegExp }[] = [
  { name: 'eslint-disable', pattern: /eslint-disable(?:-next-line|-line)?\b/ },
  { name: '@ts-ignore', pattern: /@ts-ignore\b/ },
  { name: '@ts-expect-error', pattern: /@ts-expect-error\b/ },
  { name: '@ts-nocheck', pattern: /@ts-nocheck\b/ },
  // Matches axe's `'rule-id': { enabled: false }`, not TanStack Query's bare `enabled: false`.
  { name: 'disabled axe rule', pattern: /['"][a-z0-9-]+['"]\s*:\s*\{\s*enabled\s*:\s*false\b/ },
]

/** A suppression found on an added line. */
export interface SuppressionFinding extends AddedLine {
  suppressions: string[]
}

/** Returns every added frontend source line that introduces a rule suppression. */
export function findSuppressionsInDiff(
  diff: string,
  checkedPaths: readonly RegExp[] = SUPPRESSION_CHECKED_PATHS
): SuppressionFinding[] {
  return parseAddedLines(diff)
    .filter(({ path }) => checkedPaths.some((pattern) => pattern.test(path)))
    .map((added) => ({
      ...added,
      suppressions: SUPPRESSION_PATTERNS.filter(({ pattern }) => pattern.test(added.text)).map(({ name }) => name),
    }))
    .filter(({ suppressions }) => suppressions.length > 0)
}
