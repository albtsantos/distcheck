import { afterEach, describe, expect, it, vi } from "vitest"

import { DistLogger } from "./logger"

describe("DistLogger", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("prints messages with the distcheck prefix and level", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined)
    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined)
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined)
    const logger = new DistLogger({ level: "debug" })

    logger.debug("debugging")
    logger.info("running")
    logger.warn("careful")
    logger.error("failed")

    expect(logSpy).toHaveBeenNthCalledWith(1, "[distcheck] DEBUG debugging")
    expect(logSpy).toHaveBeenNthCalledWith(2, "[distcheck] INFO running")
    expect(warnSpy).toHaveBeenCalledWith("[distcheck] WARN careful")
    expect(errorSpy).toHaveBeenCalledWith("[distcheck] ERROR failed")
  })

  it("filters messages below the configured level", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined)
    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined)
    const logger = new DistLogger({ level: "warn" })

    logger.info("hidden")
    logger.warn("visible")

    expect(logSpy).not.toHaveBeenCalled()
    expect(warnSpy).toHaveBeenCalledWith("[distcheck] WARN visible")
  })
})
