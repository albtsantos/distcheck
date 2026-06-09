import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  STUDIO_CLIENT_SECRET_ALLOWLIST,
  StudioSanityApp
} from "./studio"
import { SanityLogger } from "../core/logger"

import type { SanityRunContext } from "../core/context"

describe("StudioSanityApp", () => {
  let workspaceRoot: string
  let appRoot: string

  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sanity-studio-"))
    appRoot = path.join(workspaceRoot, "apps", "studio")
    fs.mkdirSync(path.join(appRoot, ".open-next", "assets", "_next"), {
      recursive: true
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(workspaceRoot, { recursive: true, force: true })
  })

  it("declares the Studio profile identity and ordered checks", () => {
    const app = new StudioSanityApp()

    expect(app.name).toBe("studio")
    expect(app.relativePath).toBe("apps/studio")
    expect(app.getChecks().map((check) => check.name)).toStrictEqual([
      "client-secret-scan",
      "source-map",
      "build-output-policy"
    ])
  })

  it("passes clean minimal OpenNext public assets", async () => {
    writeSecretTemplate(appRoot)
    fs.writeFileSync(
      path.join(appRoot, ".open-next", "assets", "_next", "entry.js"),
      `console.log("NEXT_PUBLIC_WORKER_ENV");`
    )

    const result = await new StudioSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    expect(result.checkResults.flatMap((check) => check.findings)).toStrictEqual(
      []
    )
  })

  it("allows the public asset URL value in generated public assets", async () => {
    const publicAssetUrl = "https://assets.example.test"

    writeSecretTemplate(appRoot)
    fs.writeFileSync(
      path.join(appRoot, ".env"),
      `APP_ASSETS_URL=${publicAssetUrl}`
    )
    fs.writeFileSync(
      path.join(appRoot, ".open-next", "assets", "_next", "styles.css"),
      `:root { --asset-url: "${publicAssetUrl}"; }`
    )

    const result = await new StudioSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    expect(result.checkResults.flatMap((check) => check.findings)).toStrictEqual(
      []
    )
  })

  it("allows the inlined Datadog RUM browser credentials in public assets", async () => {
    const applicationId = "studio-rum-application-id"
    const clientToken = "studio-rum-client-token"

    writeSecretTemplate(appRoot)
    fs.writeFileSync(
      path.join(appRoot, ".env"),
      [
        `NEXT_PUBLIC_DD_RUM_APPLICATION_ID=${applicationId}`,
        `NEXT_PUBLIC_DD_RUM_CLIENT_TOKEN=${clientToken}`
      ].join("\n")
    )
    fs.writeFileSync(
      path.join(appRoot, ".open-next", "assets", "_next", "entry.js"),
      `init({applicationId:"${applicationId}",clientToken:"${clientToken}"});` +
        `console.log("NEXT_PUBLIC_DD_RUM_APPLICATION_ID","NEXT_PUBLIC_DD_RUM_CLIENT_TOKEN");`
    )

    const result = await new StudioSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    expect(result.checkResults.flatMap((check) => check.findings)).toStrictEqual(
      []
    )
  })

  it("blocks server-only Studio secret names in public assets", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)

    writeSecretTemplate(appRoot)
    fs.writeFileSync(
      path.join(appRoot, ".open-next", "assets", "_next", "entry.js"),
      `console.log("PAYLOAD_SECRET");`
    )

    const result = await new StudioSanityApp().run(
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

  it("blocks server-only Studio secret values in public assets", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)

    const secretValue = "studio-secret-value-that-should-not-ship"

    writeSecretTemplate(appRoot)
    fs.writeFileSync(path.join(appRoot, ".env"), `PAYLOAD_SECRET=${secretValue}`)
    fs.writeFileSync(
      path.join(appRoot, ".open-next", "assets", "_next", "entry.js"),
      `console.log("${secretValue}");`
    )

    const result = await new StudioSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    expect(
      result.checkResults.flatMap((checkResult) => checkResult.findings)
    ).toStrictEqual([
      expect.objectContaining({
        code: "CLIENT_SECRET_VALUE_FOUND",
        severity: "error"
      })
    ])
    expect(JSON.stringify(result)).not.toContain(secretValue)
  })

  it("passes when the generated OpenNext server env file is explicitly ignored", async () => {
    writeSecretTemplate(appRoot)
    writeSanityIgnore(appRoot)
    fs.mkdirSync(
      path.join(
        appRoot,
        ".open-next",
        "server-functions",
        "default",
        "apps",
        "studio"
      ),
      { recursive: true }
    )
    fs.writeFileSync(
      path.join(
        appRoot,
        ".open-next",
        "server-functions",
        "default",
        "apps",
        "studio",
        ".env"
      ),
      ""
    )

    const result = await new StudioSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    expect(result.checkResults.flatMap((check) => check.findings)).toStrictEqual(
      []
    )
  })

  it("errors when OpenNext output contains unlisted env dotfiles", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)

    writeSecretTemplate(appRoot)
    writeSanityIgnore(appRoot)
    fs.writeFileSync(
      path.join(appRoot, ".open-next", "assets", "_next", ".env"),
      ""
    )
    fs.writeFileSync(
      path.join(appRoot, ".open-next", "assets", "_next", ".env.production"),
      ""
    )

    const result = await new StudioSanityApp().run(
      createContext(workspaceRoot, appRoot)
    )

    const findings = result.checkResults.flatMap((check) => check.findings)

    expect(findings).toHaveLength(2)
    expect(findings).toStrictEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "SENSITIVE_DOTFILE_IN_BUILD",
          filePath: path.join(appRoot, ".open-next", "assets", "_next", ".env"),
          severity: "error"
        }),
        expect.objectContaining({
          code: "SENSITIVE_DOTFILE_IN_BUILD",
          filePath: path.join(
            appRoot,
            ".open-next",
            "assets",
            "_next",
            ".env.production"
          ),
          severity: "error"
        })
      ])
    )
  })

  it("documents the client-visible Studio environment allowlist", () => {
    expect(STUDIO_CLIENT_SECRET_ALLOWLIST).toContain("NEXT_PUBLIC_WORKER_ENV")
    expect(STUDIO_CLIENT_SECRET_ALLOWLIST).toContain("APP_ASSETS_URL")
    expect(STUDIO_CLIENT_SECRET_ALLOWLIST).toContain(
      "NEXT_PUBLIC_DD_RUM_APPLICATION_ID"
    )
    expect(STUDIO_CLIENT_SECRET_ALLOWLIST).toContain(
      "NEXT_PUBLIC_DD_RUM_CLIENT_TOKEN"
    )
    expect(STUDIO_CLIENT_SECRET_ALLOWLIST).not.toContain("PAYLOAD_SECRET")
    expect(STUDIO_CLIENT_SECRET_ALLOWLIST).not.toContain("DD_API_KEY")
    expect(STUDIO_CLIENT_SECRET_ALLOWLIST).not.toContain("APP_API_URL")
  })
})

function writeSecretTemplate(appRoot: string) {
  fs.writeFileSync(
    path.join(appRoot, ".env.tpl"),
    [
      "WORKER_ENV=",
      "NEXT_PUBLIC_WORKER_ENV=",
      "DD_API_KEY=",
      "NEXT_PUBLIC_DD_RUM_APPLICATION_ID=",
      "NEXT_PUBLIC_DD_RUM_CLIENT_TOKEN=",
      "FIREWORKS_API_KEY=",
      "MUX_STUDIO_SIGNING_KEY_ID=",
      "MUX_STUDIO_SIGNING_KEY_SECRET=",
      "MUX_TOKEN_ID=",
      "MUX_TOKEN_SECRET=",
      "MUX_WEBHOOK_SIGNING_SECRET=",
      "PAYLOAD_SECRET=",
      "APP_API_URL=",
      "APP_ASSETS_URL=",
      "APP_PLATFORM_URL=",
      "APP_STUDIO_URL=",
      "APP_LINKS_URL=",
      "TURBOPUFFER_API_KEY="
    ].join("\n")
  )
}

function writeSanityIgnore(appRoot: string) {
  fs.writeFileSync(
    path.join(appRoot, ".sanityignore"),
    "server-functions/default/apps/studio/.env\n"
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
