import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { DistLogger } from "../core/logger"
import {
  ModuleCycleCheck,
  buildModuleGraph,
  extractStaticModuleSpecifiers,
  findModuleCycles
} from "./module-cycle"

import type { DistRunContext } from "../core/context"

describe("ModuleCycleCheck", () => {
  let projectRoot: string
  let serverDirectory: string

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), "distcheck-cycles-"))
    serverDirectory = path.join(projectRoot, "build", "server")
    fs.mkdirSync(serverDirectory, { recursive: true })
  })

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true })
  })

  it("fails when built modules have a static import cycle", () => {
    fs.writeFileSync(
      path.join(serverDirectory, "a.js"),
      `import { b } from "./b.js"; export const a = b;`
    )
    fs.writeFileSync(
      path.join(serverDirectory, "b.js"),
      `import { a } from "./a.js"; export const b = a;`
    )

    const result = new ModuleCycleCheck({
      directory: "build/server"
    }).run(createContext(projectRoot))

    expect(result.findings).toStrictEqual([
      expect.objectContaining({
        code: "MODULE_CYCLE_FOUND",
        severity: "error"
      })
    ])
    expect(result.findings[0]?.details).toStrictEqual(["a.js -> b.js -> a.js"])
  })

  it("passes when built modules are acyclic", () => {
    fs.writeFileSync(
      path.join(serverDirectory, "a.js"),
      `import { b } from "./b.js"; export const a = b;`
    )
    fs.writeFileSync(path.join(serverDirectory, "b.js"), `export const b = 1;`)

    const result = new ModuleCycleCheck({
      directory: "build/server"
    }).run(createContext(projectRoot))

    expect(result.findings).toStrictEqual([])
  })

  it("detects self-import cycles", () => {
    fs.writeFileSync(
      path.join(serverDirectory, "self.js"),
      `import "./self.js";`
    )

    const result = new ModuleCycleCheck({
      directory: "build/server"
    }).run(createContext(projectRoot))

    expect(result.findings[0]?.details).toStrictEqual(["self.js -> self.js"])
  })

  it("reports one finding per separate cycle, with a readable path", () => {
    fs.writeFileSync(path.join(serverDirectory, "a.js"), `import "./b.js";`)
    fs.writeFileSync(path.join(serverDirectory, "b.js"), `import "./c.js";`)
    fs.writeFileSync(path.join(serverDirectory, "c.js"), `import "./a.js";`)
    fs.writeFileSync(path.join(serverDirectory, "x.js"), `import "./y.js";`)
    fs.writeFileSync(path.join(serverDirectory, "y.js"), `import "./x.js";`)
    fs.writeFileSync(path.join(serverDirectory, "entry.js"), `import "./a.js";`)

    const result = new ModuleCycleCheck({
      directory: "build/server"
    }).run(createContext(projectRoot))

    expect(result.findings.map((finding) => finding.details)).toStrictEqual([
      ["a.js -> b.js -> c.js -> a.js"],
      ["x.js -> y.js -> x.js"]
    ])
  })

  it("only follows the configured extensions", () => {
    fs.writeFileSync(path.join(serverDirectory, "a.mjs"), `import "./b.mjs";`)
    fs.writeFileSync(path.join(serverDirectory, "b.mjs"), `import "./a.mjs";`)

    expect(
      new ModuleCycleCheck({ directory: "build/server" }).run(
        createContext(projectRoot)
      ).findings
    ).toStrictEqual([])
    expect(
      new ModuleCycleCheck({
        directory: "build/server",
        extensions: [".mjs"]
      }).run(createContext(projectRoot)).findings
    ).toHaveLength(1)
  })

  it("refuses an extension without its leading dot", () => {
    expect(
      () =>
        new ModuleCycleCheck({ directory: "build/server", extensions: ["js"] })
    ).toThrow(/Invalid module-cycle options/)
  })

  it("reports a missing server build output directory", () => {
    const result = new ModuleCycleCheck({
      directory: "missing/server"
    }).run(createContext(projectRoot))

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
    directory = fs.mkdtempSync(path.join(os.tmpdir(), "distcheck-graph-"))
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

    expect(
      findModuleCycles(buildModuleGraph(directory, [".js"]))
    ).toStrictEqual([["a.js", "b.js", "a.js"]])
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
    fs.writeFileSync(
      path.join(directory, "entry.mjs"),
      `import "./chunks/page";`
    )
    fs.writeFileSync(
      path.join(directory, "chunks", "page.mjs"),
      `export const page = true;`
    )

    expect(
      buildModuleGraph(directory, [".mjs"]).get("entry.mjs")
    ).toStrictEqual(["chunks/page.mjs"])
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

function createContext(projectRoot: string): DistRunContext {
  return {
    logger: new DistLogger({ level: "error" }),
    projectRoot
  }
}
