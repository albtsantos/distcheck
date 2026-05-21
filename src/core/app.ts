import { formatDuration, formatFinding } from "./format"

import type { SanityCheck } from "./check"
import type { SanityRunContext } from "./context"
import type {
  SanityAppResult,
  SanityCheckResult,
  SanityFinding
} from "./result"

/**
 * App-level sanity profile.
 *
 * A `SanityApp` owns the build-output checks for one deployable workspace app.
 * The app class is intentionally small: it provides identity, declares the
 * ordered check list, and centralizes result logging so individual checks can
 * stay focused on a single responsibility.
 */
abstract class SanityApp {
  /**
   * Human-readable app name used in CLI output and result objects.
   */
  abstract readonly name: string

  /**
   * Workspace-relative app directory.
   *
   * The CLI uses this when `--app-root` is not passed so each app profile can be
   * invoked by name from the monorepo root.
   */
  abstract readonly relativePath: string

  /**
   * Returns the checks that should run for this app.
   *
   * Check order is significant for readability in deploy logs. Put cheap,
   * high-signal checks first when introducing new checks.
   */
  abstract getChecks(): readonly SanityCheck[]

  /**
   * Runs every configured check and never lets a check exception crash the CLI.
   *
   * Runtime errors are converted into normal `error` findings so Turborepo sees
   * a deterministic task failure while the deploy logs still point at the
   * failing check.
   */
  async run(context: SanityRunContext): Promise<SanityAppResult> {
    const checkResults: SanityCheckResult[] = []

    context.logger.info(`Running ${this.name} sanity checks`)

    for (const check of this.getChecks()) {
      const startedAt = Date.now()

      context.logger.info(`${check.name}: running`)

      const result = await this.runCheck(check, context)
      const durationMs = Date.now() - startedAt
      const resultWithDuration = { ...result, durationMs }

      checkResults.push(resultWithDuration)
      this.logCheckResult(context, resultWithDuration)
    }

    return {
      appName: this.name,
      checkResults
    }
  }

  private async runCheck(
    check: SanityCheck,
    context: SanityRunContext
  ): Promise<SanityCheckResult> {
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

  private logCheckResult(context: SanityRunContext, result: SanityCheckResult) {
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
        context.workspaceRoot,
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
    findings: readonly SanityFinding[],
    severity: SanityFinding["severity"]
  ): number {
    return findings.filter((finding) => finding.severity === severity).length
  }
}

export { SanityApp }
