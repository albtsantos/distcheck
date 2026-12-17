import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { DistLogger } from "../core/logger"
import { SourceMapCheck } from "./source-map"

import type { DistRunContext } from "../core/context"
import type { SourceMapCheckInput } from "./source-map"

describe("SourceMapCheck", () => {
  let projectRoot: string
  let assetsDirectory: string

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), "distcheck-maps-"))
    assetsDirectory = path.join(projectRoot, "build", "client", "assets")
    fs.mkdirSync(assetsDirectory, { recursive: true })
  })

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true })
  })

  it("fails when source map files are present", () => {
    fs.writeFileSync(path.join(assetsDirectory, "entry.js.map"), "{}")

    const result = new SourceMapCheck({
      directory: "build/client"
    }).run(createContext(projectRoot))

    expect(result.findings).toStrictEqual([
      {
        code: "SOURCE_MAP_FOUND",
        filePath: path.join(assetsDirectory, "entry.js.map"),
        message: "Source map file found in build/client.",
        severity: "error"
      }
    ])
  })

  it("fails when a bundle embeds its source map", () => {
    fs.writeFileSync(
      path.join(assetsDirectory, "entry.js"),
      [
        "export {}",
        "//# sourceMappingURL=data:application/json;base64,e30="
      ].join("\n")
    )
    fs.writeFileSync(
      path.join(assetsDirectory, "style.css"),
      "body{}/*# sourceMappingURL=data:application/json;base64,e30= */"
    )

    const result = new SourceMapCheck({
      directory: "build/client"
    }).run(createContext(projectRoot))

    expect(
      result.findings.map((finding) => [finding.code, finding.filePath])
    ).toStrictEqual([
      ["SOURCE_MAP_INLINE_FOUND", path.join(assetsDirectory, "entry.js")],
      ["SOURCE_MAP_INLINE_FOUND", path.join(assetsDirectory, "style.css")]
    ])
  })

  it("passes when no map is shipped, even if a bundle still names one", () => {
    fs.writeFileSync(
      path.join(assetsDirectory, "entry.js"),
      ["export {}", "//# sourceMappingURL=entry.js.map"].join("\n")
    )

    const result = new SourceMapCheck({
      directory: "build/client"
    }).run(createContext(projectRoot))

    expect(result.findings).toStrictEqual([])
  })

  it("reports a missing build output directory", () => {
    const result = new SourceMapCheck({
      directory: "missing/client"
    }).run(createContext(projectRoot))

    expect(result.findings).toStrictEqual([
      {
        code: "SOURCE_MAP_DIRECTORY_MISSING",
        message: "Build output directory does not exist: missing/client.",
        severity: "error"
      }
    ])
  })

  it("refuses options it does not know", () => {
    expect(
      () =>
        new SourceMapCheck({
          directory: "build/client",
          dir: "build/client"
        } as unknown as SourceMapCheckInput)
    ).toThrow(/Invalid source-map options/)
  })
})

function createContext(projectRoot: string): DistRunContext {
  return {
    logger: new DistLogger({ level: "error" }),
    projectRoot
  }
}
