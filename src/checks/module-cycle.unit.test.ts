import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { SanityLogger } from "../core/logger"
import {
  ModuleCycleCheck,
  buildModuleGraph,
  extractStaticModuleSpecifiers,
  findModuleCycles
} from "./module-cycle"

import type { SanityRunContext } from "../core/context"

describe("ModuleCycleCheck", () => {
  let workspaceRoot: string
  let appRoot: string
  let serverDirectory: string

  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sanity-cycles-"))
    appRoot = path.join(workspaceRoot, "apps", "platform")
    serverDirectory = path.join(appRoot, "build", "server")
    fs.mkdirSync(serverDirectory, { recursive: true })
  })

  afterEach(() => {
    fs.rmSync(workspaceRoot, { recursive: true, force: true })
  })

  it("fails when built modules have a static import cycle", async () => {
    fs.writeFileSync(
      path.join(serverDirectory, "a.js"),
      `import { b } from "./b.js"; export const a = b;`
    )
    fs.writeFileSync(
      path.join(serverDirectory, "b.js"),
      `import { a } from "./a.js"; export const b = a;`
    )

    const result = await new ModuleCycleCheck({
      directory: "build/server"
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([
      expect.objectContaining({
        code: "MODULE_CYCLE_FOUND",
        severity: "error"
      })
    ])
    expect(result.findings[0]?.details).toStrictEqual([
      "a.js -> b.js -> a.js"
    ])
  })

  it("passes when built modules are acyclic", async () => {
    fs.writeFileSync(
      path.join(serverDirectory, "a.js"),
      `import { b } from "./b.js"; export const a = b;`
    )
    fs.writeFileSync(path.join(serverDirectory, "b.js"), `export const b = 1;`)

    const result = await new ModuleCycleCheck({
      directory: "build/server"
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([])
  })

  it("detects self-import cycles", async () => {
    fs.writeFileSync(
      path.join(serverDirectory, "self.js"),
      `import "./self.js";`
    )

    const result = await new ModuleCycleCheck({
      directory: "build/server"
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings[0]?.details).toStrictEqual([
      "self.js -> self.js"
    ])
  })

  it("reports a missing server build output directory", async () => {
    const result = await new ModuleCycleCheck({
      directory: "missing/server"
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([
      {
        code: "MODULE_CYCLE_DIRECTORY_MISSING",
        message: "Build output directory does not exist: missing/server.",
        severity: "error"
      }
    ])
  })
})

describe("module graph helpers", () => {
  let directory: string

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), "sanity-graph-"))
  })

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true })
  })

  it("extracts minified static import specifiers", () => {
    expect(
      extractStaticModuleSpecifiers(
        `import{a as b}from"./chunk.js";export{x}from'./x.js';import"./side.js";`
      )
    ).toStrictEqual(["./chunk.js", "./x.js", "./side.js"])
  })

  it("builds a graph from relative static imports", () => {
    fs.writeFileSync(path.join(directory, "a.js"), `import "./b.js";`)
    fs.writeFileSync(path.join(directory, "b.js"), `import "./a.js";`)

    expect(findModuleCycles(buildModuleGraph(directory, [".js"]))).toStrictEqual(
      [["a.js", "b.js", "a.js"]]
    )
  })

  it("resolves extensionless imports and index modules", () => {
    fs.mkdirSync(path.join(directory, "chunk"), { recursive: true })
    fs.writeFileSync(path.join(directory, "a.js"), `import "./chunk";`)
    fs.writeFileSync(path.join(directory, "chunk", "index.js"), `export {};`)

    expect(buildModuleGraph(directory, [".js"]).get("a.js")).toStrictEqual([
      "chunk/index.js"
    ])
  })

  it("resolves extensionless Astro .mjs chunk imports", () => {
    fs.mkdirSync(path.join(directory, "chunks"), { recursive: true })
    fs.writeFileSync(path.join(directory, "entry.mjs"), `import "./chunks/page";`)
    fs.writeFileSync(
      path.join(directory, "chunks", "page.mjs"),
      `export const page = true;`
    )

    expect(buildModuleGraph(directory, [".mjs"]).get("entry.mjs")).toStrictEqual(
      ["chunks/page.mjs"]
    )
  })

  it("ignores external packages and dynamic imports", () => {
    fs.writeFileSync(
      path.join(directory, "a.js"),
      [`import "react";`, `await import("./lazy.js");`].join("\n")
    )
    fs.writeFileSync(path.join(directory, "lazy.js"), `export {};`)

    expect(buildModuleGraph(directory, [".js"]).get("a.js")).toStrictEqual([])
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
