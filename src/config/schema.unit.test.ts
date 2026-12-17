import { describe, expect, it } from "vitest"

import { SourceMapCheck } from "../checks/source-map"
import { defineConfig, DistCheckConfigSchema } from "./schema"

describe("defineConfig", () => {
  it("returns the config it was given", () => {
    const config = {
      checks: [new SourceMapCheck({ directory: "build/client" })]
    }

    expect(defineConfig(config)).toBe(config)
  })
})

describe("DistCheckConfigSchema", () => {
  it("accepts check instances and structurally compatible checks", () => {
    const checks = [
      new SourceMapCheck({ directory: "build/client" }),
      { name: "custom", run: () => ({ checkName: "custom", findings: [] }) }
    ]

    expect(DistCheckConfigSchema.parse({ checks }).checks).toStrictEqual(checks)
  })

  it("refuses a config without checks", () => {
    expect(DistCheckConfigSchema.safeParse({ checks: [] }).success).toBe(false)
    expect(DistCheckConfigSchema.safeParse({}).success).toBe(false)
    expect(DistCheckConfigSchema.safeParse(undefined).success).toBe(false)
  })

  it("refuses entries that are not checks and keys it does not know", () => {
    expect(
      DistCheckConfigSchema.safeParse({ checks: ["source-map"] }).success
    ).toBe(false)
    expect(
      DistCheckConfigSchema.safeParse({
        check: [],
        checks: [new SourceMapCheck({ directory: "build/client" })]
      }).success
    ).toBe(false)
  })
})
