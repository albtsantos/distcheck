import { describe, expect, it } from "vitest"

import * as checks from "./index"

describe("check exports", () => {
  it("exports every reusable sanity check", () => {
    expect(checks.BuildOutputPolicyCheck).toBeDefined()
    expect(checks.ClientSecretScanCheck).toBeDefined()
    expect(checks.ModuleCycleCheck).toBeDefined()
    expect(checks.SourceMapCheck).toBeDefined()
  })
})
