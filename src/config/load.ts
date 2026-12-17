import fs from "fs"
import path from "path"
import { pathToFileURL } from "url"
import * as z from "zod"

import { DistCheckConfigError } from "../core/errors"
import { DistCheckConfigSchema } from "./schema"

import type { DistCheckConfig } from "./schema"

/**
 * Config file names looked up in the working directory, first match wins.
 * Node loads the TypeScript ones itself by stripping their types, so they
 * hold erasable syntax only.
 */
const CONFIG_FILE_NAMES = [
  "distcheck.config.ts",
  "distcheck.config.mts",
  "distcheck.config.js",
  "distcheck.config.mjs"
] as const

type LoadConfigOptions = {
  /**
   * Config file to load instead of looking one up, resolved against `cwd`.
   */
  configPath?: string

  /**
   * Directory the lookup starts from and `configPath` resolves against.
   */
  cwd: string
}

type LoadedDistCheckConfig = {
  config: DistCheckConfig

  /**
   * Absolute path of the file the config came from.
   */
  filePath: string
}

/**
 * Finds, imports, and validates a project's config file.
 *
 * Every failure surfaces as a `DistCheckConfigError` naming the file, whether
 * the file is missing, throws while it loads, or exports something that is not
 * a config.
 */
async function loadConfig({
  configPath,
  cwd
}: LoadConfigOptions): Promise<LoadedDistCheckConfig> {
  const filePath = resolveConfigPath(cwd, configPath)
  const exported = await importDefaultExport(filePath)
  const parsed = DistCheckConfigSchema.safeParse(exported)

  if (!parsed.success) {
    throw new DistCheckConfigError(
      `${filePath} does not export a valid config:\n${z.prettifyError(parsed.error)}`
    )
  }

  return { config: parsed.data, filePath }
}

function resolveConfigPath(cwd: string, configPath?: string): string {
  if (configPath !== undefined) {
    const filePath = path.resolve(cwd, configPath)

    if (!fs.existsSync(filePath)) {
      throw new DistCheckConfigError(`Config file not found: ${filePath}.`)
    }

    return filePath
  }

  const filePath = CONFIG_FILE_NAMES.map((fileName) =>
    path.resolve(cwd, fileName)
  ).find((candidate) => fs.existsSync(candidate))

  if (filePath === undefined) {
    throw new DistCheckConfigError(
      `No config file found in ${cwd}. Create ${CONFIG_FILE_NAMES[0]} or pass --config <path>.`
    )
  }

  return filePath
}

async function importDefaultExport(filePath: string): Promise<unknown> {
  try {
    const module: unknown = await import(pathToFileURL(filePath).href)

    return (module as { default?: unknown }).default
  } catch (error) {
    throw new DistCheckConfigError(
      `Unable to load ${filePath}:\n${error instanceof Error ? error.message : String(error)}`
    )
  }
}

export type { LoadConfigOptions, LoadedDistCheckConfig }
export { CONFIG_FILE_NAMES, loadConfig }
