import { describe, expect, it } from "vitest"

import { matchesGlob } from "./glob"

describe("matchesGlob", () => {
  it("matches recursive basename patterns, the root included", () => {
    expect(matchesGlob(".dev.vars", "**/.dev.vars")).toBe(true)
    expect(matchesGlob("server/.dev.vars", "**/.dev.vars")).toBe(true)
    expect(matchesGlob("server/.env.production", "**/.env.*")).toBe(true)
    expect(matchesGlob("server/app.js", "**/.env.*")).toBe(false)
    expect(matchesGlob("server/x.dev.vars", "**/.dev.vars")).toBe(false)
  })

  it("matches a recursive segment in the middle of a pattern", () => {
    expect(matchesGlob("assets/entry.js", "assets/**/entry.js")).toBe(true)
    expect(matchesGlob("assets/a/b/entry.js", "assets/**/entry.js")).toBe(true)
    expect(matchesGlob("other/entry.js", "assets/**/entry.js")).toBe(false)
    expect(matchesGlob("assets/a/b/entry.js", "assets/**")).toBe(true)
  })

  it("matches stars and question marks within one path segment", () => {
    expect(matchesGlob("assets/entry-a.js", "assets/entry-?.js")).toBe(true)
    expect(matchesGlob("assets/entry-long.js", "assets/entry-?.js")).toBe(false)
    expect(matchesGlob("assets/entry-long.js", "assets/*.js")).toBe(true)
    expect(matchesGlob("assets/nested/entry.js", "assets/*.js")).toBe(false)
  })

  it("reads every other character literally", () => {
    expect(matchesGlob("wrangler.json", "wrangler.json")).toBe(true)
    expect(matchesGlob("wranglerxjson", "wrangler.json")).toBe(false)
    expect(matchesGlob("assets/(a)+[b].js", "assets/(a)+[b].js")).toBe(true)
  })

  it("normalizes Windows-style paths and patterns", () => {
    expect(matchesGlob("server\\.env.production", "**\\.env.*")).toBe(true)
  })
})
