import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { DistCheckConfigError } from "../core/errors"
import { DistLogger } from "../core/logger"
import {
  ClientSecretScanCheck,
  containsSecretName,
  containsSecretValue,
  getSecretFingerprint,
  parseSecretFile
} from "./client-secret-scan"

import type { DistRunContext } from "../core/context"
import type { ClientSecretScanCheckInput } from "./client-secret-scan"

describe("ClientSecretScanCheck", () => {
  let projectRoot: string

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), "distcheck-client-"))
    fs.mkdirSync(path.join(projectRoot, "build", "client", "assets"), {
      recursive: true
    })
  })

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true })
  })

  function writeProjectFile(relativePath: string, lines: readonly string[]) {
    fs.writeFileSync(path.join(projectRoot, relativePath), lines.join("\n"))
  }

  it("blocks secret names and values from secret files unless explicitly allowed", () => {
    const secretValue = "super-secret-server-value"

    writeProjectFile(".dev.vars", [
      "PAYMENTS_API_KEY=payments-key-that-is-not-leaked",
      `DATABASE_URL=${secretValue}`,
      "ANALYTICS_CLIENT_KEY=public-client-key"
    ])
    writeProjectFile(".dev.vars.tpl", [
      "PAYMENTS_API_KEY=<set-in-secret-store>",
      "DATABASE_URL=<set-in-secret-store>",
      "ANALYTICS_CLIENT_KEY=<set-in-secret-store>"
    ])
    writeProjectFile("build/client/assets/entry.js", [
      `const leakedName = "PAYMENTS_API_KEY";`,
      `const leakedValue = "${secretValue}";`,
      `const publicKey = "ANALYTICS_CLIENT_KEY";`,
      `const publicValue = "public-client-key";`
    ])

    const result = new ClientSecretScanCheck({
      allowedSecretNames: ["ANALYTICS_CLIENT_KEY"],
      directory: "build/client",
      secretFiles: [
        { path: ".dev.vars" },
        { path: ".dev.vars.tpl", scanValues: false }
      ]
    }).run(createContext(projectRoot))

    expect(result.findings).toStrictEqual([
      {
        code: "CLIENT_SECRET_NAME_FOUND",
        details: ["Secret definition: .dev.vars"],
        filePath: path.join(projectRoot, "build/client/assets/entry.js"),
        message:
          "Client bundle references blocked secret name PAYMENTS_API_KEY.",
        severity: "error"
      },
      {
        code: "CLIENT_SECRET_VALUE_FOUND",
        details: [expect.stringMatching(/^Secret fingerprint: sha256:/)],
        filePath: path.join(projectRoot, "build/client/assets/entry.js"),
        message:
          "Client bundle contains the value for blocked secret DATABASE_URL.",
        severity: "error"
      }
    ])
    expect(JSON.stringify(result)).not.toContain(secretValue)
    expect(JSON.stringify(result)).not.toContain("public-client-key")
  })

  it("reports a leak once per file even when several secret files declare the name", () => {
    writeProjectFile(".dev.vars", ["DATABASE_URL=postgres-secret-value"])
    writeProjectFile(".dev.vars.tpl", ["DATABASE_URL=<set-in-secret-store>"])
    writeProjectFile("build/client/assets/a.js", [`use("DATABASE_URL")`])
    writeProjectFile("build/client/assets/b.js", [`use("DATABASE_URL")`])

    const result = new ClientSecretScanCheck({
      allowedSecretNames: [],
      directory: "build/client",
      secretFiles: [
        { path: ".dev.vars" },
        { path: ".dev.vars.tpl", scanValues: false }
      ]
    }).run(createContext(projectRoot))

    expect(
      result.findings.map((finding) => [finding.code, finding.filePath])
    ).toStrictEqual([
      [
        "CLIENT_SECRET_NAME_FOUND",
        path.join(projectRoot, "build/client/assets/a.js")
      ],
      [
        "CLIENT_SECRET_NAME_FOUND",
        path.join(projectRoot, "build/client/assets/b.js")
      ]
    ])
  })

  it("finds a quoted value followed by a comment", () => {
    writeProjectFile(".dev.vars", [
      `SESSION_SECRET="quoted-session-secret" # rotate quarterly`,
      "API_TOKEN=bare-api-token-value # issued by ops"
    ])
    writeProjectFile("build/client/assets/entry.js", [
      `const a = "quoted-session-secret";`,
      `const b = "bare-api-token-value";`
    ])

    const result = new ClientSecretScanCheck({
      allowedSecretNames: [],
      directory: "build/client",
      secretFiles: [{ path: ".dev.vars" }]
    }).run(createContext(projectRoot))

    expect(result.findings.map((finding) => finding.message)).toStrictEqual([
      "Client bundle contains the value for blocked secret SESSION_SECRET.",
      "Client bundle contains the value for blocked secret API_TOKEN."
    ])
  })

  it("finds a multi-line value a bundler wrote as an escaped string literal", () => {
    const signingKey = [
      "first-line-of-an-invented-signing-key",
      "second-line-of-an-invented-signing-key",
      "third-line-of-an-invented-signing-key"
    ]

    writeProjectFile(".dev.vars", [
      `SIGNING_KEY="${signingKey.join("\n")}"`,
      `WEBHOOK_KEY="${signingKey.join("\\n")}"`
    ])
    writeProjectFile("build/client/assets/entry.js", [
      `const key = ${JSON.stringify(signingKey.join("\n"))};`
    ])

    const result = new ClientSecretScanCheck({
      allowedSecretNames: [],
      directory: "build/client",
      secretFiles: [{ path: ".dev.vars" }]
    }).run(createContext(projectRoot))

    expect(result.findings.map((finding) => finding.message)).toStrictEqual([
      "Client bundle contains the value for blocked secret SIGNING_KEY.",
      "Client bundle contains the value for blocked secret WEBHOOK_KEY."
    ])
    expect(JSON.stringify(result)).not.toContain(
      "second-line-of-an-invented-signing-key"
    )
  })

  it("reports missing required secret files", () => {
    const result = new ClientSecretScanCheck({
      allowedSecretNames: [],
      directory: "build/client",
      secretFiles: [{ path: ".dev.vars.tpl", required: true }]
    }).run(createContext(projectRoot))

    expect(result.findings).toStrictEqual([
      {
        code: "SECRET_FILE_MISSING",
        filePath: path.join(projectRoot, ".dev.vars.tpl"),
        message: "Required secret file is missing.",
        severity: "error"
      }
    ])
  })

  it("warns when no secret names could be read instead of passing an empty scan", () => {
    writeProjectFile(".dev.vars.tpl", ["# no assignments yet"])

    const result = new ClientSecretScanCheck({
      allowedSecretNames: [],
      directory: "build/client",
      secretFiles: [{ path: ".dev.vars" }, { path: ".dev.vars.tpl" }]
    }).run(createContext(projectRoot))

    expect(result.findings).toStrictEqual([
      {
        code: "CLIENT_SECRET_NAMES_MISSING",
        message:
          "No secret names were read from the configured secret files, so nothing was scanned.",
        severity: "warning"
      }
    ])
  })

  it("reports a missing client build output directory", () => {
    const result = new ClientSecretScanCheck({
      allowedSecretNames: [],
      directory: "missing/client",
      secretFiles: [{ path: ".dev.vars" }]
    }).run(createContext(projectRoot))

    expect(result.findings).toStrictEqual([
      {
        code: "CLIENT_DIRECTORY_MISSING",
        message:
          "Client build output directory does not exist: missing/client.",
        severity: "error"
      }
    ])
  })

  it("allows secret names by exact name or pattern", () => {
    writeProjectFile(".dev.vars.tpl", [
      "PUBLIC_ANALYTICS_KEY=",
      "PUBLIC_EXPERIMENT_FLAG=",
      "PUBLIC_EXPERIMENT_BUCKET="
    ])
    writeProjectFile("build/client/assets/entry.js", [
      `const analytics = "PUBLIC_ANALYTICS_KEY";`,
      `const experiment = "PUBLIC_EXPERIMENT_FLAG";`,
      `const bucket = "PUBLIC_EXPERIMENT_BUCKET";`
    ])

    const result = new ClientSecretScanCheck({
      allowedSecretNamePatterns: [/^PUBLIC_EXPERIMENT_/g],
      allowedSecretNames: ["PUBLIC_ANALYTICS_KEY"],
      directory: "build/client",
      secretFiles: [{ path: ".dev.vars.tpl", scanValues: false }]
    }).run(createContext(projectRoot))

    expect(result.findings).toStrictEqual([])
  })

  it("does not scan short values or values from name-only files", () => {
    writeProjectFile(".dev.vars", ["SHORT_SECRET=short"])
    writeProjectFile(".dev.vars.tpl", ["TEMPLATE_SECRET=template-secret-value"])
    writeProjectFile("build/client/assets/entry.js", [
      `const short = "short";`,
      `const template = "template-secret-value";`
    ])

    const result = new ClientSecretScanCheck({
      allowedSecretNames: [],
      directory: "build/client",
      secretFiles: [
        { path: ".dev.vars" },
        { path: ".dev.vars.tpl", scanValues: false }
      ]
    }).run(createContext(projectRoot))

    expect(result.findings).toStrictEqual([])
  })

  it("scans values down to a configured minimum length", () => {
    writeProjectFile(".dev.vars", ["SHORT_SECRET=short"])
    writeProjectFile("build/client/assets/entry.js", [`const s = "short";`])

    const result = new ClientSecretScanCheck({
      allowedSecretNames: [],
      directory: "build/client",
      minimumSecretLength: 5,
      secretFiles: [{ path: ".dev.vars" }]
    }).run(createContext(projectRoot))

    expect(result.findings.map((finding) => finding.code)).toStrictEqual([
      "CLIENT_SECRET_VALUE_FOUND"
    ])
  })

  it("respects configured text extensions while scanning client output", () => {
    writeProjectFile(".dev.vars", ["DATABASE_URL=postgres-secret-value"])
    writeProjectFile("build/client/assets/entry.bin", [
      "DATABASE_URL postgres-secret-value"
    ])

    const createCheck = (textExtensions?: string[]) =>
      new ClientSecretScanCheck({
        allowedSecretNames: [],
        directory: "build/client",
        secretFiles: [{ path: ".dev.vars" }],
        textExtensions
      })

    expect(
      createCheck([".js"]).run(createContext(projectRoot)).findings
    ).toStrictEqual([])
    expect(
      createCheck().run(createContext(projectRoot)).findings
    ).toStrictEqual([])
    expect(
      createCheck([".bin"]).run(createContext(projectRoot)).findings
    ).toHaveLength(2)
  })

  it("refuses options it does not know, so a typo cannot disable a guard", () => {
    const createCheck = () =>
      new ClientSecretScanCheck({
        allowedSecretNames: [],
        directory: "build/client",
        secretFiles: [{ path: ".dev.vars.tpl", require: true }]
      } as unknown as ClientSecretScanCheckInput)

    expect(createCheck).toThrow(DistCheckConfigError)
    expect(createCheck).toThrow(/Invalid client-secret-scan options/)
    expect(createCheck).toThrow(/"require"/)
  })

  it("refuses a scan that declares no secret files", () => {
    expect(
      () =>
        new ClientSecretScanCheck({
          allowedSecretNames: [],
          directory: "build/client",
          secretFiles: []
        })
    ).toThrow(/declare at least one secret file/)
  })
})

describe("secret file parsing", () => {
  const filePath = "/project/.dev.vars"

  function parseValues(lines: readonly string[]): Record<string, string> {
    return Object.fromEntries(
      parseSecretFile(lines.join("\n"), filePath, true).map(
        ({ name, value }) => [name, value]
      )
    )
  }

  it("parses dotenv-style assignments", () => {
    expect(
      parseSecretFile(
        [
          "# comment",
          "export API_KEY=value",
          "DATABASE_URL='postgres://db'"
        ].join("\n"),
        filePath,
        true
      )
    ).toStrictEqual([
      { filePath, name: "API_KEY", scanValue: true, value: "value" },
      {
        filePath,
        name: "DATABASE_URL",
        scanValue: true,
        value: "postgres://db"
      }
    ])
  })

  it("reads quoted values without their quotes", () => {
    expect(
      parseValues([
        `DOUBLE="double quoted"`,
        `SINGLE='single quoted'`,
        "BACKTICK=`backtick quoted`",
        `SPACED =   "spaced out"   `,
        `HASHED="kept # inside quotes"`
      ])
    ).toStrictEqual({
      BACKTICK: "backtick quoted",
      DOUBLE: "double quoted",
      HASHED: "kept # inside quotes",
      SINGLE: "single quoted",
      SPACED: "spaced out"
    })
  })

  it("drops trailing comments and surrounding whitespace", () => {
    expect(
      parseValues([
        "BARE=bare value   # trailing comment",
        `QUOTED="quoted value" # trailing comment`,
        "EMPTY=",
        "EMPTY_COMMENTED= # nothing here",
        "URL=https://example.com/path?query=1"
      ])
    ).toStrictEqual({
      BARE: "bare value",
      EMPTY: "",
      EMPTY_COMMENTED: "",
      QUOTED: "quoted value",
      URL: "https://example.com/path?query=1"
    })
  })

  it("reads multi-line and escaped-newline values as the same text", () => {
    expect(
      parseValues([
        `MULTI_LINE="first`,
        `second"`,
        `ESCAPED="first\\nsecond"`,
        `LITERAL='first\\nsecond'`,
        "AFTER=still parsed"
      ])
    ).toStrictEqual({
      AFTER: "still parsed",
      ESCAPED: "first\nsecond",
      LITERAL: "first\\nsecond",
      MULTI_LINE: "first\nsecond"
    })
  })

  it("keeps an escaped quote inside a double-quoted value", () => {
    expect(parseValues([`JSON_BLOB="{\\"key\\": \\"value\\"}"`])).toStrictEqual(
      {
        JSON_BLOB: `{\\"key\\": \\"value\\"}`
      }
    )
  })

  it("reads an unterminated quote as a bare value and keeps parsing", () => {
    expect(
      parseValues([`BROKEN="unterminated`, "NEXT=next value"])
    ).toStrictEqual({
      BROKEN: `"unterminated`,
      NEXT: "next value"
    })
  })

  it("handles Windows line endings", () => {
    expect(
      parseSecretFile('FIRST=one\r\nSECOND="two"\r\n', filePath, false)
    ).toStrictEqual([
      { filePath, name: "FIRST", scanValue: false, value: "one" },
      { filePath, name: "SECOND", scanValue: false, value: "two" }
    ])
  })

  it("ignores blank, comment, and unsupported lines", () => {
    expect(
      parseSecretFile(
        [
          "",
          "# comment",
          "# COMMENTED_OUT=value",
          "not an assignment",
          "1_BAD=value",
          "BAD-NAME=value"
        ].join("\n"),
        filePath,
        true
      )
    ).toStrictEqual([])
  })
})

describe("secret matching", () => {
  it("fingerprints secret values without exposing them", () => {
    expect(getSecretFingerprint("super-secret-server-value")).toMatch(
      /^sha256:[a-f0-9]{12}$/
    )
    expect(getSecretFingerprint("super-secret-server-value")).toBe(
      getSecretFingerprint("super-secret-server-value")
    )
    expect(getSecretFingerprint("super-secret-server-value")).not.toBe(
      getSecretFingerprint("another-secret-server-value")
    )
  })

  it("matches secret names as standalone identifiers", () => {
    expect(
      containsSecretName(`const key = "RUNTIME_ENV";`, "RUNTIME_ENV")
    ).toBe(true)
    expect(containsSecretName("env.RUNTIME_ENV", "RUNTIME_ENV")).toBe(true)
    expect(containsSecretName("RUNTIME_ENV", "RUNTIME_ENV")).toBe(true)
    expect(containsSecretName("NEXT_PUBLIC_RUNTIME_ENV", "RUNTIME_ENV")).toBe(
      false
    )
    expect(containsSecretName("RUNTIME_ENVIRONMENT", "RUNTIME_ENV")).toBe(false)
    expect(
      containsSecretName("NEXT_PUBLIC_RUNTIME_ENV, RUNTIME_ENV", "RUNTIME_ENV")
    ).toBe(true)
  })

  it("matches secret values as written and as escaped string literals", () => {
    const value = `pass"word\\with\nbreaks`

    expect(containsSecretValue(`raw: ${value}`, value)).toBe(true)
    expect(
      containsSecretValue(`const v = ${JSON.stringify(value)}`, value)
    ).toBe(true)
    expect(containsSecretValue(`const v = "password"`, value)).toBe(false)
  })
})

function createContext(projectRoot: string): DistRunContext {
  return {
    logger: new DistLogger({ level: "error" }),
    projectRoot
  }
}
