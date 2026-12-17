import fs from "fs"
import path from "path"
import * as z from "zod"

import { DistCheck } from "../core/check"
import {
  getRelativePath,
  normalizePath,
  pathExists,
  walkFiles
} from "../core/files"
import { matchesGlob } from "../core/glob"
import { DIST_FINDING_SEVERITIES } from "../core/result"

import type { DistRunContext } from "../core/context"
import type { DistCheckResult, DistFinding } from "../core/result"

const BUILD_OUTPUT_POLICY_CHECK_NAME = "build-output-policy"

/**
 * Declarative rule for files that should be guarded in build output.
 *
 * Use this for artifact hygiene that is not tied to one specialized scanner,
 * such as generated dotfiles or provider config files.
 */
const BuildOutputPolicyRuleSchema = z.strictObject({
  /**
   * Stable finding code emitted when a matched path violates policy.
   */
  code: z.string().min(1),

  /**
   * Human-readable finding message.
   */
  message: z.string().min(1),

  /**
   * Glob path evaluated relative to the configured output directory.
   */
  path: z.string().min(1),

  /**
   * Finding severity to emit when no ignore file is configured.
   *
   * Rules with an ignore file always emit errors because the configured guard
   * is missing for an existing file.
   */
  severity: z.enum(DIST_FINDING_SEVERITIES).default("warning")
})

const BuildOutputPolicyCheckInputSchema = z.strictObject({
  /**
   * Project-root-relative output directory to inspect.
   */
  directory: z.string().min(1),

  /**
   * Ignore file that must cover existing matched paths, such as the
   * `.assetsignore` a deploy reads. An entry covers a file when it equals the
   * file's path inside the output directory or matches it as a glob.
   */
  ignoreFile: z.string().min(1).optional(),

  /**
   * Base directory used to resolve `ignoreFile`.
   *
   * Defaults to the output directory, where generated deploy files live. Use
   * `projectRoot` when the output directory is fully generated and the ignore
   * policy must be source-owned.
   */
  ignoreFileBase: z
    .enum(["outputDirectory", "projectRoot"])
    .default("outputDirectory"),

  /**
   * Policy rules to apply to files in the output directory.
   */
  rules: z
    .array(BuildOutputPolicyRuleSchema)
    .min(1, "declare at least one rule")
    .readonly()
})

type BuildOutputPolicyRule = z.input<typeof BuildOutputPolicyRuleSchema>
type BuildOutputPolicyCheckInput = z.input<
  typeof BuildOutputPolicyCheckInputSchema
>
type BuildOutputPolicy = z.output<typeof BuildOutputPolicyCheckInputSchema>

/**
 * Applies simple path policy rules to build artifacts.
 *
 * This check gives a project a low-friction place to add deploy artifact
 * rules without writing a new check class for every one-off generated file.
 */
class BuildOutputPolicyCheck extends DistCheck<BuildOutputPolicy> {
  readonly name = BUILD_OUTPUT_POLICY_CHECK_NAME

  constructor(input: BuildOutputPolicyCheckInput) {
    super(
      DistCheck.parseInput(
        BUILD_OUTPUT_POLICY_CHECK_NAME,
        BuildOutputPolicyCheckInputSchema,
        input
      )
    )
  }

  run(context: DistRunContext): DistCheckResult {
    const directory = path.resolve(context.projectRoot, this.input.directory)

    if (!pathExists(directory)) {
      return this.createResult([
        {
          code: "BUILD_OUTPUT_DIRECTORY_MISSING",
          message: `Build output directory does not exist: ${this.input.directory}.`,
          severity: "error"
        }
      ])
    }

    const findings: DistFinding[] = []
    const ignoreFilePath = this.resolveIgnoreFilePath(context, directory)
    const ignoredPaths = ignoreFilePath
      ? readIgnoreFilePaths(ignoreFilePath)
      : new Set<string>()

    for (const filePath of walkFiles(directory)) {
      const relativePath = getRelativePath(directory, filePath)

      for (const rule of this.input.rules) {
        if (!matchesGlob(relativePath, normalizePolicyPath(rule.path))) {
          continue
        }

        if (!ignoreFilePath) {
          findings.push({
            code: rule.code,
            filePath,
            message: rule.message,
            severity: rule.severity
          })
          continue
        }

        if (pathIsIgnored(relativePath, ignoredPaths)) {
          continue
        }

        findings.push({
          code: rule.code,
          details: [
            `Missing ignore entry: ${relativePath}`,
            `Ignore file: ${getRelativePath(context.projectRoot, ignoreFilePath)}`
          ],
          filePath,
          message: rule.message,
          severity: "error"
        })
      }
    }

    return this.createResult(findings)
  }

  private resolveIgnoreFilePath(
    context: DistRunContext,
    directory: string
  ): string | undefined {
    const { ignoreFile, ignoreFileBase } = this.input

    if (ignoreFile === undefined) return undefined

    return path.resolve(
      ignoreFileBase === "projectRoot" ? context.projectRoot : directory,
      ignoreFile
    )
  }
}

/**
 * Entries of an ignore file, one per line. A missing file holds none, so
 * every governed file is reported until the file exists and lists it.
 */
function readIgnoreFilePaths(ignoreFilePath: string): Set<string> {
  if (!pathExists(ignoreFilePath)) {
    return new Set()
  }

  const entries = fs
    .readFileSync(ignoreFilePath, "utf8")
    .split(/\r?\n/)
    .map((line) => normalizeIgnoreFileLine(line))
    .filter((line): line is string => Boolean(line))

  return new Set(entries)
}

function pathIsIgnored(
  relativePath: string,
  ignoredPaths: ReadonlySet<string>
): boolean {
  for (const ignoredPath of ignoredPaths) {
    if (
      relativePath === ignoredPath ||
      matchesGlob(relativePath, ignoredPath)
    ) {
      return true
    }
  }

  return false
}

function normalizeIgnoreFileLine(line: string): string | undefined {
  const trimmedLine = line.trim()

  if (!trimmedLine || trimmedLine.startsWith("#")) {
    return undefined
  }

  return normalizePolicyPath(trimmedLine)
}

function normalizePolicyPath(filePath: string): string {
  return normalizePath(filePath.trim())
    .replaceAll("\\", "/")
    .replace(/^\.\/+/, "")
    .replace(/^\/+/, "")
}

export type { BuildOutputPolicyCheckInput, BuildOutputPolicyRule }
export { BuildOutputPolicyCheck }
