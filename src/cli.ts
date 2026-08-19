#!/usr/bin/env node
import path from "path"
import { Command } from "commander"

import { getSanityApp, getSanityAppNames } from "./apps"
import { findWorkspaceRoot } from "./core/files"
import { SanityLogger } from "./core/logger"
import { hasErrorFindings } from "./core/result"

type SanityCliOptions = {
  /**
   * Override the app root instead of using the registered app relative path.
   */
  appRoot?: string

  /**
   * Enable debug-level sanity logs.
   */
  verbose?: boolean

  /**
   * Override workspace root discovery.
   */
  workspaceRoot?: string
}

type SanityCliRuntime = {
  /**
   * Current working directory used for workspace root discovery.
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
function createSanityProgram(runtime: SanityCliRuntime = {}): Command {
  const program = new Command()
  const setExitCode =
    runtime.setExitCode ??
    ((exitCode: number) => {
      process.exitCode = exitCode
    })

  program
    .name("deploy-sanity")
    .description("Run deploy-time sanity checks against build output")
    .argument("<app>", `App to check (${getSanityAppNames().join(", ")})`)
    .option("--app-root <path>", "Override app root directory")
    .option("--workspace-root <path>", "Override workspace root directory")
    .option("--verbose", "Print debug logs")
    .action(async (appName: string, options: SanityCliOptions) => {
      const logger = new SanityLogger({
        level: options.verbose ? "debug" : "info"
      })
      const app = getSanityApp(appName)

      if (!app) {
        logger.error(
          `Unknown sanity app "${appName}". Available apps: ${getSanityAppNames().join(
            ", "
          )}.`
        )
        setExitCode(1)
        return
      }

      const workspaceRoot = path.resolve(
        options.workspaceRoot ?? findWorkspaceRoot(runtime.cwd ?? process.cwd())
      )
      const appRoot = path.resolve(
        options.appRoot ?? path.join(workspaceRoot, app.relativePath)
      )
      const result = await app.run({
        appRoot,
        logger,
        workspaceRoot
      })

      if (hasErrorFindings(result)) {
        logger.error(`${app.name} sanity failed.`)
        setExitCode(1)
        return
      }

      logger.info(`${app.name} sanity passed.`)
    })

  return program
}

async function main(argv: string[] = process.argv) {
  await createSanityProgram().parseAsync(argv)
}

if (require.main === module) {
  void main()
}

export type { SanityCliOptions, SanityCliRuntime }
export { createSanityProgram, main }
