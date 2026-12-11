#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { findSuppressionsInDiff } from './lib/suppressions.js'

/** Escapes a message for use in a GitHub Actions workflow command. */
function escapeAnnotation(message: string): string {
  return message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
}

/** Fails when lines added between `DIFF_BASE` and `DIFF_HEAD` suppress lint, type, or axe checks in frontend source. */
function main(): void {
  /** Base revision; on a `pull_request` checkout, `HEAD^1` is the target branch tip of the merge commit. */
  const base = process.env.DIFF_BASE || 'HEAD^1'
  /** Head revision containing the PR changes. */
  const head = process.env.DIFF_HEAD || 'HEAD'

  const diff = execFileSync(
    'git',
    ['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--unified=0', base, head],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
  )
  const findings = findSuppressionsInDiff(diff)
  for (const { path, line, suppressions } of findings) {
    const message = `${suppressions.join(', ')} added. Fix the code so the check passes instead of switching it off.`
    console.log(`::error file=${path},line=${line},title=Rule suppression::${escapeAnnotation(message)}`)
  }
  if (findings.length > 0) {
    console.log(`Found rule suppressions on ${findings.length} added line(s).`)
    process.exit(1)
  }
  console.log('✅ No new rule suppressions in added frontend lines')
}

main()
