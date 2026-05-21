import { afterEach, describe, expect, it, vi } from "vitest"

import { SanityLogger } from "./logger"

describe("SanityLogger", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("prints messages with the sanity prefix and level", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined)
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)
    const logger = new SanityLogger({ level: "debug" })

    logger.debug("debugging")
    logger.info("running")
    logger.warn("careful")
    logger.error("failed")

    expect(logSpy).toHaveBeenNthCalledWith(1, "[sanity] DEBUG debugging")
    expect(logSpy).toHaveBeenNthCalledWith(2, "[sanity] INFO running")
    expect(warnSpy).toHaveBeenCalledWith("[sanity] WARN careful")
    expect(errorSpy).toHaveBeenCalledWith("[sanity] ERROR failed")
  })

  it("filters messages below the configured level", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined)
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    const logger = new SanityLogger({ level: "warn" })

    logger.info("hidden")
    logger.warn("visible")

    expect(logSpy).not.toHaveBeenCalled()
    expect(warnSpy).toHaveBeenCalledWith("[sanity] WARN visible")
  })
})
