import path from "path"
import { describe, expect, it } from "vitest"

import { formatDuration, formatFinding } from "./format"

describe("formatDuration", () => {
  it("formats short and long durations for logs", () => {
    expect(formatDuration(999)).toBe("999ms")
    expect(formatDuration(1250)).toBe("1.25s")
  })
})

describe("formatFinding", () => {
  const projectRoot = path.join(path.sep, "repo", "apps", "web")

  it("formats finding code, project-relative path, and details", () => {
    expect(
      formatFinding(projectRoot, "client-secret-scan", {
        code: "CLIENT_SECRET_NAME_FOUND",
        details: ["Secret definition: .dev.vars"],
        filePath: path.join(projectRoot, "build", "client", "entry.js"),
        message: "Client bundle references blocked secret name API_KEY.",
        severity: "error"
      })
    ).toBe(
      [
        "[client-secret-scan] CLIENT_SECRET_NAME_FOUND Client bundle references blocked secret name API_KEY. (build/client/entry.js)",
        "  - Secret definition: .dev.vars"
      ].join("\n")
    )
  })

  it("formats a finding that has no code, file, or details", () => {
    expect(
      formatFinding(projectRoot, "module-cycle", {
        message: "Built module graph contains a static import cycle.",
        severity: "error"
      })
    ).toBe("[module-cycle] Built module graph contains a static import cycle.")
  })
})
