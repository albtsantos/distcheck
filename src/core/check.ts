import * as z from "zod"

import { DistCheckConfigError } from "./errors"

import type { DistRunContext } from "./context"
import type { DistCheckResult, DistFinding } from "./result"

/**
 * Base class for one focused check of a project's build output.
 *
 * A check receives its policy as constructor input from the config file and
 * its runtime location from the context, which keeps project-specific
 * configuration out of the check itself.
 */
abstract class DistCheck<Input extends object = object> {
  /**
   * Stable check name used in logs, results, and test assertions.
   */
  abstract readonly name: string

  /**
   * Check-specific policy supplied by the config file.
   *
   * Subclasses keep the input protected so tests and callers exercise public
   * behavior instead of coupling to the config object shape.
   */
  protected readonly input: Input

  constructor(input: Input) {
    this.input = input
  }

  /**
   * Whether a value from a config file can be run as a check.
   *
   * The test is structural on purpose: a config file may resolve its own copy
   * of this package, whose classes fail an `instanceof` against this one.
   */
  static isCheck(this: void, value: unknown): value is DistCheck {
    if (typeof value !== "object" || value === null) return false

    const candidate = value as { name?: unknown; run?: unknown }

    return (
      typeof candidate.name === "string" &&
      candidate.name.length > 0 &&
      typeof candidate.run === "function"
    )
  }

  /**
   * Validates constructor input against a check's schema, applying its
   * defaults. A check that silently ignored a misspelled option would guard
   * less than its config claims, so anything the schema does not accept fails
   * while the config file loads.
   */
  protected static parseInput<Schema extends z.ZodType>(
    checkName: string,
    schema: Schema,
    input: unknown
  ): z.output<Schema> {
    const parsed = schema.safeParse(input)

    if (!parsed.success) {
      throw new DistCheckConfigError(
        `Invalid ${checkName} options:\n${z.prettifyError(parsed.error)}`
      )
    }

    return parsed.data
  }

  /**
   * Runs the check against the project's build output.
   *
   * Returning no findings means success. Findings with `warning` severity keep
   * the run green while still surfacing deploy hygiene issues.
   */
  abstract run(
    context: DistRunContext
  ): DistCheckResult | Promise<DistCheckResult>

  /**
   * Builds a standard result object for subclasses.
   */
  protected createResult(findings: readonly DistFinding[]): DistCheckResult {
    return {
      checkName: this.name,
      findings
    }
  }
}

export { DistCheck }
