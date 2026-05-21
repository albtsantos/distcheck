import { describe, expect, it } from "vitest"

import * as sanityConfig from "./index"

describe("package exports", () => {
  it("exposes apps, checks, and core helpers from the root", () => {
    expect(sanityConfig.ContentSanityApp).toBeDefined()
    expect(sanityConfig.PlatformSanityApp).toBeDefined()
    expect(sanityConfig.StudioSanityApp).toBeDefined()
    expect(sanityConfig.ClientSecretScanCheck).toBeDefined()
    expect(sanityConfig.SanityApp).toBeDefined()
    expect(sanityConfig.SanityLogger).toBeDefined()
  })
})
