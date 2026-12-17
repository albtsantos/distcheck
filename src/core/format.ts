import { getRelativePath } from "./files"

import type { DistFinding } from "./result"

function formatDuration(durationMs: number): string {
  if (durationMs < 1000) return `${durationMs}ms`
  return `${(durationMs / 1000).toFixed(2)}s`
}

/**
 * Formats a finding for the console.
 *
 * File paths are printed relative to the project root so local and CI output
 * remain comparable even when absolute checkout paths differ.
 */
function formatFinding(
  projectRoot: string,
  checkName: string,
  finding: DistFinding
): string {
  const location = finding.filePath
    ? ` (${getRelativePath(projectRoot, finding.filePath)})`
    : ""
  const code = finding.code ? ` ${finding.code}` : ""
  const details =
    finding.details && finding.details.length > 0
      ? `\n${finding.details.map((detail) => `  - ${detail}`).join("\n")}`
      : ""

  return `[${checkName}]${code} ${finding.message}${location}${details}`
}

export { formatDuration, formatFinding }
