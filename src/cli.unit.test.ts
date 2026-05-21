import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createSanityProgram } from "./cli"

describe("sanity CLI", () => {
  let workspaceRoot: string

  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sanity-cli-"))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(workspaceRoot, { recursive: true, force: true })
  })

  it("runs a registered app and leaves the exit code unset on success", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined)
    const exitCodes: number[] = []
    const appRoot = createCleanPlatformApp(workspaceRoot)

    await createSanityProgram({
      cwd: workspaceRoot,
      setExitCode: (exitCode) => exitCodes.push(exitCode)
    }).parseAsync(
      [
        "node",
        "deploy-sanity",
        "platform",
        "--workspace-root",
        workspaceRoot,
        "--app-root",
        appRoot
      ],
      { from: "node" }
    )

    expect(exitCodes).toStrictEqual([])
    expect(logSpy).toHaveBeenCalledWith("[sanity] INFO platform sanity passed.")
  })

  it("sets a failing exit code for unknown apps", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)
    const exitCodes: number[] = []

    await createSanityProgram({
      cwd: workspaceRoot,
      setExitCode: (exitCode) => exitCodes.push(exitCode)
    }).parseAsync(["node", "deploy-sanity", "unknown"], { from: "node" })

    expect(exitCodes).toStrictEqual([1])
    expect(errorSpy).toHaveBeenCalledWith(
      '[sanity] ERROR Unknown sanity app "unknown". Available apps: platform, content, studio.'
    )
  })
})

function createCleanPlatformApp(workspaceRoot: string): string {
  const appRoot = path.join(workspaceRoot, "apps", "platform")

  fs.mkdirSync(path.join(appRoot, "build", "client", "assets"), {
    recursive: true
  })
  fs.mkdirSync(path.join(appRoot, "build", "server"), { recursive: true })
  fs.writeFileSync(path.join(appRoot, ".dev.vars.tpl"), "WORKOS_API_KEY=\n")
  fs.writeFileSync(
    path.join(appRoot, "build", "client", "assets", "entry.js"),
    "export const client = true;"
  )
  fs.writeFileSync(
    path.join(appRoot, "build", "server", "index.js"),
    "export const worker = true;"
  )

  return appRoot
}
