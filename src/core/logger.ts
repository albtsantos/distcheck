/* eslint-disable no-console */

type DistLoggerLevel = "debug" | "info" | "warn" | "error"

const DIST_LOGGER_LEVEL_PRIORITY: Record<DistLoggerLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
}

type DistLoggerOptions = {
  /**
   * Minimum level that should be printed. Defaults to `info`.
   */
  level?: DistLoggerLevel
}

/**
 * Tiny console logger for build output checks.
 *
 * The checks run as local and CI tooling before a deploy, so a fixed prefix
 * and level are all a pipeline log needs to stay easy to scan.
 */
class DistLogger {
  private readonly level: DistLoggerLevel

  constructor(options: DistLoggerOptions = {}) {
    this.level = options.level ?? "info"
  }

  debug(message: string) {
    this.write("debug", message)
  }

  info(message: string) {
    this.write("info", message)
  }

  warn(message: string) {
    this.write("warn", message)
  }

  error(message: string) {
    this.write("error", message)
  }

  private shouldWrite(level: DistLoggerLevel): boolean {
    return (
      DIST_LOGGER_LEVEL_PRIORITY[level] >=
      DIST_LOGGER_LEVEL_PRIORITY[this.level]
    )
  }

  private write(level: DistLoggerLevel, message: string) {
    if (!this.shouldWrite(level)) {
      return
    }

    const formatted = `[distcheck] ${level.toUpperCase()} ${message}`

    if (level === "error") {
      console.error(formatted)
      return
    }

    if (level === "warn") {
      console.warn(formatted)
      return
    }

    console.log(formatted)
  }
}

export type { DistLoggerLevel, DistLoggerOptions }
export { DistLogger }
