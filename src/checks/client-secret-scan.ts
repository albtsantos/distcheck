import crypto from "crypto"
import fs from "fs"
import path from "path"
import * as z from "zod"

import { DistCheck } from "../core/check"
import {
  DEFAULT_TEXT_EXTENSIONS,
  getRelativePath,
  isTextFilePath,
  pathExists,
  walkFiles
} from "../core/files"

import type { DistRunContext } from "../core/context"
import type { DistCheckResult, DistFinding } from "../core/result"

const CLIENT_SECRET_SCAN_CHECK_NAME = "client-secret-scan"
const DEFAULT_MINIMUM_SECRET_LENGTH = 12

/**
 * One dotenv assignment: an optional `export`, the name, and a value that is
 * double-quoted, single-quoted, backtick-quoted, or bare up to a `#` comment.
 * A quoted value may span lines, as a private key does. Anything else in the
 * file, such as comments, blank lines, and template notes, matches nothing
 * and is skipped.
 */
const ASSIGNMENT_PATTERN =
  /^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*=[ \t]*(?:"((?:\\[\s\S]|[^"\\])*)"|'([^']*)'|`([^`]*)`|([^\r\n#]*?))[ \t]*(?:#[^\r\n]*)?\r?$/gm

/**
 * Secret source file that feeds the client output scanner.
 *
 * A file of local values such as `.dev.vars` contributes names plus values.
 * A committed template such as `.dev.vars.tpl` is useful for names only.
 */
const ClientSecretScanSecretFileSchema = z.strictObject({
  /**
   * Project-root-relative path to the dotenv-style file.
   */
  path: z.string().min(1),

  /**
   * Whether missing this file should fail the check.
   */
  required: z.boolean().default(false),

  /**
   * Whether parsed values from this file should be scanned in client output.
   */
  scanValues: z.boolean().default(true)
})

const ClientSecretScanCheckInputSchema = z.strictObject({
  /**
   * Additional allowlist patterns for generated or grouped public names.
   */
  allowedSecretNamePatterns: z
    .array(z.instanceof(RegExp))
    .readonly()
    .default([]),

  /**
   * Explicit public-client allowlist.
   *
   * Every parsed secret name is blocked by default. A variable becomes safe
   * only when the config deliberately allows it here.
   */
  allowedSecretNames: z.array(z.string().min(1)).readonly(),

  /**
   * Project-root-relative client output directory to scan.
   */
  directory: z.string().min(1),

  /**
   * Minimum value length before scanning literal values. Shorter values, such
   * as `true` or a port, appear in any bundle by coincidence.
   */
  minimumSecretLength: z.int().min(1).default(DEFAULT_MINIMUM_SECRET_LENGTH),

  /**
   * Dotenv-style files that define blocked secret names and optional values.
   */
  secretFiles: z
    .array(ClientSecretScanSecretFileSchema)
    .min(1, "declare at least one secret file")
    .readonly(),

  /**
   * Text file extensions to scan inside the client output directory, each
   * with its leading dot. The empty string covers files without one.
   */
  textExtensions: z
    .array(z.string())
    .readonly()
    .default(DEFAULT_TEXT_EXTENSIONS)
})

type ClientSecretScanSecretFile = z.input<
  typeof ClientSecretScanSecretFileSchema
>
type ClientSecretScanCheckInput = z.input<
  typeof ClientSecretScanCheckInputSchema
>

type ParsedSecretVariable = {
  filePath: string
  name: string
  scanValue: boolean
  value: string
}

/**
 * A blocked secret name, the file that first declared it, and every value
 * long enough to search for.
 */
type SecretScanCandidate = {
  filePath: string
  name: string
  values: string[]
}

/**
 * Scans client build output for server-only secret names and literal values.
 *
 * The important default is fail-closed: all variables from configured secret
 * files are blocked unless the config explicitly allowlists a name. This
 * avoids relying on engineers to remember to add new server secrets to a
 * separate denylist.
 */
class ClientSecretScanCheck extends DistCheck<
  z.output<typeof ClientSecretScanCheckInputSchema>
> {
  readonly name = CLIENT_SECRET_SCAN_CHECK_NAME

  constructor(input: ClientSecretScanCheckInput) {
    super(
      DistCheck.parseInput(
        CLIENT_SECRET_SCAN_CHECK_NAME,
        ClientSecretScanCheckInputSchema,
        input
      )
    )
  }

  run(context: DistRunContext): DistCheckResult {
    const directory = path.resolve(context.projectRoot, this.input.directory)

    if (!pathExists(directory)) {
      return this.createResult([
        {
          code: "CLIENT_DIRECTORY_MISSING",
          message: `Client build output directory does not exist: ${this.input.directory}.`,
          severity: "error"
        }
      ])
    }

    const missingRequiredSecretFileFindings =
      this.getMissingRequiredSecretFileFindings(context)

    if (missingRequiredSecretFileFindings.length > 0) {
      return this.createResult(missingRequiredSecretFileFindings)
    }

    const secretVariables = this.readSecretVariables(context)

    /**
     * Passing here would report a clean scan that never looked for anything,
     * which is what a pipeline without its secret files would otherwise do.
     */
    if (secretVariables.length === 0) {
      return this.createResult([
        {
          code: "CLIENT_SECRET_NAMES_MISSING",
          message:
            "No secret names were read from the configured secret files, so nothing was scanned.",
          severity: "warning"
        }
      ])
    }

    const secretCandidates = this.getSecretCandidates(secretVariables)
    const findings = this.scanClientFiles(directory, secretCandidates)

    context.logger.debug(
      `Scanned ${secretCandidates.length} blocked secret name(s) in ${getRelativePath(
        context.projectRoot,
        directory
      )}.`
    )

    return this.createResult(findings)
  }

  private readSecretVariables(context: DistRunContext): ParsedSecretVariable[] {
    return this.input.secretFiles.flatMap((secretFile) => {
      const filePath = path.resolve(context.projectRoot, secretFile.path)

      if (!pathExists(filePath)) {
        context.logger.debug(
          `Secret file ${getRelativePath(context.projectRoot, filePath)} does not exist.`
        )
        return []
      }

      return parseSecretFile(
        fs.readFileSync(filePath, "utf8"),
        filePath,
        secretFile.scanValues
      )
    })
  }

  private getMissingRequiredSecretFileFindings(
    context: DistRunContext
  ): DistFinding[] {
    return this.input.secretFiles
      .filter((secretFile) => secretFile.required)
      .map((secretFile) => path.resolve(context.projectRoot, secretFile.path))
      .filter((filePath) => !pathExists(filePath))
      .map((filePath) => ({
        code: "SECRET_FILE_MISSING",
        filePath,
        message: "Required secret file is missing.",
        severity: "error"
      }))
  }

  /**
   * Blocked names in the order the secret files declare them. A name several
   * files declare is scanned once, for every scannable value it holds.
   */
  private getSecretCandidates(
    secretVariables: readonly ParsedSecretVariable[]
  ): SecretScanCandidate[] {
    const candidates = new Map<string, SecretScanCandidate>()

    for (const variable of secretVariables) {
      if (this.isAllowedSecretName(variable.name)) continue

      const candidate = candidates.get(variable.name) ?? {
        filePath: variable.filePath,
        name: variable.name,
        values: []
      }

      if (
        this.shouldScanValue(variable) &&
        !candidate.values.includes(variable.value)
      ) {
        candidate.values.push(variable.value)
      }

      candidates.set(variable.name, candidate)
    }

    return [...candidates.values()]
  }

  private isAllowedSecretName(name: string): boolean {
    return (
      this.input.allowedSecretNames.includes(name) ||
      this.input.allowedSecretNamePatterns.some((pattern) => {
        pattern.lastIndex = 0
        return pattern.test(name)
      })
    )
  }

  private shouldScanValue(variable: ParsedSecretVariable): boolean {
    return (
      variable.scanValue &&
      variable.value.length >= this.input.minimumSecretLength
    )
  }

  private scanClientFiles(
    directory: string,
    secretCandidates: readonly SecretScanCandidate[]
  ): DistFinding[] {
    const findings: DistFinding[] = []

    for (const filePath of walkFiles(directory)) {
      if (!isTextFilePath(filePath, this.input.textExtensions)) {
        continue
      }

      const content = fs.readFileSync(filePath, "utf8")

      for (const candidate of secretCandidates) {
        if (containsSecretName(content, candidate.name)) {
          findings.push({
            code: "CLIENT_SECRET_NAME_FOUND",
            details: [
              `Secret definition: ${path.basename(candidate.filePath)}`
            ],
            filePath,
            message: `Client bundle references blocked secret name ${candidate.name}.`,
            severity: "error"
          })
        }

        const leakedValue = candidate.values.find((value) =>
          containsSecretValue(content, value)
        )

        if (leakedValue !== undefined) {
          findings.push({
            code: "CLIENT_SECRET_VALUE_FOUND",
            details: [
              `Secret fingerprint: ${getSecretFingerprint(leakedValue)}`
            ],
            filePath,
            message: `Client bundle contains the value for blocked secret ${candidate.name}.`,
            severity: "error"
          })
        }
      }
    }

    return findings
  }
}

/**
 * Parses the assignments of a dotenv-style file the way the tools that load
 * one read it, without becoming a shell parser. Lines it does not understand
 * are skipped, so they never break a deploy.
 */
function parseSecretFile(
  content: string,
  filePath: string,
  scanValue: boolean
): ParsedSecretVariable[] {
  const variables: ParsedSecretVariable[] = []

  for (const match of content.matchAll(ASSIGNMENT_PATTERN)) {
    const [, name, doubleQuoted, singleQuoted, backtickQuoted, bare] = match

    if (name === undefined) continue

    variables.push({
      filePath,
      name,
      scanValue,
      value:
        doubleQuoted === undefined
          ? (singleQuoted ?? backtickQuoted ?? bare ?? "").trim()
          : expandEscapedNewlines(doubleQuoted)
    })
  }

  return variables
}

/**
 * Only a double-quoted value has its `\n` and `\r` read as line breaks, which
 * is how a multi-line key is usually kept on one line.
 */
function expandEscapedNewlines(value: string): string {
  return value.replaceAll("\\n", "\n").replaceAll("\\r", "\r")
}

/**
 * Creates a short, non-reversible fingerprint for leaked secret values.
 *
 * Findings must prove which value matched without printing the secret itself.
 */
function getSecretFingerprint(value: string): string {
  return `sha256:${crypto
    .createHash("sha256")
    .update(value)
    .digest("hex")
    .slice(0, 12)}`
}

/**
 * Returns whether a secret variable name appears as a standalone identifier.
 *
 * This avoids false positives for public aliases such as
 * `NEXT_PUBLIC_RUNTIME_ENV` when `RUNTIME_ENV` is blocked.
 */
function containsSecretName(content: string, name: string): boolean {
  let index = content.indexOf(name)

  while (index >= 0) {
    const previousCharacter = content.charAt(index - 1)
    const nextCharacter = content.charAt(index + name.length)

    if (
      !isSecretNameCharacter(previousCharacter) &&
      !isSecretNameCharacter(nextCharacter)
    ) {
      return true
    }

    index = content.indexOf(name, index + name.length)
  }

  return false
}

function isSecretNameCharacter(character: string): boolean {
  return /^[A-Za-z0-9_]$/.test(character)
}

/**
 * Returns whether a secret value appears in client output, as written or as a
 * bundler writes it inside a string literal, where quotes, backslashes, and
 * line breaks are escaped.
 */
function containsSecretValue(content: string, value: string): boolean {
  return (
    content.includes(value) ||
    content.includes(JSON.stringify(value).slice(1, -1))
  )
}

export type { ClientSecretScanCheckInput, ClientSecretScanSecretFile }
export {
  ClientSecretScanCheck,
  containsSecretName,
  containsSecretValue,
  getSecretFingerprint,
  parseSecretFile
}
