import { describe, expect, it } from "vitest"

import { SanityCheck } from "./check"
import { SanityLogger } from "./logger"

import type { SanityRunContext } from "./context"
import type { SanityCheckResult } from "./result"

class ProbeCheck extends SanityCheck<{ message: string }> {
  readonly name = "probe"

  run(): SanityCheckResult {
    return this.createResult([
      {
        message: this.input.message,
        severity: "info"
      }
    ])
  }
}

describe("SanityCheck", () => {
  it("stores input for subclasses and creates standard result objects", () => {
    const result = new ProbeCheck({ message: "captured input" }).run(
      createContext()
    )

    expect(result).toStrictEqual({
      checkName: "probe",
      findings: [
        {
          message: "captured input",
          severity: "info"
        }
      ]
    })
  })
})

function createContext(): SanityRunContext {
  return {
    appRoot: "/workspace/apps/test",
    logger: new SanityLogger({ level: "error" }),
    workspaceRoot: "/workspace"
  }
}
