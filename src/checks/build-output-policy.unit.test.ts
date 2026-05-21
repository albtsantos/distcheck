import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { SanityLogger } from "../core/logger"
import { BuildOutputPolicyCheck } from "./build-output-policy"

import type { SanityRunContext } from "../core/context"

describe("BuildOutputPolicyCheck", () => {
  let workspaceRoot: string
  let appRoot: string

  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sanity-policy-"))
    appRoot = path.join(workspaceRoot, "apps", "platform")
    fs.mkdirSync(path.join(appRoot, "build", "server"), { recursive: true })
  })

  afterEach(() => {
    fs.rmSync(workspaceRoot, { recursive: true, force: true })
  })

  it("reports files matching configured build output policy rules", async () => {
    fs.writeFileSync(path.join(appRoot, "build", "server", ".dev.vars"), "")

    const result = await new BuildOutputPolicyCheck({
      directory: "build",
      rules: [
        {
          code: "SENSITIVE_DOTFILE_IN_BUILD",
          message: "Sensitive dotfile found.",
          patterns: ["**/.dev.vars"],
          severity: "warning"
        }
      ]
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([
      expect.objectContaining({
        code: "SENSITIVE_DOTFILE_IN_BUILD",
        severity: "warning"
      })
    ])
  })

  it("passes when no policy rules match", async () => {
    fs.writeFileSync(path.join(appRoot, "build", "server", "index.js"), "")

    const result = await new BuildOutputPolicyCheck({
      directory: "build",
      rules: [
        {
          code: "SENSITIVE_DOTFILE_IN_BUILD",
          message: "Sensitive dotfile found.",
          patterns: ["**/.dev.vars"],
          severity: "warning"
        }
      ]
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([])
  })

  it("reports a missing build output directory", async () => {
    const result = await new BuildOutputPolicyCheck({
      directory: "missing",
      rules: []
    }).run(createContext(workspaceRoot, appRoot))

    expect(result.findings).toStrictEqual([
      {
        code: "BUILD_OUTPUT_DIRECTORY_MISSING",
        message: "Build output directory does not exist: missing.",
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
