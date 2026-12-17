import { spawnSync } from "child_process"
import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

const PACKAGE_ROOT = path.resolve(__dirname, "..")
const BINARY_PATH = path.join(PACKAGE_ROOT, "bin", "distcheck.js")
const PACKAGE_ENTRY_PATH = path.join(PACKAGE_ROOT, "dist", "index.js")
const SECRET_VALUE = "postgres://user:hunter2-hunter2@db.internal/app"

/**
 * The config a project would write, importing the built package the way an
 * installed copy resolves, so the run covers the published entry point, the
 * binary, and Node loading a config file on its own.
 */
const CONFIG_SOURCE = `import {
  BuildOutputPolicyCheck,
  ClientSecretScanCheck,
  defineConfig,
  ModuleCycleCheck,
  SourceMapCheck
} from ${JSON.stringify(PACKAGE_ENTRY_PATH)}

export default defineConfig({
  checks: [
    new ClientSecretScanCheck({
      allowedSecretNames: ["PUBLIC_API_URL"],
      directory: "build/client",
      secretFiles: [
        { path: "secrets.env" },
        { path: "secrets.env.example", required: true, scanValues: false }
      ]
    }),
    new SourceMapCheck({ directory: "build/client" }),
    new ModuleCycleCheck({ directory: "build/server" }),
    new BuildOutputPolicyCheck({
      directory: "build/client",
      ignoreFile: ".assetsignore",
      rules: [
        {
          code: "CLIENT_OUTPUT_FILE_NOT_IGNORED",
          message: "Provider config is not listed in the asset ignore file.",
          path: "**/wrangler.json"
        }
      ]
    })
  ]
})
`

type CliRun = {
  output: string
  status: number | null
}

describe("distcheck binary", () => {
  let projectRoot: string

  beforeEach(() => {
    projectRoot = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "distcheck-e2e-"))
    )
    fs.mkdirSync(path.join(projectRoot, "build", "client", "assets"), {
      recursive: true
    })
    fs.mkdirSync(path.join(projectRoot, "build", "server"), {
      recursive: true
    })
    writeProjectFile("secrets.env.example", "DATABASE_URL=\nPUBLIC_API_URL=\n")
    writeProjectFile(
      "secrets.env",
      `DATABASE_URL="${SECRET_VALUE}"\nPUBLIC_API_URL=https://api.example.com\n`
    )
    writeProjectFile(
      "build/client/assets/entry.js",
      `fetch("https://api.example.com")`
    )
    writeProjectFile("build/server/index.js", `import "./chunk.js"`)
    writeProjectFile("build/server/chunk.js", "export {}")
  })

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true })
  })

  function writeProjectFile(relativePath: string, content: string) {
    fs.writeFileSync(path.join(projectRoot, relativePath), content)
  }

  function runBinary(args: readonly string[] = [], cwd = projectRoot): CliRun {
    const { status, stderr, stdout } = spawnSync(
      process.execPath,
      [BINARY_PATH, ...args],
      { cwd, encoding: "utf8" }
    )

    return { output: `${stdout}${stderr}`, status }
  }

  it("passes a clean build with a TypeScript config", () => {
    writeProjectFile("distcheck.config.ts", CONFIG_SOURCE)

    const { output, status } = runBinary()

    expect(output).toContain("[distcheck] INFO Build output checks passed.")
    expect(output).not.toMatch(/ERROR|WARN|Warning/)
    expect(status).toBe(0)
  })

  it("fails a build that leaks, without printing the secret", () => {
    writeProjectFile("distcheck.config.mjs", CONFIG_SOURCE)
    writeProjectFile(
      "build/client/assets/entry.js",
      `connect(${JSON.stringify(SECRET_VALUE)}, process.env.DATABASE_URL)`
    )
    writeProjectFile("build/client/assets/entry.js.map", "{}")
    writeProjectFile("build/client/wrangler.json", "{}")
    writeProjectFile("build/server/chunk.js", `import "./index.js"`)

    const { output, status } = runBinary()

    expect(status).toBe(1)
    expect(output).toContain(
      "CLIENT_SECRET_NAME_FOUND Client bundle references blocked secret name DATABASE_URL. (build/client/assets/entry.js)"
    )
    expect(output).toContain(
      "CLIENT_SECRET_VALUE_FOUND Client bundle contains the value for blocked secret DATABASE_URL. (build/client/assets/entry.js)"
    )
    expect(output).toContain(
      "SOURCE_MAP_FOUND Source map file found in build/client. (build/client/assets/entry.js.map)"
    )
    expect(output).toContain("  - chunk.js -> index.js -> chunk.js")
    expect(output).toContain(
      "CLIENT_OUTPUT_FILE_NOT_IGNORED Provider config is not listed in the asset ignore file. (build/client/wrangler.json)"
    )
    expect(output).toContain("[distcheck] ERROR Build output checks failed.")
    expect(output).not.toContain("hunter2")
  })

  it("runs a config named explicitly from another directory", () => {
    writeProjectFile("deploy.config.mjs", CONFIG_SOURCE)

    const { output, status } = runBinary(
      ["--config", path.join(projectRoot, "deploy.config.mjs")],
      os.tmpdir()
    )

    expect(output).toContain("[distcheck] INFO Build output checks passed.")
    expect(status).toBe(0)
  })

  it("fails with the reason when a check is configured with an unknown option", () => {
    writeProjectFile(
      "distcheck.config.mjs",
      CONFIG_SOURCE.replace(
        `new SourceMapCheck({ directory: "build/client" })`,
        `new SourceMapCheck({ directory: "build/client", strict: true })`
      )
    )

    const { output, status } = runBinary()

    expect(status).toBe(1)
    expect(output).toContain("Invalid source-map options:")
    expect(output).toContain(`"strict"`)
    expect(output).not.toContain("    at ")
  })

  it("fails when the project has no config file", () => {
    const { output, status } = runBinary()

    expect(status).toBe(1)
    expect(output).toContain(
      `[distcheck] ERROR No config file found in ${projectRoot}.`
    )
  })

  it("prints its version", () => {
    const { version } = JSON.parse(
      fs.readFileSync(path.join(PACKAGE_ROOT, "package.json"), "utf8")
    ) as { version: string }

    expect(runBinary(["--version"])).toStrictEqual({
      output: `${version}\n`,
      status: 0
    })
  })
})
