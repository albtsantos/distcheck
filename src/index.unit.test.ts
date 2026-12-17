import { describe, expect, it } from "vitest"

import * as distcheck from "./index"

describe("public exports", () => {
  it("exposes the checks, the config helpers, and what a custom check needs", () => {
    expect(Object.keys(distcheck).sort()).toStrictEqual([
      "BuildOutputPolicyCheck",
      "ClientSecretScanCheck",
      "DistCheck",
      "DistCheckConfigError",
      "DistCheckRunner",
      "DistLogger",
      "ModuleCycleCheck",
      "SourceMapCheck",
      "defineConfig",
      "hasErrorFindings",
      "loadConfig"
    ])
  })
})
