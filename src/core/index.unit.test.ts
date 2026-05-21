import { describe, expect, it } from "vitest"

import * as core from "./index"

describe("core exports", () => {
  it("exports the public core helpers", () => {
    expect(core.SanityApp).toBeDefined()
    expect(core.SanityCheck).toBeDefined()
    expect(core.SanityLogger).toBeDefined()
    expect(core.formatDuration).toBeDefined()
    expect(core.matchesGlob).toBeDefined()
    expect(core.hasErrorFindings).toBeDefined()
    expect(core.walkFiles).toBeDefined()
  })
})
