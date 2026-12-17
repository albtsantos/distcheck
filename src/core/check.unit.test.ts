import { describe, expect, it } from "vitest"
import * as z from "zod"

import { DistCheck } from "./check"
import { DistCheckConfigError } from "./errors"

import type { DistCheckResult } from "./result"

class ProbeCheck extends DistCheck<{ message: string }> {
  readonly name = "probe"

  run(): DistCheckResult {
    return this.createResult([
      {
        message: this.input.message,
        severity: "info"
      }
    ])
  }
}

const ValidatedCheckInputSchema = z.strictObject({
  directory: z.string().min(1),
  retries: z.int().default(2)
})

class ValidatedCheck extends DistCheck<
  z.output<typeof ValidatedCheckInputSchema>
> {
  readonly name = "validated"

  constructor(input: z.input<typeof ValidatedCheckInputSchema>) {
    super(DistCheck.parseInput("validated", ValidatedCheckInputSchema, input))
  }

  run(): DistCheckResult {
    return this.createResult([
      {
        message: `${this.input.directory}:${this.input.retries}`,
        severity: "info"
      }
    ])
  }
}

describe("DistCheck", () => {
  it("stores input for subclasses and creates standard result objects", () => {
    const result = new ProbeCheck({ message: "captured input" }).run()

    expect(result).toStrictEqual({
      checkName: "probe",
      findings: [
        {
          message: "captured input",
          severity: "info"
        }
      ]
    })
  })

  it("applies schema defaults to validated input", () => {
    const result = new ValidatedCheck({ directory: "dist" }).run()

    expect(result.findings[0]?.message).toBe("dist:2")
  })

  it("refuses input its schema does not accept, naming the check and the option", () => {
    const createCheck = () =>
      new ValidatedCheck({
        directory: "dist",
        retry: 3
      } as unknown as z.input<typeof ValidatedCheckInputSchema>)

    expect(createCheck).toThrow(DistCheckConfigError)
    expect(createCheck).toThrow(/Invalid validated options:[\s\S]*"retry"/)
  })

  it("recognizes checks structurally", () => {
    expect(DistCheck.isCheck(new ProbeCheck({ message: "any" }))).toBe(true)
    expect(DistCheck.isCheck({ name: "duck", run: () => undefined })).toBe(true)
    expect(DistCheck.isCheck({ name: "", run: () => undefined })).toBe(false)
    expect(DistCheck.isCheck({ name: "no-run" })).toBe(false)
    expect(DistCheck.isCheck(null)).toBe(false)
    expect(DistCheck.isCheck("source-map")).toBe(false)
  })
})
