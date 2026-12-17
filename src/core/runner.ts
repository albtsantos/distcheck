import { formatDuration, formatFinding } from "./format"

import type { DistCheck } from "./check"
import type { DistRunContext } from "./context"
import type { DistCheckResult, DistFinding, DistRunResult } from "./result"

/**
 * Runs a project's checks in the order its config declares them and logs each
 * result, so individual checks can stay focused on a single responsibility.
 */
class DistCheckRunner {
  constructor(private readonly checks: readonly DistCheck[]) {}

  /**
   * Runs every check and never lets a check exception crash the run.
   *
   * Runtime errors are converted into normal `error` findings so a pipeline
   * sees a deterministic failure while its logs still point at the failing
   * check.
   */
  async run(context: DistRunContext): Promise<DistRunResult> {
    const checkResults: DistCheckResult[] = []

    context.logger.info(`Running ${this.checks.length} check(s)`)

    for (const check of this.checks) {
      const startedAt = Date.now()

      context.logger.info(`${check.name}: running`)

      const result = await this.runCheck(check, context)
      const durationMs = Date.now() - startedAt
      const resultWithDuration = { ...result, durationMs }

      checkResults.push(resultWithDuration)
      this.logCheckResult(context, resultWithDuration)
    }

    return { checkResults }
  }

  private async runCheck(
    check: DistCheck,
    context: DistRunContext
  ): Promise<DistCheckResult> {
    try {
      return await check.run(context)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)

      if (error instanceof Error && error.stack) {
        context.logger.debug(error.stack)
      }

      return {
        checkName: check.name,
        findings: [
          {
            code: "CHECK_RUNTIME_ERROR",
            message,
            severity: "error"
          }
        ]
      }
    }
  }

  private logCheckResult(context: DistRunContext, result: DistCheckResult) {
    const errorCount = this.countFindings(result.findings, "error")
    const warningCount = this.countFindings(result.findings, "warning")
    const duration =
      typeof result.durationMs === "number"
        ? ` in ${formatDuration(result.durationMs)}`
        : ""

    if (errorCount > 0) {
      context.logger.error(
        `${result.checkName}: failed with ${errorCount} error(s)${duration}`
      )
    } else if (warningCount > 0) {
      context.logger.warn(
        `${result.checkName}: passed with ${warningCount} warning(s)${duration}`
      )
    } else {
      context.logger.info(`${result.checkName}: passed${duration}`)
    }

    for (const finding of result.findings) {
      const formatted = formatFinding(
        context.projectRoot,
        result.checkName,
        finding
      )

      if (finding.severity === "error") {
        context.logger.error(formatted)
      } else if (finding.severity === "warning") {
        context.logger.warn(formatted)
      } else {
        context.logger.info(formatted)
      }
    }
  }

  private countFindings(
    findings: readonly DistFinding[],
    severity: DistFinding["severity"]
  ): number {
    return findings.filter((finding) => finding.severity === severity).length
  }
}

export { DistCheckRunner }
