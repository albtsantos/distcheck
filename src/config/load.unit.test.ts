import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { DistCheckConfigError } from "../core/errors"
import { CONFIG_FILE_NAMES, loadConfig } from "./load"

const VALID_CONFIG_SOURCE = `export default {
  checks: [{ name: "probe", run: () => ({ checkName: "probe", findings: [] }) }]
}
`

describe("loadConfig", () => {
  let cwd: string

  beforeEach(() => {
    cwd = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "distcheck-config-"))
    )
  })

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true })
  })

  it.each(CONFIG_FILE_NAMES)(
    "loads %s from the working directory",
    async (fileName) => {
      fs.writeFileSync(path.join(cwd, fileName), VALID_CONFIG_SOURCE)

      const { config, filePath } = await loadConfig({ cwd })

      expect(filePath).toBe(path.join(cwd, fileName))
      expect(config.checks.map((check) => check.name)).toStrictEqual(["probe"])
    }
  )

  it("loads a TypeScript config by stripping its types", async () => {
    fs.writeFileSync(
      path.join(cwd, "distcheck.config.ts"),
      `type Probe = { name: string; run: () => { checkName: string; findings: never[] } }

const probe: Probe = { name: "typed", run: () => ({ checkName: "typed", findings: [] }) }

export default { checks: [probe] }
`
    )

    const { config } = await loadConfig({ cwd })

    expect(config.checks.map((check) => check.name)).toStrictEqual(["typed"])
  })

  it("prefers an explicit config path, resolved against the working directory", async () => {
    fs.mkdirSync(path.join(cwd, "configs"))
    fs.writeFileSync(
      path.join(cwd, "distcheck.config.mjs"),
      "export default {}"
    )
    fs.writeFileSync(
      path.join(cwd, "configs", "deploy.mjs"),
      VALID_CONFIG_SOURCE
    )

    const { filePath } = await loadConfig({
      configPath: "configs/deploy.mjs",
      cwd
    })

    expect(filePath).toBe(path.join(cwd, "configs", "deploy.mjs"))
  })

  it("fails when the working directory has no config file", async () => {
    await expect(loadConfig({ cwd })).rejects.toThrow(DistCheckConfigError)
    await expect(loadConfig({ cwd })).rejects.toThrow(
      `No config file found in ${cwd}. Create distcheck.config.ts or pass --config <path>.`
    )
  })

  it("fails when an explicit config path does not exist", async () => {
    await expect(
      loadConfig({ configPath: "missing.mjs", cwd })
    ).rejects.toThrow(
      `Config file not found: ${path.join(cwd, "missing.mjs")}.`
    )
  })

  it("fails with the file and the reason when the config throws while loading", async () => {
    fs.writeFileSync(
      path.join(cwd, "distcheck.config.mjs"),
      `throw new Error("Invalid source-map options: directory is required")`
    )

    const loading = loadConfig({ cwd })

    await expect(loading).rejects.toThrow(DistCheckConfigError)
    await expect(loading).rejects.toThrow(
      /Unable to load .*distcheck\.config\.mjs:\nInvalid source-map options: directory is required/
    )
  })

  it("fails when the default export is not a config", async () => {
    fs.writeFileSync(
      path.join(cwd, "distcheck.config.mjs"),
      `export const config = { checks: [] }`
    )

    const loading = loadConfig({ cwd })

    await expect(loading).rejects.toThrow(DistCheckConfigError)
    await expect(loading).rejects.toThrow(/does not export a valid config/)
  })

  it("fails when the config declares something that is not a check", async () => {
    fs.writeFileSync(
      path.join(cwd, "distcheck.config.mjs"),
      `export default { checks: ["source-map"] }`
    )

    await expect(loadConfig({ cwd })).rejects.toThrow(
      /expected a check: an object with a name and a run method/
    )
  })
})
