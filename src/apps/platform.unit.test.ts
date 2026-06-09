import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  PLATFORM_CLIENT_SECRET_ALLOWLIST,
  PlatformSanityApp
} from "./platform"
import { SanityLogger } from "../core/logger"

import type { SanityRunContext } from "../core/context"

describe("PlatformSanityApp", () => {
  let workspaceRoot: string
  let appRoot: string

  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sanity-platform-"))
    appRoot = path.join(workspaceRoot, "apps", "platform")
    fs.mkdirSync(path.join(appRoot, "build", "client", "assets"), {
      recursive: true
    })
    fs.mkdirSync(path.join(appRoot, "build", "server"), { recursive: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(workspaceRoot, { recursive: true, force: true })
  })

  it("declares the platform profile identity and ordered checks", () => {
    const app = new PlatformSanityApp()

    expect(app.name).toBe("platform")
    expect(app.relativePath).toBe("apps/platform")
    expect(app.getChecks().map((check) => check.name)).toStrictEqual([
      "client-secret-scan",
      "source-map",
      "module-cycle",
      "build-output-policy"
    ])
  })

  it("passes a clean minimal platform build output", async () => {
    fs.writeFileSync(path.join(appRoot, ".dev.vars.tpl"), "WORKOS_API_KEY=\n")
    fs.writeFileSync(
      path.join(appRoot, "build", "client", "assets", "entry.js"),
      "export const client = true;"
    )
    fs.writeFileSync(
      path.join(appRoot, "build", "server", "index.js"),
      "export const worker = true;"
    )

    const result = await new PlatformSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    expect(result.checkResults.flatMap((check) => check.findings)).toStrictEqual(
      []
    )
  })

  it("blocks non-allowlisted secret names by default", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)

    fs.writeFileSync(path.join(appRoot, ".dev.vars.tpl"), "WORKOS_API_KEY=\n")
    fs.writeFileSync(
      path.join(appRoot, "build", "client", "assets", "entry.js"),
      `console.log("WORKOS_API_KEY");`
    )
    fs.writeFileSync(
      path.join(appRoot, "build", "server", "index.js"),
      "export const worker = true;"
    )

    const result = await new PlatformSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    expect(
      result.checkResults.flatMap((checkResult) => checkResult.findings)
    ).toStrictEqual([
      expect.objectContaining({
        code: "CLIENT_SECRET_NAME_FOUND",
        severity: "error"
      })
    ])
  })

  it("passes when sensitive client asset paths are listed in the asset ignore file", async () => {
    fs.writeFileSync(path.join(appRoot, ".dev.vars.tpl"), "WORKOS_API_KEY=\n")
    fs.writeFileSync(
      path.join(appRoot, "build", "client", "assets", "entry.js"),
      "export const client = true;"
    )
    fs.writeFileSync(
      path.join(appRoot, "build", "client", ".assetsignore"),
      [".dev.vars", ".env.local", "wrangler.json"].join("\n")
    )
    fs.writeFileSync(path.join(appRoot, "build", "client", ".dev.vars"), "")
    fs.writeFileSync(path.join(appRoot, "build", "client", ".env.local"), "")
    fs.writeFileSync(path.join(appRoot, "build", "client", "wrangler.json"), "")
    fs.writeFileSync(
      path.join(appRoot, "build", "server", "index.js"),
      "export const worker = true;"
    )

    const result = await new PlatformSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    expect(result.checkResults.flatMap((check) => check.findings)).toStrictEqual(
      []
    )
  })

  it("fails when a sensitive client asset path is not listed in the asset ignore file", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)

    fs.writeFileSync(path.join(appRoot, ".dev.vars.tpl"), "WORKOS_API_KEY=\n")
    fs.writeFileSync(
      path.join(appRoot, "build", "client", "assets", "entry.js"),
      "export const client = true;"
    )
    fs.writeFileSync(
      path.join(appRoot, "build", "client", ".assetsignore"),
      "wrangler.json\n"
    )
    fs.writeFileSync(path.join(appRoot, "build", "client", ".dev.vars"), "")
    fs.writeFileSync(path.join(appRoot, "build", "client", ".env.local"), "")
    fs.writeFileSync(
      path.join(appRoot, "build", "server", "index.js"),
      "export const worker = true;"
    )

    const result = await new PlatformSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    const findings = result.checkResults.flatMap((check) => check.findings)

    expect(findings).toHaveLength(2)
    expect(findings).toStrictEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
          filePath: path.join(appRoot, "build", "client", ".dev.vars"),
          severity: "error"
        }),
        expect.objectContaining({
          code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
          filePath: path.join(appRoot, "build", "client", ".env.local"),
          severity: "error"
        })
      ])
    )
  })

  it("documents the client-visible platform environment allowlist", () => {
    expect(PLATFORM_CLIENT_SECRET_ALLOWLIST).toContain("APP_API_URL")
    expect(PLATFORM_CLIENT_SECRET_ALLOWLIST).toContain("STATSIG_CLIENT_API_KEY")
    expect(PLATFORM_CLIENT_SECRET_ALLOWLIST).not.toContain("WORKOS_API_KEY")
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
