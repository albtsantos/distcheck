import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { SanityLogger } from "../core/logger"
import {
  ClientSecretScanCheck,
  containsSecretName,
  getSecretFingerprint,
  normalizeSecretValue,
  parseSecretFile
} from "./client-secret-scan"

import type { SanityRunContext } from "../core/context"

describe("ClientSecretScanCheck", () => {
  let workspaceRoot: string
  let appRoot: string

  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sanity-client-"))
    appRoot = path.join(workspaceRoot, "apps", "platform")
    fs.mkdirSync(path.join(appRoot, "build", "client", "assets"), {
      recursive: true
    })
  })

  afterEach(() => {
    fs.rmSync(workspaceRoot, { recursive: true, force: true })
  })

  it("blocks secret names and values from secret files unless explicitly allowed", async () => {
    const secretValue = "super-secret-server-value"

    fs.writeFileSync(
      path.join(appRoot, ".dev.vars"),
      [
        "WORKOS_API_KEY=workos-key-that-is-not-leaked",
        `DATABASE_URL=${secretValue}`,
        "STATSIG_CLIENT_API_KEY=public-client-key"
      ].join("\n")
    )
    fs.writeFileSync(
      path.join(appRoot, ".dev.vars.tpl"),
      [
        "WORKOS_API_KEY=op://vault/workos/api-key",
        "DATABASE_URL=op://vault/database/url",
        "STATSIG_CLIENT_API_KEY=op://vault/statsig/client"
      ].join("\n")
    )
    fs.writeFileSync(
      path.join(appRoot, "build", "client", "assets", "entry.js"),
      [
        `const leakedName = "WORKOS_API_KEY";`,
        `const leakedValue = "${secretValue}";`,
        `const publicKey = "STATSIG_CLIENT_API_KEY";`
      ].join("\n")
    )

    const result = await new ClientSecretScanCheck({
      allowedSecretNames: ["STATSIG_CLIENT_API_KEY"],
      directory: "build/client",
      secretFiles: [
        { path: ".dev.vars", scanValues: true },
        { path: ".dev.vars.tpl", scanValues: false }
      ]
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toHaveLength(2)
    expect(result.findings.map((finding) => finding.code)).toStrictEqual([
      "CLIENT_SECRET_NAME_FOUND",
      "CLIENT_SECRET_VALUE_FOUND"
    ])
    expect(JSON.stringify(result)).not.toContain(secretValue)
    expect(JSON.stringify(result)).not.toContain("public-client-key")
  })

  it("reports missing required secret files", async () => {
    const result = await new ClientSecretScanCheck({
      allowedSecretNames: [],
      directory: "build/client",
      secretFiles: [{ path: ".dev.vars.tpl", required: true }]
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([
      expect.objectContaining({
        code: "SECRET_FILE_MISSING",
        severity: "error"
      })
    ])
  })

  it("reports a missing client build output directory", async () => {
    const result = await new ClientSecretScanCheck({
      allowedSecretNames: [],
      directory: "missing/client",
      secretFiles: []
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([
      {
        code: "CLIENT_DIRECTORY_MISSING",
        message:
          "Client build output directory does not exist: missing/client.",
        severity: "error"
      }
    ])
  })

  it("allows secret names by exact name or pattern", async () => {
    fs.writeFileSync(
      path.join(appRoot, ".dev.vars.tpl"),
      ["PUBLIC_ANALYTICS_KEY=", "PUBLIC_EXPERIMENT_FLAG="].join("\n")
    )
    fs.writeFileSync(
      path.join(appRoot, "build", "client", "assets", "entry.js"),
      [
        `const analytics = "PUBLIC_ANALYTICS_KEY";`,
        `const experiment = "PUBLIC_EXPERIMENT_FLAG";`
      ].join("\n")
    )

    const result = await new ClientSecretScanCheck({
      allowedSecretNamePatterns: [/^PUBLIC_EXPERIMENT_/g],
      allowedSecretNames: ["PUBLIC_ANALYTICS_KEY"],
      directory: "build/client",
      secretFiles: [{ path: ".dev.vars.tpl", scanValues: false }]
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([])
  })

  it("does not scan short values or values from name-only files", async () => {
    fs.writeFileSync(path.join(appRoot, ".dev.vars"), "SHORT_SECRET=short\n")
    fs.writeFileSync(
      path.join(appRoot, ".dev.vars.tpl"),
      "TEMPLATE_SECRET=template-secret-value\n"
    )
    fs.writeFileSync(
      path.join(appRoot, "build", "client", "assets", "entry.js"),
      [
        `const short = "short";`,
        `const template = "template-secret-value";`
      ].join("\n")
    )

    const result = await new ClientSecretScanCheck({
      allowedSecretNames: [],
      directory: "build/client",
      secretFiles: [
        { path: ".dev.vars", scanValues: true },
        { path: ".dev.vars.tpl", scanValues: false }
      ]
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([])
  })

  it("respects configured text extensions while scanning client output", async () => {
    fs.writeFileSync(
      path.join(appRoot, ".dev.vars"),
      "DATABASE_URL=postgres-secret-value"
    )
    fs.writeFileSync(
      path.join(appRoot, "build", "client", "assets", "entry.bin"),
      "DATABASE_URL postgres-secret-value"
    )

    const result = await new ClientSecretScanCheck({
      allowedSecretNames: [],
      directory: "build/client",
      secretFiles: [{ path: ".dev.vars", scanValues: true }],
      textExtensions: [".js"]
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([])
  })
})

describe("secret file parsing", () => {
  it("normalizes quoted values", () => {
    expect(normalizeSecretValue(`"quoted value"`)).toBe("quoted value")
    expect(normalizeSecretValue(`'quoted value'`)).toBe("quoted value")
    expect(normalizeSecretValue(`"unterminated`)).toBe(`"unterminated`)
  })

  it("parses dotenv-style assignments", () => {
    expect(
      parseSecretFile(
        ["# comment", "export API_KEY=value", "DATABASE_URL='postgres://db'"].join(
          "\n"
        ),
        "/tmp/.dev.vars",
        true
      )
    ).toStrictEqual([
      {
        filePath: "/tmp/.dev.vars",
        name: "API_KEY",
        scanValue: true,
        value: "value"
      },
      {
        filePath: "/tmp/.dev.vars",
        name: "DATABASE_URL",
        scanValue: true,
        value: "postgres://db"
      }
    ])
  })

  it("ignores blank, comment, and unsupported lines", () => {
    expect(
      parseSecretFile(
        ["", "# comment", "not an assignment", "1_BAD=value"].join("\n"),
        "/tmp/.dev.vars",
        true
      )
    ).toStrictEqual([])
  })

  it("fingerprints secret values without exposing them", () => {
    expect(getSecretFingerprint("super-secret-server-value")).toMatch(
      /^sha256:[a-f0-9]{12}$/
    )
  })

  it("matches secret names as standalone identifiers", () => {
    expect(containsSecretName(`const key = "WORKER_ENV";`, "WORKER_ENV")).toBe(
      true
    )
    expect(containsSecretName("NEXT_PUBLIC_WORKER_ENV", "WORKER_ENV")).toBe(
      false
    )
    expect(containsSecretName("WORKER_ENVIRONMENT", "WORKER_ENV")).toBe(false)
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
