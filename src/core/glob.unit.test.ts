import { describe, expect, it } from "vitest"

import { matchesGlob } from "./glob"

describe("matchesGlob", () => {
  it("matches recursive basename patterns", () => {
    expect(matchesGlob(".dev.vars", "**/.dev.vars")).toBe(true)
    expect(matchesGlob("server/.dev.vars", "**/.dev.vars")).toBe(true)
    expect(matchesGlob("server/.env.production", "**/.env.*")).toBe(true)
    expect(matchesGlob("server/app.js", "**/.env.*")).toBe(false)
  })

  it("matches stars and question marks within one path segment", () => {
    expect(matchesGlob("assets/entry-a.js", "assets/entry-?.js")).toBe(true)
    expect(matchesGlob("assets/entry-long.js", "assets/entry-?.js")).toBe(false)
    expect(matchesGlob("assets/entry-long.js", "assets/*.js")).toBe(true)
    expect(matchesGlob("assets/nested/entry.js", "assets/*.js")).toBe(false)
  })

  it("normalizes Windows-style paths and patterns", () => {
    expect(matchesGlob("server\\.env.production", "**\\.env.*")).toBe(true)
  })
})
