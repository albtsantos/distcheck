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
  it("formats finding code, workspace-relative path, and details", () => {
    const workspaceRoot = path.join(path.sep, "repo")

    expect(
      formatFinding(workspaceRoot, "client-secret-scan", {
        code: "CLIENT_SECRET_NAME_FOUND",
        details: ["Secret definition: .dev.vars"],
        filePath: path.join(workspaceRoot, "apps", "platform", "build", "entry.js"),
        message: "Client bundle references blocked secret name WORKOS_API_KEY.",
        severity: "error"
      })
    ).toBe(
      [
        "[client-secret-scan] CLIENT_SECRET_NAME_FOUND Client bundle references blocked secret name WORKOS_API_KEY. (apps/platform/build/entry.js)",
        "  - Secret definition: .dev.vars"
      ].join("\n")
    )
  })
})
