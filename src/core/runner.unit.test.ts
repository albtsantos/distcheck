import path from "path"
import { afterEach, describe, expect, it, vi } from "vitest"

import { DistCheck } from "./check"
import { DistLogger } from "./logger"
import { DistCheckRunner } from "./runner"

import type { DistRunContext } from "./context"
import type { DistCheckResult, DistFinding } from "./result"

const PROJECT_ROOT = path.join(path.sep, "repo", "apps", "web")

type StaticCheckInput = {
  findings: readonly DistFinding[]
  name: string
}

class StaticCheck extends DistCheck<StaticCheckInput> {
  readonly name: string

  constructor(input: StaticCheckInput) {
    super(input)
    this.name = input.name
  }

  run(): DistCheckResult {
    return this.createResult(this.input.findings)
  }
}

class AsyncCheck extends DistCheck {
  readonly name = "async"

  constructor() {
    super({})
  }

  async run(): Promise<DistCheckResult> {
    await Promise.resolve()

    return this.createResult([])
  }
}

class ThrowingCheck extends DistCheck {
  readonly name = "throwing"

  constructor() {
    super({})
  }

  run(): DistCheckResult {
    throw new Error("check exploded")
  }
}

describe("DistCheckRunner", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("runs checks in order and records durations", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined)

    const result = await new DistCheckRunner([
      new StaticCheck({ findings: [], name: "first" }),
      new StaticCheck({
        findings: [{ message: "heads up", severity: "warning" }],
        name: "second"
      }),
      new AsyncCheck()
    ]).run(createContext())

    expect(
      result.checkResults.map((checkResult) => checkResult.checkName)
    ).toStrictEqual(["first", "second", "async"])
    expect(
      result.checkResults.every(
        (checkResult) => typeof checkResult.durationMs === "number"
      )
    ).toBe(true)
  })

  it("keeps running after a failing check and reports every result", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)

    const result = await new DistCheckRunner([
      new StaticCheck({
        findings: [{ message: "leaked", severity: "error" }],
        name: "first"
      }),
      new StaticCheck({ findings: [], name: "second" })
    ]).run(createContext())

    expect(
      result.checkResults.map((checkResult) => checkResult.checkName)
    ).toStrictEqual(["first", "second"])
  })

  it("converts check runtime errors into error findings", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)

    const result = await new DistCheckRunner([new ThrowingCheck()]).run(
      createContext()
    )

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

  it("logs each finding at its severity with a project-relative path", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined)
    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined)
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)

    await new DistCheckRunner([
      new StaticCheck({
        findings: [
          {
            code: "MAP",
            filePath: path.join(PROJECT_ROOT, "build", "entry.js.map"),
            message: "map shipped",
            severity: "error"
          },
          { message: "heads up", severity: "warning" },
          { message: "for the record", severity: "info" }
        ],
        name: "mixed"
      })
    ]).run(createContext("info"))

    expect(errorSpy).toHaveBeenCalledWith(
      "[distcheck] ERROR [mixed] MAP map shipped (build/entry.js.map)"
    )
    expect(warnSpy).toHaveBeenCalledWith("[distcheck] WARN [mixed] heads up")
    expect(logSpy).toHaveBeenCalledWith(
      "[distcheck] INFO [mixed] for the record"
    )
  })
})

function createContext(level: "error" | "info" = "error"): DistRunContext {
  return {
    logger: new DistLogger({ level }),
    projectRoot: PROJECT_ROOT
  }
}
