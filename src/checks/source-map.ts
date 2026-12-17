import fs from "fs"
import path from "path"
import * as z from "zod"

import { DistCheck } from "../core/check"
import {
  getRelativePath,
  isTextFilePath,
  pathExists,
  walkFiles
} from "../core/files"

import type { DistRunContext } from "../core/context"
import type { DistCheckResult, DistFinding } from "../core/result"

const SOURCE_MAP_CHECK_NAME = "source-map"
const SOURCE_MAP_EXTENSION = ".map"

/**
 * A `sourceMappingURL` comment whose map is embedded as a data URL. A comment
 * that only names a map file is harmless once that file is not shipped.
 */
const INLINE_SOURCE_MAP_PATTERN = /(?:\/\/|\/\*)[#@]\s*sourceMappingURL=data:/

const SourceMapCheckInputSchema = z.strictObject({
  /**
   * Project-root-relative build output directory that should not contain maps.
   */
  directory: z.string().min(1)
})

type SourceMapCheckInput = z.input<typeof SourceMapCheckInputSchema>

/**
 * Fails when deployable output carries source maps, as `.map` files or
 * embedded in a bundle, since either hands the original source to anyone who
 * can load the output.
 */
class SourceMapCheck extends DistCheck<
  z.output<typeof SourceMapCheckInputSchema>
> {
  readonly name = SOURCE_MAP_CHECK_NAME

  constructor(input: SourceMapCheckInput) {
    super(
      DistCheck.parseInput(
        SOURCE_MAP_CHECK_NAME,
        SourceMapCheckInputSchema,
        input
      )
    )
  }

  run(context: DistRunContext): DistCheckResult {
    const directory = path.resolve(context.projectRoot, this.input.directory)

    if (!pathExists(directory)) {
      return this.createResult([
        {
          code: "SOURCE_MAP_DIRECTORY_MISSING",
          message: `Build output directory does not exist: ${this.input.directory}.`,
          severity: "error"
        }
      ])
    }

    const location = getRelativePath(context.projectRoot, directory)
    const findings: DistFinding[] = []

    for (const filePath of walkFiles(directory)) {
      if (filePath.endsWith(SOURCE_MAP_EXTENSION)) {
        findings.push({
          code: "SOURCE_MAP_FOUND",
          filePath,
          message: `Source map file found in ${location}.`,
          severity: "error"
        })
        continue
      }

      if (
        isTextFilePath(filePath) &&
        INLINE_SOURCE_MAP_PATTERN.test(fs.readFileSync(filePath, "utf8"))
      ) {
        findings.push({
          code: "SOURCE_MAP_INLINE_FOUND",
          filePath,
          message: `Inline source map found in ${location}.`,
          severity: "error"
        })
      }
    }

    return this.createResult(findings)
  }
}

export type { SourceMapCheckInput }
export { SourceMapCheck }
