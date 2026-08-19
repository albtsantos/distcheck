/**
 * Severity levels understood by the sanity result model.
 */
type SanityFindingSeverity = "error" | "warning" | "info"

/**
 * One actionable observation emitted by a sanity check.
 *
 * `message` should be safe for logs. Secret-scanning findings must never put
 * raw secret values here or in `details`.
 */
type SanityFinding = {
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
   * Whether the finding fails the CLI, warns only, or is informational.
   */
  severity: SanityFindingSeverity
}

type SanityCheckResult = {
  /**
   * Check name, copied from `SanityCheck.name`.
   */
  checkName: string

  /**
   * Runtime in milliseconds, added by `SanityApp.run`.
   */
  durationMs?: number

  /**
   * Findings emitted by the check. Empty means the check passed cleanly.
   */
  findings: readonly SanityFinding[]
}

type SanityAppResult = {
  /**
   * App profile name.
   */
  appName: string

  /**
   * Ordered check results.
   */
  checkResults: readonly SanityCheckResult[]
}

function getFindingsBySeverity(
  result: SanityAppResult,
  severity: SanityFindingSeverity
): SanityFinding[] {
  return result.checkResults.flatMap((checkResult) =>
    checkResult.findings.filter((finding) => finding.severity === severity)
  )
}

function hasErrorFindings(result: SanityAppResult): boolean {
  return getFindingsBySeverity(result, "error").length > 0
}

export type {
  SanityAppResult,
  SanityCheckResult,
  SanityFinding,
  SanityFindingSeverity
}
export { getFindingsBySeverity, hasErrorFindings }
