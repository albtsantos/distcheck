import path from "path"

import { SanityCheck } from "../core/check"
import { getRelativePath, pathExists, walkFiles } from "../core/files"
import { matchesGlob } from "../core/glob"

import type { SanityRunContext } from "../core/context"
import type {
  SanityCheckResult,
  SanityFinding,
  SanityFindingSeverity
} from "../core/result"

/**
 * Declarative rule for files that should be highlighted in build output.
 *
 * Use this for artifact hygiene that is not tied to one specialized scanner,
 * such as unexpected dotfiles or provider config files.
 */
type BuildOutputPolicyRule = {
  /**
   * Stable finding code emitted when any pattern matches.
   */
  code: string

  /**
   * Human-readable finding message.
   */
  message: string

  /**
   * Glob patterns evaluated relative to the configured output directory.
   */
  patterns: readonly string[]

  /**
   * Finding severity to emit for matching files.
   */
  severity: SanityFindingSeverity
}

type BuildOutputPolicyCheckInput = {
  /**
   * App-root-relative output directory to inspect.
   */
  directory: string

  /**
   * Policy rules to apply to every file in the output directory.
   */
  rules: readonly BuildOutputPolicyRule[]
}

/**
 * Applies simple file-name policy rules to build artifacts.
 *
 * This check gives app profiles a low-friction place to add deploy artifact
 * rules without creating a new check class for every one-off file pattern.
 */
class BuildOutputPolicyCheck extends SanityCheck<BuildOutputPolicyCheckInput> {
  readonly name = "build-output-policy"

  run(context: SanityRunContext): SanityCheckResult {
    const directory = path.resolve(context.appRoot, this.input.directory)

    if (!pathExists(directory)) {
      return this.createResult([
        {
          code: "BUILD_OUTPUT_DIRECTORY_MISSING",
          message: `Build output directory does not exist: ${this.input.directory}.`,
          severity: "error"
        }
      ])
    }

    const findings: SanityFinding[] = []

    for (const filePath of walkFiles(directory)) {
      const relativePath = getRelativePath(directory, filePath)

      for (const rule of this.input.rules) {
        if (
          rule.patterns.some((pattern) => matchesGlob(relativePath, pattern))
        ) {
          findings.push({
            code: rule.code,
            filePath,
            message: rule.message,
            severity: rule.severity
          })
        }
      }
    }

    return this.createResult(findings)
  }
}

export type { BuildOutputPolicyCheckInput, BuildOutputPolicyRule }
export { BuildOutputPolicyCheck }
