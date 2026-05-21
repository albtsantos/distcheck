import { describe, expectTypeOf, it } from "vitest"

import type { SanityLogger } from "./logger"
import type { SanityRunContext } from "./context"

describe("SanityRunContext", () => {
  it("keeps runtime context limited to roots and logging", () => {
    expectTypeOf<SanityRunContext>().toEqualTypeOf<{
      appRoot: string
      logger: SanityLogger
      workspaceRoot: string
    }>()
  })
})
