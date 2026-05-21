import { afterEach, describe, expect, it, vi } from "vitest"

import { SanityCheck } from "./check"
import { SanityApp } from "./app"
import { SanityLogger } from "./logger"

import type { SanityRunContext } from "./context"
import type { SanityCheckResult, SanityFinding } from "./result"

class TestApp extends SanityApp {
  readonly name = "test"
  readonly relativePath = "apps/test"

  constructor(private readonly checks: readonly SanityCheck[]) {
    super()
  }

  getChecks(): readonly SanityCheck[] {
    return this.checks
  }
}

class StaticCheck extends SanityCheck<{
  findings: readonly SanityFinding[]
  name: string
}> {
  readonly name: string

  constructor(input: { findings: readonly SanityFinding[]; name: string }) {
    super(input)
    this.name = input.name
  }

  run(): SanityCheckResult {
    return this.createResult(this.input.findings)
  }
}

class ThrowingCheck extends SanityCheck {
  readonly name = "throwing"

  constructor() {
    super({})
  }

  run(): SanityCheckResult {
    throw new Error("check exploded")
  }
}

describe("SanityApp", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("runs checks in order and records durations", async () => {
    const result = await new TestApp([
      new StaticCheck({ findings: [], name: "first" }),
      new StaticCheck({
        findings: [{ message: "heads up", severity: "warning" }],
        name: "second"
      })
    ]).run(createContext())

    expect(result.appName).toBe("test")
    expect(result.checkResults.map((checkResult) => checkResult.checkName)).toStrictEqual([
      "first",
      "second"
    ])
    expect(
      result.checkResults.every(
        (checkResult) => typeof checkResult.durationMs === "number"
      )
    ).toBe(true)
  })

  it("converts check runtime errors into error findings", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined)

    const result = await new TestApp([new ThrowingCheck()]).run(createContext())

    expect(result.checkResults).toStrictEqual([
      expect.objectContaining({
        checkName: "throwing",
        findings: [
          {
            code: "CHECK_RUNTIME_ERROR",
            message: "check exploded",
            severity: "error"
          }
        ]
      })
    ])
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("throwing: failed with 1 error(s)")
    )
  })
})

function createContext(): SanityRunContext {
  return {
    appRoot: "/workspace/apps/test",
    logger: new SanityLogger({ level: "error" }),
    workspaceRoot: "/workspace"
  }
}
