import type { SanityLogger } from "./logger"

/**
 * Runtime context shared by every sanity check in one CLI invocation.
 *
 * Keep this shape intentionally small. Checks should receive app-specific
 * policy through their constructor input and use context only for runtime
 * locations and logging.
 */
type SanityRunContext = {
  /**
   * Absolute path to the app being checked, such as `<repo>/apps/platform`.
   */
  appRoot: string

  /**
   * Console logger for standardized sanity output.
   */
  logger: SanityLogger

  /**
   * Absolute monorepo root, used for stable relative paths in logs.
   */
  workspaceRoot: string
}

export type { SanityRunContext }
