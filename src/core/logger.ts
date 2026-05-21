/* eslint-disable no-console */

type SanityLoggerLevel = "debug" | "info" | "warn" | "error"

const SANITY_LOGGER_LEVEL_PRIORITY: Record<SanityLoggerLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
}

type SanityLoggerOptions = {
  /**
   * Minimum level that should be printed. Defaults to `info`.
   */
  level?: SanityLoggerLevel
}

/**
 * Tiny console logger for deploy sanity checks.
 *
 * This deliberately avoids the application logger package because sanity runs as
 * local/CI tooling before deploy. A fixed prefix and level keep Turborepo logs
 * easy to scan without pulling runtime logging concerns into config tooling.
 */
class SanityLogger {
  private readonly level: SanityLoggerLevel

  constructor(options: SanityLoggerOptions = {}) {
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

  private shouldWrite(level: SanityLoggerLevel): boolean {
    return (
      SANITY_LOGGER_LEVEL_PRIORITY[level] >=
      SANITY_LOGGER_LEVEL_PRIORITY[this.level]
    )
  }

  private write(level: SanityLoggerLevel, message: string) {
    if (!this.shouldWrite(level)) {
      return
    }

    const formatted = `[sanity] ${level.toUpperCase()} ${message}`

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

export type { SanityLoggerLevel, SanityLoggerOptions }
export { SanityLogger }
