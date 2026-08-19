import crypto from "crypto"
import fs from "fs"
import path from "path"

import { SanityCheck } from "../core/check"
import {
  getRelativePath,
  isTextFilePath,
  pathExists,
  walkFiles
} from "../core/files"

import type { SanityRunContext } from "../core/context"
import type { SanityCheckResult, SanityFinding } from "../core/result"

/**
 * Secret source file that feeds the client bundle scanner.
 *
 * `.dev.vars` carries local values and should scan names plus sufficiently long
 * values. Template files such as `.dev.vars.tpl` are useful for names only.
 */
type ClientSecretScanSecretFile = {
  /**
   * App-root-relative path to the dotenv-style file.
   */
  path: string

  /**
   * Whether missing this file should fail the check.
   */
  required?: boolean

  /**
   * Whether parsed values from this file should be scanned in client output.
   */
  scanValues?: boolean
}

type ClientSecretScanCheckInput = {
  /**
   * Additional allowlist patterns for generated or grouped public keys.
   */
  allowedSecretNamePatterns?: readonly RegExp[]

  /**
   * Explicit public-client allowlist.
   *
   * Every parsed secret name is blocked by default. New variables become safe
   * only when the app profile deliberately allows them here.
   */
  allowedSecretNames: readonly string[]

  /**
   * App-root-relative client output directory to scan.
   */
  directory: string

  /**
   * Minimum value length before scanning literal values. Defaults to 12.
   */
  minimumSecretLength?: number

  /**
   * Dotenv-style files that define blocked secret names and optional values.
   */
  secretFiles: readonly ClientSecretScanSecretFile[]

  /**
   * Text file extensions to scan inside the client output directory.
   */
  textExtensions?: readonly string[]
}

type ParsedSecretVariable = {
  filePath: string
  name: string
  scanValue: boolean
  value: string
}

type SecretScanCandidate = {
  filePath: string
  name: string
  value?: string
}

const DEFAULT_MINIMUM_SECRET_LENGTH = 12

/**
 * Scans client build output for server-only secret names and literal values.
 *
 * The important default is fail-closed: all variables from configured secret
 * files are blocked unless the app profile explicitly allowlists a name. This
 * avoids relying on engineers to remember to add new server secrets to a
 * separate denylist.
 */
class ClientSecretScanCheck extends SanityCheck<ClientSecretScanCheckInput> {
  readonly name = "client-secret-scan"

  run(context: SanityRunContext): SanityCheckResult {
    const directory = path.resolve(context.appRoot, this.input.directory)

    if (!pathExists(directory)) {
      return this.createResult([
        {
          code: "CLIENT_DIRECTORY_MISSING",
          message: `Client build output directory does not exist: ${this.input.directory}.`,
          severity: "error"
        }
      ])
    }

    const secretVariables = this.readSecretVariables(context)
    const missingRequiredSecretFileFindings =
      this.getMissingRequiredSecretFileFindings(context)

    if (missingRequiredSecretFileFindings.length > 0) {
      return this.createResult(missingRequiredSecretFileFindings)
    }

    const secretCandidates = secretVariables
      .filter((variable) => !this.isAllowedSecretName(variable.name))
      .map((variable) => ({
        filePath: variable.filePath,
        name: variable.name,
        value: this.shouldScanValue(variable) ? variable.value : undefined
      }))

    const findings = this.scanClientFiles(context, directory, secretCandidates)

    return this.createResult(findings)
  }

  private readSecretVariables(
    context: SanityRunContext
  ): ParsedSecretVariable[] {
    return this.input.secretFiles.flatMap((secretFile) => {
      const filePath = path.resolve(context.appRoot, secretFile.path)

      if (!pathExists(filePath)) {
        context.logger.debug(
          `Secret file ${getRelativePath(context.appRoot, filePath)} does not exist.`
        )
        return []
      }

      return parseSecretFile(
        fs.readFileSync(filePath, "utf8"),
        filePath,
        secretFile.scanValues ?? true
      )
    })
  }

  private getMissingRequiredSecretFileFindings(
    context: SanityRunContext
  ): SanityFinding[] {
    return this.input.secretFiles
      .filter((secretFile) => secretFile.required)
      .map((secretFile) => path.resolve(context.appRoot, secretFile.path))
      .filter((filePath) => !pathExists(filePath))
      .map((filePath) => ({
        code: "SECRET_FILE_MISSING",
        filePath,
        message: "Required secret file is missing.",
        severity: "error"
      }))
  }

  private isAllowedSecretName(name: string): boolean {
    return (
      this.input.allowedSecretNames.includes(name) ||
      Boolean(
        this.input.allowedSecretNamePatterns?.some((pattern) => {
          pattern.lastIndex = 0
          return pattern.test(name)
        })
      )
    )
  }

  private shouldScanValue(variable: ParsedSecretVariable): boolean {
    return (
      variable.scanValue &&
      variable.value.length >=
        (this.input.minimumSecretLength ?? DEFAULT_MINIMUM_SECRET_LENGTH)
    )
  }

  private scanClientFiles(
    context: SanityRunContext,
    directory: string,
    secretCandidates: readonly SecretScanCandidate[]
  ): SanityFinding[] {
    const findings: SanityFinding[] = []
    const seenFindings = new Set<string>()

    for (const filePath of walkFiles(directory)) {
      if (!isTextFilePath(filePath, this.input.textExtensions)) {
        continue
      }

      const content = fs.readFileSync(filePath, "utf8")

      for (const candidate of secretCandidates) {
        this.addSecretNameFinding({
          candidate,
          content,
          filePath,
          findings,
          seenFindings
        })
        this.addSecretValueFinding({
          candidate,
          content,
          filePath,
          findings,
          seenFindings
        })
      }
    }

    context.logger.debug(
      `Scanned ${secretCandidates.length} blocked secret name(s) in ${getRelativePath(
        context.appRoot,
        directory
      )}.`
    )

    return findings
  }

  private addSecretNameFinding({
    candidate,
    content,
    filePath,
    findings,
    seenFindings
  }: {
    candidate: SecretScanCandidate
    content: string
    filePath: string
    findings: SanityFinding[]
    seenFindings: Set<string>
  }) {
    if (!containsSecretName(content, candidate.name)) {
      return
    }

    const findingKey = `name:${candidate.name}:${filePath}`

    if (seenFindings.has(findingKey)) {
      return
    }

    seenFindings.add(findingKey)
    findings.push({
      code: "CLIENT_SECRET_NAME_FOUND",
      details: [`Secret definition: ${path.basename(candidate.filePath)}`],
      filePath,
      message: `Client bundle references blocked secret name ${candidate.name}.`,
      severity: "error"
    })
  }

  private addSecretValueFinding({
    candidate,
    content,
    filePath,
    findings,
    seenFindings
  }: {
    candidate: SecretScanCandidate
    content: string
    filePath: string
    findings: SanityFinding[]
    seenFindings: Set<string>
  }) {
    if (!candidate.value || !content.includes(candidate.value)) {
      return
    }

    const findingKey = `value:${candidate.name}:${filePath}`

    if (seenFindings.has(findingKey)) {
      return
    }

    seenFindings.add(findingKey)
    findings.push({
      code: "CLIENT_SECRET_VALUE_FOUND",
      details: [`Secret fingerprint: ${getSecretFingerprint(candidate.value)}`],
      filePath,
      message: `Client bundle contains the value for blocked secret ${candidate.name}.`,
      severity: "error"
    })
  }
}

function parseSecretFile(
  content: string,
  filePath: string,
  scanValue: boolean
): ParsedSecretVariable[] {
  return content
    .split(/\r?\n/)
    .map((line) => parseSecretLine(line, filePath, scanValue))
    .filter((variable): variable is ParsedSecretVariable => Boolean(variable))
}

/**
 * Parses one dotenv-style assignment.
 *
 * The parser intentionally handles the syntax used by `.dev.vars` without
 * becoming a full shell parser. Unsupported lines are ignored so comments,
 * blank lines, and template notes do not break deploy sanity.
 */
function parseSecretLine(
  line: string,
  filePath: string,
  scanValue: boolean
): ParsedSecretVariable | undefined {
  const trimmedLine = line.trim()

  if (!trimmedLine || trimmedLine.startsWith("#")) {
    return undefined
  }

  const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(
    trimmedLine
  )

  if (!match) {
    return undefined
  }

  const [, name, rawValue] = match

  if (!name || rawValue === undefined) {
    return undefined
  }

  return {
    filePath,
    name,
    scanValue,
    value: normalizeSecretValue(rawValue)
  }
}

/**
 * Removes one matching pair of surrounding single or double quotes.
 */
function normalizeSecretValue(value: string): string {
  const trimmedValue = value.trim()
  const quote = trimmedValue[0]

  if (
    quote &&
    (quote === `"` || quote === "'") &&
    trimmedValue.endsWith(quote)
  ) {
    return trimmedValue.slice(1, -1)
  }

  return trimmedValue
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
 * `NEXT_PUBLIC_WORKER_ENV` when `WORKER_ENV` is blocked.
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

export type { ClientSecretScanCheckInput, ClientSecretScanSecretFile }
export {
  ClientSecretScanCheck,
  containsSecretName,
  getSecretFingerprint,
  normalizeSecretValue,
  parseSecretFile
}
