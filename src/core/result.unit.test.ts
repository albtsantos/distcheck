import { describe, expect, it } from "vitest"

import { getFindingsBySeverity, hasErrorFindings } from "./result"

import type { DistRunResult } from "./result"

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
        checkResults: [
          { checkName: "source-map", findings: [] },
          {
            checkName: "build-output-policy",
            findings: [{ message: "warned", severity: "warning" }]
          }
        ]
      })
    ).toBe(false)
  })
})

function createResult(): DistRunResult {
  return {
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
