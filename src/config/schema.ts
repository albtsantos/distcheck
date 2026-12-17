import * as z from "zod"

import { DistCheck } from "../core/check"

const DistCheckConfigSchema = z.strictObject({
  /**
   * Checks to run against the project's build output, in order. Put cheap,
   * high-signal checks first so a failing deploy log reads top-down.
   */
  checks: z
    .array(
      z.custom<DistCheck>(DistCheck.isCheck, {
        error: "expected a check: an object with a name and a run method"
      })
    )
    .min(1, "declare at least one check")
    .readonly()
})

type DistCheckConfig = z.input<typeof DistCheckConfigSchema>

/**
 * Types a config file's default export. It returns the config untouched, so
 * the file stays a plain description of the project's checks.
 */
function defineConfig(config: DistCheckConfig): DistCheckConfig {
  return config
}

export type { DistCheckConfig }
export { defineConfig, DistCheckConfigSchema }
