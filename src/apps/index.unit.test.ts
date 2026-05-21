import { describe, expect, it } from "vitest"

import { getSanityApp, getSanityAppNames } from "./index"
import { ContentSanityApp } from "./content"
import { PlatformSanityApp } from "./platform"
import { StudioSanityApp } from "./studio"

describe("sanity app registry", () => {
  it("returns registered app names", () => {
    expect(getSanityAppNames()).toStrictEqual(["platform", "content", "studio"])
  })

  it("returns app profiles by name", () => {
    expect(getSanityApp("platform")).toBeInstanceOf(PlatformSanityApp)
    expect(getSanityApp("content")).toBeInstanceOf(ContentSanityApp)
    expect(getSanityApp("studio")).toBeInstanceOf(StudioSanityApp)
    expect(getSanityApp("missing")).toBeUndefined()
  })
})
