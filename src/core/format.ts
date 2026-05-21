import path from "path"

import type { SanityFinding } from "./result"

function formatDuration(durationMs: number): string {
  if (durationMs < 1000) return `${durationMs}ms`
  return `${(durationMs / 1000).toFixed(2)}s`
}

/**
 * Formats a finding for the console.
 *
 * File paths are printed relative to the workspace root so local and CI output
 * remain comparable even when absolute checkout paths differ.
 */
function formatFinding(
  workspaceRoot: string,
  checkName: string,
  finding: SanityFinding
): string {
  const location = finding.filePath
    ? ` (${path.relative(workspaceRoot, finding.filePath)})`
    : ""
  const code = finding.code ? ` ${finding.code}` : ""
  const details =
    finding.details && finding.details.length > 0
      ? `\n${finding.details.map((detail) => `  - ${detail}`).join("\n")}`
      : ""

  return `[${checkName}]${code} ${finding.message}${location}${details}`
}

export { formatDuration, formatFinding }
