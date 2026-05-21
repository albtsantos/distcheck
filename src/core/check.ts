import type { SanityRunContext } from "./context"
import type { SanityCheckResult, SanityFinding } from "./result"

/**
 * Base class for one focused sanity check.
 *
 * Checks receive immutable construction input from an app profile and runtime
 * context from the CLI. This split keeps app-specific configuration in
 * `src/apps/*` while allowing checks to be reused by future deployable apps.
 */
abstract class SanityCheck<Input extends object = object> {
  /**
   * Stable check name used in logs, results, and test assertions.
   */
  abstract readonly name: string

  /**
   * Check-specific configuration supplied by the owning `SanityApp`.
   *
   * Subclasses keep the input protected so tests and callers exercise public
   * behavior instead of coupling to the config object shape.
   */
  protected readonly input: Input

  constructor(input: Input) {
    this.input = input
  }

  /**
   * Runs the check against the current app build output.
   *
   * Returning no findings means success. Findings with `warning` severity keep
   * the CLI green while still surfacing deploy hygiene issues.
   */
  abstract run(
    context: SanityRunContext
  ): SanityCheckResult | Promise<SanityCheckResult>

  /**
   * Builds a standard result object for subclasses.
   */
  protected createResult(
    findings: readonly SanityFinding[]
  ): SanityCheckResult {
    return {
      checkName: this.name,
      findings
    }
  }
}

export { SanityCheck }
