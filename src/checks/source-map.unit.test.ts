import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { SanityLogger } from "../core/logger"
import { SourceMapCheck } from "./source-map"

import type { SanityRunContext } from "../core/context"

describe("SourceMapCheck", () => {
  let workspaceRoot: string
  let appRoot: string

  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sanity-maps-"))
    appRoot = path.join(workspaceRoot, "apps", "platform")
    fs.mkdirSync(path.join(appRoot, "build", "client", "assets"), {
      recursive: true
    })
  })

  afterEach(() => {
    fs.rmSync(workspaceRoot, { recursive: true, force: true })
  })

  it("fails when source map files are present", async () => {
    fs.writeFileSync(
      path.join(appRoot, "build", "client", "assets", "entry.js.map"),
      "{}"
    )

    const result = await new SourceMapCheck({
      directory: "build/client"
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([
      expect.objectContaining({
        code: "SOURCE_MAP_FOUND",
        severity: "error"
      })
    ])
  })

  it("passes when source map files are absent", async () => {
    fs.writeFileSync(
      path.join(appRoot, "build", "client", "assets", "entry.js"),
      "export {}"
    )

    const result = await new SourceMapCheck({
      directory: "build/client"
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([])
  })

  it("reports a missing client build output directory", async () => {
    const result = await new SourceMapCheck({
      directory: "missing/client"
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([
      {
        code: "SOURCE_MAP_DIRECTORY_MISSING",
        message: "Build output directory does not exist: missing/client.",
        severity: "error"
      }
    ])
  })
})

function createContext(
  workspaceRoot: string,
  appRoot: string
): SanityRunContext {
  return {
    appRoot,
    logger: new SanityLogger({ level: "error" }),
    workspaceRoot
  }
}
