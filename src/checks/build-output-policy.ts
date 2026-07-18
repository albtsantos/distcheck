import fs from "fs"
import path from "path"

import { SanityCheck } from "../core/check"
import {
  getRelativePath,
  normalizePath,
  pathExists,
  walkFiles
} from "../core/files"
import { matchesGlob } from "../core/glob"

import type { SanityRunContext } from "../core/context"
import type {
  SanityCheckResult,
  SanityFinding,
  SanityFindingSeverity
} from "../core/result"

/**
 * Declarative rule for files that should be guarded in build output.
 *
 * Use this for artifact hygiene that is not tied to one specialized scanner,
 * such as generated dotfiles or provider config files.
 */
type BuildOutputPolicyRule = {
  /**
   * Stable finding code emitted when a matched path violates policy.
   */
  code: string

  /**
   * Human-readable finding message.
   */
  message: string

  /**
   * Glob path evaluated relative to the configured output directory.
   */
  path: string

  /**
   * Finding severity to emit when no ignore file is configured.
   *
   * Rules with an ignore file always emit errors because the configured guard is
   * missing for an existing file.
   */
  severity?: SanityFindingSeverity
}

type BuildOutputPolicyIgnoreFileBase = "appRoot" | "outputDirectory"

type BuildOutputPolicyCheckInput = {
  /**
   * App-root-relative output directory to inspect.
   */
  directory: string

  /**
   * Ignore file that must cover existing matched paths.
   *
   * Defaults to the output directory so app profiles can use generated deploy
   * files such as `.assetsignore`. Use `ignoreFileBase: "appRoot"` when the
   * governed output directory is fully generated and the ignore policy must be
   * source-owned.
   */
  ignoreFile?: string

  /**
   * Base directory used to resolve `ignoreFile`.
   */
  ignoreFileBase?: BuildOutputPolicyIgnoreFileBase

  /**
   * Policy rules to apply to files in the output directory.
   */
  rules: readonly BuildOutputPolicyRule[]
}

/**
 * Applies simple path policy rules to build artifacts.
 *
 * This check gives app profiles a low-friction place to add deploy artifact
 * rules without creating a new check class for every one-off generated file.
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
    const ignoreFilePath = this.input.ignoreFile
      ? path.resolve(
          getIgnoreFileBasePath(context, directory, this.input.ignoreFileBase),
          this.input.ignoreFile
        )
      : undefined
    const ignoredPaths = ignoreFilePath
      ? readIgnoreFilePaths(ignoreFilePath)
      : new Set<string>()

    for (const filePath of walkFiles(directory)) {
      const relativePath = getRelativePath(directory, filePath)

      for (const rule of this.input.rules) {
        const policyPath = normalizePolicyPath(rule.path)

        if (!matchesGlob(relativePath, policyPath)) {
          continue
        }

        if (ignoreFilePath && pathIsIgnored(relativePath, ignoredPaths)) {
          continue
        }

        findings.push({
          code: rule.code,
          details: getFindingDetails(context, ignoreFilePath, relativePath),
          filePath,
          message: rule.message,
          severity: ignoreFilePath ? "error" : (rule.severity ?? "warning")
        })
      }
    }

    return this.createResult(findings)
  }
}

function getIgnoreFileBasePath(
  context: SanityRunContext,
  directory: string,
  ignoreFileBase: BuildOutputPolicyIgnoreFileBase | undefined
): string {
  return ignoreFileBase === "appRoot" ? context.appRoot : directory
}

function getFindingDetails(
  context: SanityRunContext,
  ignoreFilePath: string | undefined,
  policyPath: string
): string[] | undefined {
  if (!ignoreFilePath) {
    return undefined
  }

  return [
    `Missing ignore entry: ${policyPath}`,
    `Ignore file: ${getRelativePath(context.workspaceRoot, ignoreFilePath)}`
  ]
}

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

export type {
  BuildOutputPolicyCheckInput,
  BuildOutputPolicyIgnoreFileBase,
  BuildOutputPolicyRule
}
export { BuildOutputPolicyCheck }
