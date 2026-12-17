#!/usr/bin/env node
import fs from "fs"
import path from "path"
import { Command } from "commander"

import { loadConfig } from "./config"
import { DistCheckConfigError } from "./core/errors"
import { DistLogger } from "./core/logger"
import { hasErrorFindings } from "./core/result"
import { DistCheckRunner } from "./core/runner"

type DistCheckCliOptions = {
  /**
   * Config file to use instead of the one in the working directory.
   */
  config?: string

  /**
   * Enable debug-level logs.
   */
  verbose?: boolean
}

type DistCheckCliRuntime = {
  /**
   * Working directory the config file is looked up in.
   *
   * Tests inject this so importing the CLI does not depend on the test runner's
   * process directory.
   */
  cwd?: string

  /**
   * Receives process exit codes without forcing tests to mutate globals.
   */
  setExitCode?: (exitCode: number) => void
}

/**
 * Builds the Commander program used by the binary.
 *
 * The factory exists so unit tests can exercise command behavior without
 * executing the CLI as a side effect of importing this module.
 */
function createDistCheckProgram(runtime: DistCheckCliRuntime = {}): Command {
  const program = new Command()
  const setExitCode =
    runtime.setExitCode ??
    ((exitCode: number) => {
      process.exitCode = exitCode
    })

  program
    .name("distcheck")
    .description("Checks a build before it deploys")
    .version(readPackageVersion())
    .option("-c, --config <path>", "Config file to use")
    .option("--verbose", "Print debug logs")
    .action(async (options: DistCheckCliOptions) => {
      const logger = new DistLogger({
        level: options.verbose ? "debug" : "info"
      })

      try {
        const { config, filePath } = await loadConfig({
          configPath: options.config,
          cwd: runtime.cwd ?? process.cwd()
        })

        logger.debug(`Using ${filePath}`)

        const result = await new DistCheckRunner(config.checks).run({
          logger,
          projectRoot: path.dirname(filePath)
        })

        if (hasErrorFindings(result)) {
          logger.error("Build output checks failed.")
          setExitCode(1)
          return
        }

        logger.info("Build output checks passed.")
      } catch (error) {
        if (!(error instanceof DistCheckConfigError)) throw error

        logger.error(error.message)
        setExitCode(1)
      }
    })

  return program
}

function readPackageVersion(): string {
  const manifest: unknown = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")
  )

  return (manifest as { version: string }).version
}

async function main(argv: string[] = process.argv) {
  await createDistCheckProgram().parseAsync(argv)
}

if (require.main === module) {
  void main()
}

export type { DistCheckCliOptions, DistCheckCliRuntime }
export { createDistCheckProgram, main }
