import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createDistCheckProgram } from "./cli"

describe("distcheck CLI", () => {
  let projectRoot: string
  let exitCodes: number[]

  beforeEach(() => {
    projectRoot = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "distcheck-cli-"))
    )
    exitCodes = []
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(projectRoot, { recursive: true, force: true })
  })

  function writeConfig(fileName: string, findings: string) {
    fs.writeFileSync(
      path.join(projectRoot, fileName),
      `export default {
  checks: [
    {
      name: "probe",
      run: ({ projectRoot }) => ({
        checkName: "probe",
        findings: ${findings}
      })
    }
  ]
}
`
    )
  }

  async function run(args: readonly string[], cwd = projectRoot) {
    await createDistCheckProgram({
      cwd,
      setExitCode: (exitCode) => exitCodes.push(exitCode)
    }).parseAsync(["node", "distcheck", ...args], { from: "node" })
  }

  it("runs the config in the working directory and leaves the exit code unset on success", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined)

    writeConfig("distcheck.config.mjs", "[]")
    await run([])

    expect(exitCodes).toStrictEqual([])
    expect(logSpy).toHaveBeenCalledWith(
      "[distcheck] INFO Build output checks passed."
    )
  })

  it("resolves the project root from the config file, wherever it runs from", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined)

    writeConfig(
      "distcheck.config.mjs",
      `[{ message: projectRoot, severity: "info" }]`
    )
    await run(
      ["--config", path.join(projectRoot, "distcheck.config.mjs")],
      os.tmpdir()
    )

    expect(exitCodes).toStrictEqual([])
    expect(logSpy).toHaveBeenCalledWith(
      `[distcheck] INFO [probe] ${projectRoot}`
    )
  })

  it("sets a failing exit code when a check reports an error", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined)
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)

    writeConfig(
      "distcheck.config.mjs",
      `[{ message: "leaked", severity: "error" }]`
    )
    await run([])

    expect(exitCodes).toStrictEqual([1])
    expect(errorSpy).toHaveBeenLastCalledWith(
      "[distcheck] ERROR Build output checks failed."
    )
  })

  it("stays green when a check only warns", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined)
    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined)

    writeConfig(
      "distcheck.config.mjs",
      `[{ message: "heads up", severity: "warning" }]`
    )
    await run([])

    expect(exitCodes).toStrictEqual([])
    expect(warnSpy).toHaveBeenCalledWith("[distcheck] WARN [probe] heads up")
  })

  it("sets a failing exit code and says why when there is no config", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)

    await run([])

    expect(exitCodes).toStrictEqual([1])
    expect(errorSpy).toHaveBeenCalledWith(
      `[distcheck] ERROR No config file found in ${projectRoot}. Create distcheck.config.ts or pass --config <path>.`
    )
  })

  it("prints debug logs with --verbose", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined)

    writeConfig("distcheck.config.mjs", "[]")
    await run(["--verbose"])

    expect(logSpy).toHaveBeenCalledWith(
      `[distcheck] DEBUG Using ${path.join(projectRoot, "distcheck.config.mjs")}`
    )
  })
})
