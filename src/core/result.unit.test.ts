import { describe, expect, it } from "vitest"

import { getFindingsBySeverity, hasErrorFindings } from "./result"

import type { SanityAppResult } from "./result"

describe("result helpers", () => {
  it("collects findings by severity across all checks", () => {
    const result = createResult()

    expect(getFindingsBySeverity(result, "error")).toStrictEqual([
      { message: "failed", severity: "error" }
    ])
    expect(getFindingsBySeverity(result, "warning")).toStrictEqual([
      { message: "warned", severity: "warning" }
    ])
  })

  it("detects whether any check failed", () => {
    expect(hasErrorFindings(createResult())).toBe(true)
    expect(
      hasErrorFindings({
        appName: "platform",
        checkResults: [{ checkName: "source-map", findings: [] }]
      })
    ).toBe(false)
  })
})

function createResult(): SanityAppResult {
  return {
    appName: "platform",
    checkResults: [
      {
        checkName: "client-secret-scan",
        findings: [{ message: "failed", severity: "error" }]
      },
      {
        checkName: "build-output-policy",
        findings: [{ message: "warned", severity: "warning" }]
      }
    ]
  }
}
