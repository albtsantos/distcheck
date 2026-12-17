/**
 * Severity levels a finding can carry. Only `error` fails a run.
 */
const DIST_FINDING_SEVERITIES = ["error", "warning", "info"] as const

type DistFindingSeverity = (typeof DIST_FINDING_SEVERITIES)[number]

/**
 * One actionable observation emitted by a check.
 *
 * `message` and `details` are printed to logs, so a secret-scanning finding
 * must never put a raw secret value in either.
 */
type DistFinding = {
  /**
   * Stable machine-readable code for filtering and tests.
   */
  code?: string

  /**
   * Optional extra lines printed below the primary message.
   */
  details?: readonly string[]

  /**
   * Absolute path to the affected file, when the finding points at a file.
   */
  filePath?: string

  /**
   * Human-readable finding summary.
   */
  message: string

  /**
   * Whether the finding fails the run, warns only, or is informational.
   */
  severity: DistFindingSeverity
}

type DistCheckResult = {
  /**
   * Check name, copied from `DistCheck.name`.
   */
  checkName: string

  /**
   * Runtime in milliseconds, added by `DistCheckRunner.run`.
   */
  durationMs?: number

  /**
   * Findings emitted by the check. Empty means the check passed cleanly.
   */
  findings: readonly DistFinding[]
}

type DistRunResult = {
  /**
   * Check results, in the order the config declares the checks.
   */
  checkResults: readonly DistCheckResult[]
}

function getFindingsBySeverity(
  result: DistRunResult,
  severity: DistFindingSeverity
): DistFinding[] {
  return result.checkResults.flatMap((checkResult) =>
    checkResult.findings.filter((finding) => finding.severity === severity)
  )
}

function hasErrorFindings(result: DistRunResult): boolean {
  return getFindingsBySeverity(result, "error").length > 0
}

export type { DistCheckResult, DistFinding, DistFindingSeverity, DistRunResult }
export { DIST_FINDING_SEVERITIES, getFindingsBySeverity, hasErrorFindings }
