import type { DistLogger } from "./logger"

/**
 * Runtime context shared by every check in one run.
 *
 * Keep this shape intentionally small. Checks receive their policy through
 * constructor input and use context only for the runtime location and logging.
 */
type DistRunContext = {
  /**
   * Console logger for standardized output.
   */
  logger: DistLogger

  /**
   * Absolute path to the project being checked: the directory that holds the
   * config file. Every path a check is configured with resolves against it.
   */
  projectRoot: string
}

export type { DistRunContext }
