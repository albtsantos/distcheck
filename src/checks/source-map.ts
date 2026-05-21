import path from "path"

import { SanityCheck } from "../core/check"
import { getRelativePath, pathExists, walkFiles } from "../core/files"

import type { SanityRunContext } from "../core/context"
import type { SanityCheckResult, SanityFinding } from "../core/result"

type SourceMapCheckInput = {
  /**
   * App-root-relative build output directory that should not contain maps.
   */
  directory: string
}

/**
 * Fails when source map files are present in deployable client output.
 *
 * `apps/platform` already had this policy as a standalone deploy script. Keeping
 * it as a sanity check lets deploys depend on one Turborepo task while preserving
 * the original guardrail.
 */
class SourceMapCheck extends SanityCheck<SourceMapCheckInput> {
  readonly name = "source-map"

  run(context: SanityRunContext): SanityCheckResult {
    const directory = path.resolve(context.appRoot, this.input.directory)

    if (!pathExists(directory)) {
      return this.createResult([
        {
          code: "SOURCE_MAP_DIRECTORY_MISSING",
          message: `Build output directory does not exist: ${this.input.directory}.`,
          severity: "error"
        }
      ])
    }

    const findings: SanityFinding[] = walkFiles(directory)
      .filter((filePath) => filePath.endsWith(".map"))
      .map((filePath) => ({
        code: "SOURCE_MAP_FOUND",
        filePath,
        message: `Source map file found in ${getRelativePath(
          context.appRoot,
          directory
        )}.`,
        severity: "error"
      }))

    return this.createResult(findings)
  }
}

export type { SourceMapCheckInput }
export { SourceMapCheck }
