import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  CONTENT_CLIENT_SECRET_ALLOWLIST,
  ContentSanityApp
} from "./content"
import { SanityLogger } from "../core/logger"

import type { SanityRunContext } from "../core/context"

describe("ContentSanityApp", () => {
  let workspaceRoot: string
  let appRoot: string

  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sanity-content-"))
    appRoot = path.join(workspaceRoot, "apps", "content")
    fs.mkdirSync(path.join(appRoot, "dist", "client", "gateway", "_astro"), {
      recursive: true
    })
    fs.mkdirSync(path.join(appRoot, "dist", "server", "chunks"), {
      recursive: true
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(workspaceRoot, { recursive: true, force: true })
  })

  it("declares the content profile identity and ordered checks", () => {
    const app = new ContentSanityApp()

    expect(app.name).toBe("content")
    expect(app.relativePath).toBe("apps/content")
    expect(app.getChecks().map((check) => check.name)).toStrictEqual([
      "client-secret-scan",
      "source-map",
      "module-cycle",
      "build-output-policy"
    ])
  })

  it("passes a clean minimal Astro build output", async () => {
    writeSecretTemplate(appRoot)
    fs.writeFileSync(
      path.join(appRoot, "dist", "client", "gateway", "_astro", "entry.js"),
      `console.log("APP_ASSETS_URL");`
    )
    fs.writeFileSync(
      path.join(appRoot, "dist", "server", "entry.mjs"),
      `import "./chunks/page.mjs"; export default {};`
    )
    fs.writeFileSync(
      path.join(appRoot, "dist", "server", "chunks", "page.mjs"),
      "export const page = true;"
    )

    const result = await new ContentSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    expect(result.checkResults.flatMap((check) => check.findings)).toStrictEqual(
      []
    )
  })

  it("blocks server-only content secret names in client assets", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)

    writeSecretTemplate(appRoot)
    fs.writeFileSync(
      path.join(appRoot, "dist", "client", "gateway", "_astro", "entry.js"),
      `console.log("APP_STUDIO_CONTENT_SERVER_API_KEY");`
    )
    fs.writeFileSync(
      path.join(appRoot, "dist", "server", "entry.mjs"),
      "export default {};"
    )

    const result = await new ContentSanityApp().run(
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

  it("passes when sensitive Astro deploy asset paths are listed in the asset ignore file", async () => {
    writeSecretTemplate(appRoot)
    fs.writeFileSync(
      path.join(appRoot, "dist", "server", "entry.mjs"),
      "export default {};"
    )
    fs.writeFileSync(path.join(appRoot, "dist", "client", ".dev.vars"), "")
    fs.writeFileSync(
      path.join(appRoot, "dist", "client", ".dev.vars.local"),
      ""
    )
    fs.writeFileSync(path.join(appRoot, "dist", "client", ".env"), "")
    fs.writeFileSync(
      path.join(appRoot, "dist", "client", ".env.production"),
      ""
    )
    fs.writeFileSync(path.join(appRoot, "dist", "client", "wrangler.json"), "")
    fs.writeFileSync(
      path.join(appRoot, "dist", "client", ".assetsignore"),
      [
        ".dev.vars",
        ".dev.vars.local",
        ".env",
        ".env.production",
        "wrangler.json"
      ].join("\n")
    )

    const result = await new ContentSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    expect(result.checkResults.flatMap((check) => check.findings)).toStrictEqual(
      []
    )
  })

  it("fails when sensitive Astro deploy asset paths are not listed in the asset ignore file", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)

    writeSecretTemplate(appRoot)
    fs.writeFileSync(
      path.join(appRoot, "dist", "server", "entry.mjs"),
      "export default {};"
    )
    fs.writeFileSync(path.join(appRoot, "dist", "client", ".dev.vars"), "")
    fs.writeFileSync(
      path.join(appRoot, "dist", "client", ".dev.vars.local"),
      ""
    )
    fs.writeFileSync(path.join(appRoot, "dist", "client", ".env"), "")
    fs.writeFileSync(
      path.join(appRoot, "dist", "client", ".env.production"),
      ""
    )
    fs.writeFileSync(
      path.join(appRoot, "dist", "client", ".assetsignore"),
      "wrangler.json\n"
    )

    const result = await new ContentSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    const findings = result.checkResults.flatMap((check) => check.findings)

    expect(findings).toHaveLength(4)
    expect(findings).toStrictEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
          filePath: path.join(appRoot, "dist", "client", ".dev.vars"),
          severity: "error"
        }),
        expect.objectContaining({
          code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
          filePath: path.join(appRoot, "dist", "client", ".dev.vars.local"),
          severity: "error"
        }),
        expect.objectContaining({
          code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
          filePath: path.join(appRoot, "dist", "client", ".env"),
          severity: "error"
        }),
        expect.objectContaining({
          code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
          filePath: path.join(appRoot, "dist", "client", ".env.production"),
          severity: "error"
        })
      ])
    )
  })

  it("documents the client-visible content environment allowlist", () => {
    expect(CONTENT_CLIENT_SECRET_ALLOWLIST).toContain("APP_ASSETS_URL")
    expect(CONTENT_CLIENT_SECRET_ALLOWLIST).not.toContain(
      "APP_STUDIO_CONTENT_SERVER_API_KEY"
    )
    expect(CONTENT_CLIENT_SECRET_ALLOWLIST).not.toContain("DD_API_KEY")
  })
})

function writeSecretTemplate(appRoot: string) {
  fs.writeFileSync(
    path.join(appRoot, ".dev.vars.tpl"),
    [
      "WORKER_ENV=",
      "DD_API_KEY=",
      "APP_ASSETS_URL=",
      "APP_PLATFORM_URL=",
      "APP_STUDIO_CONTENT_SERVER_API_KEY=",
      "APP_STUDIO_URL="
    ].join("\n")
  )
}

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
